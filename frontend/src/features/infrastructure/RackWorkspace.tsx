import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BatteryCharging,
  Cable,
  Cpu,
  HardDrive,
  Monitor,
  Plug,
  Power,
  Router,
  Server,
  Terminal,
  Unplug,
  Zap,
} from 'lucide-react';
import {
  DeviceState,
  Faceplate,
  FaceplatePort,
  NetInterface,
  PendingCable,
  UpsUnit,
} from '../../types/simulation';

interface RackWorkspaceProps {
  activeFloor: 'B1' | 'P1' | 'P2' | 'P3';
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  upsUnits?: Record<string, UpsUnit>;
  pendingCable?: PendingCable | null;
  onStartCable?: (cable: PendingCable) => void;
  onClearCable?: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onSelectDevice: (deviceId: string) => void;
  onInspectHardware?: (deviceId: string) => void;
  onClose: () => void;
}

interface SvgCableLine {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  dashed: boolean;
  label: string;
}

function isSfpPort(deviceId: string, portId: string): boolean {
  if (portId === 'uplink') return true;
  if (deviceId === 'SW-CORE' && portId.includes('riser')) return true;
  if (portId.startsWith('sfp')) return true;
  return false;
}

function isPhysicalPort(iface: NetInterface): boolean {
  return !iface.portId.startsWith('vlan');
}

