import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Info, Wrench, Zap } from 'lucide-react';
import { AssetTrace, BreakerBox, BreakerSlot, PlayerInventory } from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';
import './BreakerBoxModal.css';

interface BreakerBoxModalProps {
  box: BreakerBox;
  inventory?: PlayerInventory | null;
  assetTraces?: Record<string, AssetTrace>;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

function getSlotNumber(slotId: string): number {
  const num = Number.parseInt(slotId.replace(/\D/g, ''), 10);
  return Number.isFinite(num) ? num : 0;
}

function getAmperage(slot: BreakerSlot): number {
  if (slot.amperage && slot.amperage > 0) return slot.amperage;
  return slot.maxWatts >= 2400 ? 20 : 15;
}

function getActiveWatts(slot: BreakerSlot, mainSwitchOn: boolean): number {
  return mainSwitchOn && slot.status === 'ON' ? slot.loadWatts : 0;
}

function getThermalClass(pct: number, status: BreakerSlot['status']): 'ok' | 'warn' | 'danger' {
  if (status === 'TRIPPED' || status === 'BURNED' || pct > 95) return 'danger';
  if (pct >= 76) return 'warn';
  return 'ok';
}

export const BreakerBoxModal: React.FC<BreakerBoxModalProps> = ({
  box,
  inventory,
  assetTraces,
  onAction,
  onClose,
}) => {
  const [doorOpen, setDoorOpen] = useState(false);
  const [cursor, setCursor] = useState<'MAIN' | { row: number; col: 0 | 1 }>('MAIN');

  const handleEscape = useCallback(() => {
    if (doorOpen) {
      setDoorOpen(false);
    } else {
      onClose();
    }
  }, [doorOpen, onClose]);

  useEscapeToClose(handleEscape);

  const slots = Object.values(box.breakers || {}).sort(
    (a, b) => getSlotNumber(a.slotId) - getSlotNumber(b.slotId)
  );
  const bagBreakerCount = (inventory?.bagSerials || []).filter(
    (s) => assetTraces?.[s]?.sku === 'breaker-20a' || assetTraces?.[s]?.slot === 'breaker'
  ).length;
  const spareCount = bagBreakerCount;

  // Separate into odd (left column: 1, 3, 5...) and even (right column: 2, 4, 6...)
  const leftSlots: BreakerSlot[] = [];
  const rightSlots: BreakerSlot[] = [];
  slots.forEach((slot, idx) => {
    const num = getSlotNumber(slot.slotId) || idx + 1;
    const isLeft = slot.position ? slot.position === 'LEFT' : num % 2 === 1;
    if (isLeft) leftSlots.push(slot);
    else rightSlots.push(slot);
  });

  const rowCount = Math.max(leftSlots.length, rightSlots.length, 1);
  const totalWatts = slots.reduce((sum, s) => sum + getActiveWatts(s, box.mainSwitchOn), 0);
  const totalAmps = totalWatts / 127.0;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();

      if (!doorOpen) {
        if (key === 'e') {
          e.preventDefault();
          e.stopPropagation();
          setDoorOpen(true);
          setCursor('MAIN');
        }
        return;
      }

      if (key === 'arrowup' || key === 'w') {
        e.preventDefault();
        e.stopPropagation();
        setCursor((prev) => {
          if (prev === 'MAIN') return 'MAIN';
          if (prev.row === 0) return 'MAIN';
          return { row: prev.row - 1, col: prev.col };
        });
      } else if (key === 'arrowdown' || key === 's') {
        e.preventDefault();
        e.stopPropagation();
        setCursor((prev) => {
          if (prev === 'MAIN') {
            if (leftSlots.length > 0) return { row: 0, col: 0 };
            if (rightSlots.length > 0) return { row: 0, col: 1 };
            return 'MAIN';
          }
          const colArr = prev.col === 0 ? leftSlots : rightSlots;
          if (prev.row + 1 < colArr.length) {
            return { row: prev.row + 1, col: prev.col };
          }
          return prev;
        });
      } else if (key === 'arrowleft' || key === 'a') {
        e.preventDefault();
        e.stopPropagation();
        setCursor((prev) => {
          if (prev === 'MAIN' || prev.col === 0) return prev;
          if (leftSlots.length === 0) return prev;
          return { row: Math.min(prev.row, leftSlots.length - 1), col: 0 };
        });
      } else if (key === 'arrowright' || key === 'd') {
        e.preventDefault();
        e.stopPropagation();
        setCursor((prev) => {
          if (prev === 'MAIN' || prev.col === 1) return prev;
          if (rightSlots.length === 0) return prev;
          return { row: Math.min(prev.row, rightSlots.length - 1), col: 1 };
        });
      } else if (key === 'enter' || key === ' ' || key === 'e') {
        e.preventDefault();
        e.stopPropagation();
        if (cursor === 'MAIN') {
          onAction('TOGGLE_MAIN_SWITCH', { boxId: box.boxId });
          return;
        }
        const target = cursor.col === 0 ? leftSlots[cursor.row] : rightSlots[cursor.row];
        if (!target) return;
        if (target.status === 'BURNED') {
          if (spareCount > 0) {
            onAction('REPLACE_BREAKER', { boxId: box.boxId, slotId: target.slotId });
          }
        } else {
          onAction('TOGGLE_BREAKER', { boxId: box.boxId, slotId: target.slotId });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [doorOpen, cursor, leftSlots, rightSlots, box.boxId, spareCount, onAction]);

  const renderSlot = (slot: BreakerSlot | undefined, side: 'left' | 'right', rowIndex: number) => {
    if (!slot) {
      const emptyNum = side === 'left' ? rowIndex * 2 + 1 : rowIndex * 2 + 2;
      return (
        <div key={`empty-${side}-${rowIndex}`} className="bb-slot empty mm-mono">
          [B{emptyNum}] · [VACÍO]
        </div>
      );
    }

    const amps = getAmperage(slot);
    const activeWatts = getActiveWatts(slot, box.mainSwitchOn);
    const pct = slot.maxWatts > 0 ? Math.min(100, Math.round((activeWatts / slot.maxWatts) * 100)) : 0;
    const thermalClass = getThermalClass(pct, slot.status);
    const isBurned = slot.status === 'BURNED';
    const isTripped = slot.status === 'TRIPPED';
    const leverState = slot.status === 'ON' ? 'on' : isTripped ? 'tripped' : 'off';

    const colIndex: 0 | 1 = side === 'left' ? 0 : 1;
    const isFocused =
      doorOpen &&
      cursor !== 'MAIN' &&
      cursor.col === colIndex &&
      cursor.row === rowIndex;

    return (
      <div
        key={slot.slotId}
        className={`bb-slot ${side} ${slot.status.toLowerCase()}${isFocused ? ' bb-focused' : ''}`}
        onMouseEnter={() => setCursor({ row: rowIndex, col: colIndex })}
      >
        <div className="bb-slot-top">
          <div className="bb-slot-id-group mm-mono">
            {isFocused && <span className="bb-focus-arrow">▸</span>}
            <span className="bb-slot-id">[{slot.slotId.toUpperCase()}]</span>
            <span className="bb-slot-amps">{amps}A</span>
          </div>

          {isBurned ? (
            <span className="bb-trip-flag mm-mono" style={{ color: '#fca5a5' }}>
              <AlertTriangle size={11} /> QUEMADA
            </span>
          ) : (
            <button
              type="button"
              className="bb-lever-btn mm-mono"
              onClick={() => onAction('TOGGLE_BREAKER', { boxId: box.boxId, slotId: slot.slotId })}
              title={
                isTripped
                  ? 'Disparada: clic para bajar a OFF (rearmar)'
                  : slot.status === 'ON'
                    ? 'Clic para apagar (OFF)'
                    : 'Clic para encender (ON)'
              }
            >
              <span className={`bb-lever-knob ${leverState}`}>
                {isTripped ? 'TRIP!' : slot.status}
              </span>
            </button>
          )}
        </div>

        {isBurned ? (
          <button
            type="button"
            className="bb-replace-btn mm-mono"
            style={{
              background: spareCount > 0 ? '#eab308' : '#334155',
              color: spareCount > 0 ? '#090b0d' : '#94a3b8',
            }}
            disabled={spareCount <= 0}
            onClick={() => onAction('REPLACE_BREAKER', { boxId: box.boxId, slotId: slot.slotId })}
            title={spareCount > 0 ? 'Instalar pastilla 20A de la mochila' : 'Sin repuestos en mochila'}
          >
            <Wrench size={12} />
            Reemplazar con 20A
          </button>
        ) : (
          <div className="bb-slot-bottom">
            <div className="bb-thermal-wrap" title={`${pct}% de ${slot.maxWatts}W`}>
              <div
                className={`bb-thermal-fill ${thermalClass}`}
                style={{ width: `${isTripped ? 100 : pct}%` }}
              />
            </div>
            {isTripped ? (
              <span className="bb-trip-flag mm-mono">[!] REARMAR</span>
            ) : (
              <span className="bb-slot-watts mm-mono">{activeWatts}W</span>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 1000 }} onClick={onClose}>
      <div className="bb-modal" onClick={(e) => e.stopPropagation()}>
        <div className="bb-body">
          <div className={`bb-stage ${doorOpen ? 'open' : ''}`}>
            {/* Left: Physical Load Center Cabinet (revealed when door swings right) */}
            <div className="bb-cabinet-slot">
              <div className="bb-cabinet">
                {/* Main Breaker */}
                <div className="bb-main-box">
                  <span className="bb-main-title mm-mono">Interruptor Principal (Main)</span>
                  <button
                    type="button"
                    className={`bb-main-breaker mm-mono${doorOpen && cursor === 'MAIN' ? ' bb-focused' : ''}`}
                    onMouseEnter={() => setCursor('MAIN')}
                    onClick={() => onAction('TOGGLE_MAIN_SWITCH', { boxId: box.boxId })}
                  >
                    <span className="bb-main-rating">
                      {doorOpen && cursor === 'MAIN' ? '▸ ' : ''}[=== 100A / 2P ===]
                    </span>
                    <div className="bb-main-track">
                      <span style={{ color: box.mainSwitchOn ? '#4ade80' : '#64748b' }}>ON</span>
                      <div className="bb-main-slider">
                        <div className={`bb-main-handle ${box.mainSwitchOn ? 'on' : 'off'}`} />
                      </div>
                      <span style={{ color: !box.mainSwitchOn ? '#f87171' : '#64748b' }}>OFF</span>
                    </div>
                  </button>
                  <span className={`bb-main-status mm-mono ${box.mainSwitchOn ? 'on' : 'off'}`}>
                    Estado: {box.mainSwitchOn ? 'ENERGIZADO (127V AC)' : 'DESENERGIZADO (0V)'}
                  </span>
                </div>

                {/* Column Headers */}
                <div className="bb-col-header-row mm-mono">
                  <span>Columna A (Impares)</span>
                  <span />
                  <span style={{ textAlign: 'right' }}>Columna B (Pares)</span>
                </div>

                {/* 2-Column Busbar Grid */}
                <div className="bb-bus-grid">
                  <div className="bb-col">
                    {Array.from({ length: rowCount }, (_, i) => renderSlot(leftSlots[i], 'left', i))}
                  </div>
                  <div className={`bb-busbar ${box.mainSwitchOn ? '' : 'off'}`} title="Barra conductora central" />
                  <div className="bb-col">
                    {Array.from({ length: rowCount }, (_, i) => renderSlot(rightSlots[i], 'right', i))}
                  </div>
                </div>
              </div>
            </div>

            {/* Hinged Door: Closed covers cabinet; Open swings right revealing Circuit Directory */}
            <div className="bb-door">
              {/* Exterior Face */}
              <div
                className="bb-door-face bb-door-front"
                onClick={() => setDoorOpen(true)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setDoorOpen(true);
                  }
                }}
                title="Haz clic para abrir la puerta del centro de carga"
              >
                <span className="bb-door-latch" />
                <span className="bb-door-hinge top" />
                <span className="bb-door-hinge bottom" />

                <div className="bb-door-badge mm-mono">
                  VÉRTICE QO · {box.label}
                </div>

                <div className="bb-door-warning mm-mono">
                  <Zap size={26} />
                  <strong style={{ fontSize: '0.86rem', letterSpacing: '0.06em' }}>
                    PELIGRO · ALTA TENSIÓN
                  </strong>
                  <span style={{ fontSize: '0.72rem', color: '#fef08a' }}>
                    127V / 220V AC · 60 Hz · 100A MAX
                  </span>
                </div>

                <div className="bb-door-cta mm-mono">
                  Presiona [E] para abrir la tapa →
                </div>
              </div>

              {/* Interior Face (Fixed White Sticker Directory with Black Marker Text) */}
              <div className="bb-door-face bb-door-back">
                <div className="bb-sticker">
                  <div>
                    <div className="bb-dir-head">
                      <h4 className="bb-dir-title">DIRECTORIO DE CIRCUITOS</h4>
                      <p className="bb-dir-sub">{box.label} · Piso {box.floor}</p>
                    </div>

                    <div className="bb-dir-list" style={{ marginTop: 8 }}>
                      {slots.map((slot) => {
                        const activeWatts = getActiveWatts(slot, box.mainSwitchOn);
                        const amps = (activeWatts / 127.0).toFixed(1);
                        const rating = getAmperage(slot);
                        return (
                          <div key={slot.slotId} className="bb-dir-row">
                            <div className="bb-dir-row-top">
                              <span>{slot.slotId.toUpperCase()}: {slot.label}</span>
                              <span>{rating}A</span>
                            </div>
                            <div className="bb-dir-row-meta">
                              <span>{activeWatts}W / {slot.maxWatts}W ({amps}A)</span>
                              <span>{slot.status}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="bb-dir-summary">
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Total:</span>
                        <span>{totalWatts.toLocaleString()} W ({totalAmps.toFixed(1)} A)</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Capacidad:</span>
                        <span>100A / 12,700 W</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Repuestos (Mochila):</span>
                        <span>{spareCount}x 20A</span>
                      </div>
                    </div>

                    <div className="bb-dir-tip">
                      <Info size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                      Tip: Si una pastilla se bota (TRIP!), bájala a OFF y luego súbela a ON.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
