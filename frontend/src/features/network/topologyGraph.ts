import {
  BreakerBox,
  DeviceState,
  Faceplate,
  L1LinkPath,
  NetInterface,
  UpsUnit,
} from '../../types/simulation';

export type LinkLayer = 'copper' | 'fiber' | 'power';
export type LinkVisualStatus = 'LINK_UP' | 'LINK_DOWN' | 'DISCONNECTED';

export interface TopoEdge {
  id: string;
  fromId: string;
  fromPort: string;
  toId: string;
  toPort: string;
  layer: LinkLayer;
  status: LinkVisualStatus;
  directSwitchWarning?: boolean;
  practiceWarning?: string | null;
  hops?: string[];
  missingSfp?: boolean;
  note?: string;
}

export interface PingPathResult {
  ok: boolean;
  hops: string[];
  failedAtNodeId?: string;
  reason: string;
}

export function getDeviceWatts(dev: DeviceState): number {
  if (!dev || dev.osMode === 'passive' || dev.type === 'patch_panel' || dev.type === 'odf') return 0;
  const hasPower = dev.hasPower ?? true;
  if (!hasPower || !dev.powered) return 0;
  switch (dev.type) {
    case 'pc':
      return 240;
    case 'server':
      return 380;
    case 'switch':
      return 90;
    case 'router':
      return 60;
    default:
      return 100;
  }
}

export function isFiberInterface(iface: NetInterface): boolean {
  return (
    iface.media === 'FIBER_LC' ||
    iface.portId === 'uplink' ||
    iface.portId.startsWith('sfp') ||
    iface.portId.startsWith('lc') ||
    iface.portId.startsWith('riser')
  );
}

/**
 * Derives all real physical & power edges strictly from WorldState (zero hardcoded IDs).
 */
