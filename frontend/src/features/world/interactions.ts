import {
  AssetTrace,
  BreakerBox,
  CartUnit,
  DeviceState,
  Faceplate,
  PendingCable,
  PlayerInventory,
  StoreOrder,
  UpsUnit,
  WorkbenchSlot,
  WorkstationDesk,
  WorldState,
} from '../../types/simulation';
import floorPlanData from '../../data/floor_plan_39x34.json';
import { hasPlayerAsset, isFaceplateTrace, isPatchCableTrace } from '../inventory/inventorySelectors';

export type Direction = 'down' | 'left' | 'right' | 'up';
export type FloorId = 'B1' | 'P1' | 'P2' | 'P3';

export const TILE_SIZE = 48;
export const COLS = floorPlanData.gridWidth;
export const ROWS = floorPlanData.gridHeight;
export const SPRITE_W = 64;
export const SPRITE_H = 96;

export interface CadFloorPlan {
  '0': string[][];
  '1': string[][];
  '2': string[][];
  '3': string[][];
}

export const FLOOR_CAD_LAYERS = floorPlanData.floors as Record<FloorId, CadFloorPlan>;

export const FLOORS: { id: FloorId; label: string; leftRoom: string; rightRoom: string }[] = [
  { id: 'B1', label: 'B1 · Sótano', leftRoom: 'ALMACÉN / TALLER / ISP', rightRoom: 'DESCARGA / SUBESTACIÓN' },
  { id: 'P1', label: 'P1 · Ventas / RH', leftRoom: 'VENTAS / SOPORTE', rightRoom: 'RH / CAPACITACIÓN' },
  { id: 'P2', label: 'P2 · Contab. / TI', leftRoom: 'CONTABILIDAD / AUDITORÍA', rightRoom: 'OFICINA DE TI / NOC' },
  { id: 'P3', label: 'P3 · Oper. / Dir.', leftRoom: 'OPERACIONES / LOGÍSTICA', rightRoom: 'DIRECCIÓN / LEGAL' },
];

export const getFloorRows = (_floor: FloorId): number => ROWS;

