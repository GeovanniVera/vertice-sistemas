import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Cable, Monitor } from 'lucide-react';
import {
  AssetTrace,
  BreakerBox,
  CatalogItem,
  DeviceState,
  Faceplate,
  PduUnit,
  PendingCable,
  PendingUsb,
  RackModel,
  UpsUnit,
  WorldState,
} from '../../types/simulation';
import { DesktopOsModal, NavResult } from '../os/DesktopOsModal';
import { TerminalPane } from '../os/TerminalPane';
import {
  buildAvailableRearTargets,
  buildRearPatchMap,
  findCompatibleTargets,
  isFiberPort,
  isFrontPhysicalPort,
  resolveRackEntries,
  SelectedRackPort,
  SvgCableLine,
} from './rack/rackHelpers';
import { RackEar } from './rack/RackPortButton';
import { RackDeviceUnit } from './rack/RackDeviceUnit';
import { RackRearView } from './rack/RackRearView';
import { RackPortInspector } from './rack/RackPortInspector';
import { RackUpsRearPanel, RackUpsUnit } from './rack/RackUpsUnit';
import { RackPduUnit } from './rack/RackPduUnit';
import { useTwoPointConnection } from './rack/useTwoPointConnection';

interface RackWorkspaceProps {
  activeFloor: 'B1' | 'P1' | 'P2' | 'P3';
  rackId?: string;
  currentPlayerId?: string;
  racks?: Record<string, RackModel>;
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  upsUnits?: Record<string, UpsUnit>;
  pduUnits?: Record<string, PduUnit>;
  breakerBoxes?: Record<string, BreakerBox>;
  worldState?: WorldState;
  catalog?: CatalogItem[];
  navResult?: NavResult | null;
  loginStatus?: { ok: boolean; message: string; seq: number } | null;
  lastTermOutput?: { deviceId: string; output: string; seq: number } | null;
  onNavigate?: (sourceDeviceId: string, url: string) => void;
  onExecuteCommand?: (deviceId: string, command: string) => void;
  handsDeviceId?: string | null;
  pendingCable?: PendingCable | null;
  pendingUsb?: PendingUsb | null;
  onStartCable?: (cable: PendingCable) => void;
  onClearCable?: () => void;
  onSelectUsb?: (usb: PendingUsb | null) => void;
  onClearUsb?: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onSelectDevice: (deviceId: string) => void;
  onInspectHardware?: (deviceId: string) => void;
  onClose: () => void;
}

