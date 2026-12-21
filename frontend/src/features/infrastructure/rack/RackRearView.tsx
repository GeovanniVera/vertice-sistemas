import React from 'react';
import { BatteryCharging, Cable, Monitor, Plug, Unplug, Zap } from 'lucide-react';
import { DeviceState, Faceplate, FaceplatePort, UpsUnit } from '../../../types/simulation';
import { RearTargetOption, SelectedRackPort } from './rackHelpers';

interface RackRearViewProps {
  activeFloor: 'B1' | 'P1' | 'P2' | 'P3';
  floorPatchPanel: DeviceState | null;
  floorOdf: DeviceState | null;
  floorUps: UpsUnit[];
  rackDevices: DeviceState[];
  rackFaceplates: Faceplate[];
  activeRackFp: Faceplate | null;
  deptFaceplates: Faceplate[];
  availableRearTargets: RearTargetOption[];
  selectedRearTargetByPort: Record<string, string>;
  onSelectRackFpId: (id: string) => void;
  onSelectRearTarget: (portId: string, target: string) => void;
  onSelectPort: (port: SelectedRackPort) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

/**
 * Renders the rear rack view: wall faceplates -> IDC110/Switch, ODF fiber riser, and PDU/UPS power.
 */
export const RackRearView: React.FC<RackRearViewProps> = ({
  activeFloor,
  floorPatchPanel,
  floorOdf,
  floorUps,
  rackDevices,
  rackFaceplates,
  activeRackFp,
  deptFaceplates,
  availableRearTargets,
  selectedRearTargetByPort,
  onSelectRackFpId,
  onSelectRearTarget,
  onSelectPort,
  onAction,
}) => {
  let freeRowCursor = 0;

  return (
    <div style={{ maxWidth: 980, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Rear Wall Faceplates -> Patch Panel IDC110 or Direct Switch */}
      <div
        style={{
          background: '#0d1116',
          border: '1px solid #262e36',
          borderRadius: 8,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h3 className="mm-mono" style={{ margin: 0, fontSize: '0.9rem', color: '#f1f5f9' }}>
              PARTE TRASERA ({activeFloor}) — ROSETAS → {floorPatchPanel?.deviceId || 'PATCH PANEL'}
            </h3>
            <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              Conecta las rosetas de pared al bloque IDC 110 del Patch Panel (o directo al switch con advertencia)
            </span>
          </div>
          {rackFaceplates.length > 0 && (
            <select
              className="clean-input mm-mono"
              style={{ fontSize: '0.76rem', padding: '5px 10px' }}
              value={activeRackFp?.faceplateId || ''}
              onChange={(e) => onSelectRackFpId(e.target.value)}
            >
              {rackFaceplates.map((rf) => (
                <option key={rf.faceplateId} value={rf.faceplateId}>
                  {rf.label} ({rf.faceplateId} · {rf.floor})
                </option>
              ))}
            </select>
          )}
        </div>

        {!activeRackFp ? (
          <div className="mm-mono" style={{ fontSize: '0.78rem', color: '#64748b' }}>
            No hay Faceplates de salida instalados en {activeFloor}.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((pid) => {
              const rPort: FaceplatePort = activeRackFp.ports?.[pid] || {
                portId: pid,
                deviceId: null,
                connectedTo: null,
                cableHealth: 100,
                trunkFaceplateId: null,
                trunkPortId: null,
              };
              const connectedRef = rPort.connectedTo;

              let incomingLabel = 'Ducto libre';
              for (const dfp of deptFaceplates) {
                const match = Object.values(dfp.ports || {}).find(
                  (p) =>
                    p.trunkPortId === pid &&
                    (!p.trunkFaceplateId || p.trunkFaceplateId === activeRackFp.faceplateId)
                );
                if (match) {
                  incomingLabel = `${dfp.label}:${match.portId} (${match.deviceId || 'Sin PC'})`;
                  break;
                }
              }

              const suggestedTarget =
                !connectedRef && rPort.cableHealth > 0
                  ? availableRearTargets[freeRowCursor++] || availableRearTargets[0]
                  : undefined;
              const chosenValue =
                selectedRearTargetByPort[pid] &&
                availableRearTargets.some((t) => t.value === selectedRearTargetByPort[pid])
                  ? selectedRearTargetByPort[pid]
                  : suggestedTarget?.value || '';

              return (
                <div
                  key={pid}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 12px',
                    background: '#13171d',
                    border: rPort.directSwitchWarning
                      ? '1px solid rgba(245, 158, 11, 0.5)'
                      : '1px solid #242b33',
                    borderRadius: 6,
                  }}
                >
                  <div className="mm-mono" style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        color: '#f1f5f9',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {activeRackFp.label}:{pid.toUpperCase()} ← {incomingLabel}
                    </div>
                    <div
                      style={{
                        fontSize: '0.72rem',
                        color: rPort.directSwitchWarning ? '#fbbf24' : '#94a3b8',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {rPort.cableHealth <= 0
                        ? 'Cable dañado (0%)'
                        : connectedRef
                          ? `Conectado a ${connectedRef}${rPort.directSwitchWarning ? ' (⚠️ sin Patch Panel)' : ''}`
                          : 'Sin conexión en rack'}
                    </div>
                  </div>

                  {connectedRef ? (
                    <button
                      className="btn-warn mm-mono"
                      style={{
                        width: 'auto',
                        flexShrink: 0,
                        whiteSpace: 'nowrap',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '0.74rem',
                      }}
                      onClick={() => {
                        onSelectRearTarget(pid, connectedRef);
                        onAction('DISCONNECT_RACK_FACEPLATE_PATCH', {
                          rackFaceplateId: activeRackFp.faceplateId,
                          rackPortId: pid,
                        });
                      }}
                    >
                      <Unplug size={13} /> Desconectar
                    </button>
                  ) : chosenValue && rPort.cableHealth > 0 ? (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      <select
                        className="clean-input mm-mono"
                        style={{ fontSize: '0.72rem', padding: '5px 7px', width: 'auto', maxWidth: 230 }}
                        value={chosenValue}
                        onChange={(e) => onSelectRearTarget(pid, e.target.value)}
                      >
                        {availableRearTargets.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        className="btn-small mm-btn-primary mm-mono"
                        style={{
                          width: 'auto',
                          flexShrink: 0,
                          whiteSpace: 'nowrap',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: '0.74rem',
                          padding: '6px 11px',
                        }}
                        onClick={() => {
                          const [targetDeviceId, patchPortId] = chosenValue.split(':');
                          onAction('CONNECT_RACK_FACEPLATE_PATCH', {
                            rackFaceplateId: activeRackFp.faceplateId,
                            rackPortId: pid,
                            targetDeviceId,
                            patchPortId,
                          });
                        }}
                      >
                        <Cable size={13} /> Conectar
                      </button>
                    </div>
                  ) : (
                    <span className="mm-mono" style={{ fontSize: '0.72rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                      {rPort.cableHealth <= 0 ? 'Cable dañado' : 'Sin puertos libres'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Rear ODF Vertical Fiber Riser */}
      {floorOdf && (
        <div
          style={{
            background: '#0d1116',
            border: '1px solid rgba(234, 179, 8, 0.35)',
            borderRadius: 8,
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <h3 className="mm-mono" style={{ margin: 0, fontSize: '0.9rem', color: '#fde047' }}>
            FIBRA ÓPTICA TRONCAL (RISER TRASERO) — {floorOdf.deviceId}
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {Object.values(floorOdf.interfaces || {})
              .filter((i) => i.side === 'REAR' || i.portId.startsWith('riser'))
              .map((rIface) => {
                const frontIface = floorOdf.interfaces?.[rIface.portId.replace(/^riser/, 'lc')];
                return (
                  <div
                    key={rIface.portId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 12px',
                      background: '#13171d',
                      border: '1px solid #242b33',
                      borderRadius: 6,
                    }}
                  >
                    <div className="mm-mono" style={{ fontSize: '0.78rem' }}>
                      <strong style={{ color: '#fde047' }}>
                        {floorOdf.deviceId}:{rIface.portId}
                      </strong>{' '}
                      <span style={{ color: '#94a3b8' }}>
                        (Frente:{' '}
                        {frontIface?.connectedDeviceId
                          ? `${frontIface.connectedDeviceId}:${frontIface.connectedPortId}`
                          : 'Libre'}
                        ) ·{' '}
                      </span>
                      <span
                        style={{
                          color: rIface.linkUp ? '#4ade80' : rIface.connectedDeviceId ? '#fb923c' : '#64748b',
                        }}
                      >
                        {rIface.connectedDeviceId
                          ? `↔ ${rIface.connectedDeviceId}:${rIface.connectedPortId} (${rIface.linkUp ? 'LINK UP' : 'SIN ENLACE'})`
                          : 'Riser desconectado'}
                      </span>
                    </div>
                    {rIface.connectedDeviceId ? (
                      <button
                        className="btn-warn mm-mono"
                        style={{ width: 'auto', fontSize: '0.72rem' }}
                        onClick={() =>
                          onAction('DISCONNECT_CABLE', { deviceId: floorOdf.deviceId, portId: rIface.portId })
                        }
                      >
                        <Unplug size={12} /> Cortar fibra
                      </button>
                    ) : (
                      <button
                        className="btn-small mm-mono"
                        style={{ width: 'auto', fontSize: '0.72rem' }}
                        onClick={() => onSelectPort({ deviceId: floorOdf.deviceId, portId: rIface.portId })}
                      >
                        <Cable size={12} /> Seleccionar para conectar
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Rear Power / PDU / UPS Panel */}
      <div
        style={{
          background: '#0d1116',
          border: '1px solid #262e36',
          borderRadius: 8,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <h3 className="mm-mono" style={{ margin: 0, fontSize: '0.9rem', color: '#f1f5f9' }}>
          ENERGÍA TRASERA (PDU / UPS / CONSOLA VGA)
        </h3>

        {floorUps.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {floorUps.map((ups) => (
              <div
                key={ups.upsId}
                className="mm-mono"
                style={{
                  padding: '8px 12px',
                  background: '#13171d',
                  border: '1px solid #2a333d',
                  borderRadius: 6,
                  fontSize: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <BatteryCharging size={15} color={ups.status === 'ONLINE' ? '#4ade80' : '#f59e0b'} />
                <span>
                  <strong>{ups.upsId}</strong> ({ups.label}) · {ups.status} · {ups.batteryPct.toFixed(0)}%
                  {typeof ups.loadWatts === 'number' ? ` · ${ups.loadWatts}W` : ''}
                </span>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rackDevices
            .filter((d) => d.osMode !== 'passive' && d.type !== 'patch_panel' && d.type !== 'odf')
            .map((dev) => (
              <div
                key={dev.deviceId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 12px',
                  background: '#13171d',
                  border: '1px solid #242b33',
                  borderRadius: 6,
                }}
              >
                <div className="mm-mono" style={{ fontSize: '0.78rem' }}>
                  <strong>{dev.deviceId}</strong> · Temp: {dev.cpuTempC.toFixed(1)}°C
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button className="btn-small mm-mono" onClick={() => onAction('TOGGLE_PDU', { deviceId: dev.deviceId })}>
                    <Plug size={12} /> PDU: {dev.pduConnected ? 'Conectado' : 'Desconectado'}
                  </button>
                  <button className="btn-small mm-mono" onClick={() => onAction('TOGGLE_VGA', { deviceId: dev.deviceId })}>
                    <Monitor size={12} /> VGA: {dev.vgaConnected ? 'Conectado' : 'Libre'}
                  </button>
                  <button
                    className={`btn-small mm-mono ${dev.powered ? 'power-on' : 'power-off'}`}
                    onClick={() => onAction('TOGGLE_POWER', { deviceId: dev.deviceId })}
                  >
                    <Zap size={12} /> {dev.powered ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
};
