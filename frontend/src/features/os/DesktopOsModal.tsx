import React, { useEffect, useState } from 'react';
import {
  CatalogItem,
  DeviceState,
  PendingCable,
  WorldState,
} from '../../types/simulation';
import { TerminalPane } from './TerminalPane';
import { TopologyPanel } from '../network/TopologyPanel';
import {
  Globe,
  Terminal as TermIcon,
  Lock,
  RefreshCw,
  Play,
  RotateCcw,
  ShoppingCart,
  Trash2,
  Power,
  Cpu,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Plug,
  Monitor,
  Usb,
  Wrench,
  Cable,
} from 'lucide-react';

export interface NavResult {
  url: string;
  ok: boolean;
  statusCode: string;
  message: string;
}

interface DesktopOsModalProps {
  device: DeviceState;
  worldState: WorldState;
  catalog: CatalogItem[];
  navResult: NavResult | null;
  loginStatus: { ok: boolean; message: string; seq: number } | null;
  pendingCable?: PendingCable | null;
  onStartCable?: (cable: PendingCable) => void;
  onClearCable?: () => void;
  onNavigate: (sourceDeviceId: string, url: string) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onExecuteCommand: (deviceId: string, command: string) => void;
  lastTermOutput: { deviceId: string; output: string; seq: number } | null;
  onOpenHardwareBios: () => void;
  onClose: () => void;
}

