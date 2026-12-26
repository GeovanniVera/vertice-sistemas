import {
  DeviceState,
  Faceplate,
  FaceplatePort,
  NetInterface,
  RackModel,
} from '../../../types/simulation';

export interface SvgCableLine {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  dashed: boolean;
  label: string;
}

export interface SelectedRackPort {
  deviceId: string;
  portId: string;
}

export interface RearPatchInfo {
  rackFp: Faceplate;
  rackPort: FaceplatePort;
  incomingLabel: string;
}

export interface RearTargetOption {
  value: string;
  label: string;
  isDirectSwitch: boolean;
}

export function isFiberPort(iface: NetInterface): boolean {
  return (
    iface.media === 'FIBER_LC' ||
    iface.portId === 'uplink' ||
    iface.portId.startsWith('sfp') ||
    iface.portId.startsWith('lc')
  );
}

export function isFrontPhysicalPort(iface: NetInterface): boolean {
  if (iface.media === 'LOGICAL_VLAN' || iface.portId.startsWith('vlan')) return false;
  if (iface.side === 'REAR') return false;
  if (iface.portId.startsWith('idc') || iface.portId.startsWith('riser')) return false;
  return true;
}

export function resolveRackEntries(
  activeRack: RackModel | null,
  devices: Record<string, DeviceState>,
  allDevices: DeviceState[],
  activeFloor: 'B1' | 'P1' | 'P2' | 'P3',
  isMdf: boolean
) {
  const entries: Array<{ uPosition: number; uLabel: string; device: DeviceState | null }> = [];
  const mountedList: DeviceState[] = [];

  if (activeRack && activeRack.slots?.length > 0) {
    const seen = new Set<string>();
    const sortedSlots = [...activeRack.slots].sort((a, b) => a.uPosition - b.uPosition);
    for (const slot of sortedSlots) {
      if (!slot.deviceId) {
        entries.push({ uPosition: slot.uPosition, uLabel: `${slot.uPosition}U`, device: null });
        continue;
      }
      if (seen.has(slot.deviceId)) continue;
      seen.add(slot.deviceId);
      const dev = devices[slot.deviceId];
      if (!dev) {
        entries.push({ uPosition: slot.uPosition, uLabel: `${slot.uPosition}U`, device: null });
        continue;
      }
      const units = Math.max(1, dev.rackUnits || 1);
      const uLabel = units > 1 ? `${slot.uPosition}U-${slot.uPosition + units - 1}U` : `${slot.uPosition}U`;
      entries.push({ uPosition: slot.uPosition, uLabel, device: dev });
      mountedList.push(dev);
    }
    return { rackEntries: entries, rackDevices: mountedList };
  }

  const fallback = allDevices.filter(
    (d) =>
      d.type !== 'pc' &&
      d.mountingState === 'INSTALLED' &&
      (d.floor === activeFloor || (isMdf && d.osMode === 'server'))
  );
  fallback.forEach((d, idx) => {
    entries.push({ uPosition: idx + 1, uLabel: `${idx + 1}U`, device: d });
    mountedList.push(d);
  });
  return { rackEntries: entries, rackDevices: mountedList };
}

export function buildRearPatchMap(rackFaceplates: Faceplate[], deptFaceplates: Faceplate[]) {
  const map = new Map<string, RearPatchInfo>();
  for (const rfp of rackFaceplates) {
    for (const rPort of Object.values(rfp.ports || {})) {
      if (!rPort.connectedTo) continue;
      let incomingLabel = 'Ducto libre';
      for (const dfp of deptFaceplates) {
        const match = Object.values(dfp.ports || {}).find(
          (p) =>
            p.trunkPortId === rPort.portId &&
            (!p.trunkFaceplateId || p.trunkFaceplateId === rfp.faceplateId)
        );
        if (match) {
          incomingLabel = `${dfp.label}:${match.portId} (${match.deviceId || 'Sin PC'})`;
          break;
        }
      }
      map.set(rPort.connectedTo, { rackFp: rfp, rackPort: rPort, incomingLabel });
    }
  }
  return map;
}

export function buildAvailableRearTargets(
  floorPatchPanel: DeviceState | null,
  floorSwitch: DeviceState | null,
  usedGlobalRearTargets: Set<string>
): RearTargetOption[] {
  const options: RearTargetOption[] = [];
  if (floorPatchPanel) {
    const rearPorts = Object.values(floorPatchPanel.interfaces || {}).filter(
      (i) => i.portId.startsWith('idc') || i.side === 'REAR'
    );
    const list = rearPorts.length > 0 ? rearPorts : Object.values(floorPatchPanel.interfaces || {});
    for (const pp of list) {
      const ref = `${floorPatchPanel.deviceId}:${pp.portId}`;
      if (!usedGlobalRearTargets.has(ref)) {
        options.push({
          value: ref,
          label: `${floorPatchPanel.deviceId}:${pp.portId} (IDC110 Recomendado)`,
          isDirectSwitch: false,
        });
      }
    }
  }
  if (floorSwitch) {
    for (const swp of Object.values(floorSwitch.interfaces || {})) {
      if (isFiberPort(swp) || swp.connectedDeviceId) continue;
      const ref = `${floorSwitch.deviceId}:${swp.portId}`;
      if (!usedGlobalRearTargets.has(ref)) {
        options.push({
          value: ref,
          label: `${ref} (Directo al Switch · Mala práctica)`,
          isDirectSwitch: true,
        });
      }
    }
  }
  return options;
}

