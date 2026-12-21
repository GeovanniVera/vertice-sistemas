import React, { useState } from 'react';
import { AlertTriangle, Cpu } from 'lucide-react';
import { DeviceState } from '../../../types/simulation';
import { BootStage } from '../types';

interface BootSequenceViewProps {
  device: DeviceState;
  bootStage: BootStage;
  bootProgress: number;
  installProgress: number;
  connectedUsbEntries: Array<[string, { serial: string; name: string; iso: string }]>;
  onSetBootStage: (stage: BootStage) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onInstallSubmitted: (username: string) => void;
}

/**
 * Renders firmware & pre-OS screens: POST, BIOS setup, Boot Menu (F12), CMOS warning, and OS installer.
 */
export const BootSequenceView: React.FC<BootSequenceViewProps> = ({
  device,
  bootStage,
  bootProgress,
  installProgress,
  connectedUsbEntries,
  onSetBootStage,
  onAction,
  onInstallSubmitted,
}) => {
  const [instHost, setInstHost] = useState(device.hostname || device.deviceId.toLowerCase());
  const [instUser, setInstUser] = useState('sysadmin');
  const [instPass, setInstPass] = useState('vertice123');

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
            CPU: OK · RAM: {device.ramTotalMb} MB · DISK: {device.diskTotalGb} GB · CMOS:{' '}
            {device.bios.cmosBatteryOk ? 'OK' : 'ERROR (1998-01-01)'}
          </div>
          <div className="post-bar-track">
            <div className="post-bar-fill" style={{ width: `${bootProgress}%` }} />
          </div>
          <div className="post-specs mm-mono">
            Cargando firmware... {bootProgress}% (presiona F2 o F12)
          </div>
        </div>

        <div className="post-footer mm-mono">
          <button className="post-key-btn" onClick={() => onSetBootStage('bios')}>
            [F2] Entrar al BIOS
          </button>
          <button className="post-key-btn" onClick={() => onSetBootStage('bootmenu')}>
            [F12] Menú de Arranque
          </button>
        </div>
      </div>
    );
  }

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
              <span>USBs Conectadas:</span>
              <strong>
                {connectedUsbEntries.length > 0
                  ? connectedUsbEntries.map(([pk, m]) => `${pk}: ${m.iso}`).join(' · ')
                  : bios.usbInserted || 'Ninguna'}
              </strong>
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
                onSetBootStage('installer');
              } else {
                onSetBootStage('post');
              }
            }}
          >
            [F10] Guardar y Reiniciar POST
          </button>
        </div>
      </div>
    );
  }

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
              onSetBootStage('os');
            }}
          >
            1. Disco Interno NVMe ({device.diskTotalGb} GB) {device.bios.osInstalled ? '[SO Detectado]' : '[Vacío]'}
          </button>
          {connectedUsbEntries.length > 0 ? (
            connectedUsbEntries.map(([portKey, mount], idx) => (
              <button
                key={portKey}
                className="bootmenu-item"
                onClick={() => {
                  onAction('SELECT_USB_BOOT', { deviceId: device.deviceId, usbPort: portKey });
                  onSetBootStage('installer');
                }}
              >
                {idx + 2}. USB [{portKey.toUpperCase()}]: {mount.name} ({mount.iso})
              </button>
            ))
          ) : (
            <button
              className="bootmenu-item"
              onClick={() => {
                onAction('SET_BOOT_ORDER', { deviceId: device.deviceId, firstBoot: 'usb' });
                if (device.bios.usbInserted) {
                  onSetBootStage('installer');
                } else {
                  onSetBootStage('bios');
                }
              }}
            >
              2. USB / ISO Externa ({device.bios.usbInserted || 'Sin USB conectada'})
            </button>
          )}
          <button className="bootmenu-item" onClick={() => onSetBootStage('os')}>
            Continuar arranque normal →
          </button>
        </div>
      </div>
    );
  }

  if (bootStage === 'cmos_warn') {
    return (
      <div className="post-screen mm-mono">
        <div className="post-off-box">
          <h3 style={{ color: '#fbbf24' }}>CMOS_ERROR — Batería agotada</h3>
          <p>Reloj reiniciado a: {device.bios.systemDate}</p>
          <div className="device-actions">
            <button className="post-key-btn" onClick={() => onSetBootStage('os')}>
              [F1] Continuar
            </button>
            <button className="post-key-btn" onClick={() => onSetBootStage('bios')}>
              [F2] BIOS
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (bootStage === 'installer') {
    return (
      <div className="bios-setup-screen mm-mono">
        <div className="bios-setup-header">
          <span>INSTALADOR VÉRTICE OS — {device.bios.usbInserted || 'USB'}</span>
          <span>{device.deviceId}</span>
        </div>
        <div className="bios-setup-body" style={{ gridTemplateColumns: '1fr', maxWidth: 460 }}>
          {device.bios.osInstalled && (
            <div className="wipe-warning" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>
                Sistema previo detectado. Instalar ejecutará wipeDevice (formatea disco y resetea IP/firewall).
              </span>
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
            <input
              className="clean-input mm-mono"
              type="password"
              value={instPass}
              onChange={(e) => setInstPass(e.target.value)}
            />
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
                onInstallSubmitted(instUser);
                onSetBootStage('installing');
              }}
            >
              Formatear e Instalar SO
            </button>
            <button className="post-key-btn" onClick={() => onSetBootStage('bios')}>
              Volver al BIOS
            </button>
          </div>
        </div>
      </div>
    );
  }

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

  return (
    <div className="post-screen">
      <div className="post-off-box mm-mono">
        <Cpu size={32} color="#ef4444" />
        <h3>BIOS POST HALT: {device.bios.postStatus}</h3>
        <p>No se encontró sistema operativo arrancable en {device.deviceId}.</p>
        <button className="post-key-btn" onClick={() => onSetBootStage('bios')}>
          [F2] Entrar al BIOS
        </button>
      </div>
    </div>
  );
};
