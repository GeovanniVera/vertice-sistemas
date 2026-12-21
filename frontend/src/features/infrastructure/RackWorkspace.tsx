import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Cable } from 'lucide-react';
import {
  DeviceState,
  Faceplate,
  PendingCable,
  RackModel,
  UpsUnit,
} from '../../types/simulation';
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

interface RackWorkspaceProps {
  activeFloor: 'B1' | 'P1' | 'P2' | 'P3';
  rackId?: string;
  racks?: Record<string, RackModel>;
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  upsUnits?: Record<string, UpsUnit>;
  handsDeviceId?: string | null;
  pendingCable?: PendingCable | null;
  onStartCable?: (cable: PendingCable) => void;
  onClearCable?: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onSelectDevice: (deviceId: string) => void;
  onInspectHardware?: (deviceId: string) => void;
  onClose: () => void;
}

export const RackWorkspace: React.FC<RackWorkspaceProps> = ({
  activeFloor,
  rackId,
  racks = {},
  devices,
  faceplates,
  upsUnits = {},
  handsDeviceId = null,
  pendingCable,
  onClearCable,
  onAction,
  onSelectDevice,
  onInspectHardware,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'front' | 'rear'>('front');
  const [selectedPort, setSelectedPort] = useState<SelectedRackPort | null>(null);
  const [selectedRearTargetByPort, setSelectedRearTargetByPort] = useState<Record<string, string>>({});
  const [svgLines, setSvgLines] = useState<SvgCableLine[]>([]);
  const [selectedRackFpId, setSelectedRackFpId] = useState<string>('');

  const rackContainerRef = useRef<HTMLDivElement | null>(null);
  const portRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const isMdf = activeFloor === 'B1';
  const allDevices = useMemo(() => Object.values(devices || {}), [devices]);
  const resolvedRackId = rackId || `RACK-${activeFloor}`;
  const activeRack = racks[resolvedRackId] || racks[`RACK-${activeFloor}`] || null;

  const { rackEntries, rackDevices } = useMemo(
    () => resolveRackEntries(activeRack, devices, allDevices, activeFloor, isMdf),
    [activeRack, devices, allDevices, activeFloor, isMdf]
  );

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
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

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
        const color = fiber
          ? iface.linkUp
            ? '#facc15'
            : '#f97316'
          : iface.linkUp
            ? '#4ade80'
            : '#f97316';

        lines.push({
          key: pairKey,
          x1: rA.left - containerRect.left + rA.width / 2,
          y1: rA.top - containerRect.top + rA.height / 2,
          x2: rB.left - containerRect.left + rB.width / 2,
          y2: rB.top - containerRect.top + rB.height / 2,
          color,
          dashed: !iface.linkUp,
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
              Trasera
            </button>
          </div>
        </div>
      </header>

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

              {rackEntries.map((entry) =>
                entry.device ? (
                  <RackDeviceUnit
                    key={entry.device.deviceId}
                    dev={entry.device}
                    unitLabel={entry.uLabel}
                    selectedPort={selectedPort}
                    registerPortRef={registerPortRef}
                    onSelectPort={setSelectedPort}
                    onAction={onAction}
                    onSelectDevice={onSelectDevice}
                    onInspectHardware={onInspectHardware}
                  />
                ) : (
                  <div
                    key={`empty-${entry.uPosition}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '42px 1fr 22px',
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
                )
              )}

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
              floorPatchPanel={floorPatchPanel}
              floorOdf={floorOdf}
              floorUps={floorUps}
              rackDevices={rackDevices}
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
    </div>
  );
};
