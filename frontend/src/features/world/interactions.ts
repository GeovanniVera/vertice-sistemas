import {
  AssetTrace,
  BreakerBox,
  DeviceState,
  Faceplate,
  PendingCable,
  PlayerInventory,
  UpsUnit,
  WorkstationDesk,
} from '../../types/simulation';

export type Direction = 'down' | 'left' | 'right' | 'up';
export type FloorId = 'B1' | 'P1' | 'P2' | 'P3';

export const TILE_SIZE = 48;
export const COLS = 33;
export const ROWS = 27;
export const SPRITE_W = 64;
export const SPRITE_H = 96;

export const FLOORS: { id: FloorId; label: string; leftRoom: string; rightRoom: string }[] = [
  { id: 'B1', label: 'B1 · Sótano', leftRoom: 'ALMACÉN / TALLER', rightRoom: 'ENERGÍA / ISP (ONT)' },
  { id: 'P1', label: 'P1 · Ventas / RH', leftRoom: 'VENTAS (17×17)', rightRoom: 'RECURSOS HUMANOS (17×17)' },
  { id: 'P2', label: 'P2 · Contab. / TI', leftRoom: 'CONTABILIDAD (17×17)', rightRoom: 'OFICINA DE TI (17×17)' },
  { id: 'P3', label: 'P3 · Oper. / Dir.', leftRoom: 'OPERACIONES (17×17)', rightRoom: 'DIRECCIÓN (17×17)' },
];

export const getFloorRows = (floor: FloorId): number => (floor === 'B1' ? 27 : 25);

export const buildFloorGrid = (floor: FloorId): number[][] => {
  const rows = getFloorRows(floor);
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: COLS }, (_, c) => {
      if (r === 0 || r === rows - 1 || c === 0 || c === COLS - 1) return 1;
      if (floor === 'B1') {
        if (c === 16) {
          if ((r >= 7 && r <= 9) || (r >= 20 && r <= 22)) return 4;
          return 1;
        }
        if (r === 16) {
          if ((c >= 7 && c <= 9) || (c >= 23 && c <= 25)) return 4;
          return 1;
        }
        if (r === 8) return 4;
        return 0;
      }
      if (r === 8) {
        if (c === 1 || c === 31) return 4;
        return 1;
      }
      if (r > 8 && c === 16) {
        if (r >= 15 && r <= 17) return 4;
        return 1;
      }
      if (r === 4 || (r > 8 && r === 16)) return 4;
      return 0;
    })
  );
};

export const FLOOR_GRIDS: Record<FloorId, number[][]> = {
  B1: buildFloorGrid('B1'),
  P1: buildFloorGrid('P1'),
  P2: buildFloorGrid('P2'),
  P3: buildFloorGrid('P3'),
};

export interface PcNode {
  deviceId: string;
  shortLabel: string;
  tx: number;
  ty: number;
}

export const PC_NODES: PcNode[] = [
  { deviceId: 'PC-VENTAS-01', shortLabel: 'VEN-01', tx: 2, ty: 10 },
  { deviceId: 'PC-VENTAS-02', shortLabel: 'VEN-02', tx: 6, ty: 10 },
  { deviceId: 'PC-VENTAS-03', shortLabel: 'VEN-03', tx: 2, ty: 22 },
  { deviceId: 'PC-VENTAS-04', shortLabel: 'VEN-04', tx: 6, ty: 22 },
  { deviceId: 'PC-TI-01', shortLabel: 'TI-01', tx: 18, ty: 10 },
];

export const RACK_NODE = { id: 'RACK-B1', shortLabel: 'RACK', tx: 24, ty: 21 };
export const IDF_RACK_NODE = { shortLabel: 'IDF-RACK', tx: 14, ty: 4 };
export const IDF_RACKS = [IDF_RACK_NODE];

export const WAREHOUSE_NODE = { tx: 4, ty: 4, label: 'ALMACÉN' };
export const WORKBENCH_NODE = { tx: 10, ty: 4, label: 'TALLER' };

