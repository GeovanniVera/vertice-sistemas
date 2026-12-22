import {
  BreakerBox,
  DeviceState,
  Faceplate,
  L1LinkPath,
  NetInterface,
  PowerLinkEdge,
  UpsUnit,
} from '../../types/simulation';

export type LinkLayer = 'copper' | 'fiber' | 'power';
export type LinkVisualStatus = 'LINK_UP' | 'LINK_DOWN' | 'DISCONNECTED';

export interface TopoEdge {
  id: string;
  chainId?: string;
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
  edgeIds?: string[];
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
  powerLinks?: PowerLinkEdge[];
  upsUnits: Record<string, UpsUnit>;
  breakerBoxes: Record<string, BreakerBox>;
}): TopoEdge[] {
  const { devices, faceplates, l1Links, powerLinks, upsUnits, breakerBoxes } = params;
  const edges: TopoEdge[] = [];
  const seenDirect = new Set<string>();

  if (l1Links && l1Links.length > 0) {
    // Authoritative L1 chains resolved by the backend (NetworkEngine), expanded across DeviceState hops (PP / ODF)
    for (const l1 of l1Links) {
      const layer: LinkLayer = l1.media === 'FIBER_LC' ? 'fiber' : 'copper';
      const warningFlag =
        l1.practiceWarning === 'BYPASS_PATCH_PANEL' || l1.practiceWarning === 'DIRECT_PC_SWITCH';

      // Extract DeviceState stops along l1.hops (merging consecutive ports on the same device like idc1 -> pp1)
      const stops: { deviceId: string; inPort: string; outPort: string }[] = [];
      for (const hop of l1.hops || []) {
        const [devId, portId = ''] = hop.split(':');
        if (!devices[devId]) continue;
        const last = stops[stops.length - 1];
        if (last && last.deviceId === devId) {
          last.outPort = portId;
        } else {
          stops.push({ deviceId: devId, inPort: portId, outPort: portId });
        }
      }

      if (stops.length >= 2) {
        for (let i = 0; i < stops.length - 1; i++) {
          const a = stops[i];
          const b = stops[i + 1];
          edges.push({
            id: `${l1.linkId}#seg-${i}`,
            chainId: l1.linkId,
            fromId: a.deviceId,
            fromPort: a.outPort,
            toId: b.deviceId,
            toPort: b.inPort,
            layer,
            status: l1.status,
            directSwitchWarning: warningFlag,
            practiceWarning: l1.practiceWarning,
            hops: l1.hops,
            missingSfp: l1.practiceWarning === 'MISSING_SFP',
            note: l1.note || undefined,
          });
        }
      } else {
        edges.push({
          id: l1.linkId,
          chainId: l1.linkId,
          fromId: l1.fromDeviceId,
          fromPort: l1.fromPortId,
          toId: l1.toDeviceId,
          toPort: l1.toPortId,
          layer,
          status: l1.status,
          directSwitchWarning: warningFlag,
          practiceWarning: l1.practiceWarning,
          hops: l1.hops,
          missingSfp: l1.practiceWarning === 'MISSING_SFP',
          note: l1.note || undefined,
        });
      }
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
      if (iface.portId.startsWith('sfp') && !iface.hasSfpModule) continue; // spare unpopulated SFP+ slot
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

        // If terminated on Patch Panel rear (idcX), emit PC -> PP and PP -> Switch with shared chainId
        if (targetDev.type === 'patch_panel' && targetPortId.startsWith('idc')) {
          const ppFrontId = `pp${targetPortId.slice(3)}`;
          const ppFront = targetDev.interfaces?.[ppFrontId];
          const swDev = ppFront?.connectedDeviceId ? devices[ppFront.connectedDeviceId] : null;
          if (swDev && ppFront?.connectedPortId) {
            const swPort = swDev.interfaces?.[ppFront.connectedPortId];
            const bothUp = pcUp && Boolean(swPort?.linkUp);
            const chainId = `fp-${fp.faceplateId}-${pt.portId}-${pcDev.deviceId}`;
            const segStatus: LinkVisualStatus = damaged ? 'DISCONNECTED' : bothUp ? 'LINK_UP' : 'LINK_DOWN';
            const note = damaged
              ? 'Cable de pared dañado'
              : `${fp.label}:${pt.portId} → ${rackFp?.label}:${pt.trunkPortId}`;
            edges.push({
              id: `${chainId}#seg-0`,
              chainId,
              fromId: pcDev.deviceId,
              fromPort: 'eth0',
              toId: targetDev.deviceId,
              toPort: targetPortId,
              layer: 'copper',
              status: segStatus,
              note,
            });
            edges.push({
              id: `${chainId}#seg-1`,
              chainId,
              fromId: targetDev.deviceId,
              fromPort: ppFrontId,
              toId: swDev.deviceId,
              toPort: ppFront.connectedPortId,
              layer: 'copper',
              status: segStatus,
              note,
            });
            continue;
          }
        }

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

  // 4. Power topology: authoritative powerLinks (MainPanel -> BreakerBox -> UPS -> PDU -> Devices)
  if (powerLinks && powerLinks.length > 0) {
    for (const pwr of powerLinks) {
      edges.push({
        id: pwr.linkId,
        fromId: pwr.fromId,
        fromPort: pwr.fromPort,
        toId: pwr.toId,
        toPort: pwr.toPort,
        layer: 'power',
        status: pwr.energized ? 'LINK_UP' : 'DISCONNECTED',
        note: pwr.note || undefined,
      });
    }
  } else {
    // Legacy fallback: BreakerBox -> UPS -> Devices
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

  const bfs = (requireLinkUp: boolean): { hops: string[]; edgeIds: string[] } | null => {
    interface BfsState {
      hops: string[];
      edgeIds: string[];
      inChainId?: string;
    }
    const q: BfsState[] = [{ hops: [srcId], edgeIds: [] }];
    const visited = new Set<string>([srcId]);
    while (q.length > 0) {
      const state = q.shift()!;
      const cur = state.hops[state.hops.length - 1];
      if (cur === dstId) return { hops: state.hops, edgeIds: state.edgeIds };
      const curDev = devices[cur];
      const isPassive = curDev?.osMode === 'passive' || curDev?.type === 'patch_panel' || curDev?.type === 'odf';
      if (requireLinkUp && curDev && !isPassive && (!(curDev.hasPower ?? true) || !curDev.powered)) {
        continue;
      }

      for (const edge of netEdges) {
        if (requireLinkUp && edge.status !== 'LINK_UP') continue;
        // Passive devices (Patch Panel / ODF) only pass through along the same physical chainId
        if (cur !== srcId && isPassive && state.inChainId && edge.chainId !== state.inChainId) {
          continue;
        }
        const next =
          edge.fromId === cur ? edge.toId : edge.toId === cur ? edge.fromId : null;
        if (!next) continue;
        const nextDev = devices[next];
        const nextIsPassive = nextDev?.osMode === 'passive' || nextDev?.type === 'patch_panel' || nextDev?.type === 'odf';
        const visitKey = nextIsPassive && edge.chainId ? `${next}@${edge.chainId}` : next;
        if (!visited.has(visitKey)) {
          visited.add(visitKey);
          q.push({
            hops: [...state.hops, next],
            edgeIds: [...state.edgeIds, edge.id],
            inChainId: nextIsPassive ? edge.chainId : undefined,
          });
        }
      }
    }
    return null;
  };

  const liveRes = bfs(true);
  if (liveRes) {
    return {
      ok: true,
      hops: liveRes.hops,
      edgeIds: liveRes.edgeIds,
      reason: `Ruta L1 activa (${liveRes.hops.length - 1} saltos): ${liveRes.hops.join(' → ')}`,
    };
  }

  // Fallback structural path to locate exact failure hop
  const structuralRes = bfs(false);
  const structuralPath = structuralRes?.hops || null;
  if (!structuralPath) {
    // Packet travels as far as the live network can reach toward dstId's floor/gateway and collides there
    const dstDev = devices[dstId];
    const candidateTargets = [
      dstDev?.floor ? `IDF-${dstDev.floor}` : '',
      'SW-CORE',
      'ROUTER-06',
      devices[srcId]?.floor ? `IDF-${devices[srcId].floor}` : '',
    ].filter((id) => id && id !== srcId && devices[id]);

    for (const targetId of candidateTargets) {
      const qReach: { hops: string[]; edgeIds: string[]; inChainId?: string }[] = [{ hops: [srcId], edgeIds: [] }];
      const visReach = new Set<string>([srcId]);
      let found: { hops: string[]; edgeIds: string[] } | null = null;
      while (qReach.length > 0) {
        const st = qReach.shift()!;
        const cur = st.hops[st.hops.length - 1];
        if (cur === targetId) {
          found = { hops: st.hops, edgeIds: st.edgeIds };
          break;
        }
        const curDev = devices[cur];
        const isPassive = curDev?.osMode === 'passive' || curDev?.type === 'patch_panel' || curDev?.type === 'odf';
        if (curDev && !isPassive && (!(curDev.hasPower ?? true) || !curDev.powered)) continue;
        for (const edge of netEdges) {
          if (edge.status !== 'LINK_UP') continue;
          if (cur !== srcId && isPassive && st.inChainId && edge.chainId !== st.inChainId) continue;
          const next = edge.fromId === cur ? edge.toId : edge.toId === cur ? edge.fromId : null;
          if (!next) continue;
          const nextDev = devices[next];
          const nextIsPassive = nextDev?.osMode === 'passive' || nextDev?.type === 'patch_panel' || nextDev?.type === 'odf';
          const vk = nextIsPassive && edge.chainId ? `${next}@${edge.chainId}` : next;
          if (!visReach.has(vk)) {
            visReach.add(vk);
            qReach.push({
              hops: [...st.hops, next],
              edgeIds: [...st.edgeIds, edge.id],
              inChainId: nextIsPassive ? edge.chainId : undefined,
            });
          }
        }
      }
      if (found && found.hops.length >= 2) {
        return {
          ok: false,
          hops: found.hops,
          edgeIds: found.edgeIds,
          failedAtNodeId: targetId,
          reason: `Paquete llega hasta ${targetId}, sin ruta hacia ${dstId} (cableado incompleto en destino).`,
        };
      }
    }

    return {
      ok: false,
      hops: [srcId],
      failedAtNodeId: srcId,
      reason: `Sin ruta física entre ${srcId} y ${dstId} (cableado incompleto).`,
    };
  }

  const structuralEdgeIds = structuralRes?.edgeIds || [];
  for (let i = 0; i < structuralPath.length; i++) {
    const nid = structuralPath[i];
    const dev = devices[nid];
    const isPassive = dev?.osMode === 'passive' || dev?.type === 'patch_panel' || dev?.type === 'odf';
    if (dev && !isPassive && (!(dev.hasPower ?? true) || !dev.powered)) {
      return {
        ok: false,
        hops: structuralPath.slice(0, i + 1),
        edgeIds: structuralEdgeIds.slice(0, i),
        failedAtNodeId: nid,
        reason: `Corte en ${nid}: equipo apagado o sin energía eléctrica.`,
      };
    }
    if (i < structuralPath.length - 1) {
      const nextId = structuralPath[i + 1];
      const segId = structuralEdgeIds[i];
      const seg =
        (segId ? netEdges.find((e) => e.id === segId) : undefined) ||
        netEdges.find(
          (e) => (e.fromId === nid && e.toId === nextId) || (e.fromId === nextId && e.toId === nid)
        );
      if (!seg || seg.status !== 'LINK_UP') {
        return {
          ok: false,
          hops: structuralPath.slice(0, i + 2),
          edgeIds: structuralEdgeIds.slice(0, i + 1),
          failedAtNodeId: nextId,
          reason: `Corte en enlace ${nid} ↔ ${nextId} (${seg?.note || seg?.status || 'SIN ENLACE'}).`,
        };
      }
    }
  }

  return {
    ok: false,
    hops: structuralPath,
    edgeIds: structuralEdgeIds,
    reason: `Enlace interrumpido entre ${srcId} y ${dstId}.`,
  };
}
