import { AssetTrace, DeviceState, PlayerInventory } from '../../types/simulation';

export type GroupedCartTarget =
  | { kind: 'device'; deviceId: string; name: string; qty: number }
  | { kind: 'part'; serial: string; slot: string; name: string; qty: number };

export type GroupedBagTarget =
  | { kind: 'usb' | 'part'; serial: string; slot: string; name: string; sku?: string; qty: number };

export function getCartSlotTargets(
  cartDeviceIds: string[] = [],
  cartSerials: string[] = [],
  assetTraces: Record<string, AssetTrace> = {},
  devices: Record<string, DeviceState> = {}
): GroupedCartTarget[] {
  const result: GroupedCartTarget[] = [];

  for (const devId of cartDeviceIds) {
    result.push({
      kind: 'device',
      deviceId: devId,
      name: devices[devId]?.name || devId,
      qty: 1,
    });
  }

  const grouped = new Map<string, { serial: string; trace?: AssetTrace }[]>();
  for (const serial of cartSerials) {
    const trace = assetTraces[serial];
    const key = trace?.sku || trace?.slot || serial;
    const arr = grouped.get(key) || [];
    arr.push({ serial, trace });
    grouped.set(key, arr);
  }

  for (const [, list] of grouped) {
    const first = list[0].trace;
    const sl = first?.slot || '';
    const limit =
      sl === 'patchCable' || sl === 'fiberJumper' || sl === 'powerCable' || sl === 'sataCable' || sl === 'cmosBattery' || sl === 'usb'
        ? 24
        : sl === 'cpu' || sl === 'coolingFan' || sl.startsWith('ram') || sl === 'disk' || sl === 'disk2' || sl === 'ssd_nvme' || sl === 'gpu' || sl === 'nic' || sl === 'wifi' || sl === 'peripherals'
          ? 8
          : 1;
    for (let i = 0; i < list.length; i += limit) {
      const chunk = list.slice(i, i + limit);
      const { serial, trace } = chunk[0];
      result.push({
        kind: 'part',
        serial,
        slot: trace?.slot || '',
        name: trace?.name || serial,
        qty: chunk.length,
      });
    }
  }

  return result;
}

export type GroupedWarehouseTarget = {
  serial: string;
  slot: string;
  name: string;
  qty: number;
  markedForDisposal?: boolean;
};

export function getWarehouseMaxPerSlot(slot: string): number {
  if (
    slot === 'patchCable' ||
    slot === 'fiberJumper' ||
    slot === 'powerCable' ||
    slot === 'sataCable' ||
    slot === 'cmosBattery' ||
    slot === 'usb'
  ) {
    return 48;
  }
  if (
    slot === 'cpu' ||
    slot === 'coolingFan' ||
    slot.startsWith('ram') ||
    slot === 'disk' ||
    slot === 'disk2' ||
    slot === 'ssd_nvme' ||
    slot === 'gpu' ||
    slot === 'nic' ||
    slot === 'wifi' ||
    slot === 'peripherals'
  ) {
    return 24;
  }
  return 8;
}