export type InteractTarget =
  | { kind: 'pc'; deviceId: string; label: string }
  | { kind: 'rack'; rackId: string; label: string }
  | { kind: 'faceplate'; faceplateId: string; label: string }
  | { kind: 'breaker'; boxId: string; label: string }
  | { kind: 'desk'; deskId: string; label: string }
  | { kind: 'warehouse'; label: string }
  | { kind: 'workbench'; label: string }
  | { kind: 'elevator'; label: string }
  | { kind: 'loseta_place'; tx: number; ty: number; department: string; label: string };

export interface WorldInteractionState {
  activeFloor: FloorId;
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  breakerBoxes: Record<string, BreakerBox>;
  upsUnits: Record<string, UpsUnit>;
  desks: Record<string, WorkstationDesk>;
  assetTraces: Record<string, AssetTrace>;
  playerInventories: Record<string, PlayerInventory>;
  currentPlayerId: string;
  placementMode: boolean;
  showConduitLayer: boolean;
  electricianMode: boolean;
  pendingCable?: PendingCable | null;
}

export function resolveSpawnPos(inv?: PlayerInventory): { x: number; y: number } {
  if (!inv) return { x: 24.5, y: 13.5 };
  const sx = Math.max(1.5, Math.min(COLS - 1.5, (inv.x / 100) * COLS));
  const sy = Math.max(1.5, Math.min(ROWS - 1.5, (inv.y / 100) * ROWS));
  const col = Math.floor(sx);
  const row = Math.floor(sy);
  const tile = FLOOR_GRIDS.B1[row]?.[col] ?? 1;
  const blocked =
    tile === 1 ||
    tile === 2 ||
    (col === RACK_NODE.tx && row === RACK_NODE.ty) ||
    PC_NODES.some((pc) => col === pc.tx && row === pc.ty);
  return blocked ? { x: 24.5, y: 13.5 } : { x: sx, y: sy };
}

export function getPcNodesForFloor(
  devices: Record<string, DeviceState>,
  desks: Record<string, WorkstationDesk>,
  floor: FloorId
): PcNode[] {
  const fallbackMap = new Map(PC_NODES.map((p) => [p.deviceId, p]));
  const deskList = Object.values(desks || {});
  const deskManagedIds = new Set(
    deskList.filter((dk) => dk.deviceId).map((dk) => dk.deviceId as string)
  );
  const list: PcNode[] = [];

  for (const d of Object.values(devices || {})) {
    if (d.type !== 'pc') continue;
    if (d.mountingState === 'IN_HANDS' || d.mountingState === 'ON_WORKBENCH') continue;
    if (deskManagedIds.has(d.deviceId)) {
      const dk = deskList.find((x) => x.deviceId === d.deviceId);
      if (dk && (!dk.hasMonitor || !dk.hasPeripherals)) continue;
    }
    if (d.floor && d.floor !== floor) continue;
    const fb = fallbackMap.get(d.deviceId);
    const tx = typeof d.tx === 'number' && d.tx >= 0 ? d.tx : fb?.tx ?? -1;
    const ty = typeof d.ty === 'number' && d.ty >= 0 ? d.ty : fb?.ty ?? -1;
    if (tx >= 0 && ty >= 0) {
      const shortLabel = d.deviceId.replace('PC-VENTAS-', 'VEN-').replace(/^PC-/, '');
      list.push({ deviceId: d.deviceId, shortLabel, tx, ty });
    }
  }
  return list;
}

export function getIncompleteDesksForFloor(
  desks: Record<string, WorkstationDesk>,
  floor: FloorId
): WorkstationDesk[] {
  return Object.values(desks || {}).filter(
    (dk) => dk.floor === floor && (!dk.deviceId || !dk.hasMonitor || !dk.hasPeripherals)
  );
}

export function isDepartmentFloor(floor: FloorId, tx: number, ty: number): string | null {
  if (floor === 'B1') return null;
  if (tx >= 1 && tx <= 15 && ty >= 9 && ty <= 23) {
    return floor === 'P1' ? 'Ventas' : floor === 'P2' ? 'Contabilidad' : 'Operaciones';
  }
  if (tx >= 17 && tx <= 31 && ty >= 9 && ty <= 23) {
    return floor === 'P1' ? 'RH' : floor === 'P2' ? 'TI' : 'Dirección';
  }
  return null;
}

