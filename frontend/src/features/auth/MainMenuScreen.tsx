import React, { useState } from 'react';
import { GameUser } from './LoginScreen';
import { MenuBackground } from './MenuBackground';
import { Terminal, Play, FolderOpen, Users, LogOut, ChevronRight } from 'lucide-react';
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

export const MainMenuScreen: React.FC<MainMenuScreenProps> = ({
  user,
  onStartRoom,
  onLogout,
}) => {
  const [panel, setPanel] = useState<'main' | 'load' | 'join'>('main');
  const [saves, setSaves] = useState<SaveItem[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const loadSaves = async () => {
    setError(null);
    const res = await fetch(`/api/saves?userId=${encodeURIComponent(user.userId)}`);
    const data = await res.json();
    setSaves(Array.isArray(data) ? data : []);
    setPanel('load');
  };

  const handleNewGame = async () => {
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
    } finally {
      setCreating(false);
    }
  };

  const handleJoinFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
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

            <div className="mm-actions">
              <button
                type="button"
                disabled={creating}
                className="mm-btn mm-btn-primary mm-mono"
                onClick={handleNewGame}
              >
                <span className="mm-btn-label">
                  <Play size={15} />
                  {creating ? 'Generando partida...' : 'Generar una nueva partida'}
                </span>
                <ChevronRight size={15} />
              </button>

              <button
                type="button"
                className="mm-btn mm-btn-secondary mm-mono"
                onClick={loadSaves}
              >
                <span className="mm-btn-label">
                  <FolderOpen size={15} />
                  Cargar Partida
                </span>
                <ChevronRight size={15} />
              </button>

              <button
                type="button"
                className="mm-btn mm-btn-secondary mm-mono"
                onClick={() => { setError(null); setPanel('join'); }}
              >
                <span className="mm-btn-label">
                  <Users size={15} />
                  Unirse a un amigo
                </span>
                <ChevronRight size={15} />
              </button>

              <button
                type="button"
                className="mm-btn mm-btn-ghost mm-mono"
                onClick={onLogout}
              >
                <span className="mm-btn-label">
                  <LogOut size={15} />
                  Salir
                </span>
                <span className="mm-kbd">[ESC]</span>
              </button>
            </div>
          </main>
        )}

        {panel === 'load' && (
          <main className="mm-hero">
            <div className="clean-split-form" style={{ maxWidth: 680, textAlign: 'left' }}>
              <h2 className="mm-mono" style={{ margin: '0 0 6px', fontSize: '1.45rem' }}>
                Cargar Partida ({saves.length})
              </h2>
              <p className="mm-modal-desc" style={{ marginBottom: 20 }}>
                Selecciona una partida guardada para retomar exactamente donde la dejaste.
              </p>

              {saves.length === 0 ? (
                <div className="empty-state" style={{ marginBottom: 18 }}>
                  No tienes partidas guardadas aún.
                </div>
              ) : (
                <div className="mm-table-wrap">
                  <table className="mm-saves-table mm-mono">
                    <thead>
                      <tr>
                        <th>Sala</th>
                        <th>Escenario</th>
                        <th>Tick</th>
                        <th>Guardado</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {saves.map((s) => (
                        <tr key={s.roomCode}>
                          <td className="mm-table-code">{s.roomCode}</td>
                          <td>{s.scenarioId}</td>
                          <td>#{s.tickCount}</td>
                          <td>{new Date(s.updatedAt).toLocaleString()}</td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="mm-table-load-btn mm-mono"
                              onClick={() => onStartRoom(s.roomCode)}
                            >
                              Cargar →
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="split-switch mm-mono" style={{ marginTop: 22 }}>
                <button
                  type="button"
                  className="split-switch-link"
                  onClick={() => setPanel('main')}
                >
                  ← Volver al menú principal
                </button>
              </div>
            </div>
          </main>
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
                  onClick={() => setPanel('main')}
                >
                  ← Volver al menú principal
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