export function getWarehouseSlotTargets(
  assetTraces: Record<string, AssetTrace> = {},
  shelfCode = 'A2_G1'
): (GroupedWarehouseTarget | null)[] {
  const assets = Object.values(assetTraces).filter(
    (a) => a.status === 'EN_ALMACEN' && (a.shelfCode ? a.shelfCode === shelfCode : shelfCode === 'A2_G1')
  );

  const ordered: (GroupedWarehouseTarget | null)[] = Array(12).fill(null);
  const byPos = new Map<number, AssetTrace[]>();
  const unassigned: AssetTrace[] = [];

  for (const a of assets) {
    if (a.shelfLevel && a.shelfSlot) {
      const idx = (a.shelfLevel - 1) * 3 + (a.shelfSlot - 1);
      if (idx >= 0 && idx < 12) {
        const arr = byPos.get(idx) || [];
        arr.push(a);
        byPos.set(idx, arr);
        continue;
      }
    }
    unassigned.push(a);
  }

  for (const [idx, list] of byPos) {
    const rep = list[0];
    const repKey = rep.sku || rep.slot || rep.serial;
    const matching = list.filter((x) => (x.sku || x.slot || x.serial) === repKey);
    const mismatched = list.filter((x) => (x.sku || x.slot || x.serial) !== repKey);
    const limit = getWarehouseMaxPerSlot(rep.slot || '');
    const firstChunk = matching.slice(0, limit);
    ordered[idx] = {
      serial: firstChunk[0].serial,
      slot: firstChunk[0].slot || '',
      name: firstChunk[0].name || firstChunk[0].serial,
      qty: firstChunk.length,
      markedForDisposal: firstChunk.some((x) => x.markedForDisposal),
    };
    if (matching.length > limit) {
      unassigned.push(...matching.slice(limit));
    }
    if (mismatched.length > 0) {
      unassigned.push(...mismatched);
    }
  }

  const groupedExtra = new Map<string, AssetTrace[]>();
  for (const a of unassigned) {
    const key = a.sku || a.slot || a.serial;
    const arr = groupedExtra.get(key) || [];
    arr.push(a);
    groupedExtra.set(key, arr);
  }

  for (const [, list] of groupedExtra) {
    const rep = list[0];
    const limit = getWarehouseMaxPerSlot(rep.slot || '');
    for (let i = 0; i < list.length; i += limit) {
      const chunk = list.slice(i, i + limit);
      const freeIdx = ordered.findIndex((x) => !x);
      if (freeIdx < 0) break;
      ordered[freeIdx] = {
        serial: chunk[0].serial,
        slot: chunk[0].slot || '',
        name: chunk[0].name || chunk[0].serial,
        qty: chunk.length,
        markedForDisposal: chunk.some((x) => x.markedForDisposal),
      };
    }
  }

  return ordered;
}

export function getBagSlotTargets(
  inventory: PlayerInventory | null | undefined,
  assetTraces: Record<string, AssetTrace> = {}
): GroupedBagTarget[] {
  const seenSerials = new Set<string>();
  const playerAssets: AssetTrace[] = [];
  for (const serial of inventory?.bagSerials || []) {
    const t = assetTraces[serial];
    if (t && !seenSerials.has(t.serial)) {
      seenSerials.add(t.serial);
      playerAssets.push(t);
    }
  }

  const usbDrives = playerAssets.filter((a) => a.sku?.includes('USB-BOOT'));
  const otherHardware = playerAssets.filter((a) => !a.sku?.includes('USB-BOOT'));

  const result: GroupedBagTarget[] = [];

  for (const usb of usbDrives) {
    result.push({
      kind: 'usb',
      serial: usb.serial,
      slot: usb.slot || 'usb',
      sku: usb.sku,
      name: usb.name || usb.serial,
      qty: 1,
    });
  }

  const groupedHw = new Map<string, AssetTrace[]>();
  for (const hw of otherHardware) {
    const key = hw.sku || hw.slot || hw.serial;
    const arr = groupedHw.get(key) || [];
    arr.push(hw);
    groupedHw.set(key, arr);
  }
  for (const [, list] of groupedHw) {
    const first = list[0];
    const limit =
      first.slot === 'patchCable' ||
      first.slot === 'fiberJumper' ||
      first.slot === 'powerCable' ||
      first.slot === 'sataCable' ||
      first.slot === 'cmosBattery' ||
      first.slot === 'usb'
        ? 12
        : 4;
    for (let i = 0; i < list.length; i += limit) {
      const chunk = list.slice(i, i + limit);
      const rep = chunk[0];
      result.push({
        kind: 'part',
        serial: rep.serial,
        slot: rep.slot || '',
        sku: rep.sku,
        name: rep.name || rep.serial,
        qty: chunk.length,
      });
    }
  }

  return result;
}
