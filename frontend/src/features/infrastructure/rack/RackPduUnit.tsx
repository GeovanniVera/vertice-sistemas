import React, { useMemo, useState } from 'react';
import { AlertTriangle, Power, ShieldCheck, Unplug } from 'lucide-react';
import { BreakerBox, DeviceState, PduUnit, UpsUnit } from '../../../types/simulation';
import { RackChassisFrame } from '../../../components/hardware/RackChassisFrame';
import './RackPduUnit.css';

const CABLE_COLORS = ['#2e9e5b', '#c8453c', '#2f7de1', '#7c5cff', '#e0a100', '#00b4d8'];

function getDeviceWattsEstimate(dev: DeviceState): number {
  if (!dev.powered || !dev.hasPower) return 0;
  if (dev.type === 'server') return 380;
  if (dev.type === 'switch') return 90;
  if (dev.type === 'router') return 60;
  if (dev.type === 'pc') return 240;
  return 100;
}

function isPduEnergizedClient(
  pdu: PduUnit,
  upsUnits: Record<string, UpsUnit>,
  breakerBoxes: Record<string, BreakerBox>
): boolean {
  if (!pdu.powerOn || pdu.tripped || pdu.sourceType === 'NONE') return false;
  if (pdu.sourceType === 'UPS') {
    const upsId = pdu.sourceRef?.split(':')[0] || '';
    const ups = upsUnits[upsId];
    return Boolean(ups && ups.status !== 'OFF' && ups.status !== 'FAULT' && !ups.manualOff);
  }
  if (pdu.sourceType === 'BREAKER') {
    const [boxId, slotId] = (pdu.sourceRef || '').split(':');
    const box = breakerBoxes[boxId];
    const slot = box?.breakers?.[slotId];
    return Boolean(box && box.mainSwitchOn && (!slot || slot.status === 'ON'));
  }
  return false;
}

