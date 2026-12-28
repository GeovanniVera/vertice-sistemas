import React, { useEffect, useState } from 'react';
import { Cable, Unplug } from 'lucide-react';
import { DeviceState, NetInterface } from '../../../types/simulation';
import { ActionDispatcher, dispatchSimulationAction } from '../../../types/actions';
import { getDevicePowerPresentation, getPortLinkPresentation, RearPatchInfo, SelectedRackPort } from './rackHelpers';

interface RackPortInspectorProps {
  selectedPort: SelectedRackPort | null;
  inspectedDev: DeviceState | null;
  inspectedIface: NetInterface | null;
  inspectedIsFiber: boolean;
  compatibleTargets: Array<{ deviceId: string; portId: string; label: string }>;
  rearPatchMap: Map<string, RearPatchInfo>;
  onAction: ActionDispatcher;
}

/**
 * Right-hand side panel for inspecting a selected rack port, SFP+ module, and patching cables.
 */
export const RackPortInspector: React.FC<RackPortInspectorProps> = ({
  selectedPort,
  inspectedDev,
  inspectedIface,
  inspectedIsFiber,
  compatibleTargets,
  rearPatchMap,
  onAction,
}) => {
  const [swMode, setSwMode] = useState<'ACCESS' | 'TRUNK'>('ACCESS');
  const [swVlan, setSwVlan] = useState<string>('1');
  const [swAllowed, setSwAllowed] = useState<string>('1');

  useEffect(() => {
    if (!inspectedIface) return;
    setSwMode(inspectedIface.switchportMode === 'TRUNK' ? 'TRUNK' : 'ACCESS');
    setSwVlan(String(inspectedIface.accessVlan ?? 1));
    setSwAllowed(inspectedIface.allowedVlans || '1');
  }, [selectedPort?.deviceId, selectedPort?.portId, inspectedIface?.switchportMode, inspectedIface?.accessVlan, inspectedIface?.allowedVlans]);

  const idcId = selectedPort ? selectedPort.portId.replace(/^pp/, 'idc') : '';
  const rearInfo =
    selectedPort && inspectedDev?.type === 'patch_panel'
      ? rearPatchMap.get(`${selectedPort.deviceId}:${idcId}`) ||
        rearPatchMap.get(`${selectedPort.deviceId}:${selectedPort.portId}`)
      : undefined;

  return (
    <aside
      style={{
        background: '#0d1014',
        borderLeft: '1px solid #1e252d',
        padding: 16,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div className="mm-mono" style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: 700 }}>
        INSPECTOR DE PUERTO
      </div>

      {!selectedPort || !inspectedIface || !inspectedDev ? (
        <div className="mm-mono" style={{ fontSize: '0.78rem', color: '#64748b', lineHeight: 1.5 }}>
          Haz clic en cualquier puerto del ODF, Patch Panel, Switch, Router o Servidor para ver su estado, módulo SFP+ y
          conectar o desconectar cables.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ padding: 12, background: '#13171d', border: '1px solid #262e36', borderRadius: 8 }}>
            <div className="mm-mono" style={{ fontSize: '0.88rem', fontWeight: 700, color: '#f8fafc' }}>
              {selectedPort.deviceId}:{selectedPort.portId}
            </div>
            <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 4 }}>
              Medio:{' '}
              <strong style={{ color: inspectedIsFiber ? '#facc15' : '#38bdf8' }}>
                {inspectedIface.media || (inspectedIsFiber ? 'FIBER_LC' : 'COPPER_RJ45')} (
                {inspectedIface.side || 'FRONT'})
              </strong>
            </div>
            {(() => {
              const devOn = inspectedDev.osMode === 'passive' || getDevicePowerPresentation(inspectedDev).isOn;
              const linkInfo = getPortLinkPresentation(inspectedIface, devOn);
              return (
                <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
                  Estado: <strong style={{ color: linkInfo.color }}>{linkInfo.label}</strong>
                </div>
              );
            })()}
            {inspectedIface.ip && (
              <div
                className="mm-mono"
                style={{ fontSize: '0.74rem', color: inspectedIface.linkUp ? '#94a3b8' : '#64748b', marginTop: 2 }}
              >
                IP: {inspectedIface.linkUp ? inspectedIface.ip : `${inspectedIface.ip} (inactiva · sin enlace)`}
              </div>
            )}

            {inspectedIsFiber && inspectedDev.type === 'switch' && (
              <div
                style={{
                  marginTop: 8,
                  paddingTop: 8,
                  borderTop: '1px solid #242b33',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span
                  className="mm-mono"
                  style={{ fontSize: '0.72rem', color: inspectedIface.hasSfpModule ? '#4ade80' : '#f87171' }}
                >
                  SFP+: {inspectedIface.hasSfpModule ? 'Instalado' : 'Falta módulo'}
                </span>
                <button
                  className="btn-small mm-mono"
                  style={{ width: 'auto', fontSize: '0.7rem', padding: '4px 8px' }}
                  onClick={() =>
                    onAction('TOGGLE_SFP_MODULE', {
                      deviceId: selectedPort.deviceId,
                      portId: selectedPort.portId,
                    })
                  }
                >
                  {inspectedIface.hasSfpModule ? 'Retirar SFP+' : 'Instalar SFP+'}
                </button>
              </div>
            )}
          </div>

          {inspectedDev.type === 'switch' && (
            <div
              style={{
                padding: 12,
                background: '#13171d',
                border: '1px solid #262e36',
                borderRadius: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="mm-mono" style={{ fontSize: '0.74rem', color: '#cbd5e1', fontWeight: 700 }}>
                  CAPA 2 · SWITCHPORT & STP
                </span>
                <span
                  className="mm-mono"
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    color: inspectedIface.stpState === 'BLOCKING' ? '#f59e0b' : '#4ade80',
                  }}
                >
                  {inspectedIface.stpState || 'FORWARDING'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn-small mm-mono"
                  style={{
                    flex: 1,
                    fontSize: '0.7rem',
                    borderColor: swMode === 'ACCESS' ? '#38bdf8' : undefined,
                    color: swMode === 'ACCESS' ? '#38bdf8' : undefined,
                  }}
                  onClick={() => setSwMode('ACCESS')}
                >
                  ACCESS
                </button>
                <button
                  type="button"
                  className="btn-small mm-mono"
                  style={{
                    flex: 1,
                    fontSize: '0.7rem',
                    borderColor: swMode === 'TRUNK' ? '#38bdf8' : undefined,
                    color: swMode === 'TRUNK' ? '#38bdf8' : undefined,
                  }}
                  onClick={() => setSwMode('TRUNK')}
                >
                  TRUNK
                </button>
              </div>
              {swMode === 'ACCESS' ? (
                <label className="mm-mono" style={{ fontSize: '0.7rem', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 8 }}>
                  VLAN Access:
                  <input
                    type="number"
                    min={1}
                    max={4094}
                    value={swVlan}
                    onChange={(e) => setSwVlan(e.target.value)}
                    style={{ width: 72, background: '#0b0e13', color: '#f8fafc', border: '1px solid #334155', borderRadius: 4, padding: '3px 6px' }}
                  />
                </label>
              ) : (
                <label className="mm-mono" style={{ fontSize: '0.7rem', color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  VLANs permitidas (coma):
                  <input
                    type="text"
                    value={swAllowed}
                    onChange={(e) => setSwAllowed(e.target.value)}
                    placeholder="1,10,50"
                    style={{ background: '#0b0e13', color: '#f8fafc', border: '1px solid #334155', borderRadius: 4, padding: '3px 6px' }}
                  />
                </label>
              )}
              <button
                type="button"
                className="btn-small mm-mono"
                style={{ fontSize: '0.72rem', borderColor: '#38bdf8', color: '#38bdf8' }}
                onClick={() =>
                  dispatchSimulationAction(onAction, {
                    action: 'SET_SWITCHPORT_CONFIG',
                    payload: {
                      deviceId: selectedPort.deviceId,
                      portId: selectedPort.portId,
                      switchportMode: swMode,
                      accessVlan: Number.parseInt(swVlan, 10) || 1,
                      allowedVlans: swAllowed,
                    },
                  })
                }
              >
                Aplicar L2
              </button>
            </div>
          )}

          <div
            style={{
              padding: 12,
              background: '#13171d',
              border: '1px solid #262e36',
              borderRadius: 8,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#cbd5e1', fontWeight: 700 }}>
              CONEXIÓN DE CABLE
            </div>

            {inspectedIface.connectedDeviceId ? (
              <>
                <div
                  className="mm-mono"
                  style={{ fontSize: '0.78rem', color: inspectedIface.linkUp ? '#4ade80' : '#fb923c' }}
                >
                  Conectado a:{' '}
                  <strong>
                    {inspectedIface.connectedDeviceId}:{inspectedIface.connectedPortId}
                  </strong>
                </div>
                <button
                  className="btn-warn mm-mono"
                  style={{ fontSize: '0.75rem' }}
                  onClick={() =>
                    onAction('DISCONNECT_CABLE', {
                      deviceId: selectedPort.deviceId,
                      portId: selectedPort.portId,
                    })
                  }
                >
                  <Unplug size={13} /> Desconectar cable
                </button>
              </>
            ) : (
              <>
                <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                  Estado: <strong>Libre</strong>. Selecciona un puerto destino compatible:
                </div>
                {compatibleTargets.length === 0 ? (
                  <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    No hay puertos {inspectedIsFiber ? 'FIBER_LC' : 'RJ45'} libres compatibles.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 240, overflowY: 'auto' }}>
                    {compatibleTargets.map((t) => (
                      <button
                        key={t.label}
                        className="mm-btn mm-btn-primary mm-mono"
                        style={{ justifyContent: 'space-between', padding: '6px 10px', fontSize: '0.73rem' }}
                        onClick={() =>
                          onAction('CONNECT_CABLE', {
                            devA: selectedPort.deviceId,
                            portA: selectedPort.portId,
                            devB: t.deviceId,
                            portB: t.portId,
                          })
                        }
                      >
                        <span>{t.label}</span>
                        <Cable size={13} />
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {inspectedDev.type === 'patch_panel' && (
            <div
              style={{
                padding: 12,
                background: '#13171d',
                border: '1px solid #262e36',
                borderRadius: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#cbd5e1', fontWeight: 700 }}>
                TERMINACIÓN TRASERA (IDC 110)
              </div>
              {!rearInfo ? (
                <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Sin cable de roseta terminado en {idcId}.
                </div>
              ) : (
                <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#38bdf8' }}>
                  {rearInfo.rackFp.label}:{rearInfo.rackPort.portId} ← {rearInfo.incomingLabel}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
