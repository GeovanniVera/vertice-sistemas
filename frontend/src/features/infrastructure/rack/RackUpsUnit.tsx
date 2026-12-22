import React, { useMemo, useState } from 'react';
import { Bell, BellOff, ChevronDown, ChevronUp, Power, X } from 'lucide-react';
import { BreakerBox, DeviceState, PduUnit, UpsUnit } from '../../../types/simulation';
import { RackChassisFrame } from '../../../components/hardware/RackChassisFrame';
import './RackUpsUnit.css';

const CABLE_COLORS = ['#2f7de1', '#e0a100', '#2e9e5b', '#c8453c'];

function getDeviceWattsEstimate(dev: DeviceState): number {
  if (!dev.powered || !dev.hasPower) return 0;
  if (dev.type === 'server') return 380;
  if (dev.type === 'switch') return 90;
  if (dev.type === 'router') return 60;
  if (dev.type === 'pc') return 240;
  return 100;
}

interface RackUpsUnitProps {
  ups: UpsUnit;
  unitLabel: string;
  rackDevices: DeviceState[];
  breakerBoxes?: Record<string, BreakerBox>;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onOpenRearPanel?: () => void;
}

export const RackUpsUnit: React.FC<RackUpsUnitProps> = ({
  ups,
  unitLabel,
  onAction,
  onOpenRearPanel,
}) => {
  const [coverOpen, setCoverOpen] = useState(false);
  const [lcdPage, setLcdPage] = useState(0);
  const [muted, setMuted] = useState(false);
  const [armPowerOff, setArmPowerOff] = useState(false);

  const batteries = ups.batteries && ups.batteries.length > 0
    ? ups.batteries
    : [
        { slotIndex: 0, serial: `BAT-${ups.upsId}-1`, status: 'CONNECTED' as const, health: Math.round(ups.batteryPct ?? 100) },
        { slotIndex: 1, serial: `BAT-${ups.upsId}-2`, status: 'CONNECTED' as const, health: Math.round(ups.batteryPct ?? 100) },
      ];

  const maxWatts = ups.maxWatts ?? 4000;
  const loadWatts = ups.loadWatts ?? 0;
  const mainsOk = ups.status === 'ONLINE';
  const isOn = ups.status !== 'OFF' && ups.status !== 'FAULT' && !ups.manualOff;

  const outlets = ups.outlets || [];
  const activeOutletsCount = isOn ? outlets.filter((o) => Boolean(o.connectedDeviceId)).length : 0;
  const connectedBats = batteries.filter((b) => b.status === 'CONNECTED' && b.health > 0);
  const liveBats = connectedBats.length;
  const connectedHealthSum = connectedBats.reduce((sum, b) => sum + (b.health ?? 0), 0);
  const pct = Math.round(connectedHealthSum / Math.max(1, batteries.length));
  const runtimeMin = liveBats > 0 ? Math.round((connectedHealthSum * 45) / Math.max(loadWatts, 60)) : 0;

  const pages = [
    [`Carga: ${loadWatts} W / ${maxWatts} W`, `Tomas activas: ${activeOutletsCount} / ${outlets.length || 4}`],
    [`Entrada: ${mainsOk ? '127 V, 60 Hz' : 'sin señal'}`, `Salida: ${isOn ? '127 V, 60 Hz' : 'apagada'}`],
    [`Baterías: ${liveBats} de ${batteries.length} (${pct}%)`, liveBats > 0 ? `Respaldo est.: ${runtimeMin} min` : 'Sin respaldo (solo AC)'],
  ];

  const mode = !isOn
    ? (ups.manualOff ? 'APAGADO' : 'SIN ENERGÍA')
    : mainsOk
      ? (liveBats === 0 ? 'EXTENSIÓN' : 'EN LÍNEA')
      : 'EN BATERÍA';
  const lcdBg = !isOn ? '#59625f' : mainsOk ? '#8fe3c4' : '#ffc46b';
  const alertText =
    !mainsOk && isOn && !muted
      ? 'ALARMA: sin luz AC'
      : liveBats === 0
        ? 'Sin baterías (solo AC)'
        : batteries.some((b) => b.status !== 'CONNECTED')
          ? 'Revisar bahía baterías'
          : ups.internalBreakerTripped
            ? 'Breaker disparado'
            : 'Sin alertas';

  const pwrBorder = ups.manualOff ? '#777f88' : armPowerOff ? '#ffb347' : '#3fd28b';
  const ledAc = mainsOk ? '#3fd28b' : '#153526';
  const ledBat = isOn && !mainsOk ? '#ffb347' : '#3d2b12';
  const ledFault = ups.internalBreakerTripped || batteries.some((b) => b.status !== 'CONNECTED' || b.health < 40) ? '#ff4d5e' : '#3d1519';

  const handlePressPower = () => {
    if (ups.manualOff) {
      setArmPowerOff(false);
      onAction('UPS_TOGGLE_POWER', { upsId: ups.upsId });
    } else if (armPowerOff) {
      setArmPowerOff(false);
      onAction('UPS_TOGGLE_POWER', { upsId: ups.upsId });
    } else {
      setArmPowerOff(true);
    }
  };

  const handleBatAction = (idx: number, status: 'CONNECTED' | 'DISCONNECTED' | 'EMPTY') => {
    const op = status === 'CONNECTED' ? 'DISCONNECT' : status === 'DISCONNECTED' ? 'CONNECT' : 'INSERT';
    onAction('UPS_BATTERY_ACTION', { upsId: ups.upsId, slotIndex: idx, op });
  };

  const handleBatPull = (idx: number) => {
    onAction('UPS_BATTERY_ACTION', { upsId: ups.upsId, slotIndex: idx, op: 'REMOVE' });
  };

  return (
    <RackChassisFrame
      uHeight={2}
      side="front"
      label={`${ups.upsId} · Respaldo Baterías 2U`}
      uLabel={unitLabel}
      specs={`${ups.capacityVa ?? 5000}VA / ${ups.maxWatts ?? 4000}W · BAT ${liveBats > 0 ? pct : 0}%`}
    >
      <div className="ups-front-body" style={{ padding: '4px 0' }}>
        {!coverOpen ? (
          <button type="button" className="ups-cover-btn" onClick={() => setCoverOpen(true)}>
            <span>Quitar tapa de baterías ({ups.upsId})</span>
          </button>
        ) : (
          <div className="ups-bat-bay">
            {batteries.map((b, i) => {
              const isEmpty = b.status === 'EMPTY';
              const isConn = b.status === 'CONNECTED';
              const isDisc = b.status === 'DISCONNECTED';
              const health = Math.round(b.health ?? 0);
              return (
                <div
                  key={b.slotIndex ?? i}
                  className="ups-bat-card"
                  style={{
                    background: isEmpty ? '#050607' : '#2b3036',
                    border: `2px ${isEmpty ? 'dashed #555c64' : 'solid #555c64'}`,
                  }}
                >
                  <div className="ups-bat-top">
                    <strong>Batería {i + 1}</strong>
                    <span style={{ color: health < 40 ? '#ffb347' : '#7ee2a0' }}>
                      {isEmpty ? '' : `${health}%`}
                    </span>
                  </div>
                  <div className="ups-bat-mid">
                    <div
                      className="ups-plug-icon"
                      style={{ background: isConn ? '#d9342b' : isDisc ? '#6b2a27' : 'transparent' }}
                    />
                    <span>{isConn ? 'Conectada' : isDisc ? 'Desconectada' : 'Bahía vacía'}</span>
                  </div>
                  <div className="ups-bat-actions">
                    <button type="button" className="ups-btn-primary" onClick={() => handleBatAction(i, b.status)}>
                      {isConn ? 'Desconectar' : isDisc ? 'Conectar' : 'Insertar'}
                    </button>
                    {isDisc && (
                      <button type="button" className="ups-btn-ghost" onClick={() => handleBatPull(i)}>
                        Sacar
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <button type="button" className="ups-close-cover" onClick={() => setCoverOpen(false)}>
              Poner tapa
            </button>
          </div>
        )}

        <div className="ups-lcd" style={{ background: lcdBg }}>
          <div className="ups-lcd-mode" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{mode}</span>
            <span style={{ fontSize: '0.82rem' }}>{liveBats > 0 ? `${pct}%` : '0%'}</span>
          </div>
          <div className="ups-lcd-lines">
            {pages[lcdPage].map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
          <div className="ups-lcd-footer">
            <span>{alertText}</span>
            <span>{lcdPage + 1} / 3</span>
          </div>
        </div>

        <div className="ups-controls">
          <button
            type="button"
            className="ups-ctrl-btn ups-ctrl-pwr"
            style={{ borderColor: pwrBorder }}
            onClick={handlePressPower}
            title={armPowerOff ? 'Confirmar apagado' : 'Encender / Apagar UPS'}
          >
            {armPowerOff ? (
              <span style={{ fontSize: '0.62rem', color: '#ffb347' }}>¿APAGAR?</span>
            ) : (
              <Power size={16} />
            )}
          </button>
          <button
            type="button"
            className="ups-ctrl-btn"
            onClick={() => {
              setMuted((m) => !m);
              setArmPowerOff(false);
            }}
            title="Silenciar alarma"
          >
            {muted ? <BellOff size={15} /> : <Bell size={15} />}
          </button>
          <button
            type="button"
            className="ups-ctrl-btn ups-ctrl-nav"
            onClick={() => setLcdPage((p) => (p - 1 + 3) % 3)}
            title="Página anterior"
          >
            <ChevronUp size={15} />
          </button>
          <button
            type="button"
            className="ups-ctrl-btn ups-ctrl-nav"
            onClick={() => setLcdPage((p) => (p + 1) % 3)}
            title="Página siguiente"
          >
            <ChevronDown size={15} />
          </button>
          <div className="ups-leds">
            <div>
              <i className="ups-led-dot" style={{ background: ledAc }} />
              AC OK
            </div>
            <div>
              <i className="ups-led-dot" style={{ background: ledBat }} />
              EN BAT
            </div>
            <div>
              <i className="ups-led-dot" style={{ background: ledFault }} />
              FALLA
            </div>
          </div>
        </div>
      </div>
    </RackChassisFrame>
  );
};

interface RackUpsRearPanelProps {
  ups: UpsUnit;
  uLabel?: string;
  rackDevices: DeviceState[];
  floorPdus?: PduUnit[];
  breakerBoxes?: Record<string, BreakerBox>;
  selectedPduInputId?: string | null;
  onClearPduInput?: () => void;
  selectedPowerDeviceId?: string | null;
  onClearPowerDevice?: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose?: () => void;
}

export const RackUpsRearPanel: React.FC<RackUpsRearPanelProps> = ({
  ups,
  uLabel,
  rackDevices,
  floorPdus = [],
  breakerBoxes = {},
  selectedPduInputId = null,
  onClearPduInput,
  selectedPowerDeviceId = null,
  onClearPowerDevice,
  onAction,
  onClose,
}) => {
  const isOn = ups.status !== 'OFF' && ups.status !== 'FAULT' && !ups.manualOff;

  const activeDevices = useMemo(
    () => rackDevices.filter((d) => d.osMode !== 'passive' && d.type !== 'patch_panel' && d.type !== 'odf'),
    [rackDevices]
  );

  const defaultInputRef = useMemo(() => {
    for (const box of Object.values(breakerBoxes)) {
      if (box.floor !== ups.floor) continue;
      if (ups.floor === 'B1' && box.boxId !== 'BOX-B1-SRV') continue;
      if (ups.floor !== 'B1' && !box.boxId.endsWith('-IDF')) continue;
      const firstSlot = Object.keys(box.breakers || {})[0];
      if (firstSlot) return `${box.boxId}:${firstSlot}`;
    }
    return ups.floor === 'B1' ? 'BOX-B1-SRV:b1' : `BOX-${ups.floor}-IDF:b1`;
  }, [breakerBoxes, ups.floor]);

  const currentInput = ups.inputBreakerId || (ups.connectedBoxId ? `${ups.connectedBoxId}:${ups.connectedBreakerId}` : '');
  const outlets = ups.outlets && ups.outlets.length > 0
    ? ups.outlets
    : [
        { outletId: 'out1', group: 'Group 1', connectedDeviceId: null },
        { outletId: 'out2', group: 'Group 1', connectedDeviceId: null },
        { outletId: 'out3', group: 'Group 2', connectedDeviceId: null },
        { outletId: 'out4', group: 'Group 2', connectedDeviceId: null },
      ];

  return (
    <div className="ups-rear-wrap">
      <RackChassisFrame
        uHeight={2}
        side="rear"
        label={`${ups.upsId} · Parte Trasera (Rack ${ups.rackId || ups.floor})`}
        uLabel={uLabel}
        specs={`${ups.capacityVa ?? 5000}VA / ${ups.maxWatts ?? 4000}W · 2U`}
        statusBadge={
          onClose ? (
            <button type="button" className="btn-small mm-mono" onClick={onClose} style={{ width: 'auto', padding: '4px 9px' }}>
              <X size={13} /> Cerrar
            </button>
          ) : undefined
        }
      >
        <div className="ups-chassis-rear" style={{ background: 'transparent', border: 0, padding: '8px 6px', minHeight: 164 }}>
        <div className="ups-fan">
          <span>{isOn ? 'Girando' : 'Detenido'}</span>
        </div>

        <div className="ups-ac-block">
          <button
            type="button"
            className="ups-outlet-btn"
            onClick={() =>
              onAction('UPS_SET_INPUT_BREAKER', {
                upsId: ups.upsId,
                inputBreakerId: currentInput ? '' : defaultInputRef,
              })
            }
            title={currentInput ? 'Clic para desconectar entrada AC' : `Clic para conectar a ${defaultInputRef}`}
          >
            <span className="ups-slots">
              <i className="ups-slot-l" />
              <i className="ups-slot-r" />
            </span>
            <i className="ups-ground" />
            {currentInput && <span className="ups-ac-plug">127 V</span>}
          </button>
          <div style={{ marginTop: 6, fontWeight: 700, fontSize: '0.7rem' }}>
            {currentInput ? currentInput : 'Sin entrada AC'}
          </div>
          <button
            type="button"
            className="ups-brk-btn"
            style={{ background: ups.internalBreakerTripped ? '#b3261e' : '#25292e' }}
            onClick={() => onAction('UPS_RESET_BREAKER', { upsId: ups.upsId })}
          >
            {ups.internalBreakerTripped ? 'Rearmar breaker' : 'Breaker OK'}
          </button>
        </div>

        {outlets.map((outlet, i) => {
          const devId = outlet.connectedDeviceId;
          const baseId = devId ? devId.split(':')[0] : null;
          const pduMatch = devId ? floorPdus.find((p) => p.pduId === devId) : null;
          const dev = baseId ? activeDevices.find((d) => d.deviceId === baseId) : null;
          const displayTag = devId
            ? devId.endsWith(':psuA')
              ? `${baseId} (A)`
              : devId.endsWith(':psuB')
                ? `${baseId} (B)`
                : devId
            : '';
          const cableColor = CABLE_COLORS[i % CABLE_COLORS.length];
          const activeHandId = selectedPduInputId || selectedPowerDeviceId;
          const isTarget = !devId && Boolean(activeHandId);
          const ringColor = isTarget ? '#38bdf8' : '#4a5057';
          const watts = pduMatch
            ? (pduMatch.powerOn && !pduMatch.tripped ? (pduMatch.loadWatts ?? 0) : 0)
            : (dev ? getDeviceWattsEstimate(dev) : 0);

          return (
            <div key={outlet.outletId} className="ups-out-block">
              <button
                type="button"
                className="ups-outlet-btn"
                style={{
                  borderColor: ringColor,
                  boxShadow: isTarget ? '0 0 12px rgba(56, 189, 248, 0.55)' : undefined,
                }}
                onClick={() => {
                  if (devId) {
                    if (pduMatch) {
                      onAction('PDU_SET_SOURCE', {
                        pduId: pduMatch.pduId,
                        sourceType: 'NONE',
                        sourceRef: '',
                      });
                    } else {
                      onAction('UPS_DISCONNECT_OUTLET', {
                        upsId: ups.upsId,
                        outletId: outlet.outletId,
                      });
                    }
                  } else if (selectedPduInputId) {
                    onAction('PDU_SET_SOURCE', {
                      pduId: selectedPduInputId,
                      sourceType: 'UPS',
                      sourceRef: `${ups.upsId}:${outlet.outletId}`,
                    });
                    onClearPduInput?.();
                  } else if (selectedPowerDeviceId) {
                    onAction('UPS_CONNECT_OUTLET', {
                      upsId: ups.upsId,
                      outletId: outlet.outletId,
                      deviceId: selectedPowerDeviceId,
                    });
                    onClearPowerDevice?.();
                  }
                }}
                title={
                  devId
                    ? `Clic para desenchufar ${displayTag}`
                    : activeHandId
                      ? `Clic para conectar ${activeHandId}`
                      : 'Toma libre'
                }
              >
                <span className="ups-slots">
                  <i className="ups-slot-l" />
                  <i className="ups-slot-r" />
                </span>
                <i className="ups-ground" />
                {devId && (
                  <>
                    <span className="ups-plug-cap" />
                    <span className="ups-cable-tail" style={{ background: cableColor }} />
                    <span className="ups-cable-tag">{displayTag}</span>
                  </>
                )}
              </button>
              <div style={{ marginTop: 6, fontWeight: 700, fontSize: '0.72rem' }}>
                {outlet.outletId.toUpperCase()} · {outlet.group}
              </div>
              <div style={{ fontSize: '0.72rem' }}>
                {devId ? (isOn ? `${watts} W` : 'Sin energía') : 'Libre'}
              </div>
            </div>
          );
        })}
        </div>
      </RackChassisFrame>
    </div>
  );
};
