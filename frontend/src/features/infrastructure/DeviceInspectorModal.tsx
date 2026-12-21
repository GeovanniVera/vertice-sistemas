import React, { useState } from 'react';
import { DeviceState } from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';
import { Cpu, HardDrive, Plug, Monitor, Usb, Wrench, X } from 'lucide-react';

interface DeviceInspectorModalProps {
  device: DeviceState;
  lockedByOther: boolean;
  onClose: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const DeviceInspectorModal: React.FC<DeviceInspectorModalProps> = ({
  device,
  lockedByOther,
  onClose,
  onAction,
}) => {
  const [hostname, setHostname] = useState(device.hostname || device.deviceId.toLowerCase());
  useEscapeToClose(onClose);
  const [username, setUsername] = useState('sysadmin');
  const [password, setPassword] = useState('vertice123');

  const bios = device.bios;
  const components = Object.values(device.components || {});

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <strong>{device.deviceId}</strong> — Hardware, Rack Trasero & BIOS/POST
          </div>
          <button className="btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Rear & Front Panel */}
          <div className="inspector-section">
            <h4>Panel Físico (Frontal / Trasero)</h4>
            <div className="inspector-row">
              <button
                disabled={lockedByOther}
                className={`btn-small ${device.powered ? 'power-on' : 'power-off'}`}
                onClick={() => onAction('TOGGLE_POWER', { deviceId: device.deviceId })}
              >
                Energía: {(device.hasPower ?? true) ? (device.powered ? 'ENCENDIDO' : 'APAGADO') : 'SIN LUZ'}
              </button>
              <button
                disabled={lockedByOther}
                className="btn-small"
                onClick={() => onAction('TOGGLE_PDU', { deviceId: device.deviceId })}
              >
                <Plug size={13} /> PDU: {device.pduConnected ? 'Conectado' : 'Desconectado'}
              </button>
              <button
                disabled={lockedByOther}
                className="btn-small"
                onClick={() => onAction('TOGGLE_VGA', { deviceId: device.deviceId })}
              >
                <Monitor size={13} /> VGA/KVM: {device.vgaConnected ? 'Conectado' : 'Libre'}
              </button>
              <span className="temp-pill">
                Temp: {device.cpuTempC.toFixed(1)}°C {device.throttling ? '🔥 THROTTLING' : ''}
              </span>
            </div>
          </div>

          {/* Internal Hardware Components */}
          <div className="inspector-section">
            <h4><Cpu size={14} /> Componentes Internos (apaga el equipo para reemplazar)</h4>
            <div className="components-grid">
              {components.map((c) => (
                <div key={c.slot} className={`comp-card ${c.health <= 0 ? 'dead' : c.health <= 30 ? 'warn' : ''}`}>
                  <div className="comp-top">
                    <strong>{c.slot}</strong>
                    <span>{c.health}%</span>
                  </div>
                  <div className="comp-meta">{c.modelName} · {c.serial}</div>
                  <button
                    disabled={lockedByOther || device.powered || c.health === 100}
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
          </div>

          {/* BIOS & Boot Order */}
          {device.osMode !== 'firmware' && (
            <div className="inspector-section">
              <h4><HardDrive size={14} /> Firmware / BIOS & Arranque</h4>
              <div className="bios-status-bar">
                <span>POST: <strong>{bios.postStatus}</strong></span>
                <span>SO Instalado: <strong>{bios.osInstalled ? 'Sí' : 'No'}</strong></span>
                <span>Reloj CMOS: <strong>{bios.systemDate}</strong></span>
              </div>

              <div className="inspector-row">
                <label>
                  Boot Order:
                  <select
                    disabled={lockedByOther}
                    value={bios.bootOrder?.[0] || 'disk'}
                    onChange={(e) =>
                      onAction('SET_BOOT_ORDER', { deviceId: device.deviceId, firstBoot: e.target.value })
                    }
                  >
                    <option value="disk">1. Disk → 2. USB</option>
                    <option value="usb">1. USB → 2. Disk</option>
                  </select>
                </label>

                <label>
                  <Usb size={13} /> USB/ISO:
                  <select
                    disabled={lockedByOther}
                    value={bios.usbInserted || ''}
                    onChange={(e) =>
                      onAction('INSERT_USB', { deviceId: device.deviceId, iso: e.target.value })
                    }
                  >
                    <option value="">Sin USB</option>
                    <option value="vertice-os-server-iso">vertice-os-server-iso</option>
                    <option value="vertice-os-desktop-iso">vertice-os-desktop-iso</option>
                  </select>
                </label>

                <label>
                  AC Recovery:
                  <select
                    disabled={lockedByOther}
                    value={bios.acPowerRecovery || 'off'}
                    onChange={(e) =>
                      onAction('SET_AC_RECOVERY', { deviceId: device.deviceId, mode: e.target.value })
                    }
                  >
                    <option value="off">off</option>
                    <option value="on">on</option>
                    <option value="last">last</option>
                  </select>
                </label>
              </div>

              {bios.postStatus === 'INSTALLER_READY' && (
                <div className="installer-box">
                  <h5>Asistente de Instalación Vértice OS ({bios.usbInserted})</h5>
                  {bios.osInstalled && (
                    <div className="wipe-warning">
                      ⚠️ Advertencia: Se detectó un sistema previo. Instalar formateará el disco (wipeDevice) y reseteará la IP/firewall.
                    </div>
                  )}
                  <div className="installer-fields">
                    <input value={hostname} onChange={(e) => setHostname(e.target.value)} placeholder="Hostname" />
                    <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Usuario" />
                    <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Contraseña" type="password" />
                    <button
                      disabled={lockedByOther}
                      className="btn-primary"
                      onClick={() =>
                        onAction('INSTALL_OS', {
                          deviceId: device.deviceId,
                          hostname,
                          username,
                          password,
                          isSudoer: true,
                        })
                      }
                    >
                      Formatear e Instalar SO
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
