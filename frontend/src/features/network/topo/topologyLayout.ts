import {
  BreakerBox,
  DeviceState,
  Faceplate,
  PduUnit,
  UpsUnit,
} from '../../../types/simulation';
import { LinkLayer, TopoEdge } from '../topologyGraph';

export type FloorFilter = 'ALL' | 'B1' | 'P1' | 'P2' | 'P3';

export const FLOOR_ORDER: Array<'B1' | 'P1' | 'P2' | 'P3'> = ['B1', 'P1', 'P2', 'P3'];

export interface CanvasNode {
  id: string;
  label: string;
  sublabel: string;
  floor: string;
  kind: 'device' | 'ups' | 'pdu' | 'breaker' | 'fp_group';
  x: number;
  y: number;
  powered: boolean;
  hasPower: boolean;
  device?: DeviceState;
  ups?: UpsUnit;
  pdu?: PduUnit;
  breaker?: BreakerBox;
  childDeviceIds?: string[];
  expanded?: boolean;
}

export interface ProjectedEdge {
  edge: TopoEdge;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  curveOffset: number;
  isPingHop: boolean;
}

interface BuildLayoutParams {
  allDevices: DeviceState[];
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  upsUnits: Record<string, UpsUnit>;
  pduUnits?: Record<string, PduUnit>;
  breakerBoxes: Record<string, BreakerBox>;
  floorFilter: FloorFilter;
  showPower: boolean;
  expandedGroups: Record<string, boolean>;
  customPositions: Record<string, { x: number; y: number }>;
}

const INFRA_ORDER = (d: DeviceState) => {
  if (d.type === 'router') return 1;
  if (d.type === 'server') return 2;
  if (d.type === 'odf') return 3;
  if (d.type === 'switch') return 4;
  if (d.type === 'patch_panel') return 5;
  return 6;
};

/**
 * Computes positioned nodes grouped by floor and department faceplate, applying custom drag overrides.
 */