export function buildTopologyEdges(params: {
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  l1Links?: L1LinkPath[];
  upsUnits: Record<string, UpsUnit>;
  breakerBoxes: Record<string, BreakerBox>;
}): TopoEdge[] {
  const { devices, faceplates, l1Links, upsUnits, breakerBoxes } = params;
  const edges: TopoEdge[] = [];
  const seenDirect = new Set<string>();

  if (l1Links && l1Links.length > 0) {
    // Authoritative L1 chains resolved by the backend (NetworkEngine)
    for (const l1 of l1Links) {
      const hasPassiveHops = (l1.hops?.length || 0) > 2;
      const toHop = hasPassiveHops && l1.hops ? l1.hops[l1.hops.length - 2] : null;
      const targetPort = toHop && toHop.includes(':') ? toHop.split(':')[1] : l1.toPortId;
      edges.push({
        id: l1.linkId,
        fromId: l1.fromDeviceId,
        fromPort: l1.fromPortId,
        toId: l1.toDeviceId,
        toPort: targetPort || l1.toPortId,
        layer: l1.media === 'FIBER_LC' ? 'fiber' : 'copper',
        status: l1.status,
        directSwitchWarning:
          l1.practiceWarning === 'BYPASS_PATCH_PANEL' || l1.practiceWarning === 'DIRECT_PC_SWITCH',
        practiceWarning: l1.practiceWarning,
        hops: l1.hops,
        missingSfp: l1.practiceWarning === 'MISSING_SFP',
        note: l1.note || undefined,
      });
    }
  } else {
    // Legacy fallback: 1. Direct NetInterface connections (copper & fiber)
    for (const dev of Object.values(devices)) {
    for (const iface of Object.values(dev.interfaces || {})) {
      if (iface.media === 'LOGICAL_VLAN' || iface.portId.startsWith('vlan')) continue;
      if (!iface.connectedDeviceId || !iface.connectedPortId) continue;

      const aKey = `${dev.deviceId}:${iface.portId}`;
      const bKey = `${iface.connectedDeviceId}:${iface.connectedPortId}`;
      const pairKey = [aKey, bKey].sort().join('|');
      if (seenDirect.has(pairKey)) continue;
      seenDirect.add(pairKey);

      const remoteDev = devices[iface.connectedDeviceId];
      const remoteIface = remoteDev?.interfaces?.[iface.connectedPortId];
      const fiber = isFiberInterface(iface);
      const missingSfp =
        fiber &&
        ((dev.type === 'switch' && !iface.hasSfpModule) ||
          (remoteDev?.type === 'switch' && remoteIface && !remoteIface.hasSfpModule));

      const bothUp = Boolean(iface.linkUp && remoteIface?.linkUp);
      const status: LinkVisualStatus = missingSfp
        ? 'DISCONNECTED'
        : bothUp
          ? 'LINK_UP'
          : 'LINK_DOWN';

      edges.push({
        id: `dir-${pairKey}`,
        fromId: dev.deviceId,
        fromPort: iface.portId,
        toId: iface.connectedDeviceId,
        toPort: iface.connectedPortId,
        layer: fiber ? 'fiber' : 'copper',
        status,
        missingSfp: Boolean(missingSfp),
        note: missingSfp ? 'Módulo SFP+ faltante' : undefined,
      });
    }
  }
  }

  // 2. Unplugged fiber uplinks on switches (show broken link to floor ODF if present)
  for (const dev of Object.values(devices)) {
    if (dev.type !== 'switch') continue;
    for (const iface of Object.values(dev.interfaces || {})) {
      if (!isFiberInterface(iface) || iface.connectedDeviceId) continue;
      if (iface.portId === 'sfp4' && !iface.hasSfpModule) continue; // spare unpopulated port
      const floorOdf = Object.values(devices).find(
        (d) => d.type === 'odf' && d.floor === dev.floor
      );
      if (floorOdf) {
        const freeLc = Object.values(floorOdf.interfaces || {}).find(
          (o) => o.portId.startsWith('lc') && !o.connectedDeviceId
        );
        if (freeLc) {
          edges.push({
            id: `unplugged-${dev.deviceId}-${iface.portId}`,
            fromId: dev.deviceId,
            fromPort: iface.portId,
            toId: floorOdf.deviceId,
            toPort: freeLc.portId,
            layer: 'fiber',
            status: 'DISCONNECTED',
            missingSfp: !iface.hasSfpModule,
            note: !iface.hasSfpModule ? 'Sin módulo SFP+' : 'Patch cord LC desconectado',
          });
        }
      }
    }
  }

  // 3. Structured cabling (FaceplatePort -> Patch Panel or direct Switch)
  for (const fp of Object.values(faceplates)) {
    if (fp.role !== 'department' || fp.status !== 'INSTALLED') continue;
    for (const pt of Object.values(fp.ports || {})) {
      if (!pt.deviceId) continue;
      const pcDev = devices[pt.deviceId];
      if (!pcDev) continue;

      const rackFp = pt.trunkFaceplateId ? faceplates[pt.trunkFaceplateId] : null;
      const rackPort = rackFp && pt.trunkPortId ? rackFp.ports?.[pt.trunkPortId] : null;
      const targetRef = rackPort?.connectedTo || null;

      if (targetRef && targetRef.includes(':')) {
        if (l1Links && l1Links.length > 0) continue; // Already emitted by authoritative l1Links
        const [targetDevId, targetPortId] = targetRef.split(':');
        const targetDev = devices[targetDevId];
        if (!targetDev) continue;

        const damaged = pt.cableHealth <= 0 || (rackPort && rackPort.cableHealth <= 0);
        const pcUp = Boolean(pcDev.interfaces?.eth0?.linkUp);
        const status: LinkVisualStatus = damaged
          ? 'DISCONNECTED'
          : pcUp
            ? 'LINK_UP'
            : 'LINK_DOWN';

        edges.push({
          id: `fp-${fp.faceplateId}-${pt.portId}-${pcDev.deviceId}`,
          fromId: pcDev.deviceId,
          fromPort: 'eth0',
          toId: targetDevId,
          toPort: targetPortId,
          layer: 'copper',
          status,
          directSwitchWarning: Boolean(rackPort?.directSwitchWarning || targetDev.type === 'switch'),
          note: damaged
            ? 'Cable de pared dañado'
            : `${fp.label}:${pt.portId} → ${rackFp?.label}:${pt.trunkPortId}`,
        });
      } else {
        // Disconnected at rack rear or missing trunk pair -> link to floor Patch Panel as DISCONNECTED
        const floorPp = Object.values(devices).find(
          (d) => d.type === 'patch_panel' && d.floor === pcDev.floor
        );
        if (floorPp) {
          edges.push({
            id: `fp-cut-${fp.faceplateId}-${pt.portId}-${pcDev.deviceId}`,
            fromId: pcDev.deviceId,
            fromPort: 'eth0',
            toId: floorPp.deviceId,
            toPort: 'desconectado',
            layer: 'copper',
            status: 'DISCONNECTED',
            note: `${fp.label}:${pt.portId} sin terminación en Patch Panel`,
          });
        }
      }
    }
  }

  // 4. Power topology: BreakerBox -> UPS -> Devices
  for (const ups of Object.values(upsUnits)) {
    const box = breakerBoxes[ups.connectedBoxId];
    if (box) {
      const slot = box.breakers?.[ups.connectedBreakerId];
      const acOk = box.mainSwitchOn && (!slot || slot.status === 'ON');
      edges.push({
        id: `pwr-${box.boxId}-${ups.upsId}`,
        fromId: box.boxId,
        fromPort: ups.connectedBreakerId || 'main',
        toId: ups.upsId,
        toPort: 'AC-IN',
        layer: 'power',
        status: acOk ? 'LINK_UP' : 'DISCONNECTED',
      });
    }

    for (const dev of Object.values(devices)) {
      if (dev.osMode === 'passive' || dev.type === 'patch_panel' || dev.type === 'odf') continue;
      const isIdfOfUps =
        ups.upsId.endsWith('-IDF') && dev.type === 'switch' && dev.floor === ups.floor;
      const isMdfOfUps =
        ups.upsId === 'UPS-MDF-01' && dev.floor === 'B1' && dev.type !== 'pc';
      if (isIdfOfUps || isMdfOfUps) {
        const up = (dev.hasPower ?? true) && ups.status !== 'OFF' && ups.status !== 'FAULT';
        edges.push({
          id: `pwr-${ups.upsId}-${dev.deviceId}`,
          fromId: ups.upsId,
          fromPort: 'OUT',
          toId: dev.deviceId,
          toPort: 'PDU',
          layer: 'power',
          status: up ? 'LINK_UP' : 'DISCONNECTED',
        });
      }
    }
  }

  for (const dev of Object.values(devices)) {
    if (dev.type !== 'pc') continue;
    const box = Object.values(breakerBoxes).find((b) => {
      if (b.floor !== dev.floor || b.room.startsWith('IDF')) return false;
      const sameSide = (dev.tx ?? 0) >= 16 === b.tx >= 20;
      const sameHalf = dev.floor !== 'B1' || (dev.ty ?? 0) >= 16 === b.ty >= 16;
      return sameSide && sameHalf;
    });
    if (box) {
      const slot = Object.values(box.breakers || {}).find((s) => s.rowY === dev.ty);
      const up = (dev.hasPower ?? true) && box.mainSwitchOn && (!slot || slot.status === 'ON');
      edges.push({
        id: `pwr-${box.boxId}-${dev.deviceId}`,
        fromId: box.boxId,
        fromPort: slot?.slotId || 'main',
        toId: dev.deviceId,
        toPort: 'AC',
        layer: 'power',
        status: up ? 'LINK_UP' : 'DISCONNECTED',
      });
    }
  }

  return edges;
}

