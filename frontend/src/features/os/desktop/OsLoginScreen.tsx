import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { DeviceState } from '../../../types/simulation';

interface OsLoginScreenProps {
  device: DeviceState;
  username: string;
  password: string;
  loginError: string | null;
  onUsernameChange: (val: string) => void;
  onPasswordChange: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

/**
 * Glassmorphism lockscreen for Vértice OS desktop workstations.
 */
export const OsLoginScreen: React.FC<OsLoginScreenProps> = ({
  device,
  username,
  password,
  loginError,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const userRef = useRef<HTMLInputElement | null>(null);
  const passRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      if (username.trim()) passRef.current?.focus();
      else userRef.current?.focus();
    }, 30);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="vos-login-layer">
      <div className="vos-login-card">
        <div className="vos-login-lock" aria-hidden="true">
          <Lock size={20} />
        </div>
        <h2 className="vos-login-host mm-mono">{device.hostname}</h2>
        <p className="vos-login-meta mm-mono">
          Vértice OS · IP: {Object.values(device.interfaces)[0]?.ip || 'Sin IP'}
        </p>
        <form ref={formRef} className="vos-login-form" onSubmit={onSubmit}>
          <div className="vos-field-wrap">
            <input
              ref={userRef}
              className="vos-input mm-mono"
              value={username}
              onChange={(e) => onUsernameChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  passRef.current?.focus();
                } else if (e.key === 'Enter' && !password) {
                  e.preventDefault();
                  passRef.current?.focus();
                }
              }}
              placeholder="Usuario"
            />
          </div>
          <div className="vos-field-wrap">
            <input
              ref={passRef}
              className="vos-input mm-mono"
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  userRef.current?.focus();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  formRef.current?.requestSubmit();
                }
              }}
              type={showPassword ? 'text' : 'password'}
              placeholder="Contraseña"
            />
            <button
              type="button"
              tabIndex={-1}
              className="vos-eye-btn"
              onClick={() => setShowPassword((v) => !v)}
              aria-label="Mostrar u ocultar contraseña"
              title="Mostrar / ocultar contraseña"
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          <div className="mm-mono" style={{ fontSize: '0.68rem', color: 'rgba(203, 213, 225, 0.55)' }}>
            sysadmin / vertice123
          </div>
          {loginError && (
            <div className="text-err mm-mono" style={{ fontSize: '0.72rem' }}>
              {loginError}
            </div>
          )}
          <button type="submit" className="vos-submit">
            Desbloquear Sesión
          </button>
        </form>
      </div>
    </div>
  );
};