export function isGridStationSlot(floor: FloorId, tx: number, ty: number): boolean {
  const dept = isDepartmentFloor(floor, tx, ty);
  if (!dept || ty === 16) return false;
  const lx = tx >= 16 ? tx - 16 : tx;
  const ly = ty - 8;
  return lx % 2 === 0 && ly % 2 === 0;
}

export function getAimedTile(px: number, py: number, dir: Direction): { tx: number; ty: number } {
  const cx = Math.floor(px);
  const cy = Math.floor(py);
  if (dir === 'up') return { tx: cx, ty: cy - 1 };
  if (dir === 'down') return { tx: cx, ty: cy + 1 };
  if (dir === 'left') return { tx: cx - 1, ty: cy };
  return { tx: cx + 1, ty: cy };
}

export function isTileBlocked(nx: number, ny: number, state: WorldInteractionState): boolean {
  const col = Math.floor(nx);
  const row = Math.floor(ny);
  const grid = FLOOR_GRIDS[state.activeFloor];
  const tile = grid[row]?.[col] ?? 1;
  if (tile === 1 || tile === 2) return true;
  if (state.activeFloor === 'B1' && col === RACK_NODE.tx && row === RACK_NODE.ty) return true;
  if (state.activeFloor !== 'B1' && IDF_RACKS.some((ir) => col === ir.tx && row === ir.ty)) return true;
  if (state.activeFloor === 'B1' && col === WAREHOUSE_NODE.tx && row === WAREHOUSE_NODE.ty) return true;
  if (state.activeFloor === 'B1' && col === WORKBENCH_NODE.tx && row === WORKBENCH_NODE.ty) return true;
  for (const ups of Object.values(state.upsUnits || {})) {
    if (ups.floor === state.activeFloor && col === ups.tx && row === ups.ty) return true;
  }
  if (getIncompleteDesksForFloor(state.desks, state.activeFloor).some((dk) => col === dk.tx && row === dk.ty)) {
    return true;
  }
  return getPcNodesForFloor(state.devices, state.desks, state.activeFloor).some(
    (pc) => col === pc.tx && row === pc.ty
  );
}

