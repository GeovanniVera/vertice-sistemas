import React, { useState } from 'react';
import { ArrowRight, Home, Plus, RefreshCw, Search, ShieldAlert, X } from 'lucide-react';
import { CatalogItem, WorldState } from '../../../types/simulation';
import { BrowserTabState } from '../types';
import { BrowserWebPages } from './BrowserWebPages';

interface BrowserShortcut {
  title: string;
  url: string;
}

interface BrowserAppProps {
  winId: number;
  state: BrowserTabState;
  shortcuts: BrowserShortcut[];
  worldState: WorldState;
  catalog: CatalogItem[];
  onGoUrl: (winId: number, url: string) => void;
  onUpdateState: (winId: number, patch: Partial<BrowserTabState>) => void;
  onSaveShortcuts: (next: BrowserShortcut[]) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

const ERROR_TITLES: Record<string, { title: string; code: string }> = {
  DNS_FAIL: { title: 'No se puede acceder a este sitio', code: 'ERR_NAME_NOT_RESOLVED' },
  FIREWALL_BLOCK: { title: 'Conexión bloqueada por Firewall', code: 'ERR_CONNECTION_BLOCKED' },
  SERVICE_DOWN: { title: 'El sitio rechazó la conexión', code: 'ERR_CONNECTION_REFUSED' },
};

/**
 * Isolated per-window Vértice Browser instance with home index, shortcuts, and error pages.
 */
export const BrowserApp: React.FC<BrowserAppProps> = ({
  winId,
  state,
  shortcuts,
  worldState,
  catalog,
  onGoUrl,
  onUpdateState,
  onSaveShortcuts,
  onAction,
}) => {
  const [newScTitle, setNewScTitle] = useState('');
  const [newScUrl, setNewScUrl] = useState('');

  const goHome = () => onUpdateState(winId, { home: true, draft: '', url: '', result: null });
  const errMeta = state.result
    ? ERROR_TITLES[state.result.statusCode] || { title: 'Sin conexión a la red', code: 'ERR_CONNECTION_TIMED_OUT' }
    : null;

  return (
    <div className="browser-shell" style={{ flex: 1, minHeight: 0 }}>
      <div className="hypr-browser-bar">
        <button className="hypr-icon-btn" onClick={goHome} title="Página principal (Índice)">
          <Home size={13} />
        </button>
        <button
          className="hypr-icon-btn"
          onClick={() => !state.home && state.url && onGoUrl(winId, state.url)}
          title="Recargar"
        >
          <RefreshCw size={13} />
        </button>
        <input
          className="hypr-url-input mm-mono"
          value={state.draft}
          placeholder="Buscar o escribir dominio, IP o IP:puerto..."
          onChange={(e) => onUpdateState(winId, { draft: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && onGoUrl(winId, state.draft)}
        />
        <button
          className="hypr-btn-accent mm-mono"
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '5px 10px' }}
          onClick={() => onGoUrl(winId, state.draft)}
          title="Ir a la dirección"
          aria-label="Ir"
        >
          <ArrowRight size={13} />
        </button>
      </div>

      <div className="hypr-browser-viewport" style={{ position: 'relative' }}>
        {state.home ? (
          <div className="vos-browser-home">
            <div className="vos-browser-brand mm-mono">Vértice Browser</div>
            <form
              className="vos-search-box"
              onSubmit={(e) => {
                e.preventDefault();
                onGoUrl(winId, state.draft);
              }}
            >
              <Search size={14} color="var(--h-muted)" />
              <input
                className="mm-mono"
                placeholder="Dominio, IP o IP:puerto (ej. 10.0.100.10:80)"
                value={state.draft}
                onChange={(e) => onUpdateState(winId, { draft: e.target.value })}
              />
              <button
                type="submit"
                className="btn-small mm-mono"
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '5px 8px' }}
                title="Ir"
                aria-label="Ir"
              >
                <ArrowRight size={13} />
              </button>
            </form>

            <div className="vos-shortcuts">
              {shortcuts.map((sc, idx) => (
                <div
                  key={`${sc.url}-${idx}`}
                  className="vos-shortcut-card"
                  onClick={() => onGoUrl(winId, sc.url)}
                  title={sc.url}
                >
                  <button
                    type="button"
                    className="vos-shortcut-del"
                    title="Eliminar acceso directo"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSaveShortcuts(shortcuts.filter((_, i) => i !== idx));
                    }}
                  >
                    ×
                  </button>
                  <span className="vos-shortcut-ico mm-mono">{sc.title.slice(0, 2).toUpperCase()}</span>
                  <span
                    className="mm-mono"
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      maxWidth: '100%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {sc.title}
                  </span>
                  <span
                    className="mm-mono"
                    style={{
                      fontSize: '0.6rem',
                      color: 'var(--h-muted)',
                      maxWidth: '100%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {sc.url}
                  </span>
                </div>
              ))}

              <button
                type="button"
                className="vos-shortcut-card"
                style={{ borderStyle: 'dashed' }}
                onClick={() => onUpdateState(winId, { addingShortcut: true })}
              >
                <span className="vos-shortcut-ico">
                  <Plus size={16} />
                </span>
                <span className="mm-mono" style={{ fontSize: '0.72rem' }}>
                  Agregar
                </span>
              </button>
            </div>

            {state.addingShortcut && (
              <div
                className="vos-overlay"
                style={{ inset: 0 }}
                onClick={() => onUpdateState(winId, { addingShortcut: false })}
              >
                <form
                  className="vos-power-card mm-mono"
                  style={{ width: 'min(340px, 92%)', textAlign: 'left' }}
                  onClick={(e) => e.stopPropagation()}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const t = newScTitle.trim();
                    const u = newScUrl.replace(/^https?:\/\//, '').split('/')[0].trim().toLowerCase();
                    if (!t || !u) return;
                    onSaveShortcuts([...shortcuts, { title: t, url: u }]);
                    setNewScTitle('');
                    setNewScUrl('');
                    onUpdateState(winId, { addingShortcut: false });
                  }}
                >
                  <div className="vos-settings-head">
                    <h4>Nuevo acceso directo</h4>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => onUpdateState(winId, { addingShortcut: false })}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <input
                    className="clean-input mm-mono"
                    placeholder="Nombre (ej. NAS Respaldos)"
                    value={newScTitle}
                    onChange={(e) => setNewScTitle(e.target.value)}
                  />
                  <input
                    className="clean-input mm-mono"
                    placeholder="Dominio o IP:puerto (ej. 10.0.100.20:873)"
                    value={newScUrl}
                    onChange={(e) => setNewScUrl(e.target.value)}
                  />
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 4 }}>
                    <button
                      type="button"
                      className="btn-small"
                      onClick={() => onUpdateState(winId, { addingShortcut: false })}
                    >
                      Cancelar
                    </button>
                    <button type="submit" className="hypr-btn-accent mm-mono">
                      Guardar
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        ) : !state.result || state.result.url !== state.url ? (
          <div className="hypr-muted mm-mono">Conectando con {state.url}...</div>
        ) : !state.result.ok ? (
          <div className="vos-err-page mm-mono">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={20} color="#f85149" />
              <strong style={{ fontSize: '0.96rem' }}>{errMeta?.title}</strong>
            </div>
            <span className="vos-err-code">{errMeta?.code}</span>
            <p style={{ margin: '4px 0', fontSize: '0.78rem', color: 'var(--h-muted)' }}>{state.result.message}</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button type="button" className="btn-small" onClick={() => onGoUrl(winId, state.url)}>
                Reintentar
              </button>
              <button type="button" className="btn-small" onClick={goHome}>
                Volver al inicio
              </button>
            </div>
          </div>
        ) : (
          <BrowserWebPages
            url={state.result.url}
            worldState={worldState}
            catalog={catalog}
            onAction={onAction}
          />
        )}
      </div>
    </div>
  );
};
