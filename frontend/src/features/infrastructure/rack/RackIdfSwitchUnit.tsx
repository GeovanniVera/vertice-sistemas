import React, { useMemo } from 'react';
import { Power, Unplug } from 'lucide-react';
import { DeviceState, NetInterface } from '../../../types/simulation';
import { RackChassisFrame } from '../../../components/hardware/RackChassisFrame';
import { getDevicePowerPresentation, RearPatchInfo, SelectedRackPort } from './rackHelpers';
import { DevicePowerInlets, Rj45Jack } from './PhysicalConnectors';
import { SwitchL2Panel } from './SwitchL2Panel';
import './RackSwCoreUnit.css';

function getPortIndex(portId: string): number {
  const n = Number.parseInt(portId.replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : 999;
}

interface RackIdfSwitchFrontProps {
  dev: DeviceState;
  unitLabel: string;
  selectedPort: SelectedRackPort | null;
  rearPatchMap?: Map<string, RearPatchInfo>;
  registerPortRef: (deviceId: string, portId: string) => (el: HTMLButtonElement | null) => void;
  onSelectPort: (port: SelectedRackPort) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onOpenConsole?: (deviceId: string) => void;
}

export const RackIdfSwitchFront: React.FC<RackIdfSwitchFrontProps> = ({
  dev,
  unitLabel,
  selectedPort,
  rearPatchMap,
  registerPortRef,
  onSelectPort,
  onAction,
  onOpenConsole,
}) => {
  const pwr = getDevicePowerPresentation(dev);
  const isPowered = pwr.isOn;
  const sysLedCls = pwr.ledTone === 'green' ? ' ok' : pwr.ledTone === 'amber' ? ' x' : '';

  const copperPorts = useMemo(() => {
    const existing = Object.values(dev.interfaces || {}).filter(
      (i) => i.media === 'COPPER_RJ45' || i.portId.startsWith('p')
    );
    const count = existing.length > 24 || dev.deviceId === 'IDF-P1' ? 48 : 24;
    const list: NetInterface[] = [];
    for (let i = 1; i <= count; i++) {
      const pid = `p${i}`;
      list.push(
        dev.interfaces?.[pid] || {
          portId: pid,
          side: 'FRONT',
          media: 'COPPER_RJ45',
          hasSfpModule: false,
          mac: `02:00:00:01:00:${i.toString(16).padStart(2, '0')}`,
          subnetMask: '255.255.255.0',
          linkUp: false,
          cableAttached: false,
        }
      );
    }
    return list;
  }, [dev.interfaces, dev.deviceId]);

  const uplinkPorts = useMemo(() => {
    const list = Object.values(dev.interfaces || {})
      .filter((i) => i.media === 'FIBER_LC' || i.portId === 'uplink' || i.portId.startsWith('sfp'))
      .sort((a, b) => getPortIndex(a.portId) - getPortIndex(b.portId));
    if (list.length > 0) return list;
    return [
      {
        portId: 'uplink',
        side: 'FRONT',
        media: 'FIBER_LC',
        hasSfpModule: true,
        mac: '02:00:00:01:00:00',
        subnetMask: '255.255.255.0',
        linkUp: false,
        cableAttached: false,
      } as NetInterface,
    ];
  }, [dev.interfaces]);

  return (
    <div style={{ minWidth: 0 }}>
      <RackChassisFrame
        uHeight={1}
        side="front"
        label={`${dev.deviceId} · Switch Acceso IDF (${copperPorts.length}P)`}
        uLabel={unitLabel}
        specs={`${copperPorts.length}x 1GbE · SFP+ Uplink`}
        statusBadge={
          <span
            className="mm-mono"
            style={{ fontSize: '9.5px', fontWeight: 700, padding: '2px 7px', borderRadius: 4, ...pwr.badgeStyle }}
          >
            {pwr.label}
          </span>
        }
      >
        <div className="swc-chasis" style={{ background: 'transparent', border: 0, padding: '2px 0', minHeight: 0 }}>
          <div className="swc-sys mm-mono">
            <div className="swc-sys-row">
              <i className={`swc-led${sysLedCls}`} />
              <span>SYST</span>
            </div>
            <div className="swc-sys-row">
              <i className={`swc-led${pwr.hasAC ? ' ok' : ''}`} />
              <span>PWR</span>
            </div>
            <Rj45Jack
            size="sm"
            isConsole
            connected={false}
            selected={false}
            cableColor="#2f8fe0"
            onClick={() => isPowered && onOpenConsole?.(dev.deviceId)}
            title="Consola Serial RJ45 — Clic para abrir terminal CLI"
          />
        </div>

        <div
          className="swc-puertos"
          style={{
            gridTemplateColumns: copperPorts.length > 24
              ? 'repeat(24, minmax(22px, 1fr))'
              : 'repeat(12, minmax(28px, 1fr))',
          }}
        >
          {copperPorts.map((iface) => {
            const idx = getPortIndex(iface.portId);
            const isSelected =
              selectedPort?.deviceId === dev.deviceId && selectedPort?.portId === iface.portId;
            const directWall = rearPatchMap?.get(`${dev.deviceId}:${iface.portId}`);
            const hasCable = Boolean(iface.connectedDeviceId || directWall);
            const stpBlocking = iface.stpState === 'BLOCKING';
            const l2Summary =
              iface.switchportMode === 'TRUNK'
                ? `TRUNK [${iface.allowedVlans || '1'}]`
                : `ACCESS VLAN ${iface.accessVlan ?? 1}`;

            return (
              <Rj45Jack
                key={iface.portId}
                buttonRef={registerPortRef(dev.deviceId, iface.portId)}
                size="sm"
                showLed
                selected={isSelected}
                connected={hasCable}
                cableColor={directWall ? '#ffb347' : undefined}
                linkUp={Boolean(isPowered && !stpBlocking && iface.linkUp)}
                warn={Boolean((isPowered && stpBlocking) || (isPowered && hasCable && !iface.linkUp && !directWall) || directWall)}
                label={String(idx)}
                onClick={() => onSelectPort({ deviceId: dev.deviceId, portId: iface.portId })}
                title={`${iface.portId} · ${l2Summary} · STP ${iface.stpState || 'FORWARDING'}${
                  iface.connectedDeviceId
                    ? ` → ${iface.connectedDeviceId}:${iface.connectedPortId}`
                    : directWall
                      ? ` ← ${directWall.rackFp.label}:${directWall.rackPort.portId} (Conexión directa sin Patch Panel)`
                      : ' (Libre)'
                }`}
              />
            );
          })}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center', flexShrink: 0 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {uplinkPorts.map((iface) => {
              const isSelected =
                selectedPort?.deviceId === dev.deviceId && selectedPort?.portId === iface.portId;
              const hasMod = Boolean(iface.hasSfpModule);
              const hasFiber = Boolean(iface.connectedDeviceId);
              const stpBlocking = iface.stpState === 'BLOCKING';
              const ledCls = !isPowered ? '' : hasFiber ? (hasMod && iface.linkUp && !stpBlocking ? 'ok' : 'x') : '';
              const l2Summary =
                iface.switchportMode === 'TRUNK'
                  ? `TRUNK [${iface.allowedVlans || '1'}]`
                  : `ACCESS VLAN ${iface.accessVlan ?? 1}`;

              return (
                <button
                  key={iface.portId}
                  ref={registerPortRef(dev.deviceId, iface.portId)}
                  type="button"
                  className={`swc-p mm-mono${isSelected ? ' sel' : ''}`}
                  onClick={() => onSelectPort({ deviceId: dev.deviceId, portId: iface.portId })}
                  title={`${iface.portId} · ${l2Summary} · STP ${iface.stpState || 'FORWARDING'}${hasMod ? ' (SFP+ SX)' : ' (Sin módulo SFP+)'}${hasFiber ? ` → ${iface.connectedDeviceId}:${iface.connectedPortId}` : ''}`}
                >
                  <i className={`swc-led ${ledCls}`} />
                  <span
                    className="swc-jack"
                    style={{
                      width: 36,
                      background: hasMod ? '#8d949b' : '#000',
                      borderTop: `6px solid ${hasFiber ? '#19c3c9' : '#333'}`,
                    }}
                  />
                  <span>UPLINK</span>
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="btn-small mm-mono"
              disabled={!pwr.hasAC}
              style={{ padding: '3px 6px', fontSize: '9px', opacity: pwr.hasAC ? 1 : 0.4, cursor: pwr.hasAC ? 'pointer' : 'not-allowed' }}
              onClick={() => onAction('TOGGLE_POWER', { deviceId: dev.deviceId })}
              title={pwr.hasAC ? 'Encender / Apagar Switch' : 'Sin suministro eléctrico'}
            >
              <Power size={10} />
            </button>
            <button
              type="button"
              className="btn-warn mm-mono"
              style={{ padding: '3px 6px', fontSize: '9px' }}
              onClick={() => onAction('UNMOUNT_DEVICE', { deviceId: dev.deviceId })}
              title="Desmontar del Rack"
            >
              <Unplug size={10} />
            </button>
          </div>
        </div>
        </div>
      </RackChassisFrame>

      <SwitchL2Panel
        dev={dev}
        isPowered={isPowered}
        onAction={onAction}
        onOpenConsole={onOpenConsole}
      />
    </div>
  );
};

interface RackIdfSwitchRearProps {
  dev: DeviceState;
  uLabel?: string;
  isPlugged?: boolean;
  powerSourceText: string;
  selectedPowerDeviceId?: string | null;
  onPowerInletClick?: (dev: DeviceState, isPlugged: boolean) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const RackIdfSwitchRear: React.FC<RackIdfSwitchRearProps> = ({
  dev,
  uLabel,
  isPlugged,
  powerSourceText,
  selectedPowerDeviceId,
  onPowerInletClick,
  onAction,
}) => {
  const outletPlugged = isPlugged ?? dev.pduConnected;
  return (
    <RackChassisFrame
      uHeight={1}
      side="rear"
      label={`${dev.deviceId} · Switch Acceso IDF`}
      uLabel={uLabel}
      specs={`Temp: ${dev.cpuTempC.toFixed(1)}°C · Origen: ${powerSourceText}`}
    >
      <div className="swc-chasis swc-atras" style={{ background: 'transparent', border: 0, padding: '2px 0', minHeight: 0 }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <div className="swc-fan" />
          <div className="swc-fan" />
        </div>

        <DevicePowerInlets
          deviceId={dev.deviceId}
          psuCount={1}
          psuAPlugged={outletPlugged}
          psuASourceText={powerSourceText}
          selectedPowerDeviceId={selectedPowerDeviceId}
          onSelectSlot={(active) =>
            onPowerInletClick
              ? onPowerInletClick(dev, active)
              : onAction('TOGGLE_PDU', { deviceId: dev.deviceId })
          }
        />
      </div>
    </RackChassisFrame>
  );
};
