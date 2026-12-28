import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Command,
  FolderOpen,
  Globe,
  Maximize2,
  Minimize2,
  Radio,
  Terminal as TermIcon,
} from 'lucide-react';
import {
  CatalogItem,
  DeviceState,
  PendingCable,
  PendingUsb,
  WorldState,
} from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';
import { TerminalPane } from './TerminalPane';
import { PcTowerPane } from './PcTowerPane';
import { BrowserApp } from './apps/BrowserApp';
import { SysMonitorApp } from './apps/SysMonitorApp';
import { NetworkStatusApp } from './apps/NetworkStatusApp';
import { FilesApp } from './apps/FilesApp';
import { BootSequenceView } from './boot/BootSequenceView';
import { OsWatermark } from './desktop/OsWatermark';
import { OsTopBar } from './desktop/OsTopBar';
import { OsLoginScreen } from './desktop/OsLoginScreen';
import { OsOverlays } from './desktop/OsOverlays';
import { useTilingWm } from './wm/useTilingWm';
import {
  AccentColor,
  BootStage,
  BrowserTabState,
  DEFAULT_BROWSER_STATE,
  NavResult,
  OsTheme,
  UsbPortKey,
  WmAppId,
  WmWin,
} from './types';
import './MonitorScreen.css';

export type { NavResult };

interface DesktopOsModalProps {
  device: DeviceState;
  worldState: WorldState;
  catalog: CatalogItem[];
  navResult: NavResult | null;
  loginStatus: { ok: boolean; message: string; seq: number } | null;
  pendingCable?: PendingCable | null;
  pendingUsb?: PendingUsb | null;
  sparePatchCables?: number;
  onStartCable?: (cable: PendingCable) => void;
  onClearCable?: () => void;
  onSelectUsb?: (usb: PendingUsb | null) => void;
  onClearUsb?: () => void;
  onNavigate: (sourceDeviceId: string, url: string) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onExecuteCommand: (deviceId: string, command: string) => void;
  lastTermOutput: { deviceId: string; output: string; seq: number } | null;
  embeddedMonitorOnly?: boolean;
  monitorAcConnected?: boolean;
  onOpenHardwareBios: () => void;
  onClose: () => void;
}

function renderAppIcon(appId: WmAppId, size: number) {
  switch (appId) {
    case 'browser':
      return <Globe size={size} color="#38bdf8" />;
    case 'term':
      return <TermIcon size={size} color="#22d37f" />;
    case 'sysmon':
      return <Activity size={size} color="#f59e0b" />;
    case 'net':
      return <Radio size={size} color="#38bdf8" />;
    case 'files':
      return <FolderOpen size={size} color="#c084fc" />;
  }
}

