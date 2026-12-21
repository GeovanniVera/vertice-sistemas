import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight, X } from 'lucide-react';
import { FLOORS, FloorId } from './interactions';

interface ElevatorModalProps {
  activeFloor: FloorId;
  onSelectFloor: (floor: FloorId) => void;
  onClose: () => void;
}

const ORDERED_FLOORS = [...FLOORS].reverse(); // P3, P2, P1, B1

/**
 * Industrial elevator control panel with LED floor indicator and arrow-key navigation.
 */
export const ElevatorModal: React.FC<ElevatorModalProps> = ({
  activeFloor,
  onSelectFloor,
  onClose,
}) => {
  const initialIdx = Math.max(
    0,
    ORDERED_FLOORS.findIndex((f) => f.id === activeFloor)
  );
  const [cursorIdx, setCursorIdx] = useState(initialIdx);

  const activeMeta = ORDERED_FLOORS.find((f) => f.id === activeFloor) || ORDERED_FLOORS[0];
  const targetFloor = ORDERED_FLOORS[cursorIdx];
  const dirHint =
    cursorIdx < initialIdx ? 'up' : cursorIdx > initialIdx ? 'down' : 'idle';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        e.preventDefault();
        e.stopPropagation();
        setCursorIdx((i) => (i - 1 + ORDERED_FLOORS.length) % ORDERED_FLOORS.length);
      } else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        setCursorIdx((i) => (i + 1) % ORDERED_FLOORS.length);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const chosen = ORDERED_FLOORS[cursorIdx];
        if (chosen) onSelectFloor(chosen.id);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [cursorIdx, onSelectFloor, onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{
          maxWidth: 360,
          width: '92vw',
          background: 'linear-gradient(180deg, #121720 0%, #0b0f16 100%)',
          border: '1.5px solid #2c3748',
          borderRadius: 16,
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.75)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Brushed Header */}
        <div
          style={{
            padding: '12px 16px',
            background: '#090d14',
            borderBottom: '1px solid #1e293b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span className="mm-mono" style={{ fontSize: '0.78rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.08em' }}>
            ASCENSOR · VÉRTICE
          </span>
          <button type="button" className="btn-icon" onClick={onClose} title="Cerrar (Esc)">
            <X size={16} />
          </button>
        </div>

        {/* Digital LED Floor Indicator */}
        <div
          style={{
            margin: '14px 16px 10px',
            padding: '12px 14px',
            background: '#05080d',
            border: '1px solid #1f2937',
            borderRadius: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div className="mm-mono" style={{ fontSize: '0.65rem', color: '#64748b', letterSpacing: '0.1em' }}>
              PISO ACTUAL
            </div>
            <div className="mm-mono" style={{ fontSize: '1.55rem', fontWeight: 800, color: '#4ade80', lineHeight: 1.1 }}>
              {activeFloor}
            </div>
            <div className="mm-mono" style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 2 }}>
              {activeMeta.leftRoom} / {activeMeta.rightRoom}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <ArrowUp size={18} color={dirHint === 'up' ? '#38bdf8' : '#1e293b'} />
            <ArrowDown size={18} color={dirHint === 'down' ? '#38bdf8' : '#1e293b'} />
          </div>
        </div>

        {/* Floor Buttons Matrix */}
        <div style={{ padding: '4px 16px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {ORDERED_FLOORS.map((f, idx) => {
            const isCurrent = activeFloor === f.id;
            const isCursor = idx === cursorIdx;
            return (
              <button
                key={f.id}
                type="button"
                className="mm-mono"
                onClick={() => onSelectFloor(f.id)}
                onMouseEnter={() => setCursorIdx(idx)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: isCursor
                    ? 'rgba(56, 189, 248, 0.14)'
                    : isCurrent
                      ? 'rgba(34, 211, 127, 0.08)'
                      : '#131922',
                  border: `1.5px solid ${
                    isCursor ? '#38bdf8' : isCurrent ? 'rgba(34, 211, 127, 0.5)' : '#232c3b'
                  }`,
                  color: '#f1f5f9',
                  cursor: 'pointer',
                  transition: 'all 0.12s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: '0.76rem',
                      background: isCurrent ? 'rgba(34, 211, 127, 0.2)' : '#0b0f16',
                      border: `1.5px solid ${isCurrent ? '#22d37f' : isCursor ? '#38bdf8' : '#334155'}`,
                      color: isCurrent ? '#4ade80' : isCursor ? '#e0f2fe' : '#cbd5e1',
                    }}
                  >
                    {f.id}
                  </span>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>{f.label}</div>
                    <div style={{ fontSize: '0.65rem', color: '#64748b' }}>
                      {f.leftRoom} · {f.rightRoom}
                    </div>
                  </div>
                </div>

                <span style={{ fontSize: '0.7rem', color: isCurrent ? '#4ade80' : isCursor ? '#38bdf8' : '#64748b' }}>
                  {isCurrent ? 'AQUÍ' : <ChevronRight size={15} />}
                </span>
              </button>
            );
          })}
        </div>

        {/* Footer Hint */}
        <div
          className="mm-mono"
          style={{
            padding: '8px 14px',
            background: '#090d14',
            borderTop: '1px solid #1e293b',
            fontSize: '0.66rem',
            color: '#64748b',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>↑↓ Seleccionar · Enter: Ir a {targetFloor?.id}</span>
          <span>[Esc] Cerrar</span>
        </div>
      </div>
    </div>
  );
};
