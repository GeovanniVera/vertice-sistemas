import React, { useMemo, useState } from 'react';
import { DeviceState, NetInterface } from '../../../types/simulation';
import { RackChassisFrame } from '../../../components/hardware/RackChassisFrame';
import { getDevicePowerPresentation, SelectedRackPort } from './rackHelpers';
import { DevicePowerInlets, Rj45Jack, RockerPowerSwitch } from './PhysicalConnectors';
import './RackRouterUnit.css';

const PORT_ROLES = ['LAN', 'WAN', 'AUX', 'AUX'] as const;

interface RackRouterFrontProps {
  dev: DeviceState;
  unitLabel: string;
  selectedPort: SelectedRackPort | null;
  registerPortRef: (deviceId: string, portId: string) => (el: HTMLButtonElement | null) => void;
  onSelectPort: (port: SelectedRackPort) => void;
  onUnmount?: () => void;
}

export const RackRouterFront: React.FC<RackRouterFrontProps> = ({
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

  const ethPorts = useMemo(() => {
    const list: NetInterface[] = [];
    for (let i = 0; i < 4; i++) {
      const pid = `eth${i}`;
      list.push(
        dev.interfaces?.[pid] || {
          portId: pid,
          side: 'FRONT',
          media: 'COPPER_RJ45',
          hasSfpModule: false,
          mac: `02:00:00:00:06:0${i}`,
          subnetMask: '255.255.255.0',
          linkUp: false,
          cableAttached: false,
        }
      );
    }
    return list;
  }, [dev.interfaces]);

  const cliText = useMemo(() => {
    if (!isPowered) return 'Sin respuesta: apagado.';
    const rows = [
      ...ethPorts.map((p) => `${p.portId.padEnd(10)} ${(p.linkUp ? 'up' : 'down').padEnd(7)} ${p.ip || 'sin asignar'}`),
      ...Object.values(dev.interfaces || {})
        .filter((i) => i.portId.startsWith('vlan'))
        .map((p) => `${p.portId.padEnd(10)} ${(p.linkUp ? 'up' : 'down').padEnd(7)} ${p.ip || 'sin asignar'}`),
    ];
    return `${dev.deviceId}# show ip interface brief\nInterfaz   Estado  IP\n${rows.join('\n')}`;
  }, [isPowered, ethPorts, dev.interfaces, dev.deviceId]);

  return (
    <div style={{ minWidth: 0 }}>
      <RackChassisFrame
        uHeight={1}
        side="front"
        label={`${dev.deviceId} · Router de Borde`}
        uLabel={unitLabel}
        specs="4x GbE · 60 W"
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
        <div className="rtr-chasis" style={{ background: 'transparent', border: 0, padding: '2px 0', minHeight: 0 }}>
          <div className="rtr-leds mm-mono">
            <div className="rtr-led-row">
              <i className={`rtr-led${sysLedCls}`} />
              <span>SYST</span>
            </div>
            <div className="rtr-led-row">
              <i className={`rtr-led${isPowered ? ' ok' : ''}`} />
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

          <div className="rtr-puertos">
            {ethPorts.map((iface, i) => {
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
                  sublabel={PORT_ROLES[i]}
                  onClick={() => onSelectPort({ deviceId: dev.deviceId, portId: iface.portId })}
                  title={`${iface.portId} (${PORT_ROLES[i]})${hasCable ? ` → ${iface.connectedDeviceId}:${iface.connectedPortId}` : ' (Libre)'}`}
                />
              );
            })}
          </div>
        </div>
      </RackChassisFrame>

      {showConsole && <div className="rtr-console-box">{cliText}</div>}
    </div>
  );
};

interface RackRouterRearProps {
  dev: DeviceState;
  uLabel?: string;
  isPlugged?: boolean;
  powerSourceText: string;
  selectedPowerDeviceId?: string | null;
  onPowerInletClick?: (dev: DeviceState, isPlugged: boolean) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const RackRouterRear: React.FC<RackRouterRearProps> = ({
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
      <div className="rtr-chasis rtr-atras" style={{ background: 'transparent', border: 0, padding: '2px 0', minHeight: 0 }}>
        <div className="rtr-fan" />
        <div className="rtr-fan" />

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
