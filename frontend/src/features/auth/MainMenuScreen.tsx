import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GameUser } from './LoginScreen';
import { MenuBackground } from './MenuBackground';
import {
  Terminal,
  Play,
  FolderOpen,
  Users,
  LogOut,
  ChevronRight,
  ArrowLeft,
  Clock,
  Cpu,
} from 'lucide-react';
import './MainMenuScreen.css';

interface SaveItem {
  roomCode: string;
  scenarioId: string;
  tickCount: number;
  updatedAt: string;
}

interface MainMenuScreenProps {
  user: GameUser;
  onStartRoom: (roomCode: string) => void;
  onLogout: () => void;
}

const SCENARIO_LABELS: Record<string, string> = {
  'edificio-operando': 'Edificio Completo Operando',
  'vertical-slice-ventas': 'Vertical Slice: Ventas',
};

function formatScenarioName(scenarioId: string): string {
  return SCENARIO_LABELS[scenarioId] ?? scenarioId;
}

export const MainMenuScreen: React.FC<MainMenuScreenProps> = ({
  user,
  onStartRoom,
  onLogout,
}) => {
  const [panel, setPanel] = useState<'main' | 'load' | 'join'>('main');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [saves, setSaves] = useState<SaveItem[]>([]);
  const [selectedSaveIndex, setSelectedSaveIndex] = useState(0);
  const [loadingSaves, setLoadingSaves] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const joinInputRef = useRef<HTMLInputElement | null>(null);
  const saveRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

  const loadSaves = useCallback(async () => {
    setError(null);
    setLoadingSaves(true);
    setPanel('load');
    try {
      const res = await fetch(`/api/saves?userId=${encodeURIComponent(user.userId)}`);
      if (!res.ok) {
        setError('No se pudieron cargar las partidas guardadas.');
        setSaves([]);
        return;
      }
      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      setSaves(list);
      setSelectedSaveIndex(0);
    } catch {
      setError('No se pudo conectar con el servidor para cargar las partidas.');
      setSaves([]);
    } finally {
      setLoadingSaves(false);
    }
  }, [user.userId]);

  const handleNewGame = useCallback(async () => {
    if (creating) return;
    setError(null);
    setCreating(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenarioId: 'edificio-operando',
          ownerUserId: user.userId,
          ownerUsername: user.displayName,
        }),
      });
      if (!res.ok) {
        setError('No se pudo crear la nueva partida.');
        return;
      }
      const data = await res.json();
      onStartRoom(data.roomCode);
    } catch {
      setError('No se pudo conectar con el servidor.');
    } finally {
      setCreating(false);
    }
  }, [creating, onStartRoom, user.displayName, user.userId]);

  const openJoinPanel = useCallback(() => {
    setError(null);
    setPanel('join');
  }, []);

  const returnToMain = useCallback(() => {
    setError(null);
    setPanel('main');
  }, []);

  // Auto-focus room code input when entering join panel
  useEffect(() => {
    if (panel === 'join') {
      joinInputRef.current?.focus();
    }
  }, [panel]);

  // Keep selected save row visible when navigating with keyboard
  useEffect(() => {
    if (panel !== 'load') return;
    const row = saveRowRefs.current[selectedSaveIndex];
    row?.scrollIntoView({ block: 'nearest' });
  }, [panel, selectedSaveIndex]);

  // Global keyboard navigation for main menu, load menu, and join panel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (panel === 'main') {
        if (inInput) return;
        const optionCount = 4;
        if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
          e.preventDefault();
          setSelectedIndex((prev) => (prev - 1 + optionCount) % optionCount);
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
          e.preventDefault();
          setSelectedIndex((prev) => (prev + 1) % optionCount);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (selectedIndex === 0) void handleNewGame();
          else if (selectedIndex === 1) void loadSaves();
          else if (selectedIndex === 2) openJoinPanel();
          else if (selectedIndex === 3) onLogout();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onLogout();
        }
        return;
      }

      if (panel === 'load') {
        if (e.key === 'Escape') {
          e.preventDefault();
          returnToMain();
          return;
        }
        if (saves.length === 0 || loadingSaves) {
          if (e.key === 'Enter' && !loadingSaves) {
            e.preventDefault();
            returnToMain();
          }
          return;
        }
        if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
          e.preventDefault();
          setSelectedSaveIndex((prev) => (prev - 1 + saves.length) % saves.length);
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
          e.preventDefault();
          setSelectedSaveIndex((prev) => (prev + 1) % saves.length);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const chosen = saves[selectedSaveIndex];
          if (chosen) onStartRoom(chosen.roomCode);
        }
        return;
      }

      if (panel === 'join') {
        if (e.key === 'Escape') {
          e.preventDefault();
          returnToMain();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    panel,
    selectedIndex,
    saves,
    selectedSaveIndex,
    loadingSaves,
    handleNewGame,
    loadSaves,
    openJoinPanel,
    onLogout,
    onStartRoom,
    returnToMain,
  ]);

  const handleJoinFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
      if (!res.ok) {
        setError(`La partida ${code} no existe.`);
        return;
      }
      const data = await res.json();
      if (!data.hostOnline) {
        setError(`El anfitrión (${data.ownerUsername || 'amigo'}) no está en línea ni en partida en ${code}.`);
        return;
      }
      onStartRoom(code);
    } catch {
      setError('No se pudo conectar con el servidor.');
    }
  };

  return (
    <div className="mm-root">
      <section className="mm-screen">
        <MenuBackground subtitle={`Operador: ${user.displayName} (${user.email})`} />

        {panel === 'main' && (
          <main className="mm-hero">
            <div className="mm-pill mm-mono">
              <Terminal size={13} />
              <span>Entorno Corporativo · 2D</span>
            </div>

            <h1 className="mm-title mm-mono">
              Vértice <span className="mm-title-accent">Sistemas</span>
            </h1>
            <p className="mm-subtitle mm-mono">Simulador de Redes</p>
            <p className="mm-tagline">
              Conviértete en un ingeniero en sistemas dentro de una empresa de tecnología.
            </p>

            <div className="mm-divider" />

            {error && <div className="text-err" style={{ marginBottom: 12 }}>{error}</div>}

            <div className="mm-actions" role="menu" aria-label="Menú principal">
              <button
                type="button"
                role="menuitem"
                disabled={creating}
                className={`mm-btn mm-btn-primary mm-mono${selectedIndex === 0 ? ' mm-btn-selected' : ''}`}
                onMouseEnter={() => setSelectedIndex(0)}
                onClick={handleNewGame}
              >
                <span className="mm-btn-label">
                  <Play size={15} />
                  {creating ? 'Generando partida...' : 'Generar una nueva partida'}
                </span>
                <ChevronRight size={15} className="mm-chevron" />
              </button>

              <button
                type="button"
                role="menuitem"
                className={`mm-btn mm-btn-secondary mm-mono${selectedIndex === 1 ? ' mm-btn-selected' : ''}`}
                onMouseEnter={() => setSelectedIndex(1)}
                onClick={loadSaves}
              >
                <span className="mm-btn-label">
                  <FolderOpen size={15} className="mm-icon" />
                  Cargar Partida
                </span>
                <ChevronRight size={15} className="mm-chevron" />
              </button>

              <button
                type="button"
                role="menuitem"
                className={`mm-btn mm-btn-secondary mm-mono${selectedIndex === 2 ? ' mm-btn-selected' : ''}`}
                onMouseEnter={() => setSelectedIndex(2)}
                onClick={openJoinPanel}
              >
                <span className="mm-btn-label">
                  <Users size={15} className="mm-icon" />
                  Unirse a un amigo
                </span>
                <ChevronRight size={15} className="mm-chevron" />
              </button>

              <button
                type="button"
                role="menuitem"
                className={`mm-btn mm-btn-ghost mm-mono${selectedIndex === 3 ? ' mm-btn-selected' : ''}`}
                onMouseEnter={() => setSelectedIndex(3)}
                onClick={onLogout}
              >
                <span className="mm-btn-label">
                  <LogOut size={15} className="mm-icon" />
                  Salir
                </span>
                <span className="mm-kbd">[ESC]</span>
              </button>
            </div>

            <p className="mm-kbd-hints mm-mono">
              ↑ ↓ Navegar · Enter Seleccionar · Esc Salir
            </p>
          </main>
        )}

        {panel === 'load' && (
          <div className="mm-load-screen">
            <div className="mm-load-header">
              <div>
                <div className="mm-load-title-row">
                  <FolderOpen size={16} color="#FF2A4D" />
                  <h2 className="mm-load-title mm-mono">Cargar Partida</h2>
                </div>
                <div className="mm-breadcrumb mm-mono">
                  <button type="button" className="mm-bc-btn" onClick={returnToMain}>
                    Menú principal
                  </button>
                  <span>/</span>
                  <span className="mm-bc-active">
                    Partidas guardadas ({saves.length})
                  </span>
                </div>
              </div>

              <button
                type="button"
                className="mm-back-btn mm-mono"
                onClick={returnToMain}
              >
                <ArrowLeft size={14} />
                Volver
                <span className="mm-kbd">[ESC]</span>
              </button>
            </div>

            <div className="mm-load-main">
              <div className="mm-section-head">
                <div>
                  <p className="mm-level-tag mm-mono">Persistencia · PostgreSQL</p>
                  <h3 className="mm-section-title mm-mono">
                    Selecciona una partida para continuar
                  </h3>
                </div>
                <span className="mm-section-count mm-mono">
                  {loadingSaves
                    ? 'Cargando...'
                    : `${saves.length} ${saves.length === 1 ? 'registro' : 'registros'}`}
                </span>
              </div>

              {error && (
                <div className="text-err" style={{ marginBottom: 16 }}>
                  {error}
                </div>
              )}

              {loadingSaves ? (
                <div className="mm-empty-box mm-mono">
                  Consultando partidas guardadas...
                </div>
              ) : saves.length === 0 ? (
                <div className="mm-empty-box mm-mono">
                  <p style={{ margin: '0 0 16px' }}>
                    No tienes partidas guardadas aún.
                  </p>
                  <button
                    type="button"
                    className="mm-sp-load mm-mono"
                    onClick={returnToMain}
                  >
                    ← Volver al menú principal
                  </button>
                </div>
              ) : (
                <>
                  <div className="mm-table-wrap mm-load-table-wrap">
                    <table className="mm-saves-table mm-mono">
                      <thead>
                        <tr>
                          <th>Sala</th>
                          <th>Escenario</th>
                          <th>Progreso</th>
                          <th>Último guardado</th>
                          <th style={{ textAlign: 'right' }}>Acción</th>
                        </tr>
                      </thead>
                      <tbody>
                        {saves.map((s, idx) => {
                          const isSelected = idx === selectedSaveIndex;
                          return (
                            <tr
                              key={s.roomCode}
                              ref={(el) => {
                                saveRowRefs.current[idx] = el;
                              }}
                              className={`mm-save-row${isSelected ? ' mm-save-row-selected' : ''}`}
                              onMouseEnter={() => setSelectedSaveIndex(idx)}
                              onClick={() => onStartRoom(s.roomCode)}
                            >
                              <td className="mm-table-code">
                                <span className="mm-save-indicator">{isSelected ? '▸' : ' '}</span>
                                {s.roomCode}
                              </td>
                              <td>{formatScenarioName(s.scenarioId)}</td>
                              <td>
                                <span className="mm-save-meta-inline">
                                  <Cpu size={12} />
                                  Tick #{s.tickCount}
                                </span>
                              </td>
                              <td>
                                <span className="mm-save-meta-inline">
                                  <Clock size={12} />
                                  {new Date(s.updatedAt).toLocaleString()}
                                </span>
                              </td>
                              <td style={{ textAlign: 'right' }}>
                                <button
                                  type="button"
                                  className={`mm-table-load-btn mm-mono${isSelected ? ' mm-table-load-btn-active' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onStartRoom(s.roomCode);
                                  }}
                                >
                                  Cargar →
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <p className="mm-kbd-hints mm-mono" style={{ textAlign: 'center', marginTop: 16 }}>
                    ↑ ↓ Seleccionar partida · Enter Cargar · Esc Volver
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {panel === 'join' && (
          <main className="mm-hero">
            <form className="clean-split-form" style={{ textAlign: 'left' }} onSubmit={handleJoinFriend}>
              <h2 className="mm-mono" style={{ margin: '0 0 6px', fontSize: '1.45rem' }}>Unirse a un amigo</h2>
              <p className="mm-modal-desc" style={{ marginBottom: 22 }}>
                El anfitrión debe estar en línea y dentro de la partida.
              </p>
              {error && <div className="text-err" style={{ marginBottom: 12 }}>{error}</div>}
              <div className="clean-field">
                <label className="mm-field-label mm-mono">Código de sala</label>
                <input
                  ref={joinInputRef}
                  className="clean-input mm-mono"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Ej. VRT-A1B2"
                />
              </div>
              <button type="submit" className="mm-btn mm-btn-primary mm-mono" style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}>
                Verificar y Unirse
              </button>

              <div className="split-switch mm-mono" style={{ marginTop: 22 }}>
                <button
                  type="button"
                  className="split-switch-link"
                  onClick={returnToMain}
                >
                  ← Volver al menú principal [ESC]
                </button>
              </div>
            </form>
          </main>
        )}

        <footer className="mm-footer mm-mono">
          Vértice Sistemas · Persistencia en PostgreSQL
        </footer>
      </section>
    </div>
  );
};