export const RackWorkspace: React.FC<RackWorkspaceProps> = ({
  activeFloor,
  devices,
  faceplates,
  upsUnits = {},
  pendingCable,
  onClearCable,
  onAction,
  onSelectDevice,
  onInspectHardware,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'front' | 'rear'>('front');
  const [selectedPort, setSelectedPort] = useState<{ deviceId: string; portId: string } | null>(null);
  const [selectedRearPatchByPort, setSelectedRearPatchByPort] = useState<Record<string, string>>({});
  const [svgLines, setSvgLines] = useState<SvgCableLine[]>([]);

  const rackContainerRef = useRef<HTMLDivElement | null>(null);
  const portRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const isMdf = activeFloor === 'B1';
  const allDevices = useMemo(() => Object.values(devices || {}), [devices]);

  const patchPanel = devices['PATCH-PANEL-01'];

  // Devices mounted in the rack for the active floor
  const rackDevices = useMemo(() => {
    const list: DeviceState[] = [];
    if (patchPanel) list.push(patchPanel);
    if (isMdf) {
      const swCore = devices['SW-CORE'];
      const router06 = devices['ROUTER-06'];
      const servers = allDevices.filter((d) => d.osMode === 'server' || d.type === 'server');
      if (swCore) list.push(swCore);
      if (router06) list.push(router06);
      list.push(...servers);
    } else {
      const floorSwitches = allDevices.filter(
        (d) => d.osMode === 'firmware' && (d.floor === activeFloor || d.deviceId.includes(activeFloor))
      );
      list.push(...floorSwitches);
    }
    return list;
  }, [allDevices, devices, isMdf, activeFloor, patchPanel]);

  const floorUps = useMemo(() => {
    const list = Object.values(upsUnits || {});
    return list.filter((u) => u.floor === activeFloor);
  }, [upsUnits, activeFloor]);

  const rackFaceplates = useMemo(() => {
    const floorFps = Object.values(faceplates || {}).filter(
      (f) => f.role === 'rack' && f.status === 'INSTALLED' && f.floor === activeFloor
    );
    if (floorFps.length > 0) return floorFps;
    return Object.values(faceplates || {}).filter((f) => f.role === 'rack' && f.status === 'INSTALLED');
  }, [faceplates, activeFloor]);

  const [selectedRackFpId, setSelectedRackFpId] = useState<string>('');
  const activeRackFp =
    rackFaceplates.find((f) => f.faceplateId === selectedRackFpId) || rackFaceplates[0] || null;

  const deptFaceplates = useMemo(
    () => Object.values(faceplates || {}).filter((f) => f.role === 'department'),
    [faceplates]
  );

  // Map PATCH-PANEL-01:ppX -> rear faceplate port info
  const rearPatchMap = useMemo(() => {
    const map = new Map<string, { rackFp: Faceplate; rackPort: FaceplatePort; incomingLabel: string }>();
    for (const rfp of Object.values(faceplates || {})) {
      if (rfp.role !== 'rack') continue;
      for (const rPort of Object.values(rfp.ports || {})) {
        if (!rPort.connectedTo || !rPort.connectedTo.startsWith('PATCH-PANEL-01:')) continue;
        const ppId = rPort.connectedTo.split(':')[1];
        let incomingLabel = 'Ducto libre';
        for (const dfp of deptFaceplates) {
          const match = Object.values(dfp.ports || {}).find(
            (p) => p.trunkPortId === rPort.portId && (!p.trunkFaceplateId || p.trunkFaceplateId === rfp.faceplateId)
          );
          if (match) {
            incomingLabel = `${dfp.label}:${match.portId} (${match.deviceId || 'Sin PC'})`;
            break;
          }
        }
        map.set(ppId, { rackFp: rfp, rackPort: rPort, incomingLabel });
      }
    }
    return map;
  }, [faceplates, deptFaceplates]);

  // Respect Esc to return to map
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
    if (el) {
      portRefs.current.set(key, el);
    } else {
      portRefs.current.delete(key);
    }
  };

  // Compute SVG cable lines between visible ports in front view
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
        if (!isPhysicalPort(iface) || !iface.connectedDeviceId || !iface.connectedPortId) continue;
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
        const x1 = rA.left - containerRect.left + rA.width / 2;
        const y1 = rA.top - containerRect.top + rA.height / 2;
        const x2 = rB.left - containerRect.left + rB.width / 2;
        const y2 = rB.top - containerRect.top + rB.height / 2;

        const sfp = isSfpPort(dev.deviceId, iface.portId) || isSfpPort(iface.connectedDeviceId, iface.connectedPortId);
        const color = sfp ? '#facc15' : iface.linkUp ? '#4ade80' : '#f59e0b';

        lines.push({
          key: pairKey,
          x1,
          y1,
          x2,
          y2,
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

  // Port Inspector data
  const inspectedDev = selectedPort ? devices[selectedPort.deviceId] : null;
  const inspectedIface =
    inspectedDev && selectedPort ? inspectedDev.interfaces?.[selectedPort.portId] || null : null;
  const inspectedIsSfp = selectedPort ? isSfpPort(selectedPort.deviceId, selectedPort.portId) : false;

  // Compatible free target ports for connecting from selectedPort
  const compatibleTargets = useMemo(() => {
    if (!selectedPort || !inspectedIface || inspectedIface.connectedDeviceId) return [];
    const results: Array<{ deviceId: string; portId: string; label: string; isSfp: boolean }> = [];
    // Allow connecting to devices in rackDevices, plus SW-CORE if on a floor IDF (for uplink <-> riser)
    const candidateDevices = [...rackDevices];
    if (!isMdf && devices['SW-CORE']) {
      candidateDevices.push(devices['SW-CORE']);
    }
    for (const dev of candidateDevices) {
      if (dev.deviceId === selectedPort.deviceId) continue;
      for (const iface of Object.values(dev.interfaces || {})) {
        if (!isPhysicalPort(iface) || iface.connectedDeviceId) continue;
        const targetSfp = isSfpPort(dev.deviceId, iface.portId);
        // Match SFP+ with SFP+ when either side is SFP+, or allow RJ45 <-> RJ45
        if (inspectedIsSfp !== targetSfp) continue;
        results.push({
          deviceId: dev.deviceId,
          portId: iface.portId,
          label: `${dev.deviceId}:${iface.portId}`,
          isSfp: targetSfp,
        });
      }
    }
    return results;
  }, [selectedPort, inspectedIface, inspectedIsSfp, rackDevices, isMdf, devices]);

  // Free rear faceplate ports available to patch onto a selected PATCH-PANEL-01 port
  const freeRearFaceplatePorts = useMemo(() => {
    const items: Array<{ faceplateId: string; label: string; portId: string }> = [];
    for (const rfp of rackFaceplates) {
      for (const pid of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']) {
        const rp = rfp.ports?.[pid];
        if (!rp || (!rp.connectedTo && rp.cableHealth > 0)) {
          items.push({ faceplateId: rfp.faceplateId, label: rfp.label, portId: pid });
        }
      }
    }
    return items;
  }, [rackFaceplates]);

  const freePatchPorts = useMemo(() => {
    if (!patchPanel) return [];
    return Object.values(patchPanel.interfaces || {}).filter(
      (pp) => !rearPatchMap.has(pp.portId)
    );
  }, [patchPanel, rearPatchMap]);

  const rackDeviceIds = useMemo(() => new Set(rackDevices.map((d) => d.deviceId)), [rackDevices]);

  const renderPortButton = (dev: DeviceState, iface: NetInterface, isRj45Jack = false) => {
    const sfp = isSfpPort(dev.deviceId, iface.portId);
    const connected = Boolean(iface.connectedDeviceId);
    const isPatchPanel = dev.deviceId === 'PATCH-PANEL-01';
    const isOtherFloor =
      isPatchPanel &&
      !isMdf &&
      connected &&
      iface.connectedDeviceId !== null &&
      !rackDeviceIds.has(iface.connectedDeviceId);

    const isSelected =
      selectedPort?.deviceId === dev.deviceId && selectedPort?.portId === iface.portId;
    const isLinkUp = iface.linkUp && !isOtherFloor;

    const borderColor = isSelected
      ? '#38bdf8'
      : sfp
        ? '#eab308'
        : isOtherFloor
          ? '#27303a'
          : isLinkUp
            ? '#22c55e'
            : connected
              ? '#f59e0b'
              : '#334155';

    const bgColor = isSelected
      ? 'rgba(56, 189, 248, 0.22)'
      : sfp
        ? 'rgba(234, 179, 8, 0.14)'
        : isOtherFloor
          ? '#0e1217'
          : isLinkUp
            ? 'rgba(34, 197, 94, 0.16)'
            : connected
              ? 'rgba(245, 158, 11, 0.14)'
              : '#090c10';

    const ledColor = isOtherFloor
      ? '#334155'
      : isLinkUp
        ? '#4ade80'
        : connected
          ? '#f59e0b'
          : sfp
            ? '#facc15'
            : '#475569';

    const tooltip = `${dev.deviceId}:${iface.portId} (${sfp ? 'SFP+ Fibra' : 'RJ45'}) — ${
      connected
        ? isOtherFloor
          ? `En uso por otro piso (${iface.connectedDeviceId}:${iface.connectedPortId})`
          : `Conectado a ${iface.connectedDeviceId}:${iface.connectedPortId}`
        : 'Libre'
    }`;

    if (isRj45Jack) {
      const shortNum = iface.portId.replace(/^pp/, '');
      return (
        <button
          key={iface.portId}
          ref={registerPortRef(dev.deviceId, iface.portId)}
          onClick={() => setSelectedPort({ deviceId: dev.deviceId, portId: iface.portId })}
          title={tooltip}
          className="mm-mono"
          style={{
            position: 'relative',
            width: '100%',
            height: 30,
            padding: '2px 1px',
            borderRadius: 3,
            border: `1px solid ${borderColor}`,
            background: bgColor,
            color: isOtherFloor ? '#64748b' : '#e2e8f0',
            fontSize: '0.58rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span
            style={{
              width: '70%',
              height: 3,
              borderRadius: 2,
              background: ledColor,
            }}
          />
          <span
            style={{
              width: '62%',
              height: 9,
              borderRadius: 1,
              background: '#050709',
              border: '1px solid #1e293b',
            }}
          />
          <span style={{ lineHeight: 1 }}>{shortNum}</span>
        </button>
      );
    }

    return (
      <button
        key={iface.portId}
        ref={registerPortRef(dev.deviceId, iface.portId)}
        onClick={() => setSelectedPort({ deviceId: dev.deviceId, portId: iface.portId })}
        title={tooltip}
        className="mm-mono"
        style={{
          position: 'relative',
          minWidth: 52,
          height: 30,
          padding: '3px 8px',
          borderRadius: 4,
          border: `1.5px solid ${borderColor}`,
          background: bgColor,
          color: '#e2e8f0',
          fontSize: '0.68rem',
          fontWeight: 700,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 5,
        }}
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: ledColor,
            flexShrink: 0,
          }}
        />
        <span>{iface.portId}</span>
      </button>
    );
  };

  const renderDeviceUnit = (dev: DeviceState, unitLabel: string) => {
    const physicalPorts = Object.values(dev.interfaces || {}).filter(isPhysicalPort);
    const vlanPorts = Object.values(dev.interfaces || {}).filter((i) => !isPhysicalPort(i));
    const isPassive = dev.osMode === 'passive' || dev.type === 'patch_panel';
    const isServer = dev.osMode === 'server' || dev.type === 'server';
    const isRouter = dev.type === 'router';
    const isSwitch = dev.type === 'switch';

    const rj45Ports = physicalPorts.filter((p) => !isSfpPort(dev.deviceId, p.portId));
    const sfpPorts = physicalPorts.filter((p) => isSfpPort(dev.deviceId, p.portId));

    const totalConnected = physicalPorts.filter((p) => p.connectedDeviceId).length;
    const floorConnected =
      isPassive && !isMdf
        ? physicalPorts.filter(
            (p) => p.connectedDeviceId && rackDeviceIds.has(p.connectedDeviceId)
          ).length
        : totalConnected;

    const renderRackEar = (side: 'left' | 'right', label?: string) => (
      <div
        className="mm-mono"
        style={{
          background: '#080a0d',
          borderRight: side === 'left' ? '1px solid #262e36' : undefined,
          borderLeft: side === 'right' ? '1px solid #262e36' : undefined,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 0',
          fontSize: '0.68rem',
          color: '#64748b',
          fontWeight: 700,
        }}
      >
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#1e293b', border: '1px solid #334155' }} />
        <span>{label || ''}</span>
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#1e293b', border: '1px solid #334155' }} />
      </div>
    );

    return (
      <div
        key={dev.deviceId}
        style={{
          display: 'grid',
          gridTemplateColumns: '38px 1fr 22px',
          gap: 0,
          background: 'linear-gradient(180deg, #14191f 0%, #0f1318 100%)',
          border: '1px solid #2a333d',
          borderRadius: 5,
          overflow: 'hidden',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)',
        }}
      >
        {/* Left Rack 19" Rail */}
        {renderRackEar('left', unitLabel)}

        {/* Device Front Panel */}
        <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {isPassive ? (
                <Cable size={16} color="#94a3b8" />
              ) : isServer ? (
                <Server size={16} color={dev.powered ? '#4ade80' : '#ef4444'} />
              ) : isRouter ? (
                <Router size={16} color={dev.powered ? '#38bdf8' : '#ef4444'} />
              ) : (
                <Cpu size={16} color={dev.powered ? '#38bdf8' : '#ef4444'} />
              )}
              <span className="mm-mono" style={{ fontWeight: 700, fontSize: '0.84rem', color: '#f1f5f9' }}>
                {dev.deviceId}
              </span>
              <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                {dev.name}
              </span>
              {!isPassive && (
                <span
                  className="mm-mono"
                  style={{
                    fontSize: '0.66rem',
                    padding: '2px 6px',
                    borderRadius: 4,
                    background: dev.powered ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)',
                    color: dev.powered ? '#4ade80' : '#f87171',
                    border: `1px solid ${dev.powered ? 'rgba(34,197,94,0.35)' : 'rgba(239,68,68,0.35)'}`,
                  }}
                >
                  {dev.powered ? 'PWR ON' : 'PWR OFF'}
                </span>
              )}
              {isPassive && (
                <span
                  className="mm-mono"
                  style={{
                    fontSize: '0.66rem',
                    padding: '2px 7px',
                    borderRadius: 4,
                    background: 'rgba(148,163,184,0.12)',
                    color: '#cbd5e1',
                    border: '1px solid rgba(148,163,184,0.28)',
                  }}
                >
                  {isMdf
                    ? `PASIVO · ${totalConnected}/${physicalPorts.length}`
                    : `PASIVO · ${floorConnected}/${physicalPorts.length} en ${activeFloor} (${totalConnected} total)`}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {!isPassive && (
                <button
                  className="btn-small mm-mono"
                  style={{ fontSize: '0.7rem', padding: '4px 8px', width: 'auto' }}
                  onClick={() => onAction('TOGGLE_POWER', { deviceId: dev.deviceId })}
                >
                  <Power size={12} /> {dev.powered ? 'Apagar' : 'Encender'}
                </button>
              )}
              {isServer && (
                <button
                  className="btn-small mm-btn-primary mm-mono"
                  style={{ fontSize: '0.7rem', padding: '4px 9px', width: 'auto' }}
                  onClick={() => onSelectDevice(dev.deviceId)}
                >
                  <Terminal size={12} /> Abrir OS
                </button>
              )}
              {!isPassive && (
                <button
                  className="btn-small mm-mono"
                  style={{ fontSize: '0.7rem', padding: '4px 8px', width: 'auto' }}
                  onClick={() => (onInspectHardware ? onInspectHardware(dev.deviceId) : onSelectDevice(dev.deviceId))}
                >
                  <HardDrive size={12} /> Hardware/BIOS
                </button>
              )}
            </div>
          </div>

          {/* Ports Chassis */}
          {isPassive ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(24, minmax(0, 1fr))',
                  gap: 3,
                }}
              >
                {rj45Ports.slice(0, 24).map((iface) => renderPortButton(dev, iface, true))}
              </div>
              {rj45Ports.length > 24 && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(24, minmax(0, 1fr))',
                    gap: 3,
                  }}
                >
                  {rj45Ports.slice(24, 48).map((iface) => renderPortButton(dev, iface, true))}
                </div>
              )}
            </div>
          ) : isSwitch ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              {/* RJ45 Access Ports on Left */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, flex: 1, minWidth: 0 }}>
                {rj45Ports.map((iface) => renderPortButton(dev, iface, false))}
              </div>

              {/* SFP+ Uplink Block on Right */}
              {sfpPorts.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 8px',
                    borderRadius: 6,
                    border: '1px solid rgba(234, 179, 8, 0.55)',
                    background: 'rgba(234, 179, 8, 0.08)',
                    flexShrink: 0,
                  }}
                >
                  <span className="mm-mono" style={{ fontSize: '0.62rem', fontWeight: 700, color: '#facc15' }}>
                    SFP+
                  </span>
                  {sfpPorts.map((iface) => renderPortButton(dev, iface, false))}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {physicalPorts.map((iface) => renderPortButton(dev, iface, false))}
            </div>
          )}

          {isRouter && vlanPorts.length > 0 && (
            <div className="mm-mono" style={{ fontSize: '0.68rem', color: '#64748b' }}>
              Subinterfaces lógicas (no físicas):{' '}
              {vlanPorts.map((v) => `${v.portId}=${v.ip || 'sin IP'}`).join(' · ')}
            </div>
          )}
        </div>

        {/* Right Rack 19" Rail */}
        {renderRackEar('right')}
      </div>
    );
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 950,
        background: '#080a0c',
        display: 'flex',
        flexDirection: 'column',
        color: '#f1f5f9',
      }}
    >
      {/* Top Bar */}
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
          <button className="btn-small mm-mono" onClick={onClose} style={{ padding: '7px 12px' }}>
            <ArrowLeft size={15} /> Volver al mapa (Esc)
          </button>
          <div>
            <h2 className="mm-mono" style={{ margin: 0, fontSize: '1.02rem', color: '#f8fafc' }}>
              {isMdf ? 'MDF PRINCIPAL — RACK 12U (B1)' : `CUARTO IDF — RACK PISO ${activeFloor}`}
            </h2>
            <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              Vista interactiva de unidades U, parcheo de cables y energía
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

          <div
            style={{
              display: 'inline-flex',
              background: '#13171d',
              border: '1px solid #262e36',
              borderRadius: 6,
              padding: 3,
              gap: 4,
            }}
          >
            <button
              className={`btn-small mm-mono ${viewMode === 'front' ? 'mm-btn-primary' : ''}`}
              onClick={() => setViewMode('front')}
              style={{ padding: '6px 14px' }}
            >
              Frontal
            </button>
            <button
              className={`btn-small mm-mono ${viewMode === 'rear' ? 'mm-btn-primary' : ''}`}
              onClick={() => setViewMode('rear')}
              style={{ padding: '6px 14px' }}
            >
              Trasera
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <div
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 360px',
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        {/* Left: Rack Cabinet */}
        <div style={{ padding: 20, overflowY: 'auto', position: 'relative' }}>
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
                gap: 10,
              }}
            >
              {/* Legend */}
              <div
                className="mm-mono"
                style={{
                  display: 'flex',
                  gap: 14,
                  fontSize: '0.7rem',
                  color: '#94a3b8',
                  borderBottom: '1px solid #1c222a',
                  paddingBottom: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#4ade80' }} /> RJ45 Link UP
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#f59e0b' }} /> Conectado (Sin enlace)
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#facc15' }} /> SFP+ / Fibra
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#475569' }} /> Puerto Libre
                </span>
              </div>

              {rackDevices.map((dev, idx) => {
                const uLabel = dev.type === 'server' ? `${idx + 1}U-${idx + 2}U` : `${idx + 1}U`;
                return renderDeviceUnit(dev, uLabel);
              })}

              {/* SVG Cable Overlay */}
              <svg
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  pointerEvents: 'none',
                  overflow: 'visible',
                  zIndex: 4,
                }}
              >
                {svgLines.map((line) => {
                  const midX = (line.x1 + line.x2) / 2;
                  const curveOffset = Math.max(28, Math.abs(line.y2 - line.y1) * 0.35);
                  const d = `M ${line.x1} ${line.y1} C ${midX + curveOffset} ${line.y1}, ${
                    midX - curveOffset
                  } ${line.y2}, ${line.x2} ${line.y2}`;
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
            /* Rear View */
            <div
              style={{
                maxWidth: 980,
                margin: '0 auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}
            >
              {/* Wall Faceplates -> Patch Panel Rear Termination */}
              <div
                style={{
                  background: '#0d1116',
                  border: '1px solid #262e36',
                  borderRadius: 8,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <h3 className="mm-mono" style={{ margin: 0, fontSize: '0.9rem', color: '#f1f5f9' }}>
                      PARTE TRASERA — TERMINACIÓN FACEPLATE DE PARED → PATCH-PANEL-01
                    </h3>
                    <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                      Conecta los ductos de pared ({activeFloor}) a puertos libres del Patch Panel
                    </span>
                  </div>
                  {rackFaceplates.length > 0 && (
                    <select
                      className="clean-input mm-mono"
                      style={{ fontSize: '0.76rem', padding: '5px 10px' }}
                      value={activeRackFp?.faceplateId || ''}
                      onChange={(e) => setSelectedRackFpId(e.target.value)}
                    >
                      {rackFaceplates.map((rf) => (
                        <option key={rf.faceplateId} value={rf.faceplateId}>
                          {rf.label} ({rf.faceplateId} · {rf.floor})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {!activeRackFp ? (
                  <div className="mm-mono" style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    No hay Faceplates de salida instalados en este piso.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {(() => {
                      let freeRowCursor = 0;
                      return ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((pid) => {
                        const rPort: FaceplatePort = activeRackFp.ports?.[pid] || {
                          portId: pid,
                          deviceId: null,
                          connectedTo: null,
                          cableHealth: 100,
                          trunkFaceplateId: null,
                          trunkPortId: null,
                        };
                        const connectedPpId = rPort.connectedTo?.startsWith('PATCH-PANEL-01:')
                          ? rPort.connectedTo.split(':')[1]
                          : null;
                        const ppToSwitch = connectedPpId
                          ? patchPanel?.interfaces?.[connectedPpId]?.connectedDeviceId
                          : null;

                        let incomingLabel = 'Ducto libre';
                        for (const dfp of deptFaceplates) {
                          const match = Object.values(dfp.ports || {}).find(
                            (p) =>
                              p.trunkPortId === pid &&
                              (!p.trunkFaceplateId || p.trunkFaceplateId === activeRackFp.faceplateId)
                          );
                          if (match) {
                            incomingLabel = `${dfp.label}:${match.portId} (${match.deviceId || 'Sin PC'})`;
                            break;
                          }
                        }

                        const suggestedFreePp =
                          !connectedPpId && rPort.cableHealth > 0
                            ? freePatchPorts[freeRowCursor++] || freePatchPorts[0]
                            : undefined;
                        const chosenPpId =
                          selectedRearPatchByPort[pid] &&
                          freePatchPorts.some((p) => p.portId === selectedRearPatchByPort[pid])
                            ? selectedRearPatchByPort[pid]
                            : suggestedFreePp?.portId || '';

                        return (
                          <div
                            key={pid}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 12,
                              padding: '10px 12px',
                              background: '#13171d',
                              border: '1px solid #242b33',
                              borderRadius: 6,
                            }}
                          >
                            <div className="mm-mono" style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: '0.82rem',
                                  fontWeight: 700,
                                  color: '#f1f5f9',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {activeRackFp.label}:{pid.toUpperCase()} ← {incomingLabel}
                              </div>
                              <div style={{ fontSize: '0.72rem', color: '#94a3b8', whiteSpace: 'nowrap' }}>
                                {rPort.cableHealth <= 0
                                  ? 'Cable dañado (0%)'
                                  : connectedPpId
                                    ? `Patcheado a PATCH-PANEL-01:${connectedPpId}${ppToSwitch ? ` → ${ppToSwitch}` : ' (sin switch)'}`
                                    : 'Sin conexión hacia PATCH-PANEL-01'}
                              </div>
                            </div>

                            {connectedPpId ? (
                              <button
                                className="btn-warn mm-mono"
                                style={{
                                  width: 'auto',
                                  flexShrink: 0,
                                  whiteSpace: 'nowrap',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  fontSize: '0.74rem',
                                }}
                                onClick={() =>
                                  onAction('DISCONNECT_RACK_FACEPLATE_PATCH', {
                                    rackFaceplateId: activeRackFp.faceplateId,
                                    rackPortId: pid,
                                  })
                                }
                              >
                                <Unplug size={13} /> Desconectar {connectedPpId}
                              </button>
                            ) : chosenPpId && rPort.cableHealth > 0 ? (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                                <select
                                  className="clean-input mm-mono"
                                  style={{ fontSize: '0.72rem', padding: '5px 7px', width: 'auto' }}
                                  value={chosenPpId}
                                  onChange={(e) =>
                                    setSelectedRearPatchByPort((prev) => ({ ...prev, [pid]: e.target.value }))
                                  }
                                >
                                  {freePatchPorts.map((pp) => (
                                    <option key={pp.portId} value={pp.portId}>
                                      {pp.portId}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  className="btn-small mm-btn-primary mm-mono"
                                  style={{
                                    width: 'auto',
                                    flexShrink: 0,
                                    whiteSpace: 'nowrap',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    fontSize: '0.74rem',
                                    padding: '6px 11px',
                                  }}
                                  onClick={() =>
                                    onAction('CONNECT_RACK_FACEPLATE_PATCH', {
                                      rackFaceplateId: activeRackFp.faceplateId,
                                      rackPortId: pid,
                                      patchPortId: chosenPpId,
                                    })
                                  }
                                >
                                  <Cable size={13} /> Conectar a {chosenPpId}
                                </button>
                              </div>
                            ) : (
                              <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#64748b', whiteSpace: 'nowrap', flexShrink: 0 }}>
                                {rPort.cableHealth <= 0 ? 'Cable dañado' : 'Sin puertos libres'}
                              </span>
                            )}
                          </div>
                        );
                      });
                    })()}
                  </div>
                )}
              </div>

              {/* Rear Power / PDU / UPS Panel */}
              <div
                style={{
                  background: '#0d1116',
                  border: '1px solid #262e36',
                  borderRadius: 8,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <h3 className="mm-mono" style={{ margin: 0, fontSize: '0.9rem', color: '#f1f5f9' }}>
                  ENERGÍA TRASERA (PDU / UPS / CONSOLA VGA)
                </h3>

                {floorUps.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {floorUps.map((ups) => (
                      <div
                        key={ups.upsId}
                        className="mm-mono"
                        style={{
                          padding: '8px 12px',
                          background: '#13171d',
                          border: '1px solid #2a333d',
                          borderRadius: 6,
                          fontSize: '0.75rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <BatteryCharging size={15} color={ups.status === 'ONLINE' ? '#4ade80' : '#f59e0b'} />
                        <span>
                          <strong>{ups.upsId}</strong> ({ups.label}) · {ups.status} · {ups.batteryPct.toFixed(0)}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {rackDevices
                    .filter((d) => d.osMode !== 'passive' && d.type !== 'patch_panel')
                    .map((dev) => (
                      <div
                        key={dev.deviceId}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 12px',
                          background: '#13171d',
                          border: '1px solid #242b33',
                          borderRadius: 6,
                        }}
                      >
                        <div className="mm-mono" style={{ fontSize: '0.78rem' }}>
                          <strong>{dev.deviceId}</strong> · Temp: {dev.cpuTempC.toFixed(1)}°C
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            className="btn-small mm-mono"
                            onClick={() => onAction('TOGGLE_PDU', { deviceId: dev.deviceId })}
                          >
                            <Plug size={12} /> PDU: {dev.pduConnected ? 'Conectado' : 'Desconectado'}
                          </button>
                          <button
                            className="btn-small mm-mono"
                            onClick={() => onAction('TOGGLE_VGA', { deviceId: dev.deviceId })}
                          >
                            <Monitor size={12} /> VGA: {dev.vgaConnected ? 'Conectado' : 'Libre'}
                          </button>
                          <button
                            className={`btn-small mm-mono ${dev.powered ? 'power-on' : 'power-off'}`}
                            onClick={() => onAction('TOGGLE_POWER', { deviceId: dev.deviceId })}
                          >
                            <Zap size={12} /> {dev.powered ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Port Inspector Side Panel */}
        <aside
          style={{
            background: '#0d1014',
            borderLeft: '1px solid #1e252d',
            padding: 16,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div className="mm-mono" style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: 700 }}>
            INSPECTOR DE PUERTO
          </div>

          {!selectedPort || !inspectedIface ? (
            <div className="mm-mono" style={{ fontSize: '0.78rem', color: '#64748b', lineHeight: 1.5 }}>
              Haz clic en cualquier puerto del Patch Panel, Switch, Router o Servidor en la vista frontal para ver su estado y conectar o desconectar cables.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  padding: 12,
                  background: '#13171d',
                  border: '1px solid #262e36',
                  borderRadius: 8,
                }}
              >
                <div className="mm-mono" style={{ fontSize: '0.88rem', fontWeight: 700, color: '#f8fafc' }}>
                  {selectedPort.deviceId}:{selectedPort.portId}
                </div>
                <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 4 }}>
                  Medio: <strong style={{ color: inspectedIsSfp ? '#facc15' : '#38bdf8' }}>
                    {inspectedIsSfp ? 'SFP+ / Fibra' : 'RJ45 Cobre'}
                  </strong>
                </div>
                <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                  Enlace:{' '}
                  <strong style={{ color: inspectedIface.linkUp ? '#4ade80' : '#f59e0b' }}>
                    {inspectedIface.linkUp ? 'UP' : 'DOWN'}
                  </strong>
                </div>
                {inspectedIface.ip && (
                  <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                    IP: {inspectedIface.ip}
                  </div>
                )}
              </div>

              {/* Front Patch Connection */}
              <div
                style={{
                  padding: 12,
                  background: '#13171d',
                  border: '1px solid #262e36',
                  borderRadius: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#cbd5e1', fontWeight: 700 }}>
                  CONEXIÓN FRONTAL
                </div>

                {inspectedIface.connectedDeviceId ? (
                  <>
                    <div className="mm-mono" style={{ fontSize: '0.78rem', color: '#4ade80' }}>
                      Conectado a:{' '}
                      <strong>
                        {inspectedIface.connectedDeviceId}:{inspectedIface.connectedPortId}
                      </strong>
                    </div>
                    <button
                      className="btn-warn mm-mono"
                      style={{ fontSize: '0.75rem' }}
                      onClick={() =>
                        onAction('DISCONNECT_CABLE', {
                          deviceId: selectedPort.deviceId,
                          portId: selectedPort.portId,
                        })
                      }
                    >
                      <Unplug size={13} /> Desconectar cable
                    </button>
                  </>
                ) : (
                  <>
                    <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                      Estado: <strong>Libre</strong>. Selecciona un puerto destino compatible:
                    </div>
                    {compatibleTargets.length === 0 ? (
                      <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        No hay puertos {inspectedIsSfp ? 'SFP+' : 'RJ45'} libres compatibles en este rack.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 240, overflowY: 'auto' }}>
                        {compatibleTargets.map((t) => (
                          <button
                            key={t.label}
                            className="mm-btn mm-btn-primary mm-mono"
                            style={{
                              justifyContent: 'space-between',
                              padding: '6px 10px',
                              fontSize: '0.73rem',
                            }}
                            onClick={() =>
                              onAction('CONNECT_CABLE', {
                                devA: selectedPort.deviceId,
                                portA: selectedPort.portId,
                                devB: t.deviceId,
                                portB: t.portId,
                              })
                            }
                          >
                            <span>{t.label}</span>
                            <Cable size={13} />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Rear Faceplate Termination when inspecting PATCH-PANEL-01 */}
              {selectedPort.deviceId === 'PATCH-PANEL-01' && (
                <div
                  style={{
                    padding: 12,
                    background: '#13171d',
                    border: '1px solid #262e36',
                    borderRadius: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#cbd5e1', fontWeight: 700 }}>
                    TERMINACIÓN TRASERA (FACEPLATE)
                  </div>
                  {(() => {
                    const rear = rearPatchMap.get(selectedPort.portId);
                    if (rear) {
                      return (
                        <>
                          <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#38bdf8' }}>
                            {rear.rackFp.label}:{rear.rackPort.portId} ← {rear.incomingLabel}
                          </div>
                          <button
                            className="btn-warn mm-mono"
                            style={{ fontSize: '0.73rem' }}
                            onClick={() =>
                              onAction('DISCONNECT_RACK_FACEPLATE_PATCH', {
                                rackFaceplateId: rear.rackFp.faceplateId,
                                rackPortId: rear.rackPort.portId,
                              })
                            }
                          >
                            <Unplug size={13} /> Desconectar Faceplate
                          </button>
                        </>
                      );
                    }
                    if (freeRearFaceplatePorts.length === 0) {
                      return (
                        <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          Sin puertos de Faceplate libres en este piso.
                        </div>
                      );
                    }
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 160, overflowY: 'auto' }}>
                        {freeRearFaceplatePorts.map((fpItem) => (
                          <button
                            key={`${fpItem.faceplateId}:${fpItem.portId}`}
                            className="btn-small mm-mono"
                            style={{ justifyContent: 'space-between', padding: '5px 9px', fontSize: '0.72rem' }}
                            onClick={() =>
                              onAction('CONNECT_RACK_FACEPLATE_PATCH', {
                                rackFaceplateId: fpItem.faceplateId,
                                rackPortId: fpItem.portId,
                                patchPortId: selectedPort.portId,
                              })
                            }
                          >
                            <span>
                              {fpItem.label}:{fpItem.portId}
                            </span>
                            <Cable size={12} />
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
