import React, { useState } from 'react';
import { Cpu, LogOut, Moon, Palette, Power, RotateCcw, Sun, Wifi, X } from 'lucide-react';
import { DeviceState } from '../../../types/simulation';
import { AccentColor, OsTheme } from '../types';

interface OsOverlaysProps {
  device: DeviceState;
  settingsOpen: boolean;
  powerMenuOpen: boolean;
  osTheme: OsTheme;
  accentColor: AccentColor;
  onCloseSettings: () => void;
  onClosePowerMenu: () => void;
  onSetTheme: (theme: OsTheme) => void;
  onSetAccentColor: (color: AccentColor) => void;
  onRestart: () => void;
  onShutdown: () => void;
  onLogout: () => void;
}

const ACCENT_SOFT: Record<AccentColor, string> = {
  '#e95420': 'rgba(233, 84, 32, 0.16)',
  '#38bdf8': 'rgba(56, 189, 248, 0.16)',
  '#f472b6': 'rgba(244, 114, 182, 0.16)',
  '#22d37f': 'rgba(34, 211, 127, 0.16)',
};

const ACCENT_OPTIONS: Array<{ c: AccentColor; label: string }> = [
  { c: '#e95420', label: 'Naranja' },
  { c: '#38bdf8', label: 'Cyan' },
  { c: '#f472b6', label: 'Rosa' },
  { c: '#22d37f', label: 'Verde' },
];

/**
 * Renders the system settings modal (appearance/network/system) and power action menu.
 */
export const OsOverlays: React.FC<OsOverlaysProps> = ({
  device,
  settingsOpen,
  powerMenuOpen,
  osTheme,
  accentColor,
  onCloseSettings,
  onClosePowerMenu,
  onSetTheme,
  onSetAccentColor,
  onRestart,
  onShutdown,
  onLogout,
}) => {
  const [settingsTab, setSettingsTab] = useState<'appearance' | 'network' | 'system'>('appearance');
  const eth = device.interfaces?.eth0 || Object.values(device.interfaces || {})[0];
  const linkUp = Boolean(eth?.linkUp);

  return (
    <>
      {settingsOpen && (
        <div className="vos-overlay" onClick={onCloseSettings}>
          <div
            className="vos-settings-card mm-mono"
            style={{ '--h-accent': accentColor, '--h-accent-soft': ACCENT_SOFT[accentColor] } as React.CSSProperties}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="vos-settings-rail">
              <button
                type="button"
                className={`vos-rail-btn${settingsTab === 'appearance' ? ' active' : ''}`}
                onClick={() => setSettingsTab('appearance')}
                title="Apariencia y Temas"
              >
                <Palette size={17} />
              </button>
              <button
                type="button"
                className={`vos-rail-btn${settingsTab === 'network' ? ' active' : ''}`}
                onClick={() => setSettingsTab('network')}
                title="Red"
              >
                <Wifi size={17} />
              </button>
              <button
                type="button"
                className={`vos-rail-btn${settingsTab === 'system' ? ' active' : ''}`}
                onClick={() => setSettingsTab('system')}
                title="Sistema"
              >
                <Cpu size={17} />
              </button>
            </div>

            <div className="vos-settings-main">
              <div className="vos-settings-head">
                <h4>
                  {settingsTab === 'appearance' ? 'Apariencia' : settingsTab === 'network' ? 'Red' : 'Sistema'}
                </h4>
                <button type="button" className="btn-icon" onClick={onCloseSettings} title="Cerrar">
                  <X size={15} />
                </button>
              </div>

              {settingsTab === 'appearance' && (
                <>
                  <div className="vos-settings-box">
                    <strong style={{ fontSize: '0.78rem' }}>Tema del escritorio</strong>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className={`tab-btn ${osTheme === 'dark' ? 'active' : ''}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                        onClick={() => onSetTheme('dark')}
                      >
                        <Moon size={13} /> Oscuro
                      </button>
                      <button
                        type="button"
                        className={`tab-btn ${osTheme === 'light' ? 'active' : ''}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                        onClick={() => onSetTheme('light')}
                      >
                        <Sun size={13} /> Claro
                      </button>
                    </div>
                  </div>
                  <div className="vos-settings-box">
                    <strong style={{ fontSize: '0.78rem' }}>Color de acento</strong>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {ACCENT_OPTIONS.map((item) => (
                        <button
                          key={item.c}
                          type="button"
                          onClick={() => onSetAccentColor(item.c)}
                          title={item.label}
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: '50%',
                            background: item.c,
                            border: accentColor === item.c ? '2px solid #ffffff' : '2px solid transparent',
                            cursor: 'pointer',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}

              {settingsTab === 'network' && (
                <div className="vos-settings-box">
                  <strong style={{ fontSize: '0.78rem' }}>Conexión actual</strong>
                  <div style={{ fontSize: '0.74rem', color: 'var(--h-muted)' }}>
                    {eth?.portId || 'eth0'} · {eth?.ip || 'Sin IP'} ·{' '}
                    <span style={{ color: linkUp ? '#22d37f' : '#f85149' }}>
                      {linkUp ? 'Enlace activo (1 Gbps)' : 'Sin enlace'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--h-muted)' }}>
                    Gateway: {eth?.gateway || 'N/A'} · DNS: {eth?.dnsServer || 'N/A'}
                  </div>
                </div>
              )}

              {settingsTab === 'system' && (
                <div className="vos-settings-box">
                  <strong style={{ fontSize: '0.78rem' }}>{device.hostname}</strong>
                  <div style={{ fontSize: '0.72rem', color: 'var(--h-muted)' }}>
                    Vértice OS · RAM {device.ramTotalMb} MB · Disco {device.diskTotalGb} GB · CPU{' '}
                    {device.cpuTempC.toFixed(0)}°C
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {powerMenuOpen && (
        <div className="vos-overlay" onClick={onClosePowerMenu}>
          <div className="vos-power-card mm-mono" onClick={(e) => e.stopPropagation()}>
            <div className="vos-settings-head">
              <h4>Energía y Sesión</h4>
              <button type="button" className="btn-icon" onClick={onClosePowerMenu} title="Cerrar">
                <X size={15} />
              </button>
            </div>
            <div className="vos-power-actions">
              <button type="button" className="vos-power-opt" onClick={onRestart}>
                <RotateCcw size={18} color="#38bdf8" />
                <span>Reiniciar</span>
              </button>
              <button type="button" className="vos-power-opt" onClick={onShutdown}>
                <Power size={18} color="#f85149" />
                <span>Apagar</span>
              </button>
              <button type="button" className="vos-power-opt" onClick={onLogout}>
                <LogOut size={18} color="#f59e0b" />
                <span>Salir</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
