import React from 'react';
import { Play, ZoomIn, ZoomOut } from 'lucide-react';
import { DeviceState } from '../../../types/simulation';
import { FloorFilter } from './topologyLayout';

interface TopologyToolbarProps {
  floorFilter: FloorFilter;
  showCopper: boolean;
  showFiber: boolean;
  showPower: boolean;
  pingSrc: string;
  pingDst: string;
  pingActive: boolean;
  hasCustomPositions: boolean;
  zoom: number;
  selectableDevices: DeviceState[];
  onSetFloorFilter: (fl: FloorFilter) => void;
  onToggleCopper: () => void;
  onToggleFiber: () => void;
  onTogglePower: () => void;
  onSetPingSrc: (id: string) => void;
  onSetPingDst: (id: string) => void;
  onRunPing: () => void;
  onClearPing: () => void;
  onResetPositions: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
}

/**
 * Top toolbar for the topology canvas: floor filter, layer toggles, and live ping simulator.
 */
export const TopologyToolbar: React.FC<TopologyToolbarProps> = ({
  floorFilter,
  showCopper,
  showFiber,
  showPower,
  pingSrc,
  pingDst,
  pingActive,
  hasCustomPositions,
  zoom,
  selectableDevices,
  onSetFloorFilter,
  onToggleCopper,
  onToggleFiber,
  onTogglePower,
  onSetPingSrc,
  onSetPingDst,
  onRunPing,
  onClearPing,
  onResetPositions,
  onZoomIn,
  onZoomOut,
  onZoomReset,
}) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      padding: '8px 12px',
      background: '#0d1117',
      borderBottom: '1px solid #1e293b',
      flexWrap: 'wrap',
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      {(['ALL', 'B1', 'P1', 'P2', 'P3'] as FloorFilter[]).map((fl) => (
        <button
          key={fl}
          type="button"
          className={`btn-small mm-mono ${floorFilter === fl ? 'mm-btn-primary' : ''}`}
          style={{ width: 'auto', padding: '4px 9px', fontSize: '0.72rem' }}
          onClick={() => onSetFloorFilter(fl)}
        >
          {fl === 'ALL' ? 'Todos' : fl}
        </button>
      ))}
    </div>

    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <button
        type="button"
        className={`btn-small mm-mono ${showCopper ? 'mm-btn-primary' : ''}`}
        style={{ width: 'auto', padding: '4px 9px', fontSize: '0.72rem' }}
        onClick={onToggleCopper}
      >
        Cobre (Acceso)
      </button>
      <button
        type="button"
        className={`btn-small mm-mono ${showFiber ? 'mm-btn-primary' : ''}`}
        style={{ width: 'auto', padding: '4px 9px', fontSize: '0.72rem' }}
        onClick={onToggleFiber}
      >
        Fibra (Backbone)
      </button>
      <button
        type="button"
        className={`btn-small mm-mono ${showPower ? 'mm-btn-primary' : ''}`}
        style={{ width: 'auto', padding: '4px 9px', fontSize: '0.72rem' }}
        onClick={onTogglePower}
      >
        Energía (Breaker/UPS)
      </button>
    </div>

    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <select
        className="clean-input mm-mono"
        style={{ fontSize: '0.72rem', padding: '3px 6px', width: 'auto' }}
        value={pingSrc}
        onChange={(e) => onSetPingSrc(e.target.value)}
      >
        {selectableDevices.map((d) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.deviceId}
          </option>
        ))}
      </select>
      <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
        →
      </span>
      <select
        className="clean-input mm-mono"
        style={{ fontSize: '0.72rem', padding: '3px 6px', width: 'auto' }}
        value={pingDst}
        onChange={(e) => onSetPingDst(e.target.value)}
      >
        {selectableDevices.map((d) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.deviceId}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn-small mm-btn-primary mm-mono"
        style={{ width: 'auto', padding: '4px 10px', fontSize: '0.72rem' }}
        onClick={onRunPing}
      >
        <Play size={12} /> Ping Ruta
      </button>
      {pingActive && (
        <button
          type="button"
          className="btn-small mm-mono"
          style={{ width: 'auto', padding: '4px 8px', fontSize: '0.72rem' }}
          onClick={onClearPing}
        >
          Limpiar
        </button>
      )}
      {hasCustomPositions && (
        <button
          type="button"
          className="btn-small mm-mono"
          style={{ width: 'auto', padding: '4px 8px', fontSize: '0.72rem' }}
          onClick={onResetPositions}
          title="Restablecer posiciones automáticas de los nodos"
        >
          Reordenar
        </button>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginLeft: 4 }}>
        <button
          type="button"
          className="btn-small mm-mono"
          style={{ width: 'auto', padding: '4px 7px', fontSize: '0.72rem' }}
          onClick={onZoomOut}
          title="Alejar mapa"
        >
          <ZoomOut size={12} />
        </button>
        <button
          type="button"
          className="btn-small mm-mono"
          style={{ width: 'auto', padding: '4px 7px', fontSize: '0.7rem', minWidth: 46 }}
          onClick={onZoomReset}
          title="Restablecer zoom 100%"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className="btn-small mm-mono"
          style={{ width: 'auto', padding: '4px 7px', fontSize: '0.72rem' }}
          onClick={onZoomIn}
          title="Acercar mapa"
        >
          <ZoomIn size={12} />
        </button>
      </div>
    </div>
  </div>
);