export const DesktopOsModal: React.FC<DesktopOsModalProps> = ({
  device,
  worldState,
  catalog,
  navResult,
  loginStatus,
  pendingCable,
  onStartCable,
  onClearCable,
  onNavigate,
  onAction,
  onExecuteCommand,
  lastTermOutput,
  onClose,
}) => {
  const [monitorFullscreen, setMonitorFullscreen] = useState(false);
  const [osTheme, setOsTheme] = useState<'dark' | 'light'>('dark');
  const [workspace, setWorkspace] = useState<'browser' | 'terminal' | 'split'>(
    device.osMode === 'server' ? 'terminal' : 'browser'
  );
  const [towerTab, setTowerTab] = useState<'front' | 'rear' | 'interior'>('front');
  const [bootStage, setBootStage] = useState<'post' | 'bios' | 'bootmenu' | 'cmos_warn' | 'installer' | 'installing' | 'os'>(
    device.powered && device.bios.osRunning ? 'os' : 'post'
  );
  const [bootProgress, setBootProgress] = useState(0);
  const [installProgress, setInstallProgress] = useState(0);
  const [instHost, setInstHost] = useState(device.hostname || device.deviceId.toLowerCase());
  const [instUser, setInstUser] = useState('sysadmin');
  const [instPass, setInstPass] = useState('vertice123');
  const [loggedIn, setLoggedIn] = useState(false);
  const [username, setUsername] = useState('sysadmin');
  const [password, setPassword] = useState('vertice123');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [urlInput, setUrlInput] = useState(
    device.department === 'Ventas' ? 'ventas.vertice.local' : 'monitoring.vertice.local'
  );
  const [termTarget, setTermTarget] = useState(device.deviceId);

  // Reset login when device powers off
  // OS Installation / wipeDevice progress animation
  useEffect(() => {
    if (bootStage !== 'installing') return;
    setInstallProgress(0);
    const interval = setInterval(() => {
      setInstallProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setLoggedIn(false);
          setUsername(instUser);
          setPassword('');
          setBootStage('post');
          return 100;
        }
        return prev + 5;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [bootStage]);

  useEffect(() => {
    if (!device.powered) {
      setLoggedIn(false);
      setBootProgress(0);
    }
  }, [device.powered]);

  // Manufacturer POST splash bar + F2 / F12 shortcuts
  useEffect(() => {
    if (!device.powered || !device.vgaConnected) return;
    if (bootStage !== 'post') return;

    setBootProgress(0);
    const interval = setInterval(() => {
      setBootProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          if (device.bios.postStatus === 'INSTALLER_READY') {
            setBootStage('installer');
          } else if (device.bios.postStatus === 'CMOS_ERROR') {
            setBootStage('cmos_warn');
          } else {
            setBootStage('os');
          }
          return 100;
        }
        return prev + 2;
      });
    }, 90);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        clearInterval(interval);
        setBootStage('bios');
      } else if (e.key === 'F12') {
        e.preventDefault();
        clearInterval(interval);
        setBootStage('bootmenu');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearInterval(interval);
      window.removeEventListener('keydown', onKey);
    };
  }, [device.powered, device.vgaConnected, bootStage]);

  useEffect(() => {
    if (lastTermOutput?.deviceId && lastTermOutput.deviceId !== termTarget) {
      setTermTarget(lastTermOutput.deviceId);
    }
  }, [lastTermOutput]);

  useEffect(() => {
    if (!loginStatus) return;
    if (loginStatus.ok) {
      setLoginError(null);
      setLoggedIn(true);
      if (device.osMode === 'desktop') {
        setWorkspace('browser');
        onNavigate(device.deviceId, urlInput);
      }
    } else {
      setLoginError(loginStatus.message || 'Credenciales incorrectas.');
    }
  }, [loginStatus]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setLoginError('Ingresa usuario y contraseña.');
      return;
    }
    onAction('OS_LOGIN', { deviceId: device.deviceId, username: username.trim(), password });
  };

  const handlePowerButton = () => {
    if (!device.powered) {
      setBootStage('post');
    }
    onAction('TOGGLE_POWER', { deviceId: device.deviceId });
  };

  const goUrl = (url: string) => {
    const clean = url.replace(/^https?:\/\//, '').trim();
    setUrlInput(clean);
    onNavigate(device.deviceId, clean);
  };

  const bookmarks =
    device.deviceId === 'PC-TI-01'
      ? [
          'monitoring.vertice.local',
          'topologia.vertice.local',
          'siem.vertice.local',
          'nas.vertice.local',
          'almacen.vertice.local',
          'compras.vertice.com',
          'ventas.vertice.local',
        ]
      : ['ventas.vertice.local'];

  const renderMonitorContent = () => {
    // 1. No VGA or Powered Off -> Monitor shows NO SIGNAL
    if (!device.powered || !device.vgaConnected) {
      return (
        <div className="post-screen">
          <div className="post-off-box mm-mono">
            <Monitor size={36} color="#475569" />
            <p>
              {!device.powered
                ? 'SIN SEÑAL — Presiona el botón POWER en el gabinete'
                : 'SIN SEÑAL VGA — Conecta el cable VGA en la parte trasera del gabinete'}
            </p>
          </div>
        </div>
      );
    }

    // 2. Manufacturer POST Splash
    if (bootStage === 'post') {
      return (
        <div className="post-screen">
          <div className="post-header mm-mono">
            <span>VÉRTICE / OPTIPLEX ENTERPRISE BIOS v2.14</span>
            <span>{device.deviceId}</span>
          </div>

          <div className="post-center">
            <div className="post-brand mm-mono">VÉRTICE</div>
            <div className="post-sub mm-mono">Workstation & Server Firmware</div>
            <div className="post-specs mm-mono">
              CPU: OK · RAM: {device.ramTotalMb} MB · DISK: {device.diskTotalGb} GB · CMOS: {device.bios.cmosBatteryOk ? 'OK' : 'ERROR (1998-01-01)'}
            </div>
            <div className="post-bar-track">
              <div className="post-bar-fill" style={{ width: `${bootProgress}%` }} />
            </div>
            <div className="post-specs mm-mono">
              Cargando firmware... {bootProgress}% (presiona F2 o F12)
            </div>
          </div>

          <div className="post-footer mm-mono">
            <button className="post-key-btn" onClick={() => setBootStage('bios')}>
              [F2] Entrar al BIOS
            </button>
            <button className="post-key-btn" onClick={() => setBootStage('bootmenu')}>
              [F12] Menú de Arranque
            </button>
          </div>
        </div>
      );
    }

    // 3. Real BIOS Setup Utility
    if (bootStage === 'bios') {
      const bios = device.bios;
      return (
        <div className="bios-setup-screen mm-mono">
          <div className="bios-setup-header">
            <span>VÉRTICE BIOS SETUP UTILITY — {device.deviceId}</span>
            <span>POST: {bios.postStatus}</span>
          </div>
          <div className="bios-setup-body">
            <div className="bios-col">
              <h4>Firmware & Arranque (BiosBootEngine)</h4>
              <div className="bios-row">
                <span>Fecha CMOS:</span>
                <strong style={{ color: bios.cmosBatteryOk ? '#4ade80' : '#f87171' }}>{bios.systemDate}</strong>
              </div>
              <div className="bios-row">
                <span>Batería CMOS:</span>
                <strong>{bios.cmosBatteryOk ? 'OK' : 'AGOTADA (CMOS_ERROR)'}</strong>
              </div>
              <div className="bios-row">
                <span>Orden de Arranque:</span>
                <select
                  className="select-dark"
                  value={bios.bootOrder?.[0] || 'disk'}
                  onChange={(e) => onAction('SET_BOOT_ORDER', { deviceId: device.deviceId, firstBoot: e.target.value })}
                >
                  <option value="disk">1. Disk → 2. USB</option>
                  <option value="usb">1. USB → 2. Disk</option>
                </select>
              </div>
              <div className="bios-row">
                <span>USB / ISO:</span>
                <select
                  className="select-dark"
                  value={bios.usbInserted || ''}
                  onChange={(e) => onAction('INSERT_USB', { deviceId: device.deviceId, iso: e.target.value })}
                >
                  <option value="">Sin USB</option>
                  <option value="vertice-os-desktop-iso">vertice-os-desktop-iso</option>
                  <option value="vertice-os-server-iso">vertice-os-server-iso</option>
                </select>
              </div>
              <div className="bios-row">
                <span>AC Power Recovery:</span>
                <select
                  className="select-dark"
                  value={bios.acPowerRecovery || 'off'}
                  onChange={(e) => onAction('SET_AC_RECOVERY', { deviceId: device.deviceId, mode: e.target.value })}
                >
                  <option value="off">off</option>
                  <option value="on">on</option>
                  <option value="last">last</option>
                </select>
              </div>
            </div>

            <div className="bios-col">
              <h4>Hardware Detectado (HardwareEngine)</h4>
              {Object.values(device.components || {}).map((c) => (
                <div key={c.slot} className="bios-row">
                  <span>{c.slot.toUpperCase()}</span>
                  <strong style={{ color: c.health <= 0 ? '#f87171' : c.health <= 30 ? '#fbbf24' : '#4ade80' }}>
                    {c.health}%
                  </strong>
                </div>
              ))}
            </div>
          </div>
          <div className="bios-setup-footer">
            <button
              className="post-key-btn"
              onClick={() => {
                if (bios.bootOrder?.[0] === 'usb' && bios.usbInserted) {
                  setBootStage('installer');
                } else {
                  setBootStage('post');
                }
              }}
            >
              [F10] Guardar y Reiniciar POST
            </button>
          </div>
        </div>
      );
    }

    // 4. Boot Menu (F12)
    if (bootStage === 'bootmenu') {
      return (
        <div className="post-screen">
          <div className="bootmenu-box mm-mono">
            <h3>MENÚ DE ARRANQUE — {device.deviceId}</h3>
            <p>Selecciona el dispositivo de inicio:</p>
            <button
              className="bootmenu-item"
              onClick={() => {
                onAction('SET_BOOT_ORDER', { deviceId: device.deviceId, firstBoot: 'disk' });
                setBootStage('os');
              }}
            >
              1. Disco Interno NVMe ({device.diskTotalGb} GB) {device.bios.osInstalled ? '[SO Detectado]' : '[Vacío]'}
            </button>
            <button
              className="bootmenu-item"
              onClick={() => {
                onAction('SET_BOOT_ORDER', { deviceId: device.deviceId, firstBoot: 'usb' });
                if (device.bios.usbInserted) {
                  setBootStage('installer');
                } else {
                  setBootStage('bios');
                }
              }}
            >
              2. USB / ISO Externa ({device.bios.usbInserted || 'Sin USB en gabinete'})
            </button>
            <button className="bootmenu-item" onClick={() => setBootStage('os')}>
              Continuar arranque normal →
            </button>
          </div>
        </div>
      );
    }

    // 5. CMOS Warning
    if (bootStage === 'cmos_warn') {
      return (
        <div className="post-screen mm-mono">
          <div className="post-off-box">
            <h3 style={{ color: '#fbbf24' }}>CMOS_ERROR — Batería agotada</h3>
            <p>Reloj reiniciado a: {device.bios.systemDate}</p>
            <div className="device-actions">
              <button className="post-key-btn" onClick={() => setBootStage('os')}>[F1] Continuar</button>
              <button className="post-key-btn" onClick={() => setBootStage('bios')}>[F2] BIOS</button>
            </div>
          </div>
        </div>
      );
    }

    // 6. OS Installer
    if (bootStage === 'installer') {
      return (
        <div className="bios-setup-screen mm-mono">
          <div className="bios-setup-header">
            <span>INSTALADOR VÉRTICE OS — {device.bios.usbInserted || 'USB'}</span>
            <span>{device.deviceId}</span>
          </div>
          <div className="bios-setup-body" style={{ gridTemplateColumns: '1fr', maxWidth: 460 }}>
            {device.bios.osInstalled && (
              <div className="wipe-warning">
                ⚠️ Sistema previo detectado. Instalar ejecutará wipeDevice (formatea disco y resetea IP/firewall).
              </div>
            )}
            <div className="clean-field">
              <label>Hostname</label>
              <input className="clean-input mm-mono" value={instHost} onChange={(e) => setInstHost(e.target.value)} />
            </div>
            <div className="clean-field">
              <label>Usuario (sudo)</label>
              <input className="clean-input mm-mono" value={instUser} onChange={(e) => setInstUser(e.target.value)} />
            </div>
            <div className="clean-field">
              <label>Contraseña</label>
              <input className="clean-input mm-mono" type="password" value={instPass} onChange={(e) => setInstPass(e.target.value)} />
            </div>
            <div className="device-actions">
              <button
                className="mm-btn mm-btn-primary mm-mono"
                disabled={!device.powered || !device.bios.usbInserted}
                onClick={() => {
                  if (!device.powered || !device.bios.usbInserted) return;
                  onAction('INSTALL_OS', {
                    deviceId: device.deviceId,
                    hostname: instHost,
                    username: instUser,
                    password: instPass,
                    isSudoer: true,
                  });
                  setBootStage('installing');
                }}
              >
                Formatear e Instalar SO
              </button>
              <button className="post-key-btn" onClick={() => setBootStage('bios')}>Volver al BIOS</button>
            </div>
          </div>
        </div>
      );
    }

    // 6b. Installing / Formatting wipeDevice animation
    if (bootStage === 'installing') {
      return (
        <div className="bios-setup-screen mm-mono">
          <div className="bios-setup-header">
            <span>INSTALANDO VÉRTICE OS — {device.deviceId}</span>
            <span>{installProgress}%</span>
          </div>
          <div className="post-center" style={{ margin: 'auto' }}>
            <div className="post-sub mm-mono">
              {installProgress < 35
                ? 'Formateando disco (wipeDevice)...'
                : installProgress < 75
                  ? 'Instalando sistema base y servicios...'
                  : 'Creando usuario y reiniciando equipo...'}
            </div>
            <div className="post-bar-track">
              <div className="post-bar-fill" style={{ width: `${installProgress}%` }} />
            </div>
          </div>
        </div>
      );
    }

    // 7. POST Error / No OS
    if (!device.bios.osRunning) {
      return (
        <div className="post-screen">
          <div className="post-off-box mm-mono">
            <Cpu size={32} color="#ef4444" />
            <h3>BIOS POST HALT: {device.bios.postStatus}</h3>
            <p>No se encontró sistema operativo arrancable en {device.deviceId}.</p>
            <button className="post-key-btn" onClick={() => setBootStage('bios')}>
              [F2] Entrar al BIOS
            </button>
          </div>
        </div>
      );
    }

    // 8. Server TTY Mode
    if (device.osMode === 'server') {
      return (
        <div className="os-terminal-wrap" style={{ height: '100%' }}>
          <TerminalPane
            targetDeviceId={termTarget}
            localDeviceId={device.deviceId}
            onExitSsh={() => setTermTarget(device.deviceId)}
            onExecuteCommand={onExecuteCommand}
            lastOutput={lastTermOutput}
          />
        </div>
      );
    }

    // 9. Desktop Login (Hyprland / Ubuntu Lockscreen)
    if (!loggedIn) {
      return (
        <div className={`hypr-desktop theme-${osTheme}`} style={{ alignItems: 'center', justifyContent: 'center' }}>
          <form className="hypr-lock-card" onSubmit={handleLogin}>
            <Lock size={28} />
            <h2 className="mm-mono" style={{ margin: '6px 0 2px' }}>{device.hostname}</h2>
            <p className="hypr-muted" style={{ marginBottom: 14, fontSize: '0.8rem' }}>
              Vértice OS · IP: {Object.values(device.interfaces)[0]?.ip || 'Sin IP'}
            </p>
            <input className="hypr-input mm-mono" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Usuario" />
            <input className="hypr-input mm-mono" value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="Contraseña" />
            {loginError && <div className="text-err">{loginError}</div>}
            <div className="hypr-hint mm-mono">sysadmin / vertice123</div>
            <button type="submit" className="hypr-btn-accent mm-mono" style={{ width: '100%', marginTop: 6 }}>
              Desbloquear Sesión
            </button>
          </form>
        </div>
      );
    }

    const showBrowser = workspace === 'browser' || workspace === 'split';
    const showTerminal = workspace === 'terminal' || workspace === 'split';

    // 10. Hyprland-style Desktop OS (Dark Ubuntu-style or Light)
    return (
      <div className={`hypr-desktop theme-${osTheme}`} onClick={() => setStartMenuOpen(false)}>
        {/* Top Waybar */}
        <header className="hypr-waybar mm-mono" onClick={(e) => e.stopPropagation()}>
          <div className="hypr-waybar-group">
            <button
              className={`hypr-ws-btn ${startMenuOpen ? 'active' : ''}`}
              onClick={() => setStartMenuOpen(!startMenuOpen)}
            >
              <LayoutGrid size={13} />
            </button>
            <button
              className={`hypr-ws-btn ${workspace === 'browser' ? 'active' : ''}`}
              onClick={() => {
                setWorkspace('browser');
                onNavigate(device.deviceId, urlInput);
              }}
            >
              1: Navegador
            </button>
            <button
              className={`hypr-ws-btn ${workspace === 'terminal' ? 'active' : ''}`}
              onClick={() => setWorkspace('terminal')}
            >
              2: Terminal
            </button>
            <button
              className={`hypr-ws-btn ${workspace === 'split' ? 'active' : ''}`}
              onClick={() => {
                setWorkspace('split');
                onNavigate(device.deviceId, urlInput);
              }}
            >
              3: Split
            </button>
          </div>

          <div className="hypr-waybar-center">
            {device.hostname} · {Object.values(device.interfaces)[0]?.ip || 'Sin IP'}
          </div>

          <div className="hypr-waybar-group">
            <button
              className="hypr-ws-btn"
              onClick={() => setOsTheme(osTheme === 'dark' ? 'light' : 'dark')}
              title="Cambiar tema Oscuro / Claro"
            >
              {osTheme === 'dark' ? '☾ Oscuro' : '☀ Claro'}
            </button>
            <span className="hypr-clock">{device.bios.systemDate}</span>
          </div>
        </header>

        {/* Tiling Workspace */}
        <div className={`hypr-tiling-area ${workspace === 'split' ? 'is-split' : ''}`}>
          {showBrowser && (
            <section className="hypr-tile">
              <div className="hypr-tile-bar mm-mono">
                <span>🌐 Navegador — {urlInput}</span>
              </div>
              <div className="browser-shell">
                <div className="hypr-browser-bar">
                  <button className="hypr-icon-btn" onClick={() => goUrl(urlInput)} title="Recargar">
                    <RefreshCw size={13} />
                  </button>
                  <input
                    className="hypr-url-input mm-mono"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && goUrl(urlInput)}
                  />
                  <button className="hypr-btn-accent mm-mono" onClick={() => goUrl(urlInput)}>Ir</button>
                </div>

                <div className="hypr-bookmarks">
                  {bookmarks.map((bm) => (
                    <button
                      key={bm}
                      className={`hypr-bm-btn mm-mono ${urlInput === bm ? 'active' : ''}`}
                      onClick={() => goUrl(bm)}
                    >
                      {bm}
                    </button>
                  ))}
                </div>

                <div className="hypr-browser-viewport">
                  {!navResult || navResult.url !== urlInput ? (
                    <div className="hypr-muted">Haz clic en "Ir" o en un marcador para navegar por la red real.</div>
                  ) : !navResult.ok ? (
                    <div className="browser-error">
                      <h3>No se puede acceder a este sitio ({navResult.statusCode})</h3>
                      <p>{navResult.message}</p>
                      <small>Diagnóstico real desde {device.deviceId} vía NetworkEngine.</small>
                    </div>
                  ) : (
                    <BrowserAppContent
                      url={navResult.url}
                      worldState={worldState}
                      catalog={catalog}
                      onAction={onAction}
                    />
                  )}
                </div>
              </div>
            </section>
          )}

          {showTerminal && (
            <section className="hypr-tile">
              <div className="hypr-tile-bar mm-mono">
                <span>&gt;_ Terminal — {termTarget}</span>
              </div>
              <div className="os-terminal-wrap">
                <TerminalPane
                  targetDeviceId={termTarget}
                  localDeviceId={device.deviceId}
                  onExitSsh={() => setTermTarget(device.deviceId)}
                  onExecuteCommand={onExecuteCommand}
                  lastOutput={lastTermOutput}
                />
              </div>
            </section>
          )}
        </div>

        {/* Floating Launcher Popover */}
        {startMenuOpen && (
          <div className="hypr-launcher mm-mono" onClick={(e) => e.stopPropagation()}>
            <div className="start-menu-head">
              <strong>{device.hostname}</strong>
              <span>{Object.values(device.interfaces)[0]?.ip || 'Sin IP'}</span>
            </div>
            <button className="hypr-launcher-item" onClick={() => { setWorkspace('browser'); setStartMenuOpen(false); }}>
              <Globe size={14} /> Navegador (WS 1)
            </button>
            <button className="hypr-launcher-item" onClick={() => { setWorkspace('terminal'); setStartMenuOpen(false); }}>
              <TermIcon size={14} /> Terminal (WS 2)
            </button>
            <button className="hypr-launcher-item" onClick={() => { setWorkspace('split'); setStartMenuOpen(false); }}>
              <LayoutGrid size={14} /> Modo Split (WS 3)
            </button>
            <button className="hypr-launcher-item" onClick={() => { setOsTheme(osTheme === 'dark' ? 'light' : 'dark'); setStartMenuOpen(false); }}>
              {osTheme === 'dark' ? '☀ Cambiar a Tema Claro' : '☾ Cambiar a Tema Oscuro'}
            </button>
            <button className="hypr-launcher-item danger" onClick={onClose}>
              ← Salir al edificio 2D
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="os-fullscreen-backdrop">
      <div className="station-shell">
        <header className="station-topbar mm-mono">
          <div className="station-topbar-left">
            <strong>{device.deviceId}</strong>
            <span className="device-meta">({device.department})</span>
            <span className={`status-dot ${device.powered ? 'online' : 'offline'}`}>
              {device.powered ? 'ENCENDIDO' : 'APAGADO'}
            </span>
          </div>
          <div className="device-actions">
            <button
              className="btn-small"
              onClick={() => setMonitorFullscreen(!monitorFullscreen)}
            >
              {monitorFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              {monitorFullscreen ? 'Mostrar Gabinete' : 'Pantalla Completa Monitor'}
            </button>
            <button className="btn-small" onClick={onClose}>
              ← Volver al edificio 2D
            </button>
          </div>
        </header>

        <div className={`station-workspace ${monitorFullscreen ? 'fullscreen-monitor' : ''}`}>
          {/* Left: Monitor */}
          <div className="station-monitor-pane">
            <div className="monitor-bezel">
              <div className="monitor-screen">
                {renderMonitorContent()}
              </div>
            </div>
          </div>

          {/* Right: Physical PC Tower / Gabinete */}
          {!monitorFullscreen && (
            <aside className="station-tower-pane">
              <div className="tower-header mm-mono">
                <span>GABINETE · {device.deviceId}</span>
                <div className="tower-tabs">
                  <button className={`tab-btn ${towerTab === 'front' ? 'active' : ''}`} onClick={() => setTowerTab('front')}>
                    Frontal
                  </button>
                  <button className={`tab-btn ${towerTab === 'rear' ? 'active' : ''}`} onClick={() => setTowerTab('rear')}>
                    Trasera
                  </button>
                  <button className={`tab-btn ${towerTab === 'interior' ? 'active' : ''}`} onClick={() => setTowerTab('interior')}>
                    Interior
                  </button>
                </div>
              </div>

              {towerTab === 'front' && (
                <div className="tower-body">
                  <button
                    className={`tower-power-btn ${device.powered ? 'on' : 'off'}`}
                    onClick={handlePowerButton}
                  >
                    <Power size={24} />
                    <span>{device.powered ? 'APAGAR (POWER)' : 'ENCENDER (POWER)'}</span>
                  </button>

                  <div className="tower-leds mm-mono">
                    <span className={device.powered ? 'led-green' : 'led-off'}>● PWR</span>
                    <span className={device.bios.osRunning ? 'led-green' : 'led-off'}>● OS</span>
                    <span className={device.throttling ? 'led-red' : 'led-green'}>
                      ● {device.cpuTempC.toFixed(0)}°C
                    </span>
                  </div>

                  <div className="tower-box">
                    <label className="mm-mono"><Usb size={13} /> Puerto USB Frontal (ISO)</label>
                    <select
                      className="select-dark"
                      value={device.bios.usbInserted || ''}
                      onChange={(e) => onAction('INSERT_USB', { deviceId: device.deviceId, iso: e.target.value })}
                    >
                      <option value="">Sin USB conectada</option>
                      <option value="vertice-os-desktop-iso">vertice-os-desktop-iso</option>
                      <option value="vertice-os-server-iso">vertice-os-server-iso</option>
                    </select>
                    {device.bios.usbInserted && device.powered && (
                      <small className="device-meta">Reinicia (Apagar → Encender) y presiona F12 para arrancar desde USB.</small>
                    )}
                  </div>
                </div>
              )}

              {towerTab === 'rear' && (
                <div className="tower-body">
                  <div className="tower-box">
                    <label className="mm-mono"><Plug size={13} /> Cable de Energía (PDU)</label>
                    <button
                      className={`btn-small ${device.pduConnected ? 'power-on' : 'power-off'}`}
                      onClick={() => onAction('TOGGLE_PDU', { deviceId: device.deviceId })}
                    >
                      {device.pduConnected ? 'Conectado (110V)' : 'Desconectado'}
                    </button>
                  </div>

                  <div className="tower-box">
                    <label className="mm-mono"><Monitor size={13} /> Cable de Video (VGA)</label>
                    <button
                      className={`btn-small ${device.vgaConnected ? 'power-on' : 'power-off'}`}
                      onClick={() => onAction('TOGGLE_VGA', { deviceId: device.deviceId })}
                    >
                      {device.vgaConnected ? 'Conectado al Monitor' : 'Desconectado'}
                    </button>
                  </div>

                  <div className="tower-box">
                    <label className="mm-mono"><Cable size={13} /> Interfaces de Red</label>
                    {Object.values(device.interfaces).map((iface) => {
                      let connectedFp: { faceplateId: string; label: string; portId: string } | null = null;
                      for (const fp of Object.values(worldState.faceplates || {})) {
                        for (const pt of Object.values(fp.ports || {})) {
                          if (pt.deviceId === device.deviceId) {
                            connectedFp = { faceplateId: fp.faceplateId, label: fp.label, portId: pt.portId };
                            break;
                          }
                        }
                      }
                      return (
                        <div key={iface.portId} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div className="tower-nic-row mm-mono">
                            <span>{iface.portId}: {iface.ip || 'Sin IP'}</span>
                            <span className={iface.linkUp ? 'text-ok' : 'text-err'}>
                              {connectedFp
                                ? `→ ${connectedFp.label}:${connectedFp.portId}`
                                : iface.connectedDeviceId
                                  ? `→ ${iface.connectedDeviceId}`
                                  : 'Sin cable'}
                            </span>
                          </div>
                          {device.type === 'pc' && iface.portId === 'eth0' && (
                            connectedFp ? (
                              <button
                                className="btn-small mm-mono"
                                onClick={() =>
                                  onAction('DISCONNECT_DEVICE_FACEPLATE', {
                                    faceplateId: connectedFp!.faceplateId,
                                    portId: connectedFp!.portId,
                                  })
                                }
                              >
                                Desconectar de {connectedFp.label}:{connectedFp.portId}
                              </button>
                            ) : pendingCable?.fromKind === 'faceplate_port' && pendingCable.faceplateId && pendingCable.portId ? (
                              <button
                                className="btn-small mm-mono"
                                style={{ borderColor: '#38bdf8', color: '#e0f2fe' }}
                                onClick={() => {
                                  onAction('CONNECT_DEVICE_FACEPLATE', {
                                    faceplateId: pendingCable.faceplateId,
                                    portId: pendingCable.portId,
                                    deviceId: device.deviceId,
                                  });
                                  onClearCable?.();
                                }}
                              >
                                Conectar cable {pendingCable.label} → eth0
                              </button>
                            ) : !pendingCable && onStartCable ? (
                              <button
                                className="btn-small mm-mono"
                                onClick={() => {
                                  onStartCable({
                                    fromKind: 'pc',
                                    deviceId: device.deviceId,
                                    label: `${device.deviceId}:eth0`,
                                  });
                                  onClose();
                                }}
                              >
                                Tomar cable desde eth0
                              </button>
                            ) : null
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {towerTab === 'interior' && (
                <div className="tower-body">
                  {device.powered && (
                    <div className="wipe-warning">
                      Apaga el gabinete desde la vista Frontal para reemplazar piezas.
                    </div>
                  )}
                  {Object.values(device.components || {}).map((c) => (
                    <div key={c.slot} className={`comp-card ${c.health <= 0 ? 'dead' : c.health <= 30 ? 'warn' : ''}`}>
                      <div className="comp-top">
                        <strong>{c.slot.toUpperCase()}</strong>
                        <span>{c.health}%</span>
                      </div>
                      <div className="comp-meta">{c.modelName} · {c.serial}</div>
                      <button
                        disabled={device.powered || c.health === 100}
                        className="btn-small"
                        onClick={() =>
                          onAction('REPLACE_COMPONENT', {
                            deviceId: device.deviceId,
                            slot: c.slot,
                            modelName: c.modelName,
                            capacityValue: c.capacityValue,
                          })
                        }
                      >
                        <Wrench size={12} /> Reemplazar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};

const BrowserAppContent: React.FC<{
  url: string;
  worldState: WorldState;
  catalog: CatalogItem[];
  onAction: (action: string, payload: Record<string, unknown>) => void;
}> = ({ url, worldState, catalog, onAction }) => {
  if (url === 'topologia.vertice.local') {
    return (
      <TopologyPanel
        devices={worldState.devices}
        faceplates={worldState.faceplates || {}}
        locks={{}}
        currentPlayerId="sysadmin"
        onAction={onAction}
        onOpenTerminal={() => {}}
        onInspectDevice={() => {}}
      />
    );
  }

  if (url === 'ventas.vertice.local') {
    return (
      <div className="webapp-page">
        <h2>Portal Comercial — Ventas Vértice</h2>
        <p className="text-ok">Conexión HTTP 200 OK desde SRV-04 (nginx).</p>
        <p>Registros SQL activos en sistema: <strong>{worldState.appRecordCount}</strong></p>
      </div>
    );
  }

  if (url === 'monitoring.vertice.local') {
    return (
      <div className="webapp-page">
        <h3>Monitoreo de Infraestructura</h3>
        {worldState.activeTicket && (
          <div className={`ticket-card ${worldState.activeTicket.status === 'RESUELTO' ? 'resolved' : 'active'}`}>
            <strong>{worldState.activeTicket.ticketId}: {worldState.activeTicket.title}</strong> ({worldState.activeTicket.status})
            <div>Ventas conectadas: {worldState.activeTicket.ventasReachableCount}/{worldState.activeTicket.ventasTotalCount}</div>
          </div>
        )}
        <div className="alerts-list">
          {worldState.alerts.map((a) => (
            <div key={a.alertId} className={`alert-row ${a.severity.toLowerCase()}`}>
              <strong>[{a.severity}] {a.code}</strong> — {a.message}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (url === 'siem.vertice.local') {
    return (
      <div className="webapp-page">
        <h3>SIEM — Correlación de Eventos</h3>
        {worldState.siemIncidents.map((inc) => (
          <div key={inc.incidentId} className="alert-row critical">
            <strong>[{inc.severity}] {inc.ruleCode}</strong> — {inc.summary}
          </div>
        ))}
        <div className="event-log">
          {worldState.siemLogs.slice(-15).reverse().map((l, i) => (
            <div key={i} className="event-line">[{l.sourceDeviceId}/{l.logFile}] ({l.timestamp}) {l.message}</div>
          ))}
        </div>
      </div>
    );
  }

  if (url === 'nas.vertice.local' || url === 'srv-backup.vertice.local') {
    const nas = worldState.devices['SRV-BACKUP'];
    return (
      <div className="webapp-page">
        <h3>NAS SRV-BACKUP ({nas ? `${nas.diskUsedGb}/${nas.diskTotalGb} GB` : ''})</h3>
        {worldState.backupJobs.map((job) => (
          <div key={job.jobId} className="job-card">
            <span><strong>{job.jobId}</strong> ({job.category}) — {job.lastStatus}</span>
            <button className="btn-small" onClick={() => onAction('RUN_BACKUP', { jobId: job.jobId })}>
              <Play size={12} /> Ejecutar
            </button>
          </div>
        ))}
        <h4>Snapshots</h4>
        {worldState.snapshots.slice().reverse().map((s) => (
          <div key={s.snapshotId} className="job-card">
            <span>{s.snapshotId} ({s.category}) · {s.systemDate}</span>
            <button className="btn-small" onClick={() => onAction('RESTORE_SNAPSHOT', { snapshotId: s.snapshotId })}>
              <RotateCcw size={12} /> Restaurar
            </button>
          </div>
        ))}
      </div>
    );
  }

  if (url === 'compras.vertice.com') {
    return (
      <div className="webapp-page">
        <h3><ShoppingCart size={15} /> Tienda Externa de Hardware — Saldo: ${worldState.balanceMxn.toLocaleString()} MXN</h3>
        {catalog.map((item) => (
          <div key={item.sku} className="job-card">
            <span><strong>{item.name}</strong> — ${item.unitPrice.toLocaleString()} MXN</span>
            <button className="btn-small" onClick={() => onAction('PURCHASE_ORDER', { items: [{ sku: item.sku, qty: 1 }] })}>
              Comprar
            </button>
          </div>
        ))}
        <h4>Libro Contable (Ledger)</h4>
        <div className="event-log">
          {worldState.ledger.slice(-8).reverse().map((e) => (
            <div key={e.entryId} className="event-line">{e.amount} MXN [{e.category}] {e.referenceId}</div>
          ))}
        </div>
      </div>
    );
  }

  if (url === 'almacen.vertice.local') {
    return (
      <div className="webapp-page">
        <h3>Intranet Almacén B1 — Trazabilidad AssetTrace</h3>
        {Object.values(worldState.assetTraces).map((a) => (
          <div key={a.serial} className="job-card">
            <span><strong>{a.serial}</strong> ({a.name}) · {a.status} · {a.currentLocation}</span>
            <div className="device-actions">
              {a.status === 'EN_ALMACEN' && (
                <button className="btn-small" onClick={() => onAction('PICKUP_ASSET', { serial: a.serial })}>Recoger</button>
              )}
              {a.status !== 'DESECHADO' && a.status !== 'INSTALADO' && (
                <button className="btn-small" onClick={() => onAction('DISPOSE_ASSET', { serial: a.serial })}>
                  <Trash2 size={12} /> Baja
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="webapp-page">
      <h3>200 OK — {url}</h3>
      <p>Servidor web respondiendo correctamente.</p>
    </div>
  );
};
