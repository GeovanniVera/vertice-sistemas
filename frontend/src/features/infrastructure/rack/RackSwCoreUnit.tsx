import React, { useMemo } from 'react';
import { DeviceState, NetInterface } from '../../../types/simulation';
import { RackChassisFrame } from '../../../components/hardware/RackChassisFrame';
import { getDevicePowerPresentation, RearPatchInfo, SelectedRackPort } from './rackHelpers';
import { DevicePowerInlets, Rj45Jack } from './PhysicalConnectors';
import { SwitchL2Panel } from './SwitchL2Panel';
import './RackSwCoreUnit.css';

const GW_TAGS: Record<string, string> = {
  'p1-gw': 'GW',
  'p2-srv': 'SRV',
  'p5-nas': 'NAS',
};

function getCopperIndex(portId: string): number {
  if (portId === 'p1-gw') return 1;
  if (portId === 'p2-srv') return 2;
  if (portId === 'p5-nas') return 5;
  const n = Number.parseInt(portId.replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : 99;
}

function getSfpIndex(portId: string): number {
  const n = Number.parseInt(portId.replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : 99;
}

interface RackSwCoreFrontProps {
  dev: DeviceState;
  unitLabel: string;
  selectedPort: SelectedRackPort | null;
  rearPatchMap?: Map<string, RearPatchInfo>;
  registerPortRef: (deviceId: string, portId: string) => (el: HTMLButtonElement | null) => void;
  onSelectPort: (port: SelectedRackPort) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onOpenConsole?: (deviceId: string) => void;
  onUnmount?: () => void;
}

export const RackSwCoreFront: React.FC<RackSwCoreFrontProps> = ({
  dev,
  unitLabel,
  selectedPort,
  rearPatchMap,
  registerPortRef,
  onSelectPort,
  onAction,
  onOpenConsole,
  onUnmount,
}) => {
  const pwr = getDevicePowerPresentation(dev);
  const psuA = pwr.hasAC && (dev.psuAOn ?? dev.pduConnected);
  const psuB = pwr.hasAC && (dev.psuBOn ?? dev.pduConnected);
  const isPowered = pwr.isOn;
  const sysLedCls = pwr.ledTone === 'green' ? ' ok' : pwr.ledTone === 'amber' ? ' x' : '';

  const copperPorts = useMemo(() => {
    const list: NetInterface[] = [];
    for (let i = 1; i <= 24; i++) {
      const pid = i === 1 ? 'p1-gw' : i === 2 ? 'p2-srv' : i === 5 ? 'p5-nas' : `p${i}`;
      const existing = dev.interfaces?.[pid];
      list.push(
        existing || {
          portId: pid,
          side: 'FRONT',
          media: 'COPPER_RJ45',
          hasSfpModule: false,
          mac: `02:1A:00:00:00:${i.toString(16).padStart(2, '0')}`,
          subnetMask: '255.255.255.0',
          linkUp: false,
          cableAttached: false,
        }
      );
    }
    return list;
  }, [dev.interfaces]);

  const sfpPorts = useMemo(() => {
    const list: NetInterface[] = [];
    for (let i = 1; i <= 8; i++) {
      const sid = `sfp${i}`;
      const existing = dev.interfaces?.[sid];
      list.push(
        existing || {
          portId: sid,
          side: 'FRONT',
          media: 'FIBER_LC',
          hasSfpModule: false,
          mac: `02:1A:00:00:01:${i.toString(16).padStart(2, '0')}`,
          subnetMask: '255.255.255.0',
          linkUp: false,
          cableAttached: false,
        }
      );
    }
    return list;
  }, [dev.interfaces]);

  return (
    <div style={{ minWidth: 0 }}>
      <RackChassisFrame
        uHeight={1}
        side="front"
        label={`${dev.deviceId} · Switch Core (Capa 2)`}
        uLabel={unitLabel}
        specs="24x 1GbE · 8x SFP+ 10G · 90 W"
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
        <div className="swc-chasis" style={{ background: 'transparent', border: 0, padding: '2px 0', minHeight: 0 }}>
          <div className="swc-sys mm-mono">
            <div className="swc-sys-row">
              <i className={`swc-led${sysLedCls}`} />
              <span>SYST</span>
            </div>
            <div className="swc-sys-row">
              <i className={`swc-led${!pwr.hasAC ? '' : psuA ? ' ok' : ' mal'}`} />
              <span>PSU-A</span>
            </div>
            <div className="swc-sys-row">
              <i className={`swc-led${!pwr.hasAC ? '' : psuB ? ' ok' : ' mal'}`} />
              <span>PSU-B</span>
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

        <div className="swc-puertos">
          {copperPorts.map((iface: NetInterface) => {
            const idx = getCopperIndex(iface.portId);
            const isSelected =
              selectedPort?.deviceId === dev.deviceId && selectedPort?.portId === iface.portId;
            const directWall = rearPatchMap?.get(`${dev.deviceId}:${iface.portId}`);
            const hasCable = Boolean(iface.connectedDeviceId || directWall);
            const tag = GW_TAGS[iface.portId] || String(idx);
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
                label={tag}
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

        <div className="swc-sfps">
          {sfpPorts.map((iface: NetInterface) => {
            const idx = getSfpIndex(iface.portId);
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
                title={`${iface.portId} · ${l2Summary} · STP ${iface.stpState || 'FORWARDING'}${hasMod ? ' (SFP+ SR)' : ' (Sin módulo SFP+)'}${hasFiber ? ` → ${iface.connectedDeviceId}:${iface.connectedPortId}` : ''}`}
              >
                <i className={`swc-led ${ledCls}`} />
                <span
                  className="swc-jack"
                  style={{
                    width: 32,
                    background: hasMod ? '#8d949b' : '#000',
                    borderTop: `6px solid ${hasFiber ? '#19c3c9' : '#333'}`,
                  }}
                />
                <span>SFP{idx}</span>
              </button>
            );
          })}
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

interface RackSwCoreRearProps {
  dev: DeviceState;
  uLabel?: string;
  psuAPlugged?: boolean;
  psuBPlugged?: boolean;
  psuASourceText?: string;
  psuBSourceText?: string;
  selectedPowerDeviceId?: string | null;
  onPowerInletClick?: (dev: DeviceState, isPlugged: boolean, psuIndex: number) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const RackSwCoreRear: React.FC<RackSwCoreRearProps> = ({
  dev,
  uLabel,
  psuAPlugged,
  psuBPlugged,
  psuASourceText,
  psuBSourceText,
  selectedPowerDeviceId,
  onPowerInletClick,
  onAction,
}) => {
  const psuA = psuAPlugged ?? (dev.psuAOn ?? dev.pduConnected);
  const psuB = psuBPlugged ?? (dev.psuBOn ?? dev.pduConnected);

  return (
    <RackChassisFrame
      uHeight={1}
      side="rear"
      label={`${dev.deviceId} · Fuentes Redundantes PSU-A / PSU-B`}
      uLabel={uLabel}
      specs="2x IEC C14 · 90 W"
    >
      <div className="swc-chasis swc-atras" style={{ background: 'transparent', border: 0, padding: '2px 0', minHeight: 0 }}>
        <div className="swc-fan" />
        <div className="swc-fan" />
        <div className="swc-fan" />

        <DevicePowerInlets
          deviceId={dev.deviceId}
          psuCount={2}
          psuAPlugged={psuA}
          psuBPlugged={psuB}
          psuASourceText={psuASourceText}
          psuBSourceText={psuBSourceText}
          selectedPowerDeviceId={selectedPowerDeviceId}
          onSelectSlot={(active, idx) =>
            onPowerInletClick
              ? onPowerInletClick(dev, active, idx ?? 0)
              : onAction('TOGGLE_SWITCH_PSU', { deviceId: dev.deviceId, psuIndex: idx ?? 0 })
          }
        />
      </div>
    </RackChassisFrame>
  );
};
