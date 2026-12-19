import React, { useState } from 'react';
import { MenuBackground } from './MenuBackground';
import './MainMenuScreen.css';

export interface GameUser {
  userId: string;
  email: string;
  displayName: string;
}

interface LoginScreenProps {
  onAuthenticated: (user: GameUser) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onAuthenticated }) => {
  const [page, setPage] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = page === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        page === 'login'
          ? { email, password }
          : { email, displayName, password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Error de autenticación.');
      } else {
        onAuthenticated(data);
      }
    } catch {
      setError('No se pudo conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mm-root">
      <section className="mm-screen">
        <MenuBackground subtitle={`Vértice Sistemas · ${page === 'login' ? 'Iniciar Sesión' : 'Registro'}`} />

        <div className="split-page">
          {/* Left 50%: Brand / Visual / Text */}
          <div className="split-left">
            <div className="mm-pill mm-mono">
              <span>{page === 'login' ? 'ACCESO AL SISTEMA' : 'ALTA DE OPERADOR'}</span>
            </div>
            <h1 className="mm-title mm-mono" style={{ fontSize: 'clamp(28px, 4vw, 48px)', marginTop: 18 }}>
              Vértice <span className="mm-title-accent">Sistemas</span>
            </h1>
            <p className="mm-subtitle mm-mono" style={{ marginTop: 8 }}>
              SIMULADOR DE REDES E INFRAESTRUCTURA
            </p>
            <p className="mm-tagline" style={{ textAlign: 'left', margin: '18px 0 0' }}>
              {page === 'login'
                ? 'Administra servidores, redes, firewalls, respaldos y hardware físico en un entorno corporativo realista.'
                : 'Registra tu correo electrónico para guardar tus partidas y coordenadas, y elige el nombre con el que aparecerás dentro del edificio.'}
            </p>
          </div>

          {/* Right 50%: Clean borderless form directly on screen */}
          <div className="split-right">
            <form onSubmit={handleSubmit} className="clean-split-form">
              <h2 className="mm-mono" style={{ margin: '0 0 6px', fontSize: '1.5rem' }}>
                {page === 'login' ? 'Iniciar Sesión' : 'Crear Cuenta'}
              </h2>
              <p className="mm-modal-desc" style={{ marginBottom: 24 }}>
                {page === 'login'
                  ? 'Ingresa tus credenciales para continuar.'
                  : 'Completa los datos para crear tu perfil.'}
              </p>

              <div className="clean-field">
                <label className="mm-field-label mm-mono">Correo electrónico</label>
                <input
                  type="text"
                  className="clean-input mm-mono"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="inge@vertice.com"
                />
              </div>

              {page === 'register' && (
                <div className="clean-field">
                  <label className="mm-field-label mm-mono">Display Name</label>
                  <input
                    type="text"
                    className="clean-input"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ej. Inge Sistemas"
                  />
                </div>
              )}

              <div className="clean-field">
                <label className="mm-field-label mm-mono">Contraseña</label>
                <input
                  type="password"
                  className="clean-input mm-mono"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              {error && <div className="text-err" style={{ marginBottom: 14 }}>{error}</div>}

              <button
                type="submit"
                disabled={loading}
                className="mm-btn mm-btn-primary mm-mono"
                style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
              >
                {loading
                  ? 'Verificando...'
                  : page === 'login'
                    ? 'Entrar al sistema'
                    : 'Crear cuenta'}
              </button>

              <div className="split-switch mm-mono">
                {page === 'login' ? (
                  <button
                    type="button"
                    className="split-switch-link"
                    onClick={() => {
                      setPage('register');
                      setError(null);
                    }}
                  >
                    ¿No tienes cuenta? Crear cuenta →
                  </button>
                ) : (
                  <button
                    type="button"
                    className="split-switch-link"
                    onClick={() => {
                      setPage('login');
                      setError(null);
                    }}
                  >
                    ← ¿Ya tienes cuenta? Iniciar sesión
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>

        <footer className="mm-footer mm-mono">
          Vértice Sistemas · Persistencia en PostgreSQL
        </footer>
      </section>
    </div>
  );
};
