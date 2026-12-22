import React from 'react';
import { Cable, Cpu, HardDrive, Power, Router, Server, Terminal } from 'lucide-react';
import { AssetTrace, DeviceState, PendingUsb } from '../../../types/simulation';
import { isFiberPort, isFrontPhysicalPort, RearPatchInfo, SelectedRackPort } from './rackHelpers';
import { RackEar, RackPortButton } from './RackPortButton';
import { RackPatchPanelFront } from './RackPatchPanel';
import { RackOdfFront } from './RackOdfUnit';
import { RackSwCoreFront } from './RackSwCoreUnit';
import { RackIdfSwitchFront } from './RackIdfSwitchUnit';
import { RackRouterFront } from './RackRouterUnit';
import { RackServerFront } from './RackServerUnit';
import { RackFirewallFront } from './RackFirewallUnit';

interface RackDeviceUnitProps {
  dev: DeviceState;
  unitLabel: string;
  selectedPort: SelectedRackPort | null;
  rearPatchMap?: Map<string, RearPatchInfo>;
  allDevices?: DeviceState[];
  bagDisks?: AssetTrace[];
  pendingUsb?: PendingUsb | null;
  onSelectUsb?: (usb: PendingUsb | null) => void;
  onClearUsb?: () => void;
  registerPortRef: (deviceId: string, portId: string) => (el: HTMLButtonElement | null) => void;
  onSelectPort: (port: SelectedRackPort) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onSelectDevice: (deviceId: string) => void;
  onInspectHardware?: (deviceId: string) => void;
}

/**
 * Renders a front-facing rack-mounted unit (Patch Panel, ODF, Switch, Router, or Server).
 */