export function findBestInteractable(
  px: number,
  py: number,
  dir: Direction,
  state: WorldInteractionState
): InteractTarget | null {
  const MAX_DIST = 1.95;
  const fdx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
  const fdy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;

  const pcList = getPcNodesForFloor(state.devices, state.desks, state.activeFloor);
  const incompleteDesks = getIncompleteDesksForFloor(state.desks, state.activeFloor);

  if (state.placementMode) {
    const aimed = getAimedTile(px, py, dir);
    const dept = isDepartmentFloor(state.activeFloor, aimed.tx, aimed.ty);
    const validTile =
      isGridStationSlot(state.activeFloor, aimed.tx, aimed.ty) &&
      !pcList.some((pc) => pc.tx === aimed.tx && pc.ty === aimed.ty) &&
      !incompleteDesks.some((dk) => dk.tx === aimed.tx && dk.ty === aimed.ty);
    if (dept && validTile) {
      return {
        kind: 'loseta_place',
        tx: aimed.tx,
        ty: aimed.ty,
        department: dept,
        label: `[E] Colocar Mesa en ${dept} (${aimed.tx},${aimed.ty})`,
      };
    }
  }

  let best: { target: InteractTarget; score: number } | null = null;
  const consider = (cx: number, cy: number, target: InteractTarget) => {
    const d = Math.hypot(px - cx, py - cy);
    if (d >= MAX_DIST) return;
    const vx = cx - px;
    const vy = cy - py;
    const len = Math.hypot(vx, vy) || 1;
    const dot = (vx / len) * fdx + (vy / len) * fdy;
    const score = d + (dot > 0.45 ? -0.45 : dot < -0.2 ? 0.45 : 0);
    if (!best || score < best.score) {
      best = { target, score };
    }
  };

  for (const pc of pcList) {
    consider(pc.tx + 0.5, pc.ty + 0.5, {
      kind: 'pc',
      deviceId: pc.deviceId,
      label: `[E] Entrar en ${pc.deviceId}`,
    });
  }

  if (state.activeFloor === 'B1') {
    consider(RACK_NODE.tx + 0.5, RACK_NODE.ty + 0.5, {
      kind: 'rack',
      rackId: 'RACK-B1',
      label: state.showConduitLayer
        ? '[E] Ver Servidores / MDF (RACK-B1)'
        : '[E] MDF Rack (Requiere Lentes [1]+[V])',
    });
    consider(WAREHOUSE_NODE.tx + 0.5, WAREHOUSE_NODE.ty + 0.5, {
      kind: 'warehouse',
      label: '[E] Almacén (Recoger pedidos)',
    });
    consider(WORKBENCH_NODE.tx + 0.5, WORKBENCH_NODE.ty + 0.5, {
      kind: 'workbench',
      label: '[E] Mesa de Ensamblaje (Taller)',
    });
  } else {
    const floorRackId = `RACK-${state.activeFloor}`;
    consider(IDF_RACK_NODE.tx + 0.5, IDF_RACK_NODE.ty + 0.5, {
      kind: 'rack',
      rackId: floorRackId,
      label: state.showConduitLayer
        ? `[E] Rack ${floorRackId} — Piso ${state.activeFloor}`
        : `[E] Rack ${floorRackId} (Requiere Lentes [1]+[V])`,
    });
  }

  for (const fp of Object.values(state.faceplates || {})) {
    if (fp.floor && fp.floor !== state.activeFloor) continue;
    const occ = Object.values(fp.ports || {}).filter((p) => Boolean(p.deviceId)).length;
    const isInstalled = fp.status === 'INSTALLED';
    const suffix = isInstalled ? `${occ}/6` : fp.status;
    const allowed = isInstalled ? (state.showConduitLayer || Boolean(state.pendingCable)) : state.placementMode;
    const reqHint = isInstalled ? 'Requiere Lentes [1]+[V]' : 'Requiere Casco Obra [2]+[V]';
    consider(fp.tx + 0.5, fp.ty + 0.5, {
      kind: 'faceplate',
      faceplateId: fp.faceplateId,
      label: allowed ? `[E] Faceplate ${fp.label} (${suffix})` : `[E] ${fp.label} (${reqHint})`,
    });
  }

  const myInv = state.playerInventories[state.currentPlayerId];
  const carryId = myInv?.handsDeviceId || null;
  const carryTrace = carryId ? state.assetTraces?.[carryId] : null;
  const hasBagPeripherals = Boolean(
    myInv?.bagSerials?.some((s) => state.assetTraces?.[s]?.slot === 'peripherals')
  );

  for (const dk of incompleteDesks) {
    const missing: string[] = [];
    if (!dk.deviceId) missing.push('PC');
    if (!dk.hasMonitor) missing.push('Monitor');
    if (!dk.hasPeripherals) missing.push('Periféricos');

    let label = `[E] Estación (Falta: ${missing.join(', ')})`;
    if (carryId && carryTrace?.slot === 'monitor' && !dk.hasMonitor) {
      label = '[E] Colocar Monitor en mesa';
    } else if (carryId && carryTrace?.slot !== 'monitor' && !dk.deviceId && state.devices[carryId]?.type === 'pc') {
      label = `[E] Colocar ${carryId} en mesa`;
    } else if (hasBagPeripherals && !dk.hasPeripherals) {
      label = '[E] Colocar Teclado + Mouse';
    }

    consider(dk.tx + 0.5, dk.ty + 0.5, {
      kind: 'desk',
      deskId: dk.deskId,
      label,
    });
  }

  for (const box of Object.values(state.breakerBoxes || {})) {
    if (box.floor !== state.activeFloor) continue;
    consider(box.tx + 0.5, box.ty + 0.5, {
      kind: 'breaker',
      boxId: box.boxId,
      label: state.electricianMode
        ? `[E] Caja de Luz ${box.label}`
        : `[E] ${box.label} (Requiere Kit Electricista [V])`,
    });
  }

  const elevY = state.activeFloor === 'B1' ? 8.5 : 16.5;
  consider(0.5, elevY, {
    kind: 'elevator',
    label: `[E] Elevador (${state.activeFloor})`,
  });

  return best ? (best as { target: InteractTarget }).target : null;
}