export const DesktopOsModal: React.FC<DesktopOsModalProps> = ({
  device,
  worldState,
  catalog,
  navResult,
  loginStatus,
  pendingCable,
  pendingUsb,
  sparePatchCables = 0,
  onStartCable,
  onClearCable,
  onSelectUsb,
  onClearUsb,
  onNavigate,
  onAction,
  onExecuteCommand,
  lastTermOutput,
  embeddedMonitorOnly = false,
  monitorAcConnected = true,
  onClose,
}) => {
  useEscapeToClose(() => {
    if (!embeddedMonitorOnly) onClose();
  });

  const [monitorFullscreen, setMonitorFullscreen] = useState(embeddedMonitorOnly);
  const [osTheme, setOsTheme] = useState<OsTheme>('dark');
  const [accentColor, setAccentColor] = useState<AccentColor>('#e95420');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [powerMenuOpen, setPowerMenuOpen] = useState(false);

  const [browserStates, setBrowserStates] = useState<Record<number, BrowserTabState>>({});
  const activeBrowserWinIdRef = useRef<number | null>(null);

  const storageKey = `vertice_shortcuts_${device.deviceId === 'PC-TI-01' ? 'ti' : 'std'}`;
  const defaultShortcuts =
    device.deviceId === 'PC-TI-01'
      ? [
          { title: 'Monitoreo', url: 'monitoring.vertice.local' },
          { title: 'Topología', url: 'topologia.vertice.local' },
          { title: 'Tienda TI', url: 'compras.vertice.com' },
          { title: 'Almacén', url: 'vertice.almacen.local' },
          { title: 'Ventas', url: 'ventas.vertice.local' },
        ]
      : [{ title: 'Portal Ventas', url: 'ventas.vertice.local' }];
  const [shortcuts, setShortcuts] = useState<Array<{ title: string; url: string }>>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore storage errors
    }
    return defaultShortcuts;
  });

  const saveShortcuts = (next: Array<{ title: string; url: string }>) => {
    setShortcuts(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const usbPortsMap = device.bios.usbPorts || {};
  const connectedUsbEntries = Object.entries(usbPortsMap);

  const getPortMount = (portKey: UsbPortKey) => {
    if (usbPortsMap[portKey]) return usbPortsMap[portKey];
    if (
      connectedUsbEntries.length === 0 &&
      device.bios.usbInserted &&
      ((device.bios.usbPort || 'front1') === portKey || (device.bios.usbPort === 'front' && portKey === 'front1'))
    ) {
      return {
        serial: device.bios.usbSerial || '',
        name: device.bios.usbInserted.includes('server') ? 'USB Vértice OS Server ISO' : 'USB Vértice OS Desktop ISO',
        iso: device.bios.usbInserted,
      };
    }
    return null;
  };

  const handleUsbSlotClick = (portKey: UsbPortKey) => {
    const mount = getPortMount(portKey);
    if (mount) {
      onAction('UNPLUG_USB_TO_BAG', { deviceId: device.deviceId, usbPort: portKey });
      if (mount.serial) {
        onSelectUsb?.({ serial: mount.serial, name: mount.name, iso: mount.iso });
      }
      return;
    }
    if (pendingUsb) {
      onAction('PLUG_USB_FROM_BAG', {
        deviceId: device.deviceId,
        serial: pendingUsb.serial,
        iso: pendingUsb.iso,
        usbPort: portKey,
      });
      onClearUsb?.();
    }
  };

  const [towerTab, setTowerTab] = useState<'front' | 'rear' | 'both'>(() => {
    const hasDanglingEth0 =
      device.type === 'pc' &&
      Boolean(device.interfaces?.eth0?.cableAttached) &&
      !Object.values(worldState.faceplates || {}).some((fp) =>
        Object.values(fp.ports || {}).some((pt) => pt.deviceId === device.deviceId)
      );
    const hasCableForPc =
      Boolean(pendingCable) &&
      (pendingCable!.fromKind === 'faceplate_port' || pendingCable!.fromKind === 'pc');
    return hasCableForPc || hasDanglingEth0 ? 'rear' : 'front';
  });

  const hasPower = device.hasPower ?? true;
  const isPoweredOn = hasPower && device.powered;

  const [bootStage, setBootStage] = useState<BootStage>(isPoweredOn && device.bios.osRunning ? 'os' : 'post');
  const prevPoweredOnRef = useRef<boolean>(isPoweredOn);
  const [bootProgress, setBootProgress] = useState(0);
  const [installProgress, setInstallProgress] = useState(0);
  const [loggedIn, setLoggedIn] = useState(false);
  const [username, setUsername] = useState('sysadmin');
  const [password, setPassword] = useState('vertice123');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [termTarget, setTermTarget] = useState(device.deviceId);
  const activeTermWinIdRef = useRef<number | null>(null);
  const [termTargets, setTermTargets] = useState<Record<number, string>>({});

  const wm = useTilingWm({
    active: loggedIn && isPoweredOn && device.vgaConnected,
    overlaysOpen: settingsOpen || powerMenuOpen,
    onCloseOverlays: () => {
      setSettingsOpen(false);
      setPowerMenuOpen(false);
    },
  });

  useEffect(() => {
    if (!navResult) return;
    const winId = activeBrowserWinIdRef.current;
    if (winId == null) return;
    setBrowserStates((prev) => {
      const cur = prev[winId];
      if (!cur || cur.url !== navResult.url) return prev;
      return { ...prev, [winId]: { ...cur, result: navResult } };
    });
  }, [navResult]);

  useEffect(() => {
    if (bootStage !== 'installing') return;
    setInstallProgress(0);
    const interval = setInterval(() => {
      setInstallProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setLoggedIn(false);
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
    const wasOn = prevPoweredOnRef.current;
    prevPoweredOnRef.current = isPoweredOn;
    if (!wasOn && isPoweredOn) {
      setBootProgress(0);
      setBootStage('post');
    } else if (!isPoweredOn) {
      setLoggedIn(false);
      setBootProgress(0);
    }
  }, [isPoweredOn]);

  useEffect(() => {
    if (!isPoweredOn || !device.vgaConnected || bootStage !== 'post') return;
    setBootProgress(0);
    const interval = setInterval(() => {
      setBootProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          if (device.bios.postStatus === 'INSTALLER_READY') setBootStage('installer');
          else if (device.bios.postStatus === 'CMOS_ERROR') setBootStage('cmos_warn');
          else setBootStage('os');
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
  }, [isPoweredOn, device.vgaConnected, bootStage, device.bios.postStatus]);

  useEffect(() => {
    if (!lastTermOutput?.deviceId) return;
    const wid = activeTermWinIdRef.current;
    if (wid !== null) {
      setTermTargets((prev) =>
        prev[wid] === lastTermOutput.deviceId ? prev : { ...prev, [wid]: lastTermOutput.deviceId }
      );
    } else if (lastTermOutput.deviceId !== termTarget) {
      setTermTarget(lastTermOutput.deviceId);
    }
  }, [lastTermOutput, termTarget]);

  const findConnectedFp = () => {
    for (const fp of Object.values(worldState.faceplates || {})) {
      for (const pt of Object.values(fp.ports || {})) {
        if (pt.deviceId === device.deviceId) {
          return { faceplateId: fp.faceplateId, label: fp.label, portId: pt.portId };
        }
      }
    }
    return null;
  };

  const triggerEth0PrimaryAction = () => {
    if (device.type !== 'pc') return;
    const iface = device.interfaces?.eth0;
    if (!iface) return;
    const connectedFp = findConnectedFp();
    if (connectedFp) {
      onAction('UNPLUG_PC_ETHERNET', { deviceId: device.deviceId, portId: iface.portId });
      if (pendingCable?.fromKind === 'faceplate_port' && pendingCable.faceplateId === connectedFp.faceplateId) {
        onClearCable?.();
      }
    } else if (iface.cableAttached) {
      onAction('UNPLUG_PC_ETHERNET', { deviceId: device.deviceId, portId: iface.portId });
      if (pendingCable?.fromKind === 'pc' && pendingCable.deviceId === device.deviceId) {
        onClearCable?.();
      }
    } else if (pendingCable?.fromKind === 'faceplate_port' && pendingCable.faceplateId && pendingCable.portId) {
      onAction('CONNECT_DEVICE_FACEPLATE', {
        faceplateId: pendingCable.faceplateId,
        portId: pendingCable.portId,
        deviceId: device.deviceId,
      });
      onClearCable?.();
    } else if (!pendingCable && onStartCable && sparePatchCables > 0) {
      onAction('PLUG_PC_CABLE_FROM_BAG', { deviceId: device.deviceId, portId: iface.portId });
      onStartCable({
        fromKind: 'pc',
        deviceId: device.deviceId,
        label: `${device.deviceId}:eth0`,
        mode: 'connecting',
      });
      onClose();
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (active?.closest('.xterm')) return;

      const k = e.key.toLowerCase();
      if (k === '1') {
        e.preventDefault();
        setMonitorFullscreen(false);
        setTowerTab('front');
      } else if (k === '2') {
        e.preventDefault();
        setMonitorFullscreen(false);
        setTowerTab('rear');
      } else if (k === 'g') {
        e.preventDefault();
        setMonitorFullscreen((v) => !v);
      } else if ((e.key === 'Enter' || k === 'e') && !monitorFullscreen && towerTab === 'rear' && loggedIn) {
        e.preventDefault();
        triggerEth0PrimaryAction();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    if (!loginStatus) return;
    if (loginStatus.ok) {
      setLoginError(null);
      setLoggedIn(true);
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

  const goUrl = (winId: number, url: string) => {
    const trimmed = url.trim();
    const schemeMatch = trimmed.match(/^(https?:\/\/)/i);
    const scheme = schemeMatch ? schemeMatch[1].toLowerCase() : '';
    const hostPart = trimmed.replace(/^https?:\/\//i, '').split('/')[0].trim().toLowerCase();
    const clean = hostPart ? `${scheme}${hostPart}` : '';
    if (!clean) {
      setBrowserStates((prev) => ({
        ...prev,
        [winId]: { ...(prev[winId] || DEFAULT_BROWSER_STATE), home: true, url: '', draft: '', result: null },
      }));
      return;
    }
    activeBrowserWinIdRef.current = winId;
    setBrowserStates((prev) => ({
      ...prev,
      [winId]: {
        ...(prev[winId] || DEFAULT_BROWSER_STATE),
        home: false,
        url: clean,
        draft: clean,
        result: navResult && navResult.url === clean ? navResult : null,
      },
    }));
    onNavigate(device.deviceId, clean);
  };

  const updateBrowserState = (winId: number, patch: Partial<BrowserTabState>) => {
    setBrowserStates((prev) => ({
      ...prev,
      [winId]: { ...(prev[winId] || DEFAULT_BROWSER_STATE), ...patch },
    }));
  };

  const renderTileBody = (win: WmWin) => {
    if (win.appId === 'term') {
      const winTarget = termTargets[win.id] || device.deviceId;
      return (
        <div className="os-terminal-wrap" style={{ flex: 1, minHeight: 0 }}>
          <TerminalPane
            key={win.id}
            targetDeviceId={winTarget}
            deviceType={worldState.devices[winTarget]?.type ?? device.type}
            localDeviceId={device.deviceId}
            onExitSsh={() => setTermTargets((prev) => ({ ...prev, [win.id]: device.deviceId }))}
            onExecuteCommand={(devId, cmd) => {
              activeTermWinIdRef.current = win.id;
              onExecuteCommand(devId, cmd);
            }}
            lastOutput={activeTermWinIdRef.current === win.id ? lastTermOutput : null}
          />
        </div>
      );
    }
    if (win.appId === 'sysmon') return <SysMonitorApp device={device} />;
    if (win.appId === 'net') return <NetworkStatusApp device={device} connectedFp={findConnectedFp()} />;
    if (win.appId === 'files') return <FilesApp device={device} />;
    return (
      <BrowserApp
        winId={win.id}
        state={browserStates[win.id] || DEFAULT_BROWSER_STATE}
        shortcuts={shortcuts}
        worldState={worldState}
        catalog={catalog}
        onGoUrl={goUrl}
        onUpdateState={updateBrowserState}
        onSaveShortcuts={saveShortcuts}
        onAction={onAction}
      />
    );
  };

  const renderMonitorContent = () => {
    if (!hasPower || !monitorAcConnected) return <div className="vos-screen is-off" data-power-state="no-power" />;

    const gpuDead = Boolean(device.components?.gpu && device.components.gpu.health <= 0);
    if (!isPoweredOn) {
      return (
        <div className="vos-screen is-off" data-power-state="no-signal">
          <div className="vos-center-state mm-mono">
            <span style={{ color: '#475569', fontSize: '0.75rem', letterSpacing: '0.14em' }}>
              MONITOR EN ESPERA
            </span>
          </div>
        </div>
      );
    }

    if (!device.vgaConnected || gpuDead) {
      return (
        <div className="vos-screen is-off" data-power-state="no-signal">
          <div className="vos-center-state mm-mono">
            <div className="vos-nosig-box">
              <strong>NO SIGNAL</strong>
              <span>
                {gpuDead
                  ? 'Tarjeta de Video (GPU) dañada — reemplázala en [3] Interior'
                  : 'Verifica el cable VGA (DB15) en la vista [2] Trasera'}
              </span>
            </div>
          </div>
        </div>
      );
    }

    if (bootStage !== 'os' || !device.bios.osRunning) {
      return (
        <BootSequenceView
          device={device}
          bootStage={bootStage}
          bootProgress={bootProgress}
          installProgress={installProgress}
          connectedUsbEntries={connectedUsbEntries}
          onSetBootStage={setBootStage}
          onAction={onAction}
          onInstallSubmitted={(u) => setUsername(u)}
        />
      );
    }

    if (device.osMode === 'server') {
      return (
        <div className="os-terminal-wrap" style={{ height: '100%' }}>
          <TerminalPane
            targetDeviceId={termTarget}
            deviceType={worldState.devices[termTarget]?.type ?? device.type}
            localDeviceId={device.deviceId}
            onExitSsh={() => setTermTarget(device.deviceId)}
            onExecuteCommand={onExecuteCommand}
            lastOutput={lastTermOutput}
          />
        </div>
      );
    }

    const osOverlays = (
      <OsOverlays
        device={device}
        settingsOpen={settingsOpen}
        powerMenuOpen={powerMenuOpen}
        osTheme={osTheme}
        accentColor={accentColor}
        onCloseSettings={() => setSettingsOpen(false)}
        onClosePowerMenu={() => setPowerMenuOpen(false)}
        onSetTheme={setOsTheme}
        onSetAccentColor={setAccentColor}
        onRestart={() => {
          setPowerMenuOpen(false);
          setLoggedIn(false);
          setBootStage('post');
        }}
        onShutdown={() => {
          setPowerMenuOpen(false);
          onAction('TOGGLE_POWER', { deviceId: device.deviceId });
        }}
        onLogout={() => {
          setPowerMenuOpen(false);
          setLoggedIn(false);
        }}
      />
    );

    if (!loggedIn) {
      return (
        <div className={`vos-screen theme-${osTheme}`} style={{ '--h-accent': accentColor } as React.CSSProperties}>
          <OsWatermark />
          <OsTopBar
            device={device}
            showControls={false}
            wmWs={wm.wmWs}
            workspaces={wm.workspaces}
            onSelectWorkspace={wm.setWmWs}
            onToggleSettings={() => {
              setPowerMenuOpen(false);
              setSettingsOpen((v) => !v);
            }}
            onTogglePowerMenu={() => {
              setSettingsOpen(false);
              setPowerMenuOpen((v) => !v);
            }}
          />
          {osOverlays}
          <OsLoginScreen
            device={device}
            username={username}
            password={password}
            loginError={loginError}
            onUsernameChange={setUsername}
            onPasswordChange={setPassword}
            onSubmit={handleLogin}
          />
        </div>
      );
    }

    return (
      <div className={`vos-screen theme-${osTheme}`} style={{ '--h-accent': accentColor } as React.CSSProperties}>
        <OsWatermark />
        <OsTopBar
          device={device}
          showControls={true}
          wmWs={wm.wmWs}
          workspaces={wm.workspaces}
          onSelectWorkspace={wm.setWmWs}
          onToggleSettings={() => {
            setPowerMenuOpen(false);
            setSettingsOpen((v) => !v);
          }}
          onTogglePowerMenu={() => {
            setSettingsOpen(false);
            setPowerMenuOpen((v) => !v);
          }}
        />
        {osOverlays}

        <div className="vos-desktop-layer">
          <div className={`vos-tile-area count-${wm.curWs.windows.length}${wm.curWs.monocle ? ' monocle' : ''}`}>
            {wm.curWs.windows.map((win) => {
              const isFoc = win.id === wm.curWs.focusedId;
              return (
                <section
                  key={win.id}
                  className={`vos-tile-win${isFoc ? ' focused' : ''}`}
                  onMouseDown={() => wm.focusWin(win.id)}
                >
                  <div className="vos-tile-head mm-mono">
                    <span>
                      {win.title} {wm.curWs.monocle && isFoc ? '[100%]' : ''}
                    </span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn-small"
                        style={{ padding: '2px 5px', display: 'inline-flex', alignItems: 'center' }}
                        title="Maximizar / Restaurar (Alt+D)"
                        onClick={(e) => {
                          e.stopPropagation();
                          wm.toggleMonocle(win.id);
                        }}
                      >
                        {wm.curWs.monocle && isFoc ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
                      </button>
                      <button
                        type="button"
                        className="btn-small"
                        style={{ padding: '1px 6px', fontSize: '0.64rem' }}
                        title="Cerrar (Alt+Q)"
                        onClick={(e) => {
                          e.stopPropagation();
                          wm.closeWin(win.id);
                        }}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                  <div className="vos-tile-body">{renderTileBody(win)}</div>
                </section>
              );
            })}
          </div>

          <div className="vos-dock mm-mono">
            <button
              type="button"
              className="vos-dock-btn"
              title="Abrir Launcher (Alt+Espacio)"
              onClick={wm.openLauncher}
            >
              <Command size={13} color="var(--h-accent)" />
              <span>Apps</span>
            </button>
            <button type="button" className="vos-dock-btn" onClick={() => wm.openApp('browser')}>
              <Globe size={13} color="#38bdf8" />
              <span>Navegador</span>
            </button>
            <button type="button" className="vos-dock-btn" onClick={() => wm.openApp('term')}>
              <TermIcon size={13} color="#22d37f" />
              <span>Terminal</span>
            </button>
            <button type="button" className="vos-dock-btn" onClick={() => wm.openApp('sysmon')}>
              <Activity size={13} color="#f59e0b" />
              <span>Monitor</span>
            </button>
            <button type="button" className="vos-dock-btn" onClick={() => wm.openApp('net')}>
              <Radio size={13} color="#38bdf8" />
              <span>Red</span>
            </button>
            <button type="button" className="vos-dock-btn" onClick={() => wm.openApp('files')}>
              <FolderOpen size={13} color="#c084fc" />
              <span>Archivos</span>
            </button>
          </div>

          {wm.launcherOpen && (
            <div className="vos-launcher-overlay" onClick={() => wm.setLauncherOpen(false)}>
              <div className="vos-launcher-box mm-mono" onClick={(e) => e.stopPropagation()}>
                <input
                  ref={wm.launcherInputRef}
                  className="vos-launcher-input mm-mono"
                  placeholder="Buscar aplicación... (Enter para abrir)"
                  value={wm.launcherQuery}
                  onChange={(e) => {
                    wm.setLauncherQuery(e.target.value);
                    wm.setLauncherIdx(0);
                  }}
                />
                <div className="vos-launcher-list">
                  {wm.filteredApps.length === 0 ? (
                    <div style={{ padding: 10, color: 'var(--h-muted)', fontSize: '0.74rem', textAlign: 'center' }}>
                      Sin coincidencias
                    </div>
                  ) : (
                    wm.filteredApps.map((app, i) => (
                      <button
                        key={app.id}
                        type="button"
                        className={`vos-launcher-item mm-mono${i === wm.launcherIdx ? ' active' : ''}`}
                        onClick={() => wm.openApp(app.id)}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          {renderAppIcon(app.id, 14)}
                          <span>{app.title}</span>
                        </span>
                        <span style={{ color: 'var(--h-muted)', fontSize: '0.66rem' }}>{app.desc}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const showRightTower = !embeddedMonitorOnly && !monitorFullscreen;

  const monitorView = (
    <div
      className="station-shell"
      style={
        embeddedMonitorOnly
          ? { width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none', borderRadius: 0, border: 0 }
          : undefined
      }
    >
      <header className="station-topbar mm-mono">
        <div className="station-topbar-left">
          <strong>{device.deviceId}</strong>
          <span className="device-meta">({device.department})</span>
          <span className={`status-dot ${isPoweredOn ? 'online' : 'offline'}`}>
            {!hasPower ? 'SIN LUZ' : isPoweredOn ? 'ENCENDIDO' : 'APAGADO'}
          </span>
        </div>
      </header>

      <div className={`station-workspace ${!showRightTower ? 'fullscreen-monitor' : ''}`}>
        <div className="station-monitor-pane">
          <div className="monitor-bezel">
            <div className="monitor-screen">{renderMonitorContent()}</div>
          </div>
        </div>

        {showRightTower && (() => {
          const desk = Object.values(worldState.desks || {}).find((d) => d.deviceId === device.deviceId);
          return (
            <PcTowerPane
              device={device}
              towerTab={towerTab}
              setTowerTab={setTowerTab}
              hasPower={hasPower}
              isPoweredOn={isPoweredOn}
              pendingCable={pendingCable}
              pendingUsb={pendingUsb}
              connectedFp={findConnectedFp()}
              getUsbMount={getPortMount}
              onUsbSlotClick={handleUsbSlotClick}
              onPowerButton={() => onAction('TOGGLE_POWER', { deviceId: device.deviceId })}
              onEth0Action={triggerEth0PrimaryAction}
              deskId={desk?.deskId}
              hasDeskMonitor={Boolean(desk?.hasMonitor)}
              onClose={onClose}
              onAction={onAction}
            />
          );
        })()}
      </div>
    </div>
  );

  if (embeddedMonitorOnly) {
    return monitorView;
  }

  return <div className="os-fullscreen-backdrop">{monitorView}</div>;
};