export const buildFloorGrid = (floor: FloorId): number[][] => {
  const layer0 = FLOOR_CAD_LAYERS[floor]['0'];
  return layer0.map((row) =>
    row.map((cell) => {
      if (cell === 'M' || cell === 'C' || cell === 'E' || cell === 'U' || cell === 'V') return 1;
      if (cell === 'D') return 4;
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
  { deviceId: 'PC-VENTAS-01', shortLabel: 'VEN-01', tx: 5, ty: 13 },
  { deviceId: 'PC-VENTAS-02', shortLabel: 'VEN-02', tx: 7, ty: 13 },
  { deviceId: 'PC-VENTAS-03', shortLabel: 'VEN-03', tx: 9, ty: 13 },
  { deviceId: 'PC-VENTAS-04', shortLabel: 'VEN-04', tx: 11, ty: 13 },
  { deviceId: 'PC-TI-01', shortLabel: 'TI-01', tx: 21, ty: 13 },
];

export const RACK_NODE = { id: 'RACK-B1', shortLabel: 'RACK', tx: 17, ty: 4 };
export const IDF_RACK_NODE = { shortLabel: 'IDF-RACK', tx: 17, ty: 4 };
export const IDF_RACKS = [IDF_RACK_NODE];

export interface WarehouseShelfNode {
  code: string;
  warehouse: 'A1' | 'A2';
  tx: number;
  ty: number;
}

export const WAREHOUSE_SHELVES: WarehouseShelfNode[] = (() => {
  const list: WarehouseShelfNode[] = [];
  let idx = 1;
  for (const r of [17, 15, 13]) {
    for (const c of [25, 27, 29, 31, 33]) {
      list.push({ code: `A2_G${idx++}`, warehouse: 'A2', tx: c, ty: r });
    }
  }
  idx = 1;
  for (const r of [17, 15, 13]) {
    for (const c of [13, 11, 9, 7, 5]) {
      list.push({ code: `A1_G${idx++}`, warehouse: 'A1', tx: c, ty: r });
    }
  }
  return list;
})();

export const WAREHOUSE_NODE = { tx: 9, ty: 15, label: 'ALMACÉN' };
export const WORKBENCH_NODE = { tx: 17, ty: 15, label: 'TALLER' };

export type InteractTarget =
  | { kind: 'pc'; deviceId: string; label: string }
  | { kind: 'rack'; rackId: string; label: string }
  | { kind: 'faceplate'; faceplateId: string; label: string }
  | { kind: 'breaker'; boxId: string; label: string }
  | { kind: 'desk'; deskId: string; label: string }
  | { kind: 'warehouse'; shelfCode?: string; label: string }
  | { kind: 'dock_slot'; orderId: string; dockSlot: number; label: string }
  | { kind: 'workbench'; label: string }
  | { kind: 'workbench_place'; tx: number; ty: number; warehouse: string; label: string }
  | { kind: 'cart'; cartId: string; label: string }
  | { kind: 'elevator'; label: string }
  | { kind: 'loseta_place'; tx: number; ty: number; department: string; label: string };

export interface WorldInteractionState {
  activeFloor: FloorId;
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  breakerBoxes: Record<string, BreakerBox>;
  upsUnits: Record<string, UpsUnit>;
  desks: Record<string, WorkstationDesk>;
  workbenches?: Record<string, WorkbenchSlot>;
  carts?: Record<string, CartUnit>;
  storeOrders?: StoreOrder[];
  assetTraces: Record<string, AssetTrace>;
  warehouseWorker?: WorldState['warehouseWorker'];
  ewasteBin?: WorldState['ewasteBin'];
  ewasteWorker?: WorldState['ewasteWorker'];
  ewasteCollector?: WorldState['ewasteCollector'];
  playerInventories: Record<string, PlayerInventory>;
  currentPlayerId: string;
  placementMode: boolean;
  showConduitLayer: boolean;
  electricianMode: boolean;
  workshopMode?: boolean;
  pendingCable?: PendingCable | null;
}

export function resolveSpawnPos(inv?: PlayerInventory): { x: number; y: number } {
  if (!inv) return { x: 19.5, y: 10.0 };
  const floor = (inv.floor as FloorId) || 'B1';
  const grid = FLOOR_GRIDS[floor] || FLOOR_GRIDS.B1;
  const sx = Math.max(1.5, Math.min(COLS - 1.5, (inv.x / 100) * COLS));
  const sy = Math.max(1.5, Math.min(ROWS - 1.5, (inv.y / 100) * ROWS));
  const col = Math.floor(sx);
  const row = Math.floor(sy);
  const tile = grid[row]?.[col] ?? 1;
  const blocked =
    tile === 1 ||
    (floor === 'B1' && col === RACK_NODE.tx && row === RACK_NODE.ty) ||
    PC_NODES.some((pc) => col === pc.tx && row === pc.ty);
  return blocked ? { x: 19.5, y: 10.0 } : { x: sx, y: sy };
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
  const cell = FLOOR_CAD_LAYERS[floor]?.['3']?.[ty]?.[tx];
  if (cell !== 'F') return null;
  if (floor === 'B1') return 'Sótano';
  const isLeft = tx < 19;
  const isTop = ty < 20;
  if (floor === 'P1') return isLeft ? (isTop ? 'Ventas' : 'Soporte') : (isTop ? 'RH' : 'Capacitación');
  if (floor === 'P2') return isLeft ? (isTop ? 'Contabilidad' : 'Auditoría') : (isTop ? 'TI' : 'NOC');
  return isLeft ? (isTop ? 'Operaciones' : 'Logística') : (isTop ? 'Dirección' : 'Legal');
}

export function isGridStationSlot(floor: FloorId, tx: number, ty: number): boolean {
  return FLOOR_CAD_LAYERS[floor]?.['3']?.[ty]?.[tx] === 'F';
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
  if (tile === 1) return true;
  if (state.activeFloor === 'B1' && col === RACK_NODE.tx && row === RACK_NODE.ty) return true;
  if (state.activeFloor !== 'B1' && IDF_RACKS.some((ir) => col === ir.tx && row === ir.ty)) return true;
  if (state.activeFloor === 'B1' && col === WAREHOUSE_NODE.tx && row === WAREHOUSE_NODE.ty) return true;
  if (state.activeFloor === 'B1' && WAREHOUSE_SHELVES.some((s) => col === s.tx && row === s.ty)) return true;
  const benches = Object.values(state.workbenches || {}).filter((b) => b.floor === state.activeFloor);
  if (benches.length > 0) {
    if (benches.some((b) => b.tx === col && b.ty === row)) return true;
  } else if (state.activeFloor === 'B1' && col === WORKBENCH_NODE.tx && row === WORKBENCH_NODE.ty) {
    return true;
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

  if (state.placementMode) {
    const aimed = getAimedTile(px, py, dir);
    const dept = isDepartmentFloor(state.activeFloor, aimed.tx, aimed.ty);
    const validTile =
      isGridStationSlot(state.activeFloor, aimed.tx, aimed.ty) &&
      !pcList.some((pc) => pc.tx === aimed.tx && pc.ty === aimed.ty) &&
      !incompleteDesks.some((dk) => dk.tx === aimed.tx && dk.ty === aimed.ty);
    if (dept && validTile) {
      consider(aimed.tx + 0.5, aimed.ty + 0.5, {
        kind: 'loseta_place',
        tx: aimed.tx,
        ty: aimed.ty,
        department: dept,
        label: `[E] Colocar Mesa en ${dept} (${aimed.tx},${aimed.ty})`,
      });
    }
  }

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
    for (const shelf of WAREHOUSE_SHELVES) {
      consider(shelf.tx + 0.5, shelf.ty + 0.5, {
        kind: 'warehouse',
        shelfCode: shelf.code,
        label: `[E] Gabeta ${shelf.code} (4 repisas · 12 cajas)`,
      });
    }
    const dockCols = [24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37];
    for (const order of state.storeOrders || []) {
      if (order.status !== 'ENTREGADO_ANDEN') continue;
      const slotIdx = order.dockSlot ?? 13;
      const dtx = dockCols[slotIdx] ?? 37;
      const dty = 23;
      consider(dtx + 0.5, dty + 0.5, {
        kind: 'dock_slot',
        orderId: order.orderId,
        dockSlot: slotIdx,
        label: `[E] Recoger ${order.orderId} (Andén Slot ${slotIdx + 1})`,
      });
    }
    const benches = Object.values(state.workbenches || {}).filter((b) => b.floor === 'B1');
    const benchList = benches.length > 0 ? benches : [{ benchId: 'BENCH-INIT', floor: 'B1', warehouse: 'A1', tx: WORKBENCH_NODE.tx, ty: WORKBENCH_NODE.ty }];
    for (const bench of benchList) {
      consider(bench.tx + 0.5, bench.ty + 0.5, {
        kind: 'workbench',
        label: '[E] Mesa de Ensamblaje (Taller)',
      });
    }
    if (state.placementMode) {
      const layer3 = FLOOR_CAD_LAYERS.B1?.['3'] || [];
      for (let r = 1; r < layer3.length - 1; r++) {
        for (let c = 1; c < (layer3[r]?.length || 0) - 1; c++) {
          if (layer3[r][c] !== 'L') continue;
          if (benchList.some((b) => b.tx === c && b.ty === r)) continue;
          const wh = c < 19 ? 'A1' : 'A2';
          consider(c + 0.5, r + 0.5, {
            kind: 'workbench_place',
            tx: c,
            ty: r,
            warehouse: wh,
            label: `[E] Colocar Mesa de Ensamblaje (${wh})`,
          });
        }
      }
    }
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
    const ports = Object.values(fp.ports || {});
    const occ = ports.filter((p) => Boolean(p.deviceId)).length;
    const hasCables = ports.some((p) => Boolean(p.deviceId) || Boolean(p.cableAttached));
    const isInstalled = fp.status === 'INSTALLED';
    let label = '';
    if (isInstalled) {
      const fpStd = (fp.wiringStandard || 'T568B').toUpperCase();
      label = state.placementMode
        ? hasCables
          ? `[E] Desmontar (1/2) · Desconectar cables ${fp.label} (${occ}/6)`
          : `[E] Desmontar (2/2) · Retirar Faceplate ${fp.label} · ${fpStd}`
        : state.showConduitLayer || state.pendingCable
          ? `[E] Faceplate ${fp.label} · ${fpStd} (${occ}/6)`
          : `[E] ${fp.label} (Requiere Lentes [1]+[V])`;
    } else if (!state.placementMode) {
      label = `[E] ${fp.label} (Requiere Casco Obra [2]+[V])`;
    } else if (fp.status === 'EMPTY_WALL') {
      label = `[E] Paso 1/3 · Abrir muro ${fp.label}`;
    } else if (fp.status === 'CUT_OPEN') {
      if (state.pendingCable?.fromKind === 'wall_trunk') {
        label = state.pendingCable.faceplateId === fp.faceplateId
          ? `[E] Paso 2/3 · Soltar mazo UTP (${fp.label})`
          : `[E] Paso 2/3 · Sacar mazo UTP en ${fp.label}`;
      } else {
        label = `[E] Paso 2/3 · Meter mazo UTP en ${fp.label}`;
      }
    } else {
      label = `[E] Paso 3/3 · Ponchar Faceplate ${fp.label}  |  [F] Retirar cable UTP`;
    }
    consider(fp.tx + 0.5, fp.ty + 0.5, {
      kind: 'faceplate',
      faceplateId: fp.faceplateId,
      label,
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

    const label = state.placementMode && !dk.deviceId && !dk.hasMonitor && !dk.hasPeripherals
      ? '[E] Desmontar Mesa vacía'
      : dk.deviceId
        ? `[E] Abrir Estación ${dk.deviceId} (Falta: ${missing.join(', ')})`
        : `[E] Abrir Mesa de Trabajo (Falta: ${missing.join(', ')})`;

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

  for (const cart of Object.values(state.carts || {})) {
    if (cart.floor !== state.activeFloor || cart.pushedByPlayerId) continue;
    consider(cart.tx + 0.5, cart.ty + 0.5, {
      kind: 'cart',
      cartId: cart.cartId,
      label: `[E] Abrir Diablito ${cart.label} · [R] Tomar`,
    });
  }

  const elevY = 10.0;
  consider(0.5, elevY, {
    kind: 'elevator',
    label: `[E] Elevador (${state.activeFloor})`,
  });

  return best ? (best as { target: InteractTarget }).target : null;
}

export interface InteractionHandlers {
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onOpenTerminal: (deviceId: string) => void;
  onOpenWorkstation?: (deskId: string) => void;
  onOpenRack?: (floor: FloorId, rackId: string) => void;
  onOpenFaceplate?: (faceplateId: string) => void;
  onPlayStepAnim?: (faceplateId: string, type: 'cortar' | 'jalar' | 'instalar', extraPayload?: Record<string, unknown>) => void;
  onStartCable?: (cable: PendingCable) => void;
  onClearCable?: () => void;
  onOpenBreakerBox: (boxId: string) => void;
  onOpenWarehouse: (shelfCode?: string) => void;
  onOpenWorkbench: () => void;
  onOpenCart?: (cartId: string) => void;
  onOpenElevator: () => void;
  onShowHint: (message: string) => void;
}

export function executeInteraction(
  hit: InteractTarget,
  state: WorldInteractionState,
  handlers: InteractionHandlers
): void {
  if (hit.kind === 'cart') {
    handlers.onOpenCart?.(hit.cartId);
    return;
  }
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
    if (isInstalled) {
      if (!state.showConduitLayer && !state.pendingCable && !state.placementMode) {
        handlers.onShowHint('Equipa [1] Lentes de Diagnóstico ([V]) para cables o [2] Casco de Obra para desmontar.');
        return;
      }
      handlers.onOpenFaceplate?.(hit.faceplateId);
      return;
    }
    if (!state.placementMode) {
      handlers.onShowHint('Equipa [2] Casco de Obra ([V]) para abrir muros e instalar Faceplates.');
      return;
    }
    if (!fp) return;
    const invNow = state.playerInventories[state.currentPlayerId];
    const hasFaceplate = hasPlayerAsset(invNow, state.assetTraces, isFaceplateTrace);
    const hasCat6 = hasPlayerAsset(invNow, state.assetTraces, isPatchCableTrace);

    if (fp.status === 'EMPTY_WALL') {
      handlers.onPlayStepAnim?.(fp.faceplateId, 'cortar');
      return;
    }
    if (fp.status === 'CUT_OPEN') {
      if (state.pendingCable?.fromKind === 'wall_trunk') {
        if (state.pendingCable.faceplateId === fp.faceplateId) {
          handlers.onClearCable?.();
          return;
        }
        const srcFp = state.pendingCable.faceplateId ? state.faceplates?.[state.pendingCable.faceplateId] : null;
        if (!srcFp || srcFp.role === fp.role) {
          handlers.onShowHint('Saca el cable en una pared de salida del IDF/MDF (o viceversa).');
          return;
        }
        if (!hasCat6) {
          handlers.onShowHint('Falta en inventario: Cable UTP Cat6 (Mochila o Manos).');
          return;
        }
        handlers.onAction('CONNECT_WALL_TRUNK', {
          fromFaceplateId: srcFp.faceplateId,
          toFaceplateId: fp.faceplateId,
        });
        handlers.onClearCable?.();
        handlers.onPlayStepAnim?.(fp.faceplateId, 'jalar', { skipAdvance: true });
        return;
      }
      if (!hasCat6) {
        handlers.onShowHint('Falta en inventario: Cable UTP Cat6 (Mochila o Manos) para tender el enlace.');
        return;
      }
      const hasOpenCounterpart = Object.values(state.faceplates || {}).some(
        (other) =>
          other.faceplateId !== fp.faceplateId &&
          other.role !== fp.role &&
          (!other.floor || !fp.floor || other.floor === fp.floor) &&
          other.status === 'CUT_OPEN'
      );
      if (!hasOpenCounterpart) {
        handlers.onShowHint('Abre primero el muro de salida/entrada (IDF/MDF ↔ Departamento) antes de tender el cable.');
        return;
      }
      handlers.onStartCable?.({
        fromKind: 'wall_trunk',
        faceplateId: fp.faceplateId,
        label: `Mazo UTP (${fp.label})`,
      });
      return;
    }
    // CABLE_PULLED or PUNCH_DOWN -> open punch-down modal (requires Faceplate in inventory)
    if (!hasFaceplate) {
      handlers.onShowHint('Falta en inventario: Faceplate RJ45 (Mochila o Manos).');
      return;
    }
    handlers.onOpenFaceplate?.(fp.faceplateId);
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
    if (state.placementMode && dk && !dk.deviceId && !dk.hasMonitor && !dk.hasPeripherals) {
      handlers.onAction('REMOVE_DESK', { deskId: dk.deskId });
      return;
    }
    if (dk && handlers.onOpenWorkstation) {
      handlers.onOpenWorkstation(hit.deskId);
      return;
    }
    if (dk && dk.deviceId) {
      handlers.onOpenTerminal(dk.deviceId);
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
    const invNow = state.playerInventories[state.currentPlayerId];
    const hasCarriedDockItems =
      (invNow?.handsDeviceId && state.assetTraces?.[invNow.handsDeviceId]?.status === 'EN_MANO') ||
      Boolean(invNow?.bagSerials?.some((s) => state.assetTraces?.[s]?.status === 'EN_MANO'));
    if (hasCarriedDockItems) {
      handlers.onAction('STORE_TO_WAREHOUSE', hit.shelfCode ? { shelfCode: hit.shelfCode } : {});
      return;
    }
    handlers.onOpenWarehouse(hit.shelfCode);
    return;
  }
  if (hit.kind === 'dock_slot') {
    handlers.onAction('PICKUP_DOCK_ORDER', { orderId: hit.orderId });
    return;
  }
  if (hit.kind === 'workbench') {
    handlers.onOpenWorkbench();
    return;
  }
  if (hit.kind === 'workbench_place') {
    handlers.onAction('CREATE_WORKBENCH', { tx: hit.tx, ty: hit.ty, warehouse: hit.warehouse });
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

export function executeSecondaryInteraction(
  hit: InteractTarget,
  state: WorldInteractionState,
  handlers: Pick<InteractionHandlers, 'onAction' | 'onShowHint'>
): void {
  if (hit.kind !== 'faceplate') return;
  const fp = state.faceplates?.[hit.faceplateId];
  if (!fp) return;
  if (!state.placementMode) {
    handlers.onShowHint('Equipa [2] Kit de Construcción ([V]) para retirar el cable UTP.');
    return;
  }
  if (fp.status !== 'CABLE_PULLED' && fp.status !== 'PUNCH_DOWN') {
    return;
  }
  const allFps = Object.values(state.faceplates || {});
  const peerInstalled = allFps.find((other) => {
    if (other.faceplateId === fp.faceplateId || other.status !== 'INSTALLED') return false;
    const fpPointsToOther = Object.values(fp.ports || {}).some((pt) => pt.trunkFaceplateId === other.faceplateId);
    const otherPointsToFp = Object.values(other.ports || {}).some((pt) => pt.trunkFaceplateId === fp.faceplateId);
    return fpPointsToOther || otherPointsToFp;
  });
  if (peerInstalled) {
    handlers.onShowHint(`Desmonta primero la placa Faceplate de ${peerInstalled.label} antes de retirar el cable UTP.`);
    return;
  }
  handlers.onAction('UNPULL_WALL_TRUNK', { faceplateId: fp.faceplateId });
}