interface RackPduUnitProps {
  pdu: PduUnit;
  unitLabel: string;
  upsUnits?: Record<string, UpsUnit>;
  breakerBoxes?: Record<string, BreakerBox>;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const RackPduUnit: React.FC<RackPduUnitProps> = ({
  pdu,
  unitLabel,
  upsUnits = {},
  breakerBoxes = {},
  onAction,
}) => {
  const energized = isPduEnergizedClient(pdu, upsUnits, breakerBoxes);
  const load = energized ? (pdu.loadWatts ?? 0) : 0;
  const amps = (load / 127).toFixed(1);

  return (
    <RackChassisFrame
      uHeight={1}
      side="front"
      label={`${pdu.pduId} · Barra de Contactos 1U`}
      uLabel={unitLabel}
      specs={`15A / 127V · Máx ${pdu.maxWatts ?? 1800} W`}
    >
      <div className="pdu-front-body" style={{ padding: '4px 6px' }}>
        <div className="pdu-front-controls">
          <button
            type="button"
            className="pdu-pwr-switch mm-mono"
            style={{ borderColor: pdu.powerOn ? '#3fd28b' : '#777f88' }}
            onClick={() => onAction('PDU_TOGGLE_POWER', { pduId: pdu.pduId })}
          >
            <Power size={13} /> {pdu.powerOn ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            className="pdu-rst-btn mm-mono"
            style={{ background: pdu.tripped ? '#b3261e' : '#25292e' }}
            onClick={() => onAction('PDU_RESET_TRIP', { pduId: pdu.pduId })}
            title="Breaker interno"
          >
            RST
          </button>

          <div className="pdu-led-group mm-mono">
            <i className="pdu-led-dot" style={{ background: pdu.tripped ? '#ef4444' : energized ? '#3fd28b' : '#1b2b23' }} />
            <span>{pdu.tripped ? 'TRIPPED' : energized ? 'ENERGIZADA' : 'SIN ENERGÍA'}</span>
          </div>
        </div>

        <div className="pdu-meter">
          {amps} A · {load} W
        </div>

        {pdu.sourceType === 'UPS' ? (
          <span
            className="pdu-status-pill mm-mono"
            style={{ background: '#173224', borderColor: '#3fd28b', color: '#7ee2a0' }}
          >
            <ShieldCheck size={13} /> PROTEGIDA (UPS)
          </span>
        ) : pdu.sourceType === 'BREAKER' ? (
          <span
            className="pdu-status-pill mm-mono"
            style={{ background: '#382912', borderColor: '#ffb347', color: '#ffc46b' }}
          >
            <AlertTriangle size={13} /> SIN UPS · DIRECTA
          </span>
        ) : (
          <span
            className="pdu-status-pill mm-mono"
            style={{ background: '#2b1517', borderColor: '#ff4d5e', color: '#ff8a93' }}
          >
            <Unplug size={13} /> DESCONECTADA
          </span>
        )}
      </div>
    </RackChassisFrame>
  );
};

interface RackPduRearPanelProps {
  pdu: PduUnit;
  uLabel?: string;
  rackDevices: DeviceState[];
  upsUnits?: Record<string, UpsUnit>;
  breakerBoxes?: Record<string, BreakerBox>;
  selectedPduInputId?: string | null;
  onSelectPduInput?: (pduId: string | null) => void;
  selectedPowerDeviceId?: string | null;
  onClearPowerDevice?: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const RackPduRearPanel: React.FC<RackPduRearPanelProps> = ({
  pdu,
  uLabel,
  rackDevices,
  upsUnits = {},
  breakerBoxes = {},
  selectedPduInputId = null,
  onSelectPduInput,
  selectedPowerDeviceId = null,
  onClearPowerDevice,
  onAction,
}) => {
  const energized = isPduEnergizedClient(pdu, upsUnits, breakerBoxes);
  const isInputSelected = selectedPduInputId === pdu.pduId;

  const outlets = pdu.outlets && pdu.outlets.length > 0
    ? pdu.outlets
    : Array.from({ length: 8 }, (_, i) => ({ outletId: `c${i + 1}`, connectedDeviceId: null }));

  const activeDevices = useMemo(
    () => rackDevices.filter((d) => d.osMode !== 'passive' && d.type !== 'patch_panel' && d.type !== 'odf'),
    [rackDevices]
  );

  const isConnectedToUps = pdu.sourceType === 'UPS' && Boolean(pdu.sourceRef);
  const srcLabel = isConnectedToUps
    ? (pdu.sourceRef || 'UPS').toUpperCase()
    : pdu.sourceType === 'BREAKER' && pdu.sourceRef
      ? pdu.sourceRef.toUpperCase()
      : isInputSelected
        ? 'CABLE EN MANO'
        : 'CABLE SUELTO';

  const handlePduInputClick = () => {
    if (isConnectedToUps || (pdu.sourceType === 'BREAKER' && pdu.sourceRef)) {
      // Unplug from UPS/Breaker and put cable in hand so user can plug into another OUT
      onAction('PDU_SET_SOURCE', { pduId: pdu.pduId, sourceType: 'NONE', sourceRef: '' });
      onSelectPduInput?.(pdu.pduId);
      return;
    }
    onSelectPduInput?.(isInputSelected ? null : pdu.pduId);
  };

  return (
    <div className="pdu-rear-wrap">
      <RackChassisFrame
        uHeight={1}
        side="rear"
        label={`${pdu.pduId} · Barra de Contactos 1U`}
        uLabel={uLabel}
        specs={`8 Tomas · 15A / 127V · Máx ${pdu.maxWatts ?? 1800}W`}
      >
        <div className="pdu-chassis-rear" style={{ background: 'transparent', border: 0, padding: '6px 4px' }}>
        <div className="pdu-input-block">
          <div style={{ fontSize: '0.68rem', fontWeight: 700, marginBottom: 5 }}>CABLE AC (FIJO)</div>
          <button
            type="button"
            className="pdu-input-btn mm-mono"
            style={{
              borderColor: isInputSelected ? '#38bdf8' : isConnectedToUps ? '#3fd28b' : '#ffb347',
              background: isInputSelected ? '#0b3a53' : '#17191c',
            }}
            onClick={handlePduInputClick}
            title={
              isConnectedToUps
                ? 'Clic para desenchufar del UPS y mover a otro OUT'
                : 'Clic para tomar el cable y conectarlo a un OUT del UPS'
            }
          >
            {srcLabel}
          </button>
          <div style={{ fontSize: '0.62rem', marginTop: 5, color: '#1f2429', fontWeight: 600 }}>
            {isInputSelected ? 'Toca un OUT del UPS' : isConnectedToUps ? 'Clic para desenchufar' : 'Clic para conectar'}
          </div>
        </div>

        <div className="pdu-outlets-grid">
          {outlets.map((outlet, i) => {
            const devId = outlet.connectedDeviceId;
            const baseId = devId ? devId.split(':')[0] : null;
            const dev = baseId ? activeDevices.find((d) => d.deviceId === baseId) : null;
            const displayTag = devId
              ? devId.endsWith(':psuA')
                ? `${baseId} (A)`
                : devId.endsWith(':psuB')
                  ? `${baseId} (B)`
                  : devId
              : '';
            const cableColor = CABLE_COLORS[i % CABLE_COLORS.length];
            const isTarget = !devId && Boolean(selectedPowerDeviceId);
            const ringColor = isTarget ? '#38bdf8' : '#4a5057';
            const watts = dev ? getDeviceWattsEstimate(dev) : 0;

            return (
              <div key={outlet.outletId} className="pdu-out-block">
                <button
                  type="button"
                  className="pdu-outlet-btn"
                  style={{
                    borderColor: ringColor,
                    boxShadow: isTarget ? '0 0 12px rgba(56, 189, 248, 0.55)' : undefined,
                  }}
                  onClick={() => {
                    if (devId) {
                      onAction('PDU_DISCONNECT_OUTLET', { pduId: pdu.pduId, outletId: outlet.outletId });
                    } else if (selectedPowerDeviceId) {
                      onAction('PDU_CONNECT_OUTLET', {
                        pduId: pdu.pduId,
                        outletId: outlet.outletId,
                        deviceId: selectedPowerDeviceId,
                      });
                      onClearPowerDevice?.();
                    }
                  }}
                  title={
                    devId
                      ? `Clic para desenchufar ${displayTag}`
                      : selectedPowerDeviceId
                        ? `Clic para conectar ${selectedPowerDeviceId} en ${outlet.outletId.toUpperCase()}`
                        : 'Toma libre'
                  }
                >
                  <span className="pdu-slots">
                    <i className="pdu-slot-l" />
                    <i className="pdu-slot-r" />
                  </span>
                  <i className="pdu-ground" />
                  {devId && (
                    <>
                      <span className="pdu-plug-cap" />
                      <span className="pdu-cable-tail" style={{ background: cableColor }} />
                      <span className="pdu-cable-tag">{displayTag}</span>
                    </>
                  )}
                </button>
                <div style={{ marginTop: 5, fontWeight: 700, fontSize: '0.68rem' }}>
                  {outlet.outletId.toUpperCase()}
                </div>
                <div style={{ fontSize: '0.68rem' }}>
                  {devId ? (energized ? `${watts} W` : 'Apagado') : 'Libre'}
                </div>
              </div>
            );
          })}
        </div>
        </div>
      </RackChassisFrame>
    </div>
  );
};