export const RackDeviceUnit: React.FC<RackDeviceUnitProps> = ({
  dev,
  unitLabel,
  selectedPort,
  rearPatchMap,
  allDevices = [],
  bagDisks = [],
  pendingUsb,
  onSelectUsb,
  onClearUsb,
  registerPortRef,
  onSelectPort,
  onAction,
  onSelectDevice,
  onInspectHardware,
}) => {
  const frontPorts = Object.values(dev.interfaces || {}).filter(isFrontPhysicalPort);
  const vlanPorts = Object.values(dev.interfaces || {}).filter(
    (i) => i.portId.startsWith('vlan') || i.media === 'LOGICAL_VLAN'
  );
  const isPatchPanel = dev.type === 'patch_panel';
  if (isPatchPanel) {
    return (
      <RackPatchPanelFront
        dev={dev}
        unitLabel={unitLabel}
        selectedPort={selectedPort}
        rearPatchMap={rearPatchMap}
        registerPortRef={registerPortRef}
        onSelectPort={onSelectPort}
      />
    );
  }
  const isOdf = dev.type === 'odf';
  if (isOdf) {
    const portCount = dev.floor === 'B1' || dev.deviceId === 'ODF-B1' ? 12 : 6;
    return (
      <RackOdfFront
        dev={dev}
        unitLabel={unitLabel}
        portCount={portCount}
        selectedPort={selectedPort}
        allDevices={allDevices}
        registerPortRef={registerPortRef}
        onSelectPort={onSelectPort}
      />
    );
  }
  const isPassive = dev.osMode === 'passive' || isPatchPanel || isOdf;
  const isFirewall = dev.type === 'firewall' || dev.deviceId === 'FW-01';
  if (isFirewall) {
    return (
      <RackFirewallFront
        dev={dev}
        unitLabel={unitLabel}
        selectedPort={selectedPort}
        registerPortRef={registerPortRef}
        onSelectPort={onSelectPort}
      />
    );
  }
  const isServer = dev.osMode === 'server' || dev.type === 'server';
  if (isServer) {
    return (
      <RackServerFront
        dev={dev}
        unitLabel={unitLabel}
        bagDisks={bagDisks}
        pendingUsb={pendingUsb}
        onSelectUsb={onSelectUsb}
        onClearUsb={onClearUsb}
        registerPortRef={registerPortRef}
        onAction={onAction}
      />
    );
  }
  const isRouter = dev.type === 'router';
  if (isRouter) {
    return (
      <RackRouterFront
        dev={dev}
        unitLabel={unitLabel}
        selectedPort={selectedPort}
        registerPortRef={registerPortRef}
        onSelectPort={onSelectPort}
      />
    );
  }
  const isSwitch = dev.type === 'switch';
  if (isSwitch && dev.deviceId === 'SW-CORE') {
    return (
      <RackSwCoreFront
        dev={dev}
        unitLabel={unitLabel}
        selectedPort={selectedPort}
        rearPatchMap={rearPatchMap}
        registerPortRef={registerPortRef}
        onSelectPort={onSelectPort}
      />
    );
  }
  if (isSwitch) {
    return (
      <RackIdfSwitchFront
        dev={dev}
        unitLabel={unitLabel}
        selectedPort={selectedPort}
        rearPatchMap={rearPatchMap}
        registerPortRef={registerPortRef}
        onSelectPort={onSelectPort}
        onAction={onAction}
      />
    );
  }

  const rj45Ports = frontPorts.filter((p) => !isFiberPort(p));
  const fiberPorts = frontPorts.filter((p) => isFiberPort(p));
  const activeCount = frontPorts.filter((p) => p.linkUp).length;
  const pluggedCount = frontPorts.filter((p) => Boolean(p.connectedDeviceId)).length;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '42px 1fr 22px',
        background: 'linear-gradient(180deg, #14191f 0%, #0f1318 100%)',
        border: isOdf ? '1px solid rgba(234, 179, 8, 0.4)' : '1px solid #2a333d',
        borderRadius: 5,
        overflow: 'hidden',
      }}
    >
      <RackEar side="left" label={unitLabel} />

      <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {isPassive ? (
              <Cable size={16} color={isOdf ? '#facc15' : '#94a3b8'} />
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
            {!isPassive ? (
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
            ) : (
              <span
                className="mm-mono"
                style={{
                  fontSize: '0.66rem',
                  padding: '2px 7px',
                  borderRadius: 4,
                  background: isOdf ? 'rgba(234,179,8,0.12)' : 'rgba(148,163,184,0.12)',
                  color: isOdf ? '#fde047' : '#cbd5e1',
                  border: `1px solid ${isOdf ? 'rgba(234,179,8,0.35)' : 'rgba(148,163,184,0.28)'}`,
                }}
              >
                {isOdf
                  ? `ODF FIBRA · ${activeCount}/${frontPorts.length} UP`
                  : `PASIVO · ${activeCount}/${frontPorts.length} UP (${pluggedCount} patcheados)`}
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
            <button
              className="btn-small mm-mono"
              style={{ fontSize: '0.68rem', padding: '4px 7px', width: 'auto' }}
              onClick={() => onAction('UNMOUNT_DEVICE', { deviceId: dev.deviceId })}
              title="Desmontar del rack"
            >
              Desmontar
            </button>
          </div>
        </div>

        {isPatchPanel ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(24, minmax(0, 1fr))', gap: 3 }}>
              {rj45Ports.slice(0, 24).map((iface) => (
                <RackPortButton
                  key={iface.portId}
                  dev={dev}
                  iface={iface}
                  isRj45Jack={true}
                  selectedPort={selectedPort}
                  registerPortRef={registerPortRef}
                  onSelectPort={onSelectPort}
                />
              ))}
            </div>
            {rj45Ports.length > 24 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(24, minmax(0, 1fr))', gap: 3 }}>
                {rj45Ports.slice(24, 48).map((iface) => (
                  <RackPortButton
                    key={iface.portId}
                    dev={dev}
                    iface={iface}
                    isRj45Jack={true}
                    selectedPort={selectedPort}
                    registerPortRef={registerPortRef}
                    onSelectPort={onSelectPort}
                  />
                ))}
              </div>
            )}
          </div>
        ) : isSwitch ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, flex: 1, minWidth: 0 }}>
              {rj45Ports.map((iface) => (
                <RackPortButton
                  key={iface.portId}
                  dev={dev}
                  iface={iface}
                  selectedPort={selectedPort}
                  registerPortRef={registerPortRef}
                  onSelectPort={onSelectPort}
                />
              ))}
            </div>
            {fiberPorts.length > 0 && (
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
                {fiberPorts.map((iface) => (
                  <RackPortButton
                    key={iface.portId}
                    dev={dev}
                    iface={iface}
                    selectedPort={selectedPort}
                    registerPortRef={registerPortRef}
                    onSelectPort={onSelectPort}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {frontPorts.map((iface) => (
              <RackPortButton
                key={iface.portId}
                dev={dev}
                iface={iface}
                selectedPort={selectedPort}
                registerPortRef={registerPortRef}
                onSelectPort={onSelectPort}
              />
            ))}
          </div>
        )}

        {isRouter && vlanPorts.length > 0 && (
          <div className="mm-mono" style={{ fontSize: '0.68rem', color: '#64748b' }}>
            Subinterfaces lógicas (no físicas): {vlanPorts.map((v) => `${v.portId}=${v.ip || 'sin IP'}`).join(' · ')}
          </div>
        )}
      </div>

      <RackEar side="right" />
    </div>
  );
};
