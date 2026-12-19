import React, { useState } from 'react';
import { AlertTriangle, Cable, CheckCircle2, Hammer, Plug, Unplug, Wrench, X } from 'lucide-react';
import { DeviceState, Faceplate, FaceplatePort, PendingCable } from '../../types/simulation';
import { OutletAnimType } from '../world/GameWorldCanvas';

interface FaceplateModalProps {
  faceplate: Faceplate;
  faceplates: Record<string, Faceplate>;
  devices: Record<string, DeviceState>;
  pendingCable: PendingCable | null;
  onStartCable: (cable: PendingCable) => void;
  onClearCable: () => void;
  onPlayStepAnim: (faceplateId: string, type: OutletAnimType, extraPayload?: Record<string, unknown>) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

const T568B_PINS = [
  { pin: 1, name: 'Blanco / Naranja', color: '#fed7aa', stripe: '#f97316' },
  { pin: 2, name: 'Naranja', color: '#f97316', stripe: '#f97316' },
  { pin: 3, name: 'Blanco / Verde', color: '#bbf7d0', stripe: '#22c55e' },
  { pin: 4, name: 'Azul', color: '#3b82f6', stripe: '#3b82f6' },
  { pin: 5, name: 'Blanco / Azul', color: '#bfdbfe', stripe: '#3b82f6' },
  { pin: 6, name: 'Verde', color: '#22c55e', stripe: '#22c55e' },
  { pin: 7, name: 'Blanco / Marrón', color: '#e7d3c4', stripe: '#92400e' },
  { pin: 8, name: 'Marrón', color: '#92400e', stripe: '#92400e' },
];

const STATUS_LABELS: Record<Faceplate['status'], string> = {
  EMPTY_WALL: 'Pared Lisa (Sin Faceplate)',
  CUT_OPEN: 'Hueco abierto / Chalupa colocada',
  CABLE_PULLED: 'Mazo de cable UTP jalado',
  PUNCH_DOWN: 'Ponchado T568B pendiente',
  INSTALLED: 'Faceplate 6 Puertos Instalado',
};

export const FaceplateModal: React.FC<FaceplateModalProps> = ({
  faceplate,
  faceplates,
  pendingCable,
  onStartCable,
  onClearCable,
  onPlayStepAnim,
  onAction,
  onClose,
}) => {
  const [punchedPins, setPunchedPins] = useState<number[]>([]);
  const [selectedPairByPort, setSelectedPairByPort] = useState<Record<string, string>>({});

  const floorRackFps = Object.values(faceplates || {}).filter(
    (f) => f.role === 'rack' && f.status === 'INSTALLED' && (!faceplate.floor || f.floor === faceplate.floor)
  );
  const allRackFps = floorRackFps.length > 0
    ? floorRackFps
    : Object.values(faceplates || {}).filter((f) => f.role === 'rack' && f.status === 'INSTALLED');
  const defaultTargetRackFp =
    allRackFps.find((f) => Math.abs(f.tx - faceplate.tx) <= 1) || allRackFps[0];
  const targetRackFpId = defaultTargetRackFp?.faceplateId || 'FP-RACK-01';

  const usedRackTrunkKeys = new Set<string>();
  for (const fp of Object.values(faceplates || {})) {
    if (fp.role !== 'department') continue;
    for (const pt of Object.values(fp.ports || {})) {
      if (pt.trunkPortId) {
        usedRackTrunkKeys.add(`${pt.trunkFaceplateId || 'FP-RACK-01'}:${pt.trunkPortId}`);
      }
    }
  }
  const freeRackTrunkPorts = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].filter(
    (pid) => !usedRackTrunkKeys.has(`${targetRackFpId}:${pid}`)
  );
  const [step2RackPort, setStep2RackPort] = useState<string>(freeRackTrunkPorts[0] || '');