export function buildTopologyLayout({
  allDevices,
  devices,
  faceplates,
  upsUnits,
  pduUnits = {},
  breakerBoxes,
  floorFilter,
  showPower,
  expandedGroups,
  customPositions,
}: BuildLayoutParams) {
  const list: CanvasNode[] = [];
  const map = new Map<string, CanvasNode>();
  const childToGroup = new Map<string, string>();
  const visibleFloors = FLOOR_ORDER.filter((fl) => floorFilter === 'ALL' || floorFilter === fl);

  let cursorY = 36;

  for (const fl of visibleFloors) {
    const floorDevs = allDevices.filter((d) => d.floor === fl);
    const nonPcs = floorDevs
      .filter((d) => d.type !== 'pc')
      .sort((a, b) => INFRA_ORDER(a) - INFRA_ORDER(b) || a.deviceId.localeCompare(b.deviceId));
    const pcs = floorDevs.filter((d) => d.type === 'pc');

    let infraX = showPower ? 430 : 40;
    const infraY = cursorY + 28;

    if (showPower) {
      const floorBoxes = Object.values(breakerBoxes).filter((b) => b.floor === fl);
      const floorUps = Object.values(upsUnits).filter((u) => u.floor === fl);
      const floorPdus = Object.values(pduUnits).filter((p) => p.floor === fl);
      floorBoxes.forEach((b, i) => {
        const parentBox = b.parentBoxId ? breakerBoxes[b.parentBoxId] : null;
        const parentSlot =
          parentBox && b.parentBreakerId ? parentBox.breakers?.[b.parentBreakerId] : null;
        const parentUp = !parentBox || (parentBox.mainSwitchOn && (!parentSlot || parentSlot.status === 'ON'));
        const allOn =
          parentUp && b.mainSwitchOn && Object.values(b.breakers || {}).some((s) => s.status === 'ON');
        const totalWatts = Object.values(b.breakers || {}).reduce((sum, s) => sum + (s.loadWatts ?? 0), 0);
        const node: CanvasNode = {
          id: b.boxId,
          label: b.label,
          sublabel: `${b.boxId} · ${parentUp && b.mainSwitchOn ? `${totalWatts}W` : 'SIN AC'}`,
          floor: fl,
          kind: 'breaker',
          x: 24,
          y: infraY + i * 64,
          powered: allOn,
          hasPower: parentUp && b.mainSwitchOn,
          breaker: b,
        };
        list.push(node);
        map.set(node.id, node);
      });
      floorUps.forEach((u, i) => {
        const up = u.status !== 'OFF' && u.status !== 'FAULT';
        const node: CanvasNode = {
          id: u.upsId,
          label: u.upsId,
          sublabel: `${u.status} · ${u.batteryPct.toFixed(0)}% · ${u.loadWatts ?? 0}W`,
          floor: fl,
          kind: 'ups',
          x: 160,
          y: infraY + i * 64,
          powered: up,
          hasPower: up,
          ups: u,
        };
        list.push(node);
        map.set(node.id, node);
      });
      floorPdus.forEach((p, i) => {
        const up = p.powerOn && !p.tripped;
        const node: CanvasNode = {
          id: p.pduId,
          label: p.pduId,
          sublabel: `${p.tripped ? 'TRIPPED' : p.powerOn ? 'ON' : 'OFF'} · ${p.loadWatts ?? 0}W`,
          floor: fl,
          kind: 'pdu',
          x: 296,
          y: infraY + i * 64,
          powered: up,
          hasPower: up,
          pdu: p,
        };
        list.push(node);
        map.set(node.id, node);
      });
    }

    for (const dev of nonPcs) {
      const isPassive = dev.osMode === 'passive' || dev.type === 'patch_panel' || dev.type === 'odf';
      const hasPower = isPassive ? true : (dev.hasPower ?? true);
      const powered = isPassive ? true : hasPower && dev.powered;
      const ip = Object.values(dev.interfaces || {}).find((i) => i.ip)?.ip;
      const node: CanvasNode = {
        id: dev.deviceId,
        label: dev.deviceId,
        sublabel: ip || dev.type.toUpperCase(),
        floor: fl,
        kind: 'device',
        x: infraX,
        y: infraY,
        powered,
        hasPower,
        device: dev,
      };
      list.push(node);
      map.set(node.id, node);
      infraX += 175;
    }

    let rowBottom = infraY + 115;
    if (pcs.length > 0) {
      const fpGroups = new Map<string, { label: string; pcs: DeviceState[] }>();
      const assignedPcs = new Set<string>();

      for (const fp of Object.values(faceplates)) {
        if (fp.role !== 'department' || fp.floor !== fl) continue;
        const groupPcs: DeviceState[] = [];
        for (const pt of Object.values(fp.ports || {})) {
          if (pt.deviceId && devices[pt.deviceId]) {
            groupPcs.push(devices[pt.deviceId]);
            assignedPcs.add(pt.deviceId);
          }
        }
        if (groupPcs.length > 0) {
          fpGroups.set(fp.faceplateId, { label: fp.label, pcs: groupPcs });
        }
      }

      const ungrouped = pcs.filter((p) => !assignedPcs.has(p.deviceId));
      if (ungrouped.length > 0) {
        fpGroups.set(`UNGROUPED-${fl}`, { label: 'Sin Roseta', pcs: ungrouped });
      }

      let gx = showPower ? 430 : 40;
      let gy = infraY + 120;
      const autoExpand = pcs.length <= 4;

      for (const [fpId, grp] of fpGroups.entries()) {
        const isExpanded = expandedGroups[fpId] ?? autoExpand;
        if (!isExpanded) {
          const upCount = grp.pcs.filter((p) => p.interfaces?.eth0?.linkUp).length;
          const anyPower = grp.pcs.some((p) => p.hasPower ?? true);
          const gNode: CanvasNode = {
            id: `GRP:${fpId}`,
            label: `${grp.label} (${grp.pcs.length} PCs)`,
            sublabel: `${upCount}/${grp.pcs.length} LINK UP`,
            floor: fl,
            kind: 'fp_group',
            x: gx,
            y: gy,
            powered: upCount > 0,
            hasPower: anyPower,
            childDeviceIds: grp.pcs.map((p) => p.deviceId),
            expanded: false,
          };
          list.push(gNode);
          map.set(gNode.id, gNode);
          for (const p of grp.pcs) {
            childToGroup.set(p.deviceId, gNode.id);
          }
          gx += 160;
          if (gx > 1020) {
            gx = showPower ? 430 : 40;
            gy += 78;
          }
        } else {
          for (const pc of grp.pcs) {
            const hasPower = pc.hasPower ?? true;
            const powered = hasPower && pc.powered;
            const ip = pc.interfaces?.eth0?.ip;
            const node: CanvasNode = {
              id: pc.deviceId,
              label: pc.deviceId,
              sublabel: ip || 'Sin IP',
              floor: fl,
              kind: 'device',
              x: gx,
              y: gy,
              powered,
              hasPower,
              device: pc,
            };
            list.push(node);
            map.set(node.id, node);
            gx += 148;
            if (gx > 1020) {
              gx = showPower ? 430 : 40;
              gy += 74;
            }
          }
        }
      }
      rowBottom = gy + 90;
    }

    if (showPower) {
      const powerCount = Math.max(
        Object.values(breakerBoxes).filter((b) => b.floor === fl).length,
        Object.values(upsUnits).filter((u) => u.floor === fl).length,
        Object.values(pduUnits).filter((p) => p.floor === fl).length
      );
      rowBottom = Math.max(rowBottom, infraY + powerCount * 64 + 30);
    }

    cursorY = rowBottom + 36;
  }

  let maxW = 1160;
  let maxH = cursorY;
  for (const node of list) {
    const custom = customPositions[node.id];
    if (custom) {
      node.x = custom.x;
      node.y = custom.y;
    }
    maxW = Math.max(maxW, node.x + 200);
    maxH = Math.max(maxH, node.y + 100);
  }

  return {
    nodes: list,
    nodeMap: map,
    canvasWidth: maxW,
    canvasHeight: Math.max(520, maxH),
    childToGroupMap: childToGroup,
  };
}

