import React from 'react';
import { Cpu, Wrench, X } from 'lucide-react';
import { AssetTrace, DeviceState, PlayerInventory, WorkbenchState } from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';

interface WorkbenchModalProps {
  workbench: WorkbenchState;
  devices: Record<string, DeviceState>;
  assetTraces: Record<string, AssetTrace>;
  inventory?: PlayerInventory | null;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

const REQUIRED_PC_SLOTS = [
  { slot: 'motherboard', label: 'Placa Base' },
  { slot: 'cpu', label: 'CPU' },
  { slot: 'coolingFan', label: 'Ventilador' },
  { slot: 'ram', label: 'RAM' },
  { slot: 'disk', label: 'SSD' },
  { slot: 'psu', label: 'Fuente PSU' },
  { slot: 'nic', label: 'NIC Red' },
  { slot: 'gpu', label: 'Tarjeta Video' },
];

export const WorkbenchModal: React.FC<WorkbenchModalProps> = ({
  workbench,
  devices,
  assetTraces,
  inventory,
  onAction,
  onClose,
}) => {
  useEscapeToClose(onClose);
  const mountedDev = workbench.assemblySlotDeviceId ? devices[workbench.assemblySlotDeviceId] : null;
  const carryId = inventory?.handsDeviceId || null;
  const carryDev = carryId ? devices[carryId] : null;

  return (
    <div className="modal-backdrop" style={{ zIndex: 1000 }} onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 600, width: '92vw', background: '#0d0f10', border: '1px solid #2a3137' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ borderBottom: '1px solid #20262b' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: 'rgba(250, 204, 21, 0.14)',
                border: '1px solid rgba(250, 204, 21, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#facc15',
              }}
            >
              <Wrench size={18} />
            </div>
            <div>
              <h3 className="mm-mono" style={{ margin: 0, fontSize: '0.96rem', color: '#f1f5f9' }}>
                MESA DE ENSAMBLAJE Y TALLER (B1)
              </h3>
              <p className="mm-mono" style={{ margin: '2px 0 0', fontSize: '0.72rem', color: '#94a3b8' }}>
                Manos: <strong style={{ color: '#e2e8f0' }}>{carryId || 'Vacías'}</strong> · En mesa:{' '}
                <strong style={{ color: '#38bdf8' }}>{mountedDev?.deviceId || 'Libre'}</strong>
              </p>
            </div>
          </div>
          <button className="btn-secondary" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '64vh', overflowY: 'auto' }}>
          {/* Assembly Slot */}
          <div
            style={{
              padding: '10px 12px',
              background: '#13171a',
              border: '1px solid #242b30',
              borderRadius: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div className="mm-mono" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Cpu size={16} color="#38bdf8" />
                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f1f5f9' }}>
                    {mountedDev ? `${mountedDev.deviceId} (${mountedDev.name})` : 'Slot de Ensamblaje Libre'}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                    {mountedDev
                      ? 'Instala los componentes de la bandeja o levántalo en Manos.'
                      : 'Trae un gabinete o equipo en Manos para colocarlo aquí.'}
                  </div>
                </div>
              </div>
              {mountedDev ? (
                <button
                  className="btn-secondary"
                  style={{ fontSize: '0.74rem', padding: '6px 10px' }}
                  disabled={Boolean(carryId)}
                  onClick={() => onAction('PICKUP_FROM_WORKBENCH', { deviceId: mountedDev.deviceId })}
                >
                  Levantar a Manos
                </button>
              ) : (
                carryDev && (
                  <button
                    className="btn-primary"
                    style={{ fontSize: '0.74rem', padding: '6px 10px' }}
                    onClick={() => onAction('PLACE_ON_WORKBENCH', { deviceId: carryDev.deviceId })}
                  >
                    Colocar {carryDev.deviceId}
                  </button>
                )
              )}
            </div>

            {mountedDev && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                {REQUIRED_PC_SLOTS.map((req) => {
                  const comp = mountedDev.components?.[req.slot];
                  const ok = Boolean(comp && comp.health > 0);
                  return (
                    <span
                      key={req.slot}
                      className="mm-mono"
                      style={{
                        fontSize: '0.69rem',
                        padding: '3px 7px',
                        borderRadius: 4,
                        background: ok ? 'rgba(34, 197, 94, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                        border: `1px solid ${ok ? 'rgba(34, 197, 94, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                        color: ok ? '#4ade80' : '#fca5a5',
                      }}
                    >
                      {req.label}: {ok ? 'OK' : 'Falta'}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Parts Tray */}
          <div>
            <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8', marginBottom: 6 }}>
              BANDEJA DE LA MESA ({workbench.partsTraySerials.length})
            </div>
            {workbench.partsTraySerials.length === 0 ? (
              <div className="mm-mono" style={{ fontSize: '0.75rem', color: '#64748b' }}>
                Sin piezas en la bandeja. Pasa componentes desde tu mochila abajo.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {workbench.partsTraySerials.map((serial) => {
                  const trace = assetTraces[serial];
                  return (
                    <div
                      key={serial}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '7px 10px',
                        background: '#111417',
                        border: '1px solid #242b30',
                        borderRadius: 6,
                      }}
                    >
                      <div className="mm-mono">
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#f1f5f9' }}>
                          {trace?.name || serial}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                          {serial} · slot: {trace?.slot || '?'}
                        </div>
                      </div>
                      <button
                        className="btn-primary"
                        style={{ fontSize: '0.72rem', padding: '5px 10px' }}
                        disabled={!mountedDev}
                        onClick={() => onAction('INSTALL_WORKBENCH_PART', { serial })}
                      >
                        Instalar en {mountedDev?.deviceId || 'Equipo'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Player Backpack Parts */}
          <div>
            <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8', marginBottom: 6 }}>
              EN TU MOCHILA ({inventory?.bagSerials?.length ?? 0})
            </div>
            {(inventory?.bagSerials?.length ?? 0) === 0 ? (
              <div className="mm-mono" style={{ fontSize: '0.75rem', color: '#64748b' }}>
                Tu mochila no tiene piezas sueltas.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {inventory!.bagSerials.map((serial) => {
                  const trace = assetTraces[serial];
                  return (
                    <div
                      key={serial}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '7px 10px',
                        background: '#111417',
                        border: '1px solid #242b30',
                        borderRadius: 6,
                      }}
                    >
                      <div className="mm-mono">
                        <div style={{ fontSize: '0.78rem', color: '#e2e8f0' }}>{trace?.name || serial}</div>
                        <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>{serial}</div>
                      </div>
                      <button
                        className="btn-secondary"
                        style={{ fontSize: '0.72rem', padding: '5px 10px' }}
                        onClick={() => onAction('STAGE_PART_BENCH', { serial })}
                      >
                        Poner en Bandeja
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
