import React, { useState } from 'react';
import { Server, Router, Power, X, Terminal, Cable, Unplug } from 'lucide-react';
import { DeviceState, Faceplate, FaceplatePort, PendingCable } from '../../types/simulation';

interface RackModalProps {
  activeFloor?: 'B1' | 'P1' | 'P2' | 'P3';
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  pendingCable?: PendingCable | null;
  onStartCable?: (cable: PendingCable) => void;
  onClearCable?: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onSelectDevice: (deviceId: string) => void;
  onClose: () => void;
}

export const RackModal: React.FC<RackModalProps> = ({
  activeFloor = 'B1',
  devices,
  faceplates,
  pendingCable,
  onStartCable,
  onClearCable,
  onAction,
  onSelectDevice,
  onClose,
}) => {
  const [tab, setTab] = useState<'devices' | 'patch'>('devices');
  const all = Object.values(devices);
  const isMdf = activeFloor === 'B1';
  const servers = isMdf ? all.filter((d) => d.osMode === 'server' || d.type === 'server') : [];
  const netGear = isMdf
    ? all.filter((d) => d.osMode === 'firmware')
    : all.filter((d) => d.osMode === 'firmware' && (d.floor === activeFloor || d.deviceId.includes(activeFloor)));
  const patchPanel = devices['PATCH-PANEL-01'];
  const patchPorts = Object.values(patchPanel?.interfaces || {});
  const floorRackFaceplates = Object.values(faceplates || {}).filter(
    (f) => f.role === 'rack' && f.status === 'INSTALLED' && f.floor === activeFloor
  );
  const rackFaceplates = floorRackFaceplates.length > 0
    ? floorRackFaceplates
    : Object.values(faceplates || {}).filter((f) => f.role === 'rack' && f.status === 'INSTALLED');
  const [selectedRackFpId, setSelectedRackFpId] = useState<string>(rackFaceplates[0]?.faceplateId || 'FP-RACK-01');
  const rackFaceplate =
    rackFaceplates.find((f) => f.faceplateId === selectedRackFpId) || rackFaceplates[0];
  const deptFaceplates = Object.values(faceplates || {}).filter((f) => f.role === 'department');

  const renderRow = (dev: DeviceState, isServer: boolean) => {
    const firstIp = Object.values(dev.interfaces || {})[0]?.ip || 'Sin IP';
    const runningServices = Object.values(dev.services || {}).filter((s) => s.active).length;

    return (
      <div
        key={dev.deviceId}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '10px 12px',
          background: '#13171a',
          border: '1px solid #242b30',
          borderRadius: 6,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {isServer ? (
            <Server size={18} color={dev.powered ? '#4ade80' : '#ef4444'} />
          ) : (
            <Router size={18} color={dev.powered ? '#38bdf8' : '#ef4444'} />
          )}
          <div style={{ minWidth: 0 }}>
            <div className="mm-mono" style={{ fontWeight: 700, fontSize: '0.88rem', color: '#f1f5f9' }}>
              {dev.deviceId}{' '}
              <span style={{ color: '#94a3b8', fontWeight: 400 }}>({dev.hostname})</span>
            </div>
            <div className="mm-mono" style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
              IP: {firstIp} · {dev.powered ? 'Encendido' : 'Apagado'}
              {isServer ? ` · ${runningServices} servicios` : ` · ${dev.type}`}
            </div>
          </div>
        </div>

        <button
          className="mm-btn mm-btn-primary mm-mono"
          style={{ padding: '6px 12px', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
          onClick={() => onSelectDevice(dev.deviceId)}
        >
          {isServer ? <Terminal size={13} /> : <Power size={13} />}
          {isServer ? 'Entrar' : 'Inspeccionar'}
        </button>
      </div>
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 640, width: '92vw', background: '#0d0f10', border: '1px solid #2a3137' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ borderBottom: '1px solid #20262b' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img
              src="/sprites/infrastructure/rack_servidor_sprite_128x192.png"
              alt="Rack de Servidores"
              style={{ width: 22, height: 33, imageRendering: 'pixelated' }}
            />
            <div>
              <h3 className="mm-mono" style={{ margin: 0, fontSize: '1rem' }}>
                {isMdf ? 'MDF PRINCIPAL — SERVIDORES Y RED (B1)' : `CUARTO IDF — PISO ${activeFloor}`}
              </h3>
              <span className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                Selecciona un servidor para abrir su monitor/gabinete o un equipo de red
              </span>
            </div>
          </div>
          <button className="btn-icon" onClick={onClose} title="Cerrar">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '72vh', overflowY: 'auto' }}>
          <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid #20262b', paddingBottom: 10 }}>
            <button
              className={`btn-small mm-mono ${tab === 'devices' ? 'mm-btn-primary' : ''}`}
              onClick={() => setTab('devices')}
            >
              <Server size={13} /> Servidores y Switches
            </button>
            <button
              className={`btn-small mm-mono ${tab === 'patch' ? 'mm-btn-primary' : ''}`}
              onClick={() => setTab('patch')}
            >
              <Cable size={13} /> Patch Panel (FP-RACK)
            </button>
          </div>

          {tab === 'devices' ? (
            <>
              <div>
                <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#ff2a4d', marginBottom: 8, letterSpacing: '0.06em' }}>
                  SERVIDORES ({servers.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {servers.map((d) => renderRow(d, true))}
                </div>
              </div>

              {netGear.length > 0 && (
                <div>
                  <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#38bdf8', marginBottom: 8, letterSpacing: '0.06em' }}>
                    INFRAESTRUCTURA DE RED ({netGear.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {netGear.map((d) => renderRow(d, false))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="mm-mono" style={{ fontSize: '0.76rem', color: '#94a3b8', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span>
                  Patch cords desde <strong>{rackFaceplate?.faceplateId || 'Sin faceplate'}</strong> hacia <strong>Patch Panel</strong>:
                </span>
                {rackFaceplates.length > 1 && (
                  <select
                    className="clean-input mm-mono"
                    style={{ fontSize: '0.74rem', padding: '4px 8px' }}
                    value={rackFaceplate?.faceplateId || ''}
                    onChange={(e) => setSelectedRackFpId(e.target.value)}
                  >
                    {rackFaceplates.map((rf) => (
                      <option key={rf.faceplateId} value={rf.faceplateId}>
                        {rf.label} ({rf.faceplateId})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {!rackFaceplate && (
                <div className="mm-mono" style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  No se encontró el Faceplate de pared del servidor en esta sala.
                </div>
              )}
              {rackFaceplate &&
                ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((pid) => {
                  const rPort: FaceplatePort = rackFaceplate.ports?.[pid] || {
                    portId: pid,
                    deviceId: null,
                    connectedTo: null,
                    cableHealth: 100,
                    trunkFaceplateId: null,
                    trunkPortId: null,
                  };
                  const usedPatchTargets = new Set(
                    Object.values(rackFaceplate.ports || {})
                      .map((x) => x.connectedTo)
                      .filter((x): x is string => Boolean(x))
                  );
                  const freePatch = patchPorts.find(
                    (pp) => !usedPatchTargets.has(`PATCH-PANEL-01:${pp.portId}`)
                  );
                  const connectedPatchPortId = rPort.connectedTo?.split(':')[1] || null;
                  const linkedSwitch = connectedPatchPortId
                    ? patchPanel?.interfaces?.[connectedPatchPortId]?.connectedDeviceId
                    : null;

                  // Find which department PC / Faceplate arrives on this trunk port
                  let incomingLabel = 'Ducto libre';
                  for (const dfp of deptFaceplates) {
                    const match = Object.values(dfp.ports || {}).find((p) => p.trunkPortId === pid);
                    if (match) {
                      incomingLabel = `${dfp.label}:${match.portId} (${match.deviceId || 'Sin PC'})`;
                      break;
                    }
                  }

                  return (
                    <div
                      key={pid}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '10px 12px',
                        background: '#13171a',
                        border: '1px solid #242b30',
                        borderRadius: 6,
                      }}
                    >
                      <div>
                        <div className="mm-mono" style={{ fontSize: '0.86rem', fontWeight: 700, color: '#f1f5f9' }}>
                          {rackFaceplate.label}:{pid.toUpperCase()} ← {incomingLabel}
                        </div>
                        <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                          {rPort.cableHealth <= 0
                            ? 'Cable dañado (0%)'
                            : connectedPatchPortId
                              ? `Conectado a PATCH-PANEL-01:${connectedPatchPortId} → ${linkedSwitch || 'IDF'}`
                              : 'Sin patch cord hacia Patch Panel'}
                        </div>
                      </div>

                      {connectedPatchPortId ? (
                        <button
                          className="btn-warn mm-mono"
                          style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}
                          onClick={() =>
                            onAction('DISCONNECT_RACK_FACEPLATE_PATCH', {
                              rackFaceplateId: rackFaceplate.faceplateId,
                              rackPortId: pid,
                            })
                          }
                        >
                          <Unplug size={13} /> Desconectar {connectedPatchPortId}
                        </button>
                      ) : pendingCable?.fromKind === 'rack_faceplate_port' && pendingCable.portId === pid && freePatch ? (
                        <button
                          className="mm-btn mm-btn-primary mm-mono"
                          style={{ padding: '6px 10px', fontSize: '0.75rem', whiteSpace: 'nowrap' }}
                          onClick={() => {
                            onAction('CONNECT_RACK_FACEPLATE_PATCH', {
                              rackFaceplateId: rackFaceplate.faceplateId,
                              rackPortId: pid,
                              patchPortId: freePatch.portId,
                            });
                            onClearCable?.();
                          }}
                        >
                          <Cable size={13} /> Conectar {pendingCable.label} → {freePatch.portId}
                        </button>
                      ) : freePatch && rPort.cableHealth > 0 && !pendingCable && onStartCable ? (
                        <button
                          className="mm-btn mm-btn-primary mm-mono"
                          style={{ padding: '6px 10px', fontSize: '0.75rem', whiteSpace: 'nowrap' }}
                          onClick={() => {
                            onStartCable({
                              fromKind: 'patch_panel',
                              portId: freePatch.portId,
                              label: `PATCH-PANEL-01:${freePatch.portId}`,
                            });
                            onClose();
                          }}
                        >
                          <Cable size={13} /> Tomar cable ({freePatch.portId})
                        </button>
                      ) : (
                        <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          {rPort.cableHealth <= 0
                            ? 'Cable dañado'
                            : pendingCable
                              ? `Cable en mano: ${pendingCable.label}`
                              : 'Sin puertos libres'}
                        </span>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