export const RackWorkspace: React.FC<RackWorkspaceProps> = ({
  activeFloor,
  rackId,
  currentPlayerId,
  racks = {},
  devices,
  faceplates,
  upsUnits = {},
  pduUnits = {},
  breakerBoxes = {},
  worldState,
  catalog = [],
  navResult = null,
  loginStatus = null,
  lastTermOutput = null,
  onNavigate,
  onExecuteCommand,
  handsDeviceId = null,
  pendingCable,
  pendingUsb = null,
  onStartCable,
  onClearCable,
  onSelectUsb,
  onClearUsb,
  onAction,
  onSelectDevice,
  onInspectHardware,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'front' | 'rear' | 'monitor'>(() =>
    pendingCable?.fromKind === 'rack_faceplate_port' || pendingCable?.fromKind === 'patch_panel'
      ? 'rear'
      : 'front'
  );
  const [selectedPort, setSelectedPort] = useState<SelectedRackPort | null>(null);
  const [selectedRearTargetByPort, setSelectedRearTargetByPort] = useState<Record<string, string>>({});
  const [svgLines, setSvgLines] = useState<SvgCableLine[]>([]);
  const [selectedRackFpId, setSelectedRackFpId] = useState<string>('');
  const [inspectedUpsId, setInspectedUpsId] = useState<string | null>(null);
  const dataConn = useTwoPointConnection<SelectedRackPort>();

  const rackContainerRef = useRef<HTMLDivElement | null>(null);
  const portRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [consoleDeviceId, setConsoleDeviceId] = useState<string | null>(null);

  const isMdf = activeFloor === 'B1';
  const allDevices = useMemo(() => Object.values(devices || {}), [devices]);
  const resolvedRackId = rackId || `RACK-${activeFloor}`;
  const activeRack = racks[resolvedRackId] || racks[`RACK-${activeFloor}`] || null;

  const { rackEntries, rackDevices } = useMemo(
    () => resolveRackEntries(activeRack, devices, allDevices, activeFloor, isMdf),
    [activeRack, devices, allDevices, activeFloor, isMdf]
  );

  const connectedVgaDevice = useMemo(
    () => rackDevices.find((d) => d.vgaConnected) || null,
    [rackDevices]
  );

  const bagDisks = useMemo(() => {
    if (!worldState) return [];
    const inv =
      (currentPlayerId ? worldState.playerInventories?.[currentPlayerId] : undefined) ??
      Object.values(worldState.playerInventories || {})[0];
    const serials = inv?.bagSerials || [];
    return serials
      .map((s) => worldState.assetTraces?.[s])
      .filter((t): t is AssetTrace => Boolean(t && t.slot === 'disk'));
  }, [worldState, currentPlayerId]);

  const { sparePatchCables, spareFiberJumpers, sparePowerCables } = useMemo(() => {
    if (!worldState) return { sparePatchCables: 0, spareFiberJumpers: 0, sparePowerCables: 0 };
    const inv =
      (currentPlayerId ? worldState.playerInventories?.[currentPlayerId] : undefined) ??
      Object.values(worldState.playerInventories || {})[0];
    const traces = worldState.assetTraces || {};
    const serials = [...(inv?.bagSerials || []), ...(inv?.handsDeviceId ? [inv.handsDeviceId] : [])];
    let cat6 = 0;
    let fiber = 0;
    let c13 = 0;
    for (const s of serials) {
      const t = traces[s];
      if (!t) continue;
      if (t.slot === 'patchCable' || t.sku === 'cable-cat6') cat6++;
      else if (t.slot === 'fiberJumper' || t.sku === 'cable-fiber') fiber++;
      else if (t.slot === 'powerCable' || t.sku === 'cable-c13') c13++;
    }
    return {
      sparePatchCables: cat6,
      spareFiberJumpers: fiber,
      sparePowerCables: c13,
    };
  }, [worldState, currentPlayerId]);

  const floorPatchPanel = useMemo(
    () =>
      rackDevices.find((d) => d.type === 'patch_panel') ||
      devices[`PP-${activeFloor}-01`] ||
      devices['PATCH-PANEL-01'] ||
      null,
    [rackDevices, devices, activeFloor]
  );

  const floorOdf = useMemo(
    () => rackDevices.find((d) => d.type === 'odf') || devices[`ODF-${activeFloor}`] || null,
    [rackDevices, devices, activeFloor]
  );

  const floorSwitch = useMemo(
    () => rackDevices.find((d) => d.type === 'switch') || null,
    [rackDevices]
  );

  const floorUps = useMemo(
    () => Object.values(upsUnits || {}).filter((u) => u.floor === activeFloor),
    [upsUnits, activeFloor]
  );

  const rackUps = useMemo(
    () => floorUps.find((u) => !activeRack || !u.rackId || u.rackId === activeRack.rackId) || floorUps[0] || null,
    [floorUps, activeRack]
  );

  const floorPdus = useMemo(
    () => Object.values(pduUnits || {}).filter((p) => p.floor === activeFloor),
    [pduUnits, activeFloor]
  );

  const rackPdu = useMemo(
    () => floorPdus.find((p) => p.rackId && (p.startU ?? 0) > 0 && (!activeRack || p.rackId === activeRack.rackId)) || null,
    [floorPdus, activeRack]
  );

  const inspectedUps = inspectedUpsId ? (upsUnits[inspectedUpsId] || rackUps) : null;

  const rackFaceplates = useMemo(
    () =>
      Object.values(faceplates || {}).filter(
        (f) =>
          f.role === 'rack' &&
          f.status === 'INSTALLED' &&
          f.floor === activeFloor &&
          !f.faceplateId.startsWith('FP-FIBRA-')
      ),
    [faceplates, activeFloor]
  );

  const activeRackFp =
    rackFaceplates.find((f) => f.faceplateId === selectedRackFpId) || rackFaceplates[0] || null;

  const deptFaceplates = useMemo(
    () => Object.values(faceplates || {}).filter((f) => f.role === 'department' && f.floor === activeFloor),
    [faceplates, activeFloor]
  );

  const rearPatchMap = useMemo(
    () => buildRearPatchMap(rackFaceplates, deptFaceplates),
    [rackFaceplates, deptFaceplates]
  );

  const usedGlobalRearTargets = useMemo(() => {
    const used = new Set<string>();
    for (const fp of Object.values(faceplates || {})) {
      if (fp.role !== 'rack') continue;
      for (const pt of Object.values(fp.ports || {})) {
        if (pt.connectedTo) used.add(pt.connectedTo);
      }
    }
    return used;
  }, [faceplates]);

  const availableRearTargets = useMemo(
    () => buildAvailableRearTargets(floorPatchPanel, floorSwitch, usedGlobalRearTargets),
    [floorPatchPanel, floorSwitch, usedGlobalRearTargets]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (consoleDeviceId) {
          setConsoleDeviceId(null);
          return;
        }
        if (inspectedUpsId) {
          setInspectedUpsId(null);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, consoleDeviceId, inspectedUpsId]);

  const handleRackPortClick = (port: SelectedRackPort) => {
    const targetDev = devices[port.deviceId];
    const targetIface = targetDev?.interfaces?.[port.portId];
    if (!targetDev || !targetIface) {
      setSelectedPort(port);
      return;
    }
    if (
      pendingCable?.fromKind === 'rack_faceplate_port' &&
      pendingCable.faceplateId &&
      pendingCable.portId &&
      !targetIface.connectedDeviceId &&
      !rearPatchMap.has(`${port.deviceId}:${port.portId}`) &&
      (targetDev.type === 'switch' || targetDev.type === 'patch_panel') &&
      targetIface.media === 'COPPER_RJ45'
    ) {
      onAction('CONNECT_RACK_FACEPLATE_PATCH', {
        rackFaceplateId: pendingCable.faceplateId,
        rackPortId: pendingCable.portId,
        targetDeviceId: port.deviceId,
        patchPortId: port.portId,
      });
      onClearCable?.();
      return;
    }
    dataConn.handlePortClick(port, {
      isSame: (a, b) => a.deviceId === b.deviceId && a.portId === b.portId,
      isPlugged: (p) => Boolean(devices[p.deviceId]?.interfaces?.[p.portId]?.connectedDeviceId),
      isCompatible: (src, dst) => {
        const srcDev = devices[src.deviceId];
        const srcIface = srcDev?.interfaces?.[src.portId];
        if (!srcDev || !srcIface) return false;
        const targets = findCompatibleTargets(src, srcIface, isFiberPort(srcIface), rackDevices, allDevices);
        return targets.some((t) => t.deviceId === dst.deviceId && t.portId === dst.portId);
      },
      hasInventory: (p) => {
        const iface = devices[p.deviceId]?.interfaces?.[p.portId];
        return iface && isFiberPort(iface) ? spareFiberJumpers > 0 : sparePatchCables > 0;
      },
      missingMessage: (p) => {
        const iface = devices[p.deviceId]?.interfaces?.[p.portId];
        return iface && isFiberPort(iface)
          ? 'No tienes jumpers de fibra LC disponibles en tu mochila.'
          : 'No tienes cables RJ45 Cat6 disponibles en tu mochila.';
      },
      onSelect: (p) => setSelectedPort(p),
      onConnect: (src, dst) => {
        onAction('CONNECT_CABLE', {
          devA: src.deviceId,
          portA: src.portId,
          devB: dst.deviceId,
          portB: dst.portId,
        });
      },
    });
  };

  const registerPortRef = (deviceId: string, portId: string) => (el: HTMLButtonElement | null) => {
    const key = `${deviceId}:${portId}`;
    if (el) portRefs.current.set(key, el);
    else portRefs.current.delete(key);
  };

  const recomputeSvgLines = () => {
    if (viewMode !== 'front' || !rackContainerRef.current) {
      setSvgLines([]);
      return;
    }
    const containerRect = rackContainerRef.current.getBoundingClientRect();
    const seenPairs = new Set<string>();
    const lines: SvgCableLine[] = [];

    for (const dev of rackDevices) {
      for (const iface of Object.values(dev.interfaces || {})) {
        if (!isFrontPhysicalPort(iface) || !iface.connectedDeviceId || !iface.connectedPortId) continue;
        const aKey = `${dev.deviceId}:${iface.portId}`;
        const bKey = `${iface.connectedDeviceId}:${iface.connectedPortId}`;
        const pairKey = [aKey, bKey].sort().join('|');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const elA = portRefs.current.get(aKey);
        const elB = portRefs.current.get(bKey);
        if (!elA || !elB) continue;

        const rA = elA.getBoundingClientRect();
        const rB = elB.getBoundingClientRect();
        const fiber = isFiberPort(iface);
        const remoteDev = devices[iface.connectedDeviceId];
        const remoteIface = remoteDev?.interfaces?.[iface.connectedPortId];
        const stpBlocking = iface.stpState === 'BLOCKING' || remoteIface?.stpState === 'BLOCKING';
        const linkActive = iface.linkUp && !stpBlocking;
        const color = stpBlocking
          ? '#f59e0b'
          : fiber
            ? linkActive
              ? '#facc15'
              : '#f97316'
            : linkActive
              ? '#4ade80'
              : '#f97316';

        lines.push({
          key: pairKey,
          x1: rA.left - containerRect.left + rA.width / 2,
          y1: rA.top - containerRect.top + rA.height / 2,
          x2: rB.left - containerRect.left + rB.width / 2,
          y2: rB.top - containerRect.top + rB.height / 2,
          color,
          dashed: !linkActive,
          label: `${aKey} ↔ ${bKey}`,
        });
      }
    }
    setSvgLines(lines);
  };

  useLayoutEffect(() => {
    recomputeSvgLines();
  }, [viewMode, rackDevices, devices, selectedPort]);

  useEffect(() => {
    const onResize = () => recomputeSvgLines();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  });

  const inspectedDev = selectedPort ? devices[selectedPort.deviceId] : null;
  const inspectedIface =
    inspectedDev && selectedPort ? inspectedDev.interfaces?.[selectedPort.portId] || null : null;
  const inspectedIsFiber = inspectedIface ? isFiberPort(inspectedIface) : false;

  const compatibleTargets = useMemo(
    () => findCompatibleTargets(selectedPort, inspectedIface, inspectedIsFiber, rackDevices, allDevices),
    [selectedPort, inspectedIface, inspectedIsFiber, rackDevices, allDevices]
  );

  const directSwitchWarnings = useMemo(() => {
    const list: string[] = [];
    for (const rfp of rackFaceplates) {
      for (const rPort of Object.values(rfp.ports || {})) {
        if (rPort.directSwitchWarning && rPort.connectedTo) {
          list.push(`${rfp.label}:${rPort.portId} → ${rPort.connectedTo}`);
        }
      }
    }
    return list;
  }, [rackFaceplates]);

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 950, background: '#080a0c', display: 'flex', flexDirection: 'column', color: '#f1f5f9' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '12px 20px',
          background: '#0d1014',
          borderBottom: '1px solid #1e252d',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn-small mm-mono" onClick={onClose} style={{ padding: '7px 12px', width: 'auto' }}>
            <ArrowLeft size={15} /> Volver al mapa (Esc)
          </button>
          <div>
            <h2 className="mm-mono" style={{ margin: 0, fontSize: '1.02rem', color: '#f8fafc' }}>
              {activeRack ? `${activeRack.label} — ${activeFloor}` : isMdf ? 'MDF PRINCIPAL — RACK (B1)' : `CUARTO IDF — RACK PISO ${activeFloor}`}
            </h2>
            <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              {activeRack ? `${activeRack.rackId} (${activeRack.totalUnits}U) · ` : ''}
              {handsDeviceId ? `En manos: ${handsDeviceId}` : 'Slots modulares U, Patch Panel, ODF y energía'}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {pendingCable && (
            <div
              className="mm-mono"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '5px 10px',
                borderRadius: 6,
                background: 'rgba(250, 204, 21, 0.14)',
                border: '1px solid rgba(250, 204, 21, 0.4)',
                fontSize: '0.74rem',
                color: '#fde047',
              }}
            >
              <Cable size={14} /> Cable en mano: {pendingCable.label}
              {onClearCable && (
                <button className="btn-small" onClick={onClearCable} style={{ padding: '2px 6px' }}>
                  Soltar
                </button>
              )}
            </div>
          )}

          {dataConn.source && (
            <div
              className="mm-mono"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '5px 10px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                fontSize: '0.74rem',
                color: '#7dd3fc',
              }}
            >
              <Cable size={14} /> Origen: {dataConn.source.deviceId}:{dataConn.source.portId} (toca destino)
              <button className="btn-small" onClick={dataConn.clear} style={{ padding: '2px 6px' }}>
                Soltar
              </button>
            </div>
          )}

          {dataConn.warning && (
            <div
              className="mm-mono"
              style={{
                padding: '5px 10px',
                borderRadius: 6,
                background: 'rgba(239, 68, 68, 0.14)',
                border: '1px solid rgba(239, 68, 68, 0.4)',
                fontSize: '0.74rem',
                color: '#fca5a5',
              }}
            >
              {dataConn.warning}
            </div>
          )}

          {pendingUsb && (
            <div
              className="mm-mono"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '5px 10px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                fontSize: '0.74rem',
                color: '#7dd3fc',
              }}
            >
              USB en mano: {pendingUsb.name}
              {onClearUsb && (
                <button className="btn-small" onClick={onClearUsb} style={{ padding: '2px 6px' }}>
                  Soltar
                </button>
              )}
            </div>
          )}

          <div style={{ display: 'inline-flex', background: '#13171d', border: '1px solid #262e36', borderRadius: 6, padding: 3, gap: 4 }}>
            <button
              className={`btn-small mm-mono ${viewMode === 'front' ? 'mm-btn-primary' : ''}`}
              onClick={() => setViewMode('front')}
              style={{ padding: '6px 14px', width: 'auto' }}
            >
              Frontal
            </button>
            <button
              className={`btn-small mm-mono ${viewMode === 'rear' ? 'mm-btn-primary' : ''}`}
              onClick={() => setViewMode('rear')}
              style={{ padding: '6px 14px', width: 'auto' }}
            >
              Trasero
            </button>
            <button
              className={`btn-small mm-mono ${viewMode === 'monitor' ? 'mm-btn-primary' : ''}`}
              onClick={() => setViewMode('monitor')}
              style={{ padding: '6px 14px', width: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              title={
                connectedVgaDevice
                  ? `Monitor conectado a ${connectedVgaDevice.deviceId}`
                  : 'Monitor del rack sin señal VGA'
              }
            >
              <Monitor size={13} />
              Monitor{connectedVgaDevice ? ` (${connectedVgaDevice.deviceId})` : ''}
            </button>
          </div>
        </div>
      </header>

      {viewMode === 'monitor' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#070a0e' }}>
          {connectedVgaDevice && worldState && onNavigate && onExecuteCommand ? (
            <DesktopOsModal
              key={connectedVgaDevice.deviceId}
              device={connectedVgaDevice}
              worldState={worldState}
              catalog={catalog}
              navResult={navResult}
              loginStatus={loginStatus}
              pendingUsb={pendingUsb}
              onSelectUsb={onSelectUsb}
              onClearUsb={onClearUsb}
              onNavigate={onNavigate}
              onAction={onAction}
              onExecuteCommand={onExecuteCommand}
              lastTermOutput={lastTermOutput}
              embeddedMonitorOnly
              onOpenHardwareBios={() => onInspectHardware?.(connectedVgaDevice.deviceId)}
              onClose={() => setViewMode('front')}
            />
          ) : (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <div
                className="mm-mono"
                style={{
                  width: '100%',
                  maxWidth: 760,
                  aspectRatio: '16 / 9',
                  background: '#05070a',
                  border: '10px solid #1c222b',
                  borderRadius: 12,
                  boxShadow: '0 24px 60px rgba(0, 0, 0, 0.7)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 14,
                  padding: 28,
                  textAlign: 'center',
                }}
              >
                <Monitor size={44} color="#475569" />
                <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#e2e8f0' }}>
                  SIN SEÑAL VGA
                </div>
                <div style={{ fontSize: '0.82rem', color: '#94a3b8', maxWidth: 460, lineHeight: 1.55 }}>
                  No hay ningún servidor conectado al monitor de este rack. Solo se permite una conexión VGA a la vez.
                  Ve a la vista <strong>Trasero</strong> y conecta el puerto VGA del servidor que deseas administrar.
                </div>
                <button
                  type="button"
                  className="btn-small mm-btn-primary mm-mono"
                  style={{ width: 'auto', padding: '8px 16px' }}
                  onClick={() => setViewMode('rear')}
                >
                  Ir a vista Trasero
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', minHeight: 0, overflow: 'hidden' }}>
        <div style={{ padding: 20, overflowY: 'auto', position: 'relative' }}>
          {directSwitchWarnings.length > 0 && (
            <div
              className="mm-mono"
              style={{
                maxWidth: 980,
                margin: '0 auto 12px',
                padding: '9px 12px',
                borderRadius: 6,
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                color: '#fcd34d',
                fontSize: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>
                <strong>Conexión directa sin Patch Panel (mala práctica de infraestructura):</strong>{' '}
                {directSwitchWarnings.join(', ')}
              </span>
            </div>
          )}

          {viewMode === 'front' ? (
            <div
              ref={rackContainerRef}
              style={{
                position: 'relative',
                maxWidth: 980,
                margin: '0 auto',
                background: '#0b0e12',
                border: '2px solid #262f38',
                borderRadius: 10,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div className="mm-mono" style={{ display: 'flex', gap: 14, fontSize: '0.7rem', color: '#94a3b8', borderBottom: '1px solid #1c222a', paddingBottom: 8, flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#4ade80' }} /> LINK UP (RJ45)
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} /> Cable puesto (SIN ENLACE)
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#facc15' }} /> SFP+ / Fibra LC
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#475569' }} /> CABLE DESCONECTADO
                </span>
              </div>

              {rackEntries.map((entry) => {
                const pduStart = rackPdu
                  ? (rackPdu.startU && rackPdu.startU > 0 ? rackPdu.startU : (activeRack ? activeRack.totalUnits - 2 : 0))
                  : 0;
                const upsStart = rackUps
                  ? (rackUps.startU && rackUps.startU > 0 ? rackUps.startU : (activeRack ? activeRack.totalUnits - 1 : 0))
                  : 0;

                if (rackPdu && pduStart > 0 && entry.uPosition === pduStart && !entry.device) {
                  return (
                    <RackPduUnit
                      key={`front-pdu-${rackPdu.pduId}`}
                      pdu={rackPdu}
                      unitLabel={`${pduStart}U`}
                      upsUnits={upsUnits}
                      breakerBoxes={breakerBoxes}
                      onAction={onAction}
                    />
                  );
                }

                if (rackUps && upsStart > 0 && !entry.device) {
                  if (entry.uPosition === upsStart) {
                    return (
                      <RackUpsUnit
                        key={`front-ups-${rackUps.upsId}`}
                        ups={rackUps}
                        unitLabel={`${upsStart}U-${upsStart + 1}U`}
                        rackDevices={rackDevices}
                        breakerBoxes={breakerBoxes}
                        onAction={onAction}
                        onOpenRearPanel={() => setInspectedUpsId(rackUps.upsId)}
                      />
                    );
                  }
                  if (entry.uPosition === upsStart + 1) {
                    return null;
                  }
                }

                return entry.device ? (
                  <RackDeviceUnit
                    key={entry.device.deviceId}
                    dev={entry.device}
                    unitLabel={entry.uLabel}
                    selectedPort={selectedPort}
                    rearPatchMap={rearPatchMap}
                    allDevices={allDevices}
                    bagDisks={bagDisks}
                    pendingUsb={pendingUsb}
                    onSelectUsb={onSelectUsb}
                    onClearUsb={onClearUsb}
                    registerPortRef={registerPortRef}
                    onSelectPort={handleRackPortClick}
                    onOpenConsole={setConsoleDeviceId}
                    onAction={onAction}
                    onSelectDevice={onSelectDevice}
                    onInspectHardware={onInspectHardware}
                  />
                ) : (
                  <div
                    key={`empty-${entry.uPosition}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '28px 1fr 28px',
                      background: '#0c1014',
                      border: '1px dashed #1f2730',
                      borderRadius: 4,
                      minHeight: 32,
                    }}
                  >
                    <RackEar side="left" label={entry.uLabel} />
                    <div style={{ padding: '4px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span className="mm-mono" style={{ fontSize: '0.7rem', color: '#475569' }}>
                        Slot {entry.uLabel} disponible
                      </span>
                      {handsDeviceId && activeRack && (
                        <button
                          className="btn-small mm-btn-primary mm-mono"
                          style={{ width: 'auto', fontSize: '0.68rem', padding: '3px 9px' }}
                          onClick={() =>
                            onAction('MOUNT_DEVICE', {
                              deviceId: handsDeviceId,
                              rackId: activeRack.rackId,
                              uPosition: entry.uPosition,
                            })
                          }
                        >
                          Montar {handsDeviceId} aquí
                        </button>
                      )}
                    </div>
                    <RackEar side="right" />
                  </div>
                );
              })}

              <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible', zIndex: 4 }}>
                {svgLines.map((line) => {
                  const midX = (line.x1 + line.x2) / 2;
                  const curveOffset = Math.max(28, Math.abs(line.y2 - line.y1) * 0.35);
                  const d = `M ${line.x1} ${line.y1} C ${midX + curveOffset} ${line.y1}, ${midX - curveOffset} ${line.y2}, ${line.x2} ${line.y2}`;
                  return (
                    <path
                      key={line.key}
                      d={d}
                      fill="none"
                      stroke={line.color}
                      strokeWidth={2}
                      strokeOpacity={0.62}
                      strokeDasharray={line.dashed ? '5 4' : undefined}
                    />
                  );
                })}
              </svg>
            </div>
          ) : (
            <RackRearView
              activeFloor={activeFloor}
              activeRack={activeRack}
              rackEntries={rackEntries}
              rackPdu={rackPdu}
              rackUps={rackUps}
              floorPatchPanel={floorPatchPanel}
              floorOdf={floorOdf}
              floorUps={floorUps}
              floorPdus={floorPdus}
              upsUnits={upsUnits}
              breakerBoxes={breakerBoxes}
              rackDevices={rackDevices}
              allDevices={allDevices}
              rackFaceplates={rackFaceplates}
              activeRackFp={activeRackFp}
              deptFaceplates={deptFaceplates}
              availableRearTargets={availableRearTargets}
              selectedRearTargetByPort={selectedRearTargetByPort}
              onSelectRackFpId={setSelectedRackFpId}
              onSelectRearTarget={(pid, target) =>
                setSelectedRearTargetByPort((prev) => ({ ...prev, [pid]: target }))
              }
              onSelectPort={setSelectedPort}
              sparePowerCables={sparePowerCables}
              pendingCable={pendingCable}
              onStartCable={onStartCable}
              onClearCable={onClearCable}
              pendingUsb={pendingUsb}
              onSelectUsb={onSelectUsb}
              onClearUsb={onClearUsb}
              onAction={onAction}
            />
          )}
        </div>

        <RackPortInspector
          selectedPort={selectedPort}
          inspectedDev={inspectedDev}
          inspectedIface={inspectedIface}
          inspectedIsFiber={inspectedIsFiber}
          compatibleTargets={compatibleTargets}
          rearPatchMap={rearPatchMap}
          onAction={onAction}
        />
      </div>
      )}

      {inspectedUps && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 980 }}
          onClick={() => setInspectedUpsId(null)}
        >
          <div style={{ width: 'min(860px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
            <RackUpsRearPanel
              ups={inspectedUps}
              rackDevices={rackDevices}
              floorPdus={floorPdus}
              breakerBoxes={breakerBoxes}
              onAction={onAction}
              onClose={() => setInspectedUpsId(null)}
            />
          </div>
        </div>
      )}

      {consoleDeviceId && onExecuteCommand && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 985 }}
          onClick={() => setConsoleDeviceId(null)}
        >
          <div
            style={{
              width: 'min(860px, 94vw)',
              height: 'min(520px, 82vh)',
              background: '#0a0d12',
              border: '1px solid #1e293b',
              borderRadius: 10,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="mm-mono"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '10px 14px',
                background: '#11161d',
                borderBottom: '1px solid #1e293b',
                fontSize: '0.8rem',
                color: '#e2e8f0',
              }}
            >
              <span>
                CONSOLA CLI (CABLE DIRECTO) · <strong>{consoleDeviceId}#</strong>
              </span>
              <button
                type="button"
                className="btn-small mm-mono"
                style={{ width: 'auto', padding: '4px 10px' }}
                onClick={() => setConsoleDeviceId(null)}
              >
                Cerrar [Esc]
              </button>
            </div>
            <div style={{ flex: 1, minHeight: 0, padding: 10 }}>
              <TerminalPane
                key={consoleDeviceId}
                targetDeviceId={consoleDeviceId}
                deviceType={worldState?.devices?.[consoleDeviceId]?.type}
                onExecuteCommand={onExecuteCommand}
                lastOutput={lastTermOutput ?? null}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
