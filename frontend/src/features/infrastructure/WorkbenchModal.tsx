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

const TREE_LEVELS = [
  {
    level: 1,
    title: 'NIVEL 1 · FIJOS AL GABINETE / CHASIS',
    slots: [
      { slot: 'motherboard', label: 'Placa Base ATX', parent: null },
      { slot: 'psu', label: 'Fuente PSU', parent: null },
      { slot: 'disk', label: 'Disco SATA (Trasero)', parent: null },
    ],
  },
  {
    level: 2,
    title: 'NIVEL 2/3 · SOCKETS Y PIEZAS EN PLACA MADRE',
    slots: [
      { slot: 'cpu', label: 'CPU (Socket)', parent: 'motherboard' },
      { slot: 'ram1', label: 'RAM Slot 1', parent: 'motherboard', fallback: 'ram' },
      { slot: 'ram2', label: 'RAM Slot 2', parent: 'motherboard' },
      { slot: 'ram3', label: 'RAM Slot 3', parent: 'motherboard' },
      { slot: 'ram4', label: 'RAM Slot 4', parent: 'motherboard' },
      { slot: 'ssd_nvme', label: 'M.2 NVMe', parent: 'motherboard' },
      { slot: 'nic', label: 'NIC PCIe', parent: 'motherboard' },
      { slot: 'wifi', label: 'Wi-Fi PCIe', parent: 'motherboard' },
      { slot: 'gpu', label: 'GPU PCIe', parent: 'motherboard' },
      { slot: 'cmosBattery', label: 'Pila CMOS CR2032', parent: 'motherboard' },
    ],
  },
  {
    level: 4,
    title: 'NIVEL 4 · SOBRE PROCESADOR',
    slots: [{ slot: 'coolingFan', label: 'Ventilador CPU', parent: 'cpu' }],
  },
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

            {mountedDev && (() => {
              const comps = mountedDev.components || {};
              const devTypeStr = String(mountedDev.type);
              const isRackHost = devTypeStr === 'server' || devTypeStr === 'nas';
              const totalWatts =
                (devTypeStr === 'server' ? 35 : devTypeStr === 'nas' ? 25 : 15) +
                Object.values(comps).reduce((acc, c) => acc + (c && c.health > 0 ? c.watts || 0 : 0), 0);
              const psuCap = isRackHost
                ? Math.max(comps.psuA?.capacityValue || 0, comps.psuB?.capacityValue || 0, comps.psu?.capacityValue || 0)
                : comps.psu?.capacityValue || 0;
              const psuOverload = psuCap > 0 && totalWatts > psuCap;
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                  <div
                    className="mm-mono"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.72rem',
                      padding: '6px 8px',
                      borderRadius: 6,
                      background: psuOverload ? 'rgba(239, 68, 68, 0.16)' : 'rgba(15, 23, 42, 0.7)',
                      border: `1px solid ${psuOverload ? '#ef4444' : '#334155'}`,
                      color: psuOverload ? '#fca5a5' : '#cbd5e1',
                    }}
                  >
                    <span>NIVEL 0 · CHASIS: {mountedDev.type.toUpperCase()}</span>
                    <span>
                      Consumo real: <strong style={{ color: psuOverload ? '#f87171' : '#38bdf8' }}>{totalWatts}W</strong> / PSU{' '}
                      <strong>{psuCap > 0 ? `${psuCap}W` : 'Sin fuente'}</strong>
                      {isRackHost && (comps.psuA || comps.psuB) ? ' (Redundante A/B)' : ''}
                    </span>
                  </div>

                  {TREE_LEVELS.map((lvl) => {
                    const levelSlots =
                      lvl.level === 1 && isRackHost
                        ? [
                            { slot: 'motherboard', label: 'Placa Base Servidor', parent: null },
                            { slot: 'psuA', label: 'Fuente PSU-A (Hot-Swap)', parent: null, fallback: 'psu' },
                            { slot: 'psuB', label: 'Fuente PSU-B (Hot-Swap)', parent: null },
                          ]
                        : lvl.slots;
                    return (
                      <div key={lvl.level} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div className="mm-mono" style={{ fontSize: '0.67rem', color: '#94a3b8' }}>
                          {lvl.title}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {levelSlots.map((req) => {
                            const actualKey = comps[req.slot] ? req.slot : req.fallback && comps[req.fallback] ? req.fallback : req.slot;
                            const comp = comps[actualKey];
                            const parentOk = !req.parent || Boolean(comps[req.parent] && comps[req.parent].health > 0);
                            const ok = Boolean(comp && comp.health > 0);
                            const hasChild = Object.values(comps).some(
                              (c) => c && c.slot !== actualKey && c.parentSlot === actualKey
                            );
                            return (
                              <div
                                key={req.slot}
                                className="mm-mono"
                                style={{
                                  fontSize: '0.68rem',
                                  padding: '4px 7px',
                                  borderRadius: 5,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  background: !parentOk
                                    ? 'rgba(30, 41, 59, 0.45)'
                                    : ok
                                      ? 'rgba(34, 197, 94, 0.14)'
                                      : 'rgba(239, 68, 68, 0.12)',
                                  border: `1px solid ${
                                    !parentOk ? '#334155' : ok ? 'rgba(34, 197, 94, 0.4)' : 'rgba(239, 68, 68, 0.35)'
                                  }`,
                                  color: !parentOk ? '#64748b' : ok ? '#4ade80' : '#fca5a5',
                                }}
                              >
                                <span>
                                  {req.label}:{' '}
                                  {!parentOk
                                    ? `Bloqueado (${req.parent})`
                                    : ok
                                      ? `${comp!.watts ? `${comp!.watts}W` : 'OK'}`
                                      : 'Vacío'}
                                </span>
                                {ok && !hasChild && !mountedDev.powered && (
                                  <button
                                    className="btn-secondary mm-mono"
                                    style={{ fontSize: '0.62rem', padding: '1px 5px' }}
                                    onClick={() => onAction('REMOVE_WORKBENCH_PART', { slot: actualKey })}
                                  >
                                    Retirar
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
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