export function findCompatibleTargets(
  selectedPort: SelectedRackPort | null,
  inspectedIface: NetInterface | null,
  inspectedIsFiber: boolean,
  rackDevices: DeviceState[],
  allDevices: DeviceState[]
) {
  if (!selectedPort || !inspectedIface || inspectedIface.connectedDeviceId) return [];
  const results: Array<{ deviceId: string; portId: string; label: string }> = [];
  const isRearRiser = inspectedIface.side === 'REAR' || inspectedIface.portId.startsWith('riser');

  const candidateDevices = isRearRiser
    ? allDevices.filter((d) => d.type === 'odf' && d.deviceId !== selectedPort.deviceId)
    : rackDevices.filter((d) => d.deviceId !== selectedPort.deviceId);

  for (const dev of candidateDevices) {
    for (const iface of Object.values(dev.interfaces || {})) {
      if (iface.media === 'LOGICAL_VLAN' || iface.portId.startsWith('vlan')) continue;
      if (iface.connectedDeviceId) continue;
      if (isRearRiser) {
        if (iface.side !== 'REAR' && !iface.portId.startsWith('riser')) continue;
      } else {
        if (!isFrontPhysicalPort(iface)) continue;
      }
      if (inspectedIsFiber !== isFiberPort(iface)) continue;
      results.push({
        deviceId: dev.deviceId,
        portId: iface.portId,
        label: `${dev.deviceId}:${iface.portId}`,
      });
    }
  }
  return results;
}

export type DevicePowerVisualState = 'NO_POWER' | 'STANDBY' | 'ON';

export interface DevicePowerPresentation {
  state: DevicePowerVisualState;
  label: 'SIN LUZ' | 'APAGADO' | 'ENCENDIDO';
  hasAC: boolean;
  isOn: boolean;
  ledTone: 'off' | 'amber' | 'green';
  badgeStyle: { background: string; border: string; color: string };
}

/**
 * Unified Layer-1 electrical abstraction for all devices:
 * - !hasPower -> SIN LUZ (dead/gray LEDs, cannot power on)
 * - hasPower && !powered -> APAGADO (amber standby LED, can power on)
 * - hasPower && powered -> ENCENDIDO (green active LED)
 */
export function getDevicePowerPresentation(dev: DeviceState): DevicePowerPresentation {
  const hasAC = Boolean(dev.hasPower);
  const isOn = Boolean(hasAC && dev.powered);

  if (!hasAC) {
    return {
      state: 'NO_POWER',
      label: 'SIN LUZ',
      hasAC: false,
      isOn: false,
      ledTone: 'off',
      badgeStyle: {
        background: '#181a1f',
        border: '1px solid #3f4650',
        color: '#94a3b8',
      },
    };
  }

  if (!isOn) {
    return {
      state: 'STANDBY',
      label: 'APAGADO',
      hasAC: true,
      isOn: false,
      ledTone: 'amber',
      badgeStyle: {
        background: '#2b200e',
        border: '1px solid #b45309',
        color: '#fbbf24',
      },
    };
  }

  return {
    state: 'ON',
    label: 'ENCENDIDO',
    hasAC: true,
    isOn: true,
    ledTone: 'green',
    badgeStyle: {
      background: '#0f291e',
      border: '1px solid #16a34a',
      color: '#4ade80',
    },
  };
}

export type PortLinkVisualState = 'DISCONNECTED' | 'CONNECTED_DOWN' | 'LINK_UP' | 'STP_BLOCKING';

export interface PortLinkPresentation {
  state: PortLinkVisualState;
  label: 'CABLE DESCONECTADO' | 'SIN ENLACE' | 'LINK UP' | 'STP BLOCKING';
  color: string;
  connected: boolean;
  linkUp: boolean;
  warn: boolean;
}

/**
 * Unified Layer-1 physical port abstraction:
 * - No cable -> DISCONNECTED (gray)
 * - Cable attached but no end-to-end link (missing power, SFP, polarity, remote off) -> CONNECTED_DOWN (amber)
 * - Active end-to-end link -> LINK_UP (green)
 */
export function getPortLinkPresentation(
  iface: NetInterface | null | undefined,
  deviceIsOn: boolean
): PortLinkPresentation {
  if (!iface || !iface.connectedDeviceId) {
    return {
      state: 'DISCONNECTED',
      label: 'CABLE DESCONECTADO',
      color: '#94a3b8',
      connected: false,
      linkUp: false,
      warn: false,
    };
  }

  if (deviceIsOn && iface.linkUp && iface.stpState === 'BLOCKING') {
    return {
      state: 'STP_BLOCKING',
      label: 'STP BLOCKING',
      color: '#f59e0b',
      connected: true,
      linkUp: false,
      warn: true,
    };
  }

  if (deviceIsOn && iface.linkUp) {
    return {
      state: 'LINK_UP',
      label: 'LINK UP',
      color: '#4ade80',
      connected: true,
      linkUp: true,
      warn: false,
    };
  }

  return {
    state: 'CONNECTED_DOWN',
    label: 'SIN ENLACE',
    color: '#fb923c',
    connected: true,
    linkUp: false,
    warn: deviceIsOn,
  };
}
