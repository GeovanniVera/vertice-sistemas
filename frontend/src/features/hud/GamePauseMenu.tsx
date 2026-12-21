import React from 'react';
import { Save, SlidersHorizontal, X } from 'lucide-react';

interface GamePauseMenuProps {
  open: boolean;
  povTiles: number;
  onChangePovTiles: (next: number) => void;
  onResume: () => void;
  onSaveAndExit?: () => void;
}

/**
 * Pause and camera settings modal triggered by Escape when no other modal or drawer is open.
 */
export const GamePauseMenu: React.FC<GamePauseMenuProps> = ({
  open,
  povTiles,
  onChangePovTiles,
  onResume,
  onSaveAndExit,
}) => {
  if (!open) return null;

  return (
    <div className="vhud-menu-overlay" onClick={onResume} aria-label="Menú del juego">
      <div className="vhud-menu-card" onClick={(e) => e.stopPropagation()}>
        <div className="vhud-menu-head">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <SlidersHorizontal size={14} color="#38bdf8" /> MENÚ · VÉRTICE SISTEMAS
          </span>
          <button
            type="button"
            className="vhud-btn-mini"
            onClick={onResume}
            style={{ padding: '3px 6px' }}
            title="Cerrar (Esc)"
          >
            <X size={13} />
          </button>
        </div>

        <div className="vhud-menu-body">
          <div className="vhud-menu-row">
            <label htmlFor="vhud-menu-pov">
              <span>POV / Zoom</span>
              <span style={{ color: 'var(--vh-accent)' }}>{povTiles} cuadros</span>
            </label>
            <input
              id="vhud-menu-pov"
              type="range"
              min={10}
              max={28}
              step={1}
              value={povTiles}
              onChange={(e) => onChangePovTiles(Number(e.target.value))}
            />
          </div>

          <button type="button" className="vhud-menu-btn" onClick={onResume}>
            Reanudar juego
          </button>

          {onSaveAndExit && (
            <button
              type="button"
              className="vhud-menu-btn danger"
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}
              onClick={onSaveAndExit}
            >
              <Save size={14} /> Guardar y Salir
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