/**
 * Projects raw topology edges onto visible canvas nodes, aggregating collapsed PC groups.
 */
export function projectVisibleEdges(
  rawEdges: TopoEdge[],
  showCopper: boolean,
  showFiber: boolean,
  showPower: boolean,
  childToGroupMap: Map<string, string>,
  nodeMap: Map<string, CanvasNode>,
  pingEdgeSet: Set<string>
): ProjectedEdge[] {
  const allowedLayers = new Set<LinkLayer>();
  if (showCopper) allowedLayers.add('copper');
  if (showFiber) allowedLayers.add('fiber');
  if (showPower) allowedLayers.add('power');

  const projected: ProjectedEdge[] = [];
  const seenAgg = new Set<string>();
  const pairCounts = new Map<string, number>();

  for (const edge of rawEdges) {
    if (!allowedLayers.has(edge.layer)) continue;
    const fromVisualId = childToGroupMap.get(edge.fromId) || edge.fromId;
    const toVisualId = childToGroupMap.get(edge.toId) || edge.toId;
    const nA = nodeMap.get(fromVisualId);
    const nB = nodeMap.get(toVisualId);
    if (!nA || !nB || fromVisualId === toVisualId) continue;

    const pairId = [fromVisualId, toVisualId].sort().join('|');
    const aggKey = `${edge.layer}:${pairId}`;
    if (fromVisualId.startsWith('GRP:') || toVisualId.startsWith('GRP:')) {
      if (seenAgg.has(aggKey)) continue;
      seenAgg.add(aggKey);
    }

    const idxInPair = pairCounts.get(pairId) || 0;
    pairCounts.set(pairId, idxInPair + 1);
    const curveOffset =
      idxInPair === 0 ? 0 : (idxInPair % 2 === 1 ? 1 : -1) * Math.ceil(idxInPair / 2) * 14;
    const isPingHop =
      pingEdgeSet.has(edge.id) || pingEdgeSet.has([edge.fromId, edge.toId].sort().join('|'));

    projected.push({
      edge,
      x1: nA.x + 64,
      y1: nA.y + 24,
      x2: nB.x + 64,
      y2: nB.y + 24,
      curveOffset,
      isPingHop,
    });
  }
  return projected;
}
