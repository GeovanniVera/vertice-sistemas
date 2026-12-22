import React, { useState } from 'react';
import { Monitor, Plug, Zap } from 'lucide-react';
import {
  BreakerBox,
  DeviceState,
  Faceplate,
  PduUnit,
  PendingCable,
  PendingUsb,
  RackModel,
  UpsUnit,
} from '../../../types/simulation';
import { RearTargetOption, SelectedRackPort } from './rackHelpers';
import { useTwoPointConnection } from './useTwoPointConnection';
import { RackEar } from './RackPortButton';
import { RackUpsRearPanel } from './RackUpsUnit';
import { RackPduRearPanel } from './RackPduUnit';
import { RackPatchPanelRear } from './RackPatchPanel';
import { RackOdfRear } from './RackOdfUnit';
import { RackSwCoreRear } from './RackSwCoreUnit';
import { RackIdfSwitchRear } from './RackIdfSwitchUnit';
import { RackRouterRear } from './RackRouterUnit';
import { RackServerRear } from './RackServerUnit';
import { RackFirewallRear } from './RackFirewallUnit';

interface RackEntryItem {
  uPosition: number;
  uLabel: string;
  device: DeviceState | null;
}

interface RackRearViewProps {
  activeFloor: 'B1' | 'P1' | 'P2' | 'P3';
  activeRack?: RackModel | null;
  rackEntries?: RackEntryItem[];
  rackPdu?: PduUnit | null;
  rackUps?: UpsUnit | null;
  floorPatchPanel: DeviceState | null;
  floorOdf: DeviceState | null;
  floorUps: UpsUnit[];
  floorPdus?: PduUnit[];
  upsUnits?: Record<string, UpsUnit>;
  breakerBoxes?: Record<string, BreakerBox>;
  rackDevices: DeviceState[];
  allDevices?: DeviceState[];
  rackFaceplates: Faceplate[];
  activeRackFp: Faceplate | null;
  deptFaceplates: Faceplate[];
  availableRearTargets: RearTargetOption[];
  selectedRearTargetByPort: Record<string, string>;
  onSelectRackFpId: (id: string) => void;
  onSelectRearTarget: (portId: string, target: string) => void;
  onSelectPort: (port: SelectedRackPort) => void;
  sparePowerCables?: number;
  pendingCable?: PendingCable | null;
  onStartCable?: (cable: PendingCable) => void;
  onClearCable?: () => void;
  pendingUsb?: PendingUsb | null;
  onSelectUsb?: (usb: PendingUsb | null) => void;
  onClearUsb?: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

/**
 * Renders the rear rack view mirroring the exact 1..N U layout of the front rack:
 * U1 stays at the top, U12/U24 stays at the bottom.
 */
export const RackRearView: React.FC<RackRearViewProps> = ({
  activeRack,
  rackEntries = [],
  rackPdu,
  rackUps,
  floorUps,
  floorPdus = [],
  upsUnits = {},
  breakerBoxes = {},
  rackDevices,
  allDevices = [],
  rackFaceplates,
  deptFaceplates,
  onSelectPort,
  sparePowerCables = 0,
  pendingCable = null,
  onStartCable,
  onClearCable,
  pendingUsb,
  onSelectUsb,
  onClearUsb,
  onAction,
}) => {
  const [selectedPduInputId, setSelectedPduInputId] = useState<string | null>(null);
  const powerConn = useTwoPointConnection<string>();
  const selectedPowerDeviceId = powerConn.source;
  const powerWarn = powerConn.warning;

  const handlePowerInletClick = (dev: DeviceState, isPlugged: boolean, psuIndex?: number) => {
    const ref = psuIndex === 0 ? `${dev.deviceId}:psuA` : psuIndex === 1 ? `${dev.deviceId}:psuB` : dev.deviceId;
    setSelectedPduInputId(null);
    powerConn.handlePortClick(ref, {
      isSame: (a, b) => a === b,
      isPlugged: () => isPlugged,
      isCompatible: () => false,
      hasInventory: () => sparePowerCables > 0,
      missingMessage: () => `Sin cables C13 en mochila para conectar ${dev.deviceId}.`,
      onConnect: () => {},
      onDisconnect: (r) => onAction('UNPLUG_DEVICE_POWER', { deviceId: r }),
    });
  };

  const pduStartU = rackPdu
    ? (rackPdu.startU && rackPdu.startU > 0 ? rackPdu.startU : (activeRack ? activeRack.totalUnits - 2 : 0))
    : 0;
  const upsStartU = rackUps
    ? (rackUps.startU && rackUps.startU > 0 ? rackUps.startU : (activeRack ? activeRack.totalUnits - 1 : 0))
    : 0;

  const renderRearDeviceChassis = (dev: DeviceState, uLabel: string) => {
    if (dev.type === 'patch_panel') {
      return (
        <RackPatchPanelRear
          key={dev.deviceId}
          patchPanel={dev}
          uLabel={uLabel}
          rackFaceplates={rackFaceplates}
          deptFaceplates={deptFaceplates}
          pendingCable={pendingCable}
          onStartCable={onStartCable}
          onClearCable={onClearCable}
          onAction={onAction}
        />
      );
    }

    if (dev.type === 'odf') {
      const portCount = dev.floor === 'B1' || dev.deviceId === 'ODF-B1' ? 12 : 6;
      return (
        <RackOdfRear
          key={dev.deviceId}
          odf={dev}
          uLabel={uLabel}
          portCount={portCount}
          allDevices={allDevices}
          onSelectPort={onSelectPort}
          onAction={onAction}
        />
      );
    }

    const findOutletFor = (predicate: (connectedId: string | null | undefined) => boolean) => {
      const pduMatch = floorPdus
        .filter((p) => p.rackId && (p.startU ?? 0) > 0)
        .flatMap((p) => (p.outlets || []).map((o) => ({ sourceId: p.pduId, o })))
        .find((x) => predicate(x.o.connectedDeviceId));
      if (pduMatch) return pduMatch;
      return floorUps
        .flatMap((u) => (u.outlets || []).map((o) => ({ sourceId: u.upsId, o })))
        .find((x) => predicate(x.o.connectedDeviceId));
    };

    const psuALink = findOutletFor((id) => id === dev.deviceId || id === `${dev.deviceId}:psuA`);
    const psuBLink = findOutletFor((id) => id === `${dev.deviceId}:psuB`);
    const isPluggedToOutlet = Boolean(psuALink || psuBLink);
    const psuASourceText = psuALink ? `${psuALink.sourceId}:${psuALink.o.outletId.toUpperCase()}` : 'Sin toma AC';
    const psuBSourceText = psuBLink ? `${psuBLink.sourceId}:${psuBLink.o.outletId.toUpperCase()}` : 'Sin toma AC';
    const powerSourceText = psuALink
      ? psuASourceText
      : psuBLink
        ? psuBSourceText
        : 'Sin toma AC';

    if (dev.type === 'switch' && dev.deviceId === 'SW-CORE') {
      return (
        <RackSwCoreRear
          key={dev.deviceId}
          dev={dev}
          uLabel={uLabel}
          psuAPlugged={Boolean(psuALink)}
          psuBPlugged={Boolean(psuBLink)}
          psuASourceText={psuASourceText}
          psuBSourceText={psuBSourceText}
          selectedPowerDeviceId={selectedPowerDeviceId}
          onPowerInletClick={(d, plugged, idx) => handlePowerInletClick(d, plugged, idx)}
          onAction={onAction}
        />
      );
    }

    if (dev.type === 'switch' && dev.deviceId !== 'SW-CORE') {
      return (
        <RackIdfSwitchRear
          key={dev.deviceId}
          dev={dev}
          uLabel={uLabel}
          isPlugged={isPluggedToOutlet}
          powerSourceText={powerSourceText}
          selectedPowerDeviceId={selectedPowerDeviceId}
          onPowerInletClick={() => handlePowerInletClick(dev, isPluggedToOutlet)}
          onAction={onAction}
        />
      );
    }

    if (dev.type === 'router') {
      return (
        <RackRouterRear
          key={dev.deviceId}
          dev={dev}
          uLabel={uLabel}
          isPlugged={isPluggedToOutlet}
          powerSourceText={powerSourceText}
          selectedPowerDeviceId={selectedPowerDeviceId}
          onPowerInletClick={() => handlePowerInletClick(dev, isPluggedToOutlet)}
          onAction={onAction}
        />
      );
    }

    if (dev.type === 'firewall' || dev.deviceId === 'FW-01') {
      return (
        <RackFirewallRear
          key={dev.deviceId}
          dev={dev}
          uLabel={uLabel}
          isPlugged={isPluggedToOutlet}
          powerSourceText={powerSourceText}
          selectedPowerDeviceId={selectedPowerDeviceId}
          onPowerInletClick={() => handlePowerInletClick(dev, isPluggedToOutlet)}
          onAction={onAction}
        />
      );
    }

    if (dev.osMode === 'server' || dev.type === 'server') {
      return (
        <RackServerRear
          key={dev.deviceId}
          dev={dev}
          uLabel={uLabel}
          psuAPlugged={Boolean(psuALink)}
          psuBPlugged={Boolean(psuBLink)}
          psuASourceText={psuASourceText}
          psuBSourceText={psuBSourceText}
          selectedPowerDeviceId={selectedPowerDeviceId}
          onPowerInletClick={(d, plugged, idx) => handlePowerInletClick(d, plugged, idx)}
          pendingUsb={pendingUsb}
          onSelectUsb={onSelectUsb}
          onClearUsb={onClearUsb}
          onSelectPort={onSelectPort}
          onAction={onAction}
        />
      );
    }

    // Fallback generic active device rear view

    return (
      <div
        key={dev.deviceId}
        style={{
          display: 'grid',
          gridTemplateColumns: '42px 1fr 22px',
          background: '#11161d',
          border: '1px solid #2a333d',
          borderRadius: 6,
          minHeight: (dev.rackUnits || 1) > 1 ? 82 : 52,
        }}
      >
        <RackEar side="left" label={uLabel} />
        <div
          style={{
            padding: '8px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div className="mm-mono" style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: '0.78rem' }}>
            <strong style={{ color: '#f1f5f9' }}>{dev.deviceId}</strong>
            <span style={{ color: '#94a3b8', fontSize: '0.72rem' }}>
              Temp: {dev.cpuTempC.toFixed(1)}°C
            </span>
            <span
              style={{
                padding: '2px 8px',
                borderRadius: 4,
                fontSize: '0.7rem',
                background: '#090c10',
                border: `1px solid ${isPluggedToOutlet ? '#334155' : '#7f1d1d'}`,
                color: isPluggedToOutlet ? '#4ade80' : '#f87171',
              }}
            >
              AC: {powerSourceText}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {isPluggedToOutlet && (
              <button className="btn-small mm-mono" onClick={() => onAction('TOGGLE_PDU', { deviceId: dev.deviceId })}>
                <Plug size={12} /> Cable AC: {dev.pduConnected ? 'Enchufado' : 'Desenchufado'}
              </button>
            )}
            <button className="btn-small mm-mono" onClick={() => onAction('TOGGLE_VGA', { deviceId: dev.deviceId })}>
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
        <RackEar side="right" />
      </div>
    );
  };

  return (
    <div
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
      <div
        className="mm-mono"
        style={{
          position: 'sticky',
          top: -20,
          zIndex: 25,
          background: '#0b0e12',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.72rem',
          color: '#94a3b8',
          borderBottom: '1px solid #1c222a',
          padding: '8px 4px',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <span>VISTA TRASERA DEL RACK · ORDEN REAL (1U ARRIBA → {activeRack?.totalUnits ?? 12}U ABAJO) · Cables C13: {sparePowerCables}</span>
        {selectedPduInputId && (
          <span style={{ color: '#38bdf8', fontWeight: 700 }}>
            Cable en mano: {selectedPduInputId} (Toca un OUT1..OUT4 del UPS)
          </span>
        )}
        {selectedPowerDeviceId && (
          <span style={{ color: '#38bdf8', fontWeight: 700 }}>
            Cable C13 en mano ({selectedPowerDeviceId}): toca una toma iluminada en la PDU o UPS
          </span>
        )}
        {powerWarn && (
          <span style={{ color: '#f87171', fontWeight: 700 }}>{powerWarn}</span>
        )}
      </div>

      {rackEntries.map((entry) => {
        if (rackPdu && pduStartU > 0 && entry.uPosition === pduStartU && !entry.device) {
          return (
            <RackPduRearPanel
              key={`rear-pdu-${rackPdu.pduId}`}
              pdu={rackPdu}
              uLabel={`${pduStartU}U`}
              rackDevices={rackDevices}
              upsUnits={upsUnits}
              breakerBoxes={breakerBoxes}
              selectedPduInputId={selectedPduInputId}
              onSelectPduInput={setSelectedPduInputId}
              selectedPowerDeviceId={selectedPowerDeviceId}
              onClearPowerDevice={powerConn.clear}
              onAction={onAction}
            />
          );
        }

        if (rackUps && upsStartU > 0 && !entry.device) {
          if (entry.uPosition === upsStartU) {
            return (
              <RackUpsRearPanel
                key={`rear-ups-${rackUps.upsId}`}
                ups={rackUps}
                uLabel={`${upsStartU}U-${upsStartU + 1}U`}
                rackDevices={rackDevices}
                floorPdus={floorPdus}
                breakerBoxes={breakerBoxes}
                selectedPduInputId={selectedPduInputId}
                onClearPduInput={() => setSelectedPduInputId(null)}
                selectedPowerDeviceId={selectedPowerDeviceId}
                onClearPowerDevice={powerConn.clear}
                onAction={onAction}
              />
            );
          }
          if (entry.uPosition === upsStartU + 1) {
            return null;
          }
        }

        if (entry.device) {
          return renderRearDeviceChassis(entry.device, entry.uLabel);
        }

        return (
          <div
            key={`rear-empty-${entry.uPosition}`}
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
            <div style={{ padding: '4px 12px', display: 'flex', alignItems: 'center' }}>
              <span className="mm-mono" style={{ fontSize: '0.7rem', color: '#475569' }}>
                Slot {entry.uLabel} disponible (Trasera)
              </span>
            </div>
            <RackEar side="right" />
          </div>
        );
      })}
    </div>
  );
};
