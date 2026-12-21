import React from 'react';
import { AlertTriangle, Power, Wrench, X, Zap } from 'lucide-react';
import { BreakerBox, BreakerSlot, PlayerInventory } from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';

interface BreakerBoxModalProps {
  box: BreakerBox;
  inventory?: PlayerInventory | null;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

const STATUS_META: Record<
  BreakerSlot['status'],
  { label: string; color: string; bg: string; border: string }
> = {
  ON: {
    label: 'ACTIVA',
    color: '#4ade80',
    bg: 'rgba(34, 197, 94, 0.14)',
    border: 'rgba(34, 197, 94, 0.45)',
  },
  TRIPPED: {
    label: 'BOTADA',
    color: '#fbbf24',
    bg: 'rgba(245, 158, 11, 0.16)',
    border: 'rgba(245, 158, 11, 0.5)',
  },
  BURNED: {
    label: 'QUEMADA',
    color: '#f87171',
    bg: 'rgba(239, 68, 68, 0.18)',
    border: 'rgba(239, 68, 68, 0.55)',
  },
  OFF: {
    label: 'APAGADA',
    color: '#94a3b8',
    bg: 'rgba(100, 116, 139, 0.14)',
    border: 'rgba(100, 116, 139, 0.4)',
  },
};

export const BreakerBoxModal: React.FC<BreakerBoxModalProps> = ({
  box,
  inventory,
  onAction,
  onClose,
}) => {
  useEscapeToClose(onClose);
  const slots = Object.values(box.breakers || {});
  const spareCount = inventory?.spareBreakers ?? 0;

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 1000 }}
      onClick={onClose}
    >
      <div
        className="modal-panel"
        style={{
          maxWidth: 520,
          width: '92vw',
          background: '#0d0f10',
          border: '1px solid #2a3137',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ borderBottom: '1px solid #20262b' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: 'rgba(250, 204, 21, 0.14)',
                border: '1px solid rgba(250, 204, 21, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#facc15',
              }}
            >
              <Zap size={18} />
            </div>
            <div>
              <h3 className="mm-mono" style={{ margin: 0, fontSize: '0.96rem', color: '#f1f5f9' }}>
                {box.label} · CENTRO DE CARGA
              </h3>
              <p className="mm-mono" style={{ margin: '2px 0 0', fontSize: '0.73rem', color: '#94a3b8' }}>
                Piso {box.floor} · {box.room} · Repuestos en mochila: <strong style={{ color: '#facc15' }}>{spareCount}</strong>
              </p>
            </div>
          </div>
          <button className="btn-secondary" onClick={onClose} title="Cerrar">
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Main Switch */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 12px',
              background: '#13171a',
              border: `1px solid ${box.mainSwitchOn ? 'rgba(34, 197, 94, 0.35)' : 'rgba(239, 68, 68, 0.4)'}`,
              borderRadius: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Power size={16} color={box.mainSwitchOn ? '#4ade80' : '#f87171'} />
              <div>
                <div className="mm-mono" style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f1f5f9' }}>
                  Interruptor Principal
                </div>
                <div className="mm-mono" style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                  Corta o habilita toda la energía de {box.room}
                </div>
              </div>
            </div>
            <button
              className={box.mainSwitchOn ? 'btn-primary' : 'btn-secondary'}
              style={{ fontSize: '0.76rem', padding: '6px 12px' }}
              onClick={() => onAction('TOGGLE_MAIN_SWITCH', { boxId: box.boxId })}
            >
              {box.mainSwitchOn ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Breaker Slots */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '52vh', overflowY: 'auto' }}>
            {slots.map((slot) => {
              const meta = STATUS_META[slot.status] || STATUS_META.OFF;
              const isBurned = slot.status === 'BURNED';
              return (
                <div
                  key={slot.slotId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '9px 12px',
                    background: '#111417',
                    border: `1px solid ${meta.border}`,
                    borderRadius: 8,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="mm-mono" style={{ fontSize: '0.8rem', fontWeight: 700, color: '#f1f5f9' }}>
                        [{slot.slotId.toUpperCase()}] {slot.label}
                      </span>
                      <span
                        className="mm-mono"
                        style={{
                          fontSize: '0.67rem',
                          fontWeight: 700,
                          color: meta.color,
                          background: meta.bg,
                          padding: '1px 6px',
                          borderRadius: 4,
                        }}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <div className="mm-mono" style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 2 }}>
                      {isBurned ? (
                        <span style={{ color: '#fca5a5', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <AlertTriangle size={12} /> Pastilla dañada: requiere reemplazo
                        </span>
                      ) : (
                        <>Carga: {slot.status === 'ON' && box.mainSwitchOn ? slot.loadWatts : 0}W / {slot.maxWatts}W</>
                      )}
                    </div>
                  </div>

                  {isBurned ? (
                    <button
                      className="btn-primary"
                      style={{
                        fontSize: '0.73rem',
                        padding: '6px 10px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        background: spareCount > 0 ? '#eab308' : '#334155',
                        color: spareCount > 0 ? '#090b0d' : '#94a3b8',
                        border: 'none',
                      }}
                      disabled={spareCount <= 0}
                      onClick={() => onAction('REPLACE_BREAKER', { boxId: box.boxId, slotId: slot.slotId })}
                      title={spareCount > 0 ? 'Instalar pastilla nueva de tu mochila' : 'Sin repuestos en mochila'}
                    >
                      <Wrench size={13} />
                      Cambiar Pastilla
                    </button>
                  ) : (
                    <button
                      className="btn-secondary"
                      style={{ fontSize: '0.73rem', padding: '6px 12px' }}
                      onClick={() => onAction('TOGGLE_BREAKER', { boxId: box.boxId, slotId: slot.slotId })}
                    >
                      {slot.status === 'ON' ? 'Bajar' : 'Subir'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
