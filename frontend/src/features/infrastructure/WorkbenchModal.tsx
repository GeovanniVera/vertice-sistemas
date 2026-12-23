import React, { useState } from 'react';
import { Wrench, X } from 'lucide-react';
import { AssetTrace, DeviceState, PlayerInventory, WorkbenchState } from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';
import { WorkbenchAssemblyCanvas } from './WorkbenchAssemblyCanvas';

interface WorkbenchModalProps {
  workbench: WorkbenchState;
  devices: Record<string, DeviceState>;
  assetTraces: Record<string, AssetTrace>;
  inventory?: PlayerInventory | null;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

export const WorkbenchModal: React.FC<WorkbenchModalProps> = ({
  workbench,
  devices,
  assetTraces,
  inventory,
  onAction,
  onClose,
}) => {
  useEscapeToClose(onClose);
  const [hoveredTraySlot, setHoveredTraySlot] = useState<string | null>(null);

  const mountedDev = workbench.assemblySlotDeviceId ? devices[workbench.assemblySlotDeviceId] : null;
  const carryId = inventory?.handsDeviceId || null;
  const carryDev = carryId ? devices[carryId] : null;

  const comps = mountedDev?.components || {};
  const devTypeStr = mountedDev ? String(mountedDev.type) : 'pc';
  const isRackHost = devTypeStr === 'server' || devTypeStr === 'nas';
  const totalWatts = mountedDev
    ? (devTypeStr === 'server' ? 35 : devTypeStr === 'nas' ? 25 : 15) +
      Object.values(comps).reduce((acc, c) => acc + (c && c.health > 0 ? c.watts || 0 : 0), 0)
    : 0;
  const psuCap = mountedDev
    ? isRackHost
      ? Math.max(comps.psuA?.capacityValue || 0, comps.psuB?.capacityValue || 0, comps.psu?.capacityValue || 0)
      : comps.psu?.capacityValue || 0
    : 0;
  const psuOverload = mountedDev && psuCap > 0 && totalWatts > psuCap;
  const barPct = psuCap > 0 ? Math.min(100, Math.round((totalWatts / psuCap) * 100)) : totalWatts > 0 ? 100 : 0;

  return (
    <div className="modal-backdrop" style={{ zIndex: 1000 }} onClick={onClose}>
      <div
        className="modal-panel"
        style={{
          maxWidth: 1180,
          width: '96vw',
          height: '90vh',
          background: '#0b0e12',
          border: `1px solid ${psuOverload ? '#ef4444' : '#2a3137'}`,
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="modal-header" style={{ borderBottom: '1px solid #1e262e', flexWrap: 'wrap', gap: 12 }}>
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
                En mesa: <strong style={{ color: '#38bdf8' }}>{mountedDev?.deviceId || 'Vacía'}</strong> · Manos:{' '}
                <strong style={{ color: '#e2e8f0' }}>{carryId || 'Vacías'}</strong>
              </p>
            </div>
          </div>

          {/* Live Watts / PSU Capacity Meter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginLeft: 'auto' }}>
            {mountedDev && (
              <div style={{ minWidth: 220 }}>
                <div className="mm-mono" style={{ fontSize: '0.7rem', display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                  <span style={{ color: '#94a3b8' }}>CONSUMO / PSU</span>
                  <span style={{ color: psuOverload ? '#f87171' : '#38bdf8', fontWeight: 700 }}>
                    {totalWatts}W / {psuCap > 0 ? `${psuCap}W` : 'Sin PSU'}
                    {psuOverload ? ' (SOBRECARGA)' : ''}
                  </span>
                </div>
                <div style={{ height: 6, borderRadius: 4, background: '#1e293b', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${barPct}%`,
                      height: '100%',
                      background: psuOverload ? '#ef4444' : barPct > 80 ? '#f59e0b' : '#38bdf8',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
              </div>
            )}

            {mountedDev && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="btn-secondary mm-mono"
                  style={{ fontSize: '0.72rem', padding: '6px 10px' }}
                  disabled={Boolean(carryId) || mountedDev.powered}
                  onClick={() => onAction('PICKUP_FROM_WORKBENCH', { deviceId: mountedDev.deviceId })}
                >
                  A Manos
                </button>
                <button
                  className="btn-secondary mm-mono"
                  style={{ fontSize: '0.72rem', padding: '6px 10px', borderColor: '#facc1566', color: '#fde047' }}
                  disabled={mountedDev.powered}
                  onClick={() => onAction('TRANSFER_ASSET', { from: 'WORKBENCH', to: 'CART', deviceId: mountedDev.deviceId })}
                >
                  Al Carrito
                </button>
              </div>
            )}

            <button className="btn-secondary" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Main Workspace + Right Drawer */}
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 330px', gap: 12, padding: 12 }}>
          {/* Center/Left Interactive ESD Mat & SVG Assembly */}
          <WorkbenchAssemblyCanvas
            device={mountedDev}
            workbench={workbench}
            assetTraces={assetTraces}
            hoveredTraySlot={hoveredTraySlot}
            carryDevice={carryDev}
            onAction={onAction}
          />

          {/* Right Drawer: Table Parts Tray + Backpack */}
          <aside
            style={{
              background: '#101419',
              border: '1px solid #222a33',
              borderRadius: 10,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              overflowY: 'auto',
            }}
          >
            {/* Section 1: Table Parts Tray */}
            <div>
              <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#facc15', fontWeight: 700, marginBottom: 6 }}>
                BANDEJA EN LA MESA ({workbench.partsTraySerials.length})
              </div>
              {workbench.partsTraySerials.length === 0 ? (
                <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#64748b', padding: '6px 0' }}>
                  Sin piezas en la bandeja. Pasa componentes desde tu mochila.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {workbench.partsTraySerials.map((serial) => {
                    const trace = assetTraces[serial];
                    const slot = trace?.slot || '';
                    const needsMobo =
                      slot !== 'motherboard' && slot !== 'psu' && slot !== 'psuB' && slot !== 'disk' && !comps.motherboard;
                    const needsCpu = slot === 'coolingFan' && !comps.cpu;
                    const blockedReason = !mountedDev
                      ? 'Sin equipo'
                      : needsMobo
                        ? 'Req. Placa'
                        : needsCpu
                          ? 'Req. CPU'
                          : null;
                    return (
                      <div
                        key={serial}
                        onMouseEnter={() => setHoveredTraySlot(slot || null)}
                        onMouseLeave={() => setHoveredTraySlot(null)}
                        style={{
                          padding: '7px 9px',
                          background: '#151b22',
                          border: '1px solid #27313d',
                          borderRadius: 6,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div className="mm-mono" style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {trace?.name || serial}
                          </div>
                          <div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>
                            {serial} · {slot || '?'}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button
                            className="btn-primary mm-mono"
                            style={{ fontSize: '0.66rem', padding: '4px 7px' }}
                            disabled={Boolean(blockedReason)}
                            onClick={() => onAction('INSTALL_WORKBENCH_PART', { serial })}
                          >
                            {blockedReason || 'Instalar'}
                          </button>
                          <button
                            className="btn-secondary mm-mono"
                            style={{ fontSize: '0.64rem', padding: '4px 6px' }}
                            title="Devolver a Mochila"
                            onClick={() => onAction('UNSTAGE_PART_BENCH', { serial, to: 'BAG' })}
                          >
                            Mochila
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section 2: Backpack */}
            <div style={{ borderTop: '1px solid #1e262e', paddingTop: 10 }}>
              <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#38bdf8', fontWeight: 700, marginBottom: 6 }}>
                EN TU MOCHILA ({inventory?.bagSerials?.length ?? 0})
              </div>
              {(inventory?.bagSerials?.length ?? 0) === 0 ? (
                <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#64748b' }}>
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
                          padding: '7px 9px',
                          background: '#13181f',
                          border: '1px solid #222b35',
                          borderRadius: 6,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div className="mm-mono" style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.73rem', color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {trace?.name || serial}
                          </div>
                          <div style={{ fontSize: '0.65rem', color: '#94a3b8' }}>
                            {serial} · {trace?.slot || '?'}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button
                            className="btn-secondary mm-mono"
                            style={{ fontSize: '0.66rem', padding: '4px 7px' }}
                            onClick={() => onAction('STAGE_PART_BENCH', { serial })}
                          >
                            Bandeja
                          </button>
                          <button
                            className="btn-secondary mm-mono"
                            style={{ fontSize: '0.64rem', padding: '4px 6px' }}
                            onClick={() => onAction('TRANSFER_ASSET', { from: 'BAG', to: 'CART', serial })}
                          >
                            Carrito
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section 3: Secondary Cart (Carrito) */}
            <div style={{ borderTop: '1px solid #1e262e', paddingTop: 10 }}>
              <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#4ade80', fontWeight: 700, marginBottom: 6 }}>
                CARRITO ({(inventory?.cartSerials?.length ?? 0) + (inventory?.cartDeviceIds?.length ?? 0)})
              </div>
              {(inventory?.cartSerials?.length ?? 0) === 0 && (inventory?.cartDeviceIds?.length ?? 0) === 0 ? (
                <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Carrito vacío. Úsalo para mover varios equipos armados o piezas.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(inventory?.cartDeviceIds || []).map((devId) => (
                    <div
                      key={devId}
                      style={{
                        padding: '7px 9px',
                        background: '#13181f',
                        border: '1px solid #22c55e55',
                        borderRadius: 6,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <div className="mm-mono" style={{ fontSize: '0.73rem', color: '#86efac', fontWeight: 700 }}>
                        {devId} (Equipo)
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          className="btn-primary mm-mono"
                          disabled={Boolean(mountedDev)}
                          style={{ fontSize: '0.64rem', padding: '3px 6px' }}
                          onClick={() => onAction('TRANSFER_ASSET', { from: 'CART', to: 'WORKBENCH', deviceId: devId })}
                        >
                          A Mesa
                        </button>
                        <button
                          className="btn-secondary mm-mono"
                          disabled={Boolean(carryId)}
                          style={{ fontSize: '0.64rem', padding: '3px 6px' }}
                          onClick={() => onAction('TRANSFER_ASSET', { from: 'CART', to: 'HANDS', deviceId: devId })}
                        >
                          Manos
                        </button>
                      </div>
                    </div>
                  ))}
                  {(inventory?.cartSerials || []).map((serial) => {
                    const trace = assetTraces[serial];
                    return (
                      <div
                        key={serial}
                        style={{
                          padding: '7px 9px',
                          background: '#13181f',
                          border: '1px solid #222b35',
                          borderRadius: 6,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <div className="mm-mono" style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.72rem', color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {trace?.name || serial}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button
                            className="btn-secondary mm-mono"
                            style={{ fontSize: '0.64rem', padding: '3px 6px' }}
                            onClick={() => onAction('TRANSFER_ASSET', { from: 'CART', to: 'WORKBENCH', serial })}
                          >
                            Bandeja
                          </button>
                          <button
                            className="btn-secondary mm-mono"
                            style={{ fontSize: '0.64rem', padding: '3px 6px' }}
                            onClick={() => onAction('TRANSFER_ASSET', { from: 'CART', to: 'BAG', serial })}
                          >
                            Mochila
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