  const portsList: FaceplatePort[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(
    (pid) =>
      faceplate.ports?.[pid] || {
        portId: pid,
        deviceId: null,
        connectedTo: null,
        cableHealth: 100,
        trunkFaceplateId: null,
        trunkPortId: null,
      }
  );
  const occupiedCount = portsList.filter((p) => Boolean(p.deviceId)).length;
  const allPunched = punchedPins.length === 8;

  const togglePin = (pin: number) => {
    if (!punchedPins.includes(pin)) {
      setPunchedPins((prev) => [...prev, pin]);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 660, width: '94vw', background: '#0d0f10', border: '1px solid #2a3137' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ borderBottom: '1px solid #20262b' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Plug size={20} color={faceplate.status === 'INSTALLED' ? '#4ade80' : '#f59e0b'} />
            <div>
              <h3 className="mm-mono" style={{ margin: 0, fontSize: '0.98rem' }}>
                FACEPLATE 6P · {faceplate.label} ({faceplate.faceplateId})
                {faceplate.status === 'INSTALLED' && ` · ${occupiedCount}/6`}
              </h3>
              <span className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                {faceplate.role === 'rack' ? 'Salida de pared hacia Rack · ' : 'Zona Departamento · '}
                {STATUS_LABELS[faceplate.status]}
              </span>
            </div>
          </div>
          <button className="btn-icon" onClick={onClose} title="Cerrar">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '75vh', overflowY: 'auto' }}>
          {faceplate.status === 'EMPTY_WALL' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p className="mm-mono" style={{ fontSize: '0.82rem', color: '#cbd5e1', margin: 0 }}>
                Tile de pared libre en ({faceplate.tx}, {faceplate.ty}). Paso 1 aislado: cortar el muro para instalar un nuevo Faceplate de 6 puertos.
              </p>
              <button
                className="mm-btn mm-btn-primary mm-mono"
                onClick={() => {
                  onClose();
                  onPlayStepAnim(faceplate.faceplateId, 'cortar', {
                    ...(faceplate.faceplateId.startsWith('EMPTY_WALL_')
                      ? { isNewWall: true, tx: faceplate.tx, ty: faceplate.ty, floor: faceplate.floor }
                      : {}),
                  });
                }}
              >
                <Hammer size={14} /> Paso 1: Abrir pared (Cortar)
              </button>
            </div>
          )}

