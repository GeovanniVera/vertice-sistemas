import React, { useMemo, useState } from 'react';
import { DeviceState, NetInterface } from '../../../types/simulation';
import { RackChassisFrame } from '../../../components/hardware/RackChassisFrame';
import { getDevicePowerPresentation, SelectedRackPort } from './rackHelpers';
import { DevicePowerInlets, Rj45Jack, RockerPowerSwitch } from './PhysicalConnectors';
import './RackFirewallUnit.css';

const FW_PORTS = [
  { id: 'wan0', role: 'WAN' },
  { id: 'lan0', role: 'LAN' },
  { id: 'opt1', role: 'DMZ' },
  { id: 'opt2', role: 'MGMT' },
] as const;

interface RackFirewallFrontProps {
  dev: DeviceState;
  unitLabel: string;
  selectedPort: SelectedRackPort | null;
  registerPortRef: (deviceId: string, portId: string) => (el: HTMLButtonElement | null) => void;
  onSelectPort: (port: SelectedRackPort) => void;
  onUnmount?: () => void;
}

export const RackFirewallFront: React.FC<RackFirewallFrontProps> = ({
  dev,
  unitLabel,
  selectedPort,
  registerPortRef,
  onSelectPort,
  onUnmount,
}) => {
  const [showConsole, setShowConsole] = useState(false);
  const pwr = getDevicePowerPresentation(dev);
  const isPowered = pwr.isOn;
  const sysLedCls = pwr.ledTone === 'green' ? ' ok' : pwr.ledTone === 'amber' ? ' ambar' : '';

  const ports = useMemo(() => {
    return FW_PORTS.map((spec, idx) => {
      const existing = dev.interfaces?.[spec.id];
      return {
        role: spec.role,
        iface:
          existing ||
          ({
            portId: spec.id,
            side: 'FRONT',
            media: 'COPPER_RJ45',
            hasSfpModule: false,
            mac: `02:00:00:00:09:0${idx}`,
            subnetMask: '255.255.255.0',
            linkUp: false,
            cableAttached: false,
          } as NetInterface),
      };
    });
  }, [dev.interfaces]);

  const cliText = useMemo(() => {
    if (!isPowered) return 'Sin respuesta: FW-01 apagado.';
    const lines = ports.map(
      ({ iface, role }) =>
        `${iface.portId.padEnd(7)} (${role.padEnd(4)}) ${(iface.linkUp ? 'UP' : 'DOWN').padEnd(6)} ${iface.connectedDeviceId ? `→ ${iface.connectedDeviceId}:${iface.connectedPortId}` : 'Libre'}`
    );
    return `${dev.deviceId}# opnsense-cli interfaces\n${lines.join('\n')}`;
  }, [isPowered, ports, dev.deviceId]);

  return (
    <div style={{ minWidth: 0 }}>
      <RackChassisFrame
        uHeight={1}
        side="front"
        label={`${dev.deviceId} · Firewall Perimetral`}
        uLabel={unitLabel}
        specs="4x GbE · 40 W · Base OPNsense"
        statusBadge={
          <span
            className="mm-mono"
            style={{ fontSize: '9.5px', fontWeight: 700, padding: '2px 7px', borderRadius: 4, ...pwr.badgeStyle }}
          >
            {pwr.label}
          </span>
        }
        onUnmount={onUnmount}
      >
        <div className="fw-chasis" style={{ background: 'transparent', border: 0, padding: '2px 0', minHeight: 0 }}>
          <div className="fw-leds mm-mono">
            <div className="fw-led-row">
              <i className={`fw-led${sysLedCls}`} />
              <span>PWR</span>
            </div>
            <div className="fw-led-row">
              <i className={`fw-led${isPowered ? ' ok' : ''}`} />
              <span>STAT</span>
            </div>
          </div>

          <Rj45Jack
            size="md"
            isConsole
            connected={showConsole}
            selected={showConsole}
            cableColor="#2f8fe0"
            onClick={() => setShowConsole((v) => !v)}
            title="Consola Serial RJ45"
          />

          <div className="fw-puertos">
            {ports.map(({ iface, role }) => {
              const isSelected =
                selectedPort?.deviceId === dev.deviceId && selectedPort?.portId === iface.portId;
              const hasCable = Boolean(iface.connectedDeviceId);

              return (
                <Rj45Jack
                  key={iface.portId}
                  buttonRef={registerPortRef(dev.deviceId, iface.portId)}
                  size="md"
                  showLed
                  selected={isSelected}
                  connected={hasCable}
                  linkUp={Boolean(isPowered && iface.linkUp)}
                  warn={Boolean(isPowered && hasCable && !iface.linkUp)}
                  label={iface.portId}
                  sublabel={role}
                  onClick={() => onSelectPort({ deviceId: dev.deviceId, portId: iface.portId })}
                  title={`${iface.portId} (${role})${hasCable ? ` → ${iface.connectedDeviceId}:${iface.connectedPortId}` : ' (Libre)'}`}
                />
              );
            })}
          </div>
        </div>
      </RackChassisFrame>

      {showConsole && <div className="fw-console-box">{cliText}</div>}
    </div>
  );
};

interface RackFirewallRearProps {
  dev: DeviceState;
  uLabel?: string;
  isPlugged?: boolean;
  powerSourceText: string;
  selectedPowerDeviceId?: string | null;
  onPowerInletClick?: (dev: DeviceState, isPlugged: boolean) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const RackFirewallRear: React.FC<RackFirewallRearProps> = ({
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
      label={`${dev.deviceId} · Energía y Ventilación`}
      uLabel={uLabel}
      specs={`IEC C14 · ${powerSourceText}`}
    >
      <div className="fw-chasis fw-atras" style={{ background: 'transparent', border: 0, padding: '2px 0', minHeight: 0 }}>
        <div className="fw-fan" />
        <div className="fw-fan" />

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

        <RockerPowerSwitch
          on={dev.powered}
          label={dev.powered ? 'ON' : 'OFF'}
          onClick={() => onAction('TOGGLE_POWER', { deviceId: dev.deviceId })}
          title="Interruptor I/O"
        />
      </div>
    </RackChassisFrame>
  );
};