export interface InteractionHandlers {
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onOpenTerminal: (deviceId: string) => void;
  onOpenRack?: (floor: FloorId, rackId: string) => void;
  onOpenFaceplate?: (faceplateId: string) => void;
  onOpenBreakerBox: (boxId: string) => void;
  onOpenWarehouse: () => void;
  onOpenWorkbench: () => void;
  onOpenElevator: () => void;
  onShowHint: (message: string) => void;
}

export function executeInteraction(
  hit: InteractTarget,
  state: WorldInteractionState,
  handlers: InteractionHandlers
): void {
  if (hit.kind === 'pc') {
    handlers.onOpenTerminal(hit.deviceId);
    return;
  }
  if (hit.kind === 'rack') {
    if (!state.showConduitLayer) {
      handlers.onShowHint('Equipa [1] Lentes de Diagnóstico ([V]) para abrir el Rack / Patch Panel.');
      return;
    }
    handlers.onOpenRack?.(state.activeFloor, hit.rackId);
    return;
  }
  if (hit.kind === 'faceplate') {
    const fp = state.faceplates?.[hit.faceplateId];
    const isInstalled = fp?.status === 'INSTALLED';
    if (isInstalled && !state.showConduitLayer && !state.pendingCable) {
      handlers.onShowHint('Equipa [1] Lentes de Diagnóstico ([V]) para conectar cables Ethernet.');
      return;
    }
    if (!isInstalled && !state.placementMode) {
      handlers.onShowHint('Equipa [2] Casco de Obra ([V]) para abrir muros e instalar Faceplates.');
      return;
    }
    handlers.onOpenFaceplate?.(hit.faceplateId);
    return;
  }
  if (hit.kind === 'breaker') {
    if (!state.electricianMode) {
      handlers.onShowHint('Equipa el Kit de Electricista ([C] → [V]) para abrir la caja de luz.');
      return;
    }
    handlers.onOpenBreakerBox(hit.boxId);
    return;
  }
  if (hit.kind === 'desk') {
    const dk = state.desks?.[hit.deskId];
    const invNow = state.playerInventories[state.currentPlayerId];
    const carryId = invNow?.handsDeviceId || null;
    const carryTrace = carryId ? state.assetTraces?.[carryId] : null;
    const hasPeriphs = Boolean(
      invNow?.bagSerials?.some((s) => state.assetTraces?.[s]?.slot === 'peripherals')
    );

    if (dk && carryId && carryTrace?.slot === 'monitor' && !dk.hasMonitor) {
      handlers.onAction('PLACE_MONITOR_ON_DESK', { deskId: hit.deskId });
    } else if (dk && carryId && carryTrace?.slot !== 'monitor' && !dk.deviceId && state.devices[carryId]?.type === 'pc') {
      handlers.onAction('PLACE_PC_ON_DESK', { deskId: hit.deskId });
    } else if (dk && hasPeriphs && !dk.hasPeripherals) {
      handlers.onAction('PLACE_PERIPHERALS_ON_DESK', { deskId: hit.deskId });
    } else {
      const missing: string[] = [];
      if (!dk?.deviceId) missing.push('PC armada (Manos)');
      if (!dk?.hasMonitor) missing.push('Monitor (Manos)');
      if (!dk?.hasPeripherals) missing.push('Teclado+Mouse (Mochila)');
      handlers.onShowHint(`Estación incompleta · Falta: ${missing.join(' · ')}`);
    }
    return;
  }
  if (hit.kind === 'warehouse') {
    handlers.onOpenWarehouse();
    return;
  }
  if (hit.kind === 'workbench') {
    handlers.onOpenWorkbench();
    return;
  }
  if (hit.kind === 'elevator') {
    handlers.onOpenElevator();
    return;
  }
  handlers.onAction('CREATE_DESK', {
    tx: hit.tx,
    ty: hit.ty,
    department: hit.department,
    floor: state.activeFloor,
  });
}