          {faceplate.status === 'CUT_OPEN' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p className="mm-mono" style={{ fontSize: '0.82rem', color: '#cbd5e1', margin: 0 }}>
                Hueco abierto. Paso 2 aislado: jalar el cable UTP estructurado y aplicar el par de salida en <strong>{targetRackFpId}</strong>.
              </p>
              {faceplate.role === 'department' && (
                <div className="clean-field">
                  <label className="mm-mono" style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                    Par de salida hacia pared del Rack/IDF ({targetRackFpId}):
                  </label>
                  <select
                    className="clean-input mm-mono"
                    value={step2RackPort}
                    onChange={(e) => setStep2RackPort(e.target.value)}
                  >
                    {freeRackTrunkPorts.length === 0 ? (
                      <option value="">Sin pares libres en {targetRackFpId}</option>
                    ) : (
                      freeRackTrunkPorts.map((pid) => (
                        <option key={pid} value={pid}>
                          {targetRackFpId}:{pid.toUpperCase()} (Libre)
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}
              <button
                className="mm-btn mm-btn-primary mm-mono"
                onClick={() => {
                  onClose();
                  onPlayStepAnim(
                    faceplate.faceplateId,
                    'jalar',
                    step2RackPort ? { portId: 'p1', rackFaceplateId: targetRackFpId, rackPortId: step2RackPort } : undefined
                  );
                }}
              >
                <Cable size={14} /> Paso 2: Meter / Jalar cable
              </button>
            </div>
          )}

          {(faceplate.status === 'CABLE_PULLED' || faceplate.status === 'PUNCH_DOWN') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="mm-mono" style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                Paso 3 aislado — Conecta los 8 hilos del cable al panel <strong>T568B</strong> ({punchedPins.length}/8):
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                {T568B_PINS.map((p) => {
                  const done = punchedPins.includes(p.pin);
                  return (
                    <button
                      key={p.pin}
                      className="mm-mono"
                      onClick={() => togglePin(p.pin)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: done ? '1px solid #4ade80' : '1px solid #334155',
                        background: done ? 'rgba(34, 197, 94, 0.14)' : '#13171a',
                        color: '#f1f5f9',
                        cursor: 'pointer',
                        fontSize: '0.76rem',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: 3,
                            background: `linear-gradient(135deg, ${p.color} 55%, ${p.stripe} 55%)`,
                            border: '1px solid rgba(255,255,255,0.25)',
                          }}
                        />
                        Pin {p.pin}: {p.name}
                      </span>
                      <span>{done ? '✓' : 'Conectar'}</span>
                    </button>
                  );
                })}
              </div>

              <button
                className="mm-btn mm-btn-primary mm-mono"
                disabled={!allPunched}
                onClick={() => {
                  onClose();
                  onPlayStepAnim(faceplate.faceplateId, 'instalar');
                }}
              >
                <CheckCircle2 size={14} /> Paso 3: Instalar Faceplate 6P ({faceplate.label})
              </button>
            </div>
          )}

          {faceplate.status === 'INSTALLED' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                className="mm-mono"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 12px',
                  background: '#13171a',
                  border: '1px solid #242b30',
                  borderRadius: 6,
                  fontSize: '0.76rem',
                  color: '#cbd5e1',
                }}
              >
                <span>Serial: {faceplate.serial || 'N/A'}</span>
                <span>
                  Ocupación:{' '}
                  <strong style={{ color: occupiedCount >= 6 ? '#ef4444' : '#4ade80' }}>
                    {occupiedCount}/6 puertos
                  </strong>
                </span>
              </div>

              {occupiedCount >= 6 && (
                <div className="wipe-warning mm-mono" style={{ fontSize: '0.76rem' }}>
                  Límite de 6 puertos alcanzado. Instala otro Faceplate en un tile de pared libre para conectar más dispositivos.
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {portsList.map((port) => {
                  const isDamaged = port.cableHealth <= 0;
                  const isConnected = Boolean(port.deviceId);

                  return (
                    <div
                      key={port.portId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '9px 12px',
                        background: '#13171a',
                        border: isDamaged
                          ? '1px solid rgba(239, 68, 68, 0.55)'
                          : isConnected
                            ? '1px solid rgba(74, 222, 128, 0.35)'
                            : '1px solid #242b30',
                        borderRadius: 6,
                      }}
                    >
                      <div className="mm-mono" style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#f1f5f9' }}>
                          {port.portId.toUpperCase()} ·{' '}
                          {isDamaged ? (
                            <span style={{ color: '#ef4444' }}>Cable dañado ({port.cableHealth}%)</span>
                          ) : isConnected ? (
                            <span style={{ color: '#4ade80' }}>Conectado a {port.connectedTo || port.deviceId}</span>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>Libre</span>
                          )}
                        </div>
                        {faceplate.role === 'department' && (
                          <div style={{ fontSize: '0.72rem', color: port.trunkPortId ? '#64748b' : '#f59e0b', marginTop: 2 }}>
                            {port.trunkPortId ? (
                              `Par aplicado → ${port.trunkFaceplateId || targetRackFpId}:${port.trunkPortId}`
                            ) : (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                Sin par en {targetRackFpId}:
                                {freeRackTrunkPorts.length > 0 ? (
                                  <>
                                    <select
                                      className="clean-input mm-mono"
                                      style={{ padding: '2px 5px', fontSize: '0.7rem' }}
                                      value={selectedPairByPort[port.portId] || freeRackTrunkPorts[0]}
                                      onChange={(e) =>
                                        setSelectedPairByPort((prev) => ({ ...prev, [port.portId]: e.target.value }))
                                      }
                                    >
                                      {freeRackTrunkPorts.map((rp) => (
                                        <option key={rp} value={rp}>
                                          {targetRackFpId}:{rp}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      className="btn-small mm-mono"
                                      style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                                      onClick={() =>
                                        onAction('ASSIGN_FACEPLATE_PAIR', {
                                          faceplateId: faceplate.faceplateId,
                                          portId: port.portId,
                                          rackFaceplateId: targetRackFpId,
                                          rackPortId: selectedPairByPort[port.portId] || freeRackTrunkPorts[0],
                                        })
                                      }
                                    >
                                      Aplicar par
                                    </button>
                                  </>
                                ) : (
                                  'Sin pares libres'
                                )}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {isDamaged ? (
                          <button
                            className="mm-btn mm-btn-primary mm-mono"
                            style={{ padding: '5px 10px', fontSize: '0.74rem' }}
                            onClick={() =>
                              onAction('TOGGLE_FACEPLATE_CABLE_DAMAGE', {
                                faceplateId: faceplate.faceplateId,
                                portId: port.portId,
                                cableHealth: 100,
                              })
                            }
                          >
                            <Wrench size={12} /> Reparar
                          </button>
                        ) : isConnected ? (
                          <button
                            className="btn-warn mm-mono"
                            style={{ padding: '5px 10px', fontSize: '0.74rem', whiteSpace: 'nowrap' }}
                            onClick={() =>
                              faceplate.role === 'rack'
                                ? onAction('DISCONNECT_RACK_FACEPLATE_PATCH', { rackPortId: port.portId })
                                : onAction('DISCONNECT_DEVICE_FACEPLATE', {
                                    faceplateId: faceplate.faceplateId,
                                    portId: port.portId,
                                  })
                            }
                          >
                            <Unplug size={12} /> Desconectar
                          </button>
                        ) : faceplate.role === 'rack' ? (
                          pendingCable?.fromKind === 'patch_panel' && pendingCable.portId ? (
                            <button
                              className="mm-btn mm-btn-primary mm-mono"
                              style={{ padding: '5px 10px', fontSize: '0.74rem', whiteSpace: 'nowrap' }}
                              onClick={() => {
                                onAction('CONNECT_RACK_FACEPLATE_PATCH', {
                                  rackPortId: port.portId,
                                  patchPortId: pendingCable.portId,
                                });
                                onClearCable();
                              }}
                            >
                              <Cable size={12} /> Conectar {pendingCable.label}
                            </button>
                          ) : !pendingCable ? (
                            <button
                              className="mm-btn mm-btn-primary mm-mono"
                              style={{ padding: '5px 10px', fontSize: '0.74rem', whiteSpace: 'nowrap' }}
                              onClick={() => {
                                onStartCable({
                                  fromKind: 'rack_faceplate_port',
                                  faceplateId: faceplate.faceplateId,
                                  portId: port.portId,
                                  label: `${faceplate.label}:${port.portId}`,
                                });
                                onClose();
                              }}
                            >
                              <Cable size={12} /> Tomar cable
                            </button>
                          ) : (
                            <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                              Cable en mano: {pendingCable.label}
                            </span>
                          )
                        ) : pendingCable?.fromKind === 'pc' && pendingCable.deviceId ? (
                          <button
                            className="mm-btn mm-btn-primary mm-mono"
                            style={{ padding: '5px 10px', fontSize: '0.74rem', whiteSpace: 'nowrap' }}
                            disabled={occupiedCount >= 6}
                            onClick={() => {
                              onAction('CONNECT_DEVICE_FACEPLATE', {
                                faceplateId: faceplate.faceplateId,
                                portId: port.portId,
                                deviceId: pendingCable.deviceId,
                              });
                              onClearCable();
                            }}
                          >
                            <Cable size={12} /> Conectar {pendingCable.deviceId}
                          </button>
                        ) : !pendingCable ? (
                          <button
                            className="mm-btn mm-btn-primary mm-mono"
                            style={{ padding: '5px 10px', fontSize: '0.74rem', whiteSpace: 'nowrap' }}
                            disabled={occupiedCount >= 6}
                            onClick={() => {
                              onStartCable({
                                fromKind: 'faceplate_port',
                                faceplateId: faceplate.faceplateId,
                                portId: port.portId,
                                label: `${faceplate.label}:${port.portId}`,
                              });
                              onClose();
                            }}
                          >
                            <Cable size={12} /> Tomar cable
                          </button>
                        ) : (
                          <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                            Cable en mano: {pendingCable.label}
                          </span>
                        )}

                        {!isDamaged && (
                          <button
                            className="btn-small mm-mono"
                            title="Simular cable dañado"
                            onClick={() =>
                              onAction('TOGGLE_FACEPLATE_CABLE_DAMAGE', {
                                faceplateId: faceplate.faceplateId,
                                portId: port.portId,
                                cableHealth: 0,
                              })
                            }
                          >
                            <AlertTriangle size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
