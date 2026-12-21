import React from 'react';
import { Power, Settings } from 'lucide-react';
import { DeviceState } from '../../../types/simulation';
import { WorkspaceId, WsState } from '../types';

interface OsTopBarProps {
  device: DeviceState;
  showControls: boolean;
  wmWs: WorkspaceId;
  workspaces: Record<WorkspaceId, WsState>;
  onSelectWorkspace: (ws: WorkspaceId) => void;
  onToggleSettings: () => void;
  onTogglePowerMenu: () => void;
}

/**
 * Top status panel inside Vértice OS showing workspace pills, link status, clock, and system menus.
 */
export const OsTopBar: React.FC<OsTopBarProps> = ({
  device,
  showControls,
  wmWs,
  workspaces,
  onSelectWorkspace,
  onToggleSettings,
  onTogglePowerMenu,
}) => {
  const eth = device.interfaces?.eth0 || Object.values(device.interfaces || {})[0];
  const linkUp = Boolean(eth?.linkUp);

  return (
    <div className="vos-bar mm-mono" onClick={(e) => e.stopPropagation()}>
      <div className="vos-bar-group">
        <strong style={{ fontWeight: 700 }}>Vértice OS</strong>
        {showControls && (
          <div className="vos-ws-pills" aria-label="Escritorios virtuales">
            {([1, 2, 3, 4] as const).map((n) => (
              <button
                key={n}
                type="button"
                className={`vos-ws-pill${wmWs === n ? ' active' : ''}${
                  workspaces[n].windows.length > 0 ? ' has-win' : ''
                }`}
                onClick={() => onSelectWorkspace(n)}
              >
                {n}
              </button>
            ))}
          </div>
        )}
        <span style={{ opacity: 0.45 }}>|</span>
        <span>
          <i className={`vos-dot${linkUp ? '' : ' down'}`} />
          {eth?.portId || 'eth0'} · {linkUp ? eth?.ip || 'Sin IP' : 'sin enlace'}
        </span>
      </div>
      <div className="vos-bar-group">
        {showControls && (
          <span style={{ fontSize: '0.64rem', color: 'var(--h-muted)' }}>
            Alt+Espacio · +Flechas · +D · +Q
          </span>
        )}
        <span style={{ opacity: 0.78 }}>{device.bios.systemDate?.slice(11, 16) || '15:00'}</span>
        <button
          type="button"
          className="btn-small"
          style={{ padding: '2px 6px', display: 'inline-flex', alignItems: 'center' }}
          onClick={onToggleSettings}
          title="Ajustes del sistema y temas"
        >
          <Settings size={13} />
        </button>
        {showControls && (
          <button
            type="button"
            className="btn-small"
            style={{ padding: '2px 6px', display: 'inline-flex', alignItems: 'center' }}
            onClick={onTogglePowerMenu}
            title="Reiniciar, Apagar o Cerrar sesión"
          >
            <Power size={13} />
          </button>
        )}
      </div>
    </div>
  );
};