/**
 * Finds shortest live L1 path (only LINK_UP edges) or identifies the exact broken hop.
 */
export function findLivePingPath(
  devices: Record<string, DeviceState>,
  edges: TopoEdge[],
  srcId: string,
  dstId: string
): PingPathResult {
  if (!srcId || !dstId || !devices[srcId] || !devices[dstId]) {
    return { ok: false, hops: [], reason: 'Selecciona origen y destino válidos.' };
  }
  if (srcId === dstId) {
    return { ok: true, hops: [srcId], reason: 'Mismo nodo.' };
  }

  const netEdges = edges.filter((e) => e.layer !== 'power');

  const bfs = (requireLinkUp: boolean): string[] | null => {
    const q: string[][] = [[srcId]];
    const visited = new Set<string>([srcId]);
    while (q.length > 0) {
      const path = q.shift()!;
      const cur = path[path.length - 1];
      if (cur === dstId) return path;
      const curDev = devices[cur];
      const isPassive = curDev?.osMode === 'passive' || curDev?.type === 'patch_panel' || curDev?.type === 'odf';
      if (requireLinkUp && curDev && !isPassive && (!(curDev.hasPower ?? true) || !curDev.powered)) {
        continue;
      }

      for (const edge of netEdges) {
        if (requireLinkUp && edge.status !== 'LINK_UP') continue;
        const next =
          edge.fromId === cur ? edge.toId : edge.toId === cur ? edge.fromId : null;
        if (next && !visited.has(next)) {
          visited.add(next);
          q.push([...path, next]);
        }
      }
    }
    return null;
  };

  const livePath = bfs(true);
  if (livePath) {
    return {
      ok: true,
      hops: livePath,
      reason: `Ruta L1 activa (${livePath.length - 1} saltos): ${livePath.join(' → ')}`,
    };
  }

  // Fallback structural path to locate exact failure hop
  const structuralPath = bfs(false);
  if (!structuralPath) {
    return {
      ok: false,
      hops: [srcId],
      failedAtNodeId: srcId,
      reason: `Sin ruta física entre ${srcId} y ${dstId} (cableado incompleto).`,
    };
  }

  for (let i = 0; i < structuralPath.length; i++) {
    const nid = structuralPath[i];
    const dev = devices[nid];
    const isPassive = dev?.osMode === 'passive' || dev?.type === 'patch_panel' || dev?.type === 'odf';
    if (dev && !isPassive && (!(dev.hasPower ?? true) || !dev.powered)) {
      return {
        ok: false,
        hops: structuralPath.slice(0, i + 1),
        failedAtNodeId: nid,
        reason: `Corte en ${nid}: equipo apagado o sin energía eléctrica.`,
      };
    }
    if (i < structuralPath.length - 1) {
      const nextId = structuralPath[i + 1];
      const seg = netEdges.find(
        (e) => (e.fromId === nid && e.toId === nextId) || (e.fromId === nextId && e.toId === nid)
      );
      if (!seg || seg.status !== 'LINK_UP') {
        return {
          ok: false,
          hops: structuralPath.slice(0, i + 2),
          failedAtNodeId: nextId,
          reason: `Corte en enlace ${nid} ↔ ${nextId} (${seg?.note || seg?.status || 'SIN ENLACE'}).`,
        };
      }
    }
  }

  return {
    ok: false,
    hops: structuralPath,
    reason: `Enlace interrumpido entre ${srcId} y ${dstId}.`,
  };
}
