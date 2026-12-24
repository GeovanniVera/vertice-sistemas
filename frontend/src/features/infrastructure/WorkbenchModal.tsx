import React, { useState } from 'react';
import { Wrench, X } from 'lucide-react';
import { AssetTrace, CartUnit, DeviceState, PlayerInventory, WorkbenchState } from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';
import { BackpackDrawer } from '../hud/BackpackDrawer';
import { CartDrawer } from '../hud/CartDrawer';
import { GearId } from '../hud/gearCatalog';
import { getAccessibleCarts } from '../inventory/cartHelpers';
import { InventoryContainer, InventorySlotItem } from '../inventory/InventoryContainer';
import { renderInventorySlotIcon } from '../inventory/inventoryIcons';
import { useInventoryTransfer } from '../inventory/useInventoryTransfer';
import { WorkbenchAssemblyCanvas } from './WorkbenchAssemblyCanvas';

interface WorkbenchModalProps {
  workbench: WorkbenchState;
  devices: Record<string, DeviceState>;
  assetTraces: Record<string, AssetTrace>;
  inventory?: PlayerInventory | null;
  carts?: Record<string, CartUnit>;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

export const WorkbenchModal: React.FC<WorkbenchModalProps> = ({
  workbench,
  devices,
  assetTraces,
  inventory,
  carts,
  onAction,
  onClose,
}) => {
  const [hoveredTraySlot, setHoveredTraySlot] = useState<string | null>(null);
  const [quickGearId, setQuickGearId] = useState<GearId>('electrician-kit');
  const [selectedCartId, setSelectedCartId] = useState<string | undefined>(undefined);
  const accessibleCarts = getAccessibleCarts(carts, inventory);
  const activeCartId =
    accessibleCarts.find((c) => c.cartId === selectedCartId)?.cartId || accessibleCarts[0]?.cartId;
  const {
    selection,
    selectedId,
    clearSelection,
    togglePart,
    toggleDevice,
    toggleMounted,
    moveSelectionTo,
    installSelectedPart,
  } = useInventoryTransfer(onAction, activeCartId);

  useEscapeToClose(() => {
    if (selection) {
      clearSelection();
    } else {
      onClose();
    }
  });

  const mountedDev = workbench.assemblySlotDeviceId ? devices[workbench.assemblySlotDeviceId] : null;
  const carryId = inventory?.handsDeviceId || null;
  const carryDev = carryId ? devices[carryId] : null;
  const comps = mountedDev?.components || {};
  const devTypeStr = mountedDev ? String(mountedDev.type) : 'pc';
  const isRackHost = devTypeStr === 'server' || devTypeStr === 'nas';
  const defaultSlotWatts = (slot?: string) => {
    switch (slot) {
      case 'cpu': return 65;
      case 'gpu': return 120;
      case 'motherboard': return 35;
      case 'ram':
      case 'ram1':
      case 'ram2':
      case 'ram3':
      case 'ram4': return 5;
      case 'disk':
      case 'disk2':
      case 'ssd_nvme': return 8;
      case 'nic':
      case 'wifi': return 6;
      case 'coolingFan':
      case 'fan': return 4;
      default: return 0;
    }
  };
  const bayWatts = (mountedDev?.storageBays || []).filter((b) => b.slotState === 'OCCUPIED').length * 10;
  const totalWatts = mountedDev
    ? (devTypeStr === 'server' ? 35 : devTypeStr === 'nas' ? 25 : 15) +
      Object.values(comps).reduce((acc, c) => acc + (c && c.health > 0 ? ((c.watts ?? 0) > 0 ? (c.watts ?? 0) : defaultSlotWatts(c.slot)) : 0), 0) +
      bayWatts
    : 0;
  const psuCap = mountedDev
    ? isRackHost
      ? Math.max(comps.psuA?.capacityValue || 0, comps.psuB?.capacityValue || 0, comps.psu?.capacityValue || 0)
      : comps.psu?.capacityValue || 0
    : 0;
  const psuOverload = mountedDev && psuCap > 0 && totalWatts > psuCap;
  const barPct = psuCap > 0 ? Math.min(100, Math.round((totalWatts / psuCap) * 100)) : totalWatts > 0 ? 100 : 0;

  const trayItems: InventorySlotItem[] = workbench.partsTraySerials.map((serial) => {
    const trace = assetTraces[serial];
    const slot = trace?.slot || '';
    const isSelected = selection?.kind === 'part' && selection.serial === serial;
    return {
      id: serial,
      label: (trace?.name || serial).slice(0, 9),
      meta: `${trace?.name || serial} (${slot || '?'}) — Clic para seleccionar`,
      icon: renderInventorySlotIcon({ slot, label: trace?.name || serial }, 18),
      equipped: isSelected,
      onHover: (hovered) => setHoveredTraySlot(hovered ? slot || null : null),
      onClick: () => togglePart('TRAY', serial, slot, trace?.name || serial),
    };
  });

  const panelStyle: React.CSSProperties = {
    position: 'static',
    transform: 'none',
    width: '100%',
    height: '100%',
    pointerEvents: 'auto',
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 1000, padding: 0 }} onClick={onClose}>
      <div
        className="modal-panel"
        style={{
          maxWidth: '100vw',
          width: '100vw',
          height: '100vh',
          maxHeight: '100vh',
          borderRadius: 0,
          background: '#0b0e12',
          border: psuOverload ? '1px solid #ef4444' : 'none',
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
              <p className="mm-mono" style={{ margin: '2px 0 0', fontSize: '0.72rem', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>En mesa: <strong style={{ color: '#38bdf8' }}>{mountedDev?.deviceId || 'Vacía'}</strong></span>
                <span>·</span>
                <button
                  type="button"
                  className="btn-secondary mm-mono"
                  style={{
                    fontSize: '0.7rem',
                    padding: '2px 8px',
                    borderColor: selection?.source === 'HANDS' ? '#facc15' : undefined,
                    color: selection?.source === 'HANDS' ? '#fef08a' : '#e2e8f0',
                  }}
                  onClick={() => {
                    if (selection?.kind === 'device' && selection.source !== 'HANDS') {
                      moveSelectionTo('HANDS');
                    } else if (carryId) {
                      toggleDevice('HANDS', carryId, carryDev?.name || carryId);
                    }
                  }}
                >
                  Manos: [{carryId || 'vacías'}]
                </button>
              </p>
            </div>
          </div>

          {/* Live Watts / PSU Capacity Meter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginLeft: 'auto' }}>
            {selection && (
              <div
                className="mm-mono"
                style={{
                  fontSize: '0.72rem',
                  color: '#fef08a',
                  background: 'rgba(250, 204, 21, 0.14)',
                  border: '1px solid #facc15',
                  borderRadius: 6,
                  padding: '4px 10px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>
                  Seleccionado: <strong>{selection.name}</strong> · Clic en destino
                </span>
                <button
                  type="button"
                  className="btn-secondary mm-mono"
                  style={{ fontSize: '0.66rem', padding: '2px 6px' }}
                  onClick={clearSelection}
                >
                  Cancelar
                </button>
              </div>
            )}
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
                      background: psuOverload ? '#ef4444' : barPct > 85 ? '#f59e0b' : '#38bdf8',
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
                  disabled={Boolean(carryId)}
                  title={carryId ? 'Manos ocupadas' : 'Levantar equipo a Manos'}
                  onClick={() => onAction('PICKUP_FROM_WORKBENCH', { deviceId: mountedDev.deviceId })}
                >
                  A Manos
                </button>
                <button
                  className="btn-secondary mm-mono"
                  style={{ fontSize: '0.72rem', padding: '6px 10px', borderColor: '#facc1566', color: '#fde047' }}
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

        {/* Main Workspace: Left (Big Assembly + Metallic Tray Strip) | Right (Mochila + Carrito) */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 320px',
            gap: 10,
            padding: 10,
          }}
        >
          {/* Left Column: Assembly Board (big) + Metallic Tray Strip underneath */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, minHeight: 0 }}>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <WorkbenchAssemblyCanvas
                device={mountedDev}
                workbench={workbench}
                assetTraces={assetTraces}
                hoveredTraySlot={hoveredTraySlot}
                carryDevice={carryDev}
                selectedPart={
                  selection?.kind === 'part' && selection.source !== 'WAREHOUSE'
                    ? { source: selection.source, serial: selection.serial, slot: selection.slot, name: selection.name }
                    : null
                }
                selectedMountedSlot={selection?.kind === 'mounted' ? selection.slot : null}
                selectedChassis={selection?.kind === 'device' && selection.source === 'WORKBENCH'}
                hasSelectedDevice={Boolean(selection?.kind === 'device' && selection.source !== 'WORKBENCH')}
                onSelectChassis={() => {
                  if (!mountedDev) return;
                  toggleDevice('WORKBENCH', mountedDev.deviceId, mountedDev.name || mountedDev.deviceId);
                }}
                onMountSelectedChassis={() => {
                  if (selection?.kind === 'device' && selection.source !== 'WORKBENCH') {
                    moveSelectionTo('TRAY');
                  }
                }}
                onSelectMountedPart={(slot, serial, name) => toggleMounted(slot, serial, name)}
                onInstallSelectedPart={(targetSlot) => installSelectedPart(targetSlot)}
                onAction={onAction}
              />
            </div>

            <InventoryContainer
              title="BANDEJA (sobre la mesa)"
              variant="strip"
              theme="blue"
              totalSlots={8}
              items={trayItems}
              selectedId={selectedId}
              canDropHere={Boolean(selection && selection.source !== 'TRAY')}
              onEmptySlotClick={() => moveSelectionTo('TRAY')}
            />
          </div>

          {/* Right Column: Mochila (top, compact grid) + Carrito (bottom, 4 large sprite slots) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
            <div style={{ flex: 1.15, minHeight: 0, display: 'flex' }}>
              <BackpackDrawer
                open
                disableKeyboardNav
                hideAccessories
                selectedId={selectedId}
                quickSlotItemId={quickGearId}
                quickEquipActive={false}
                inventory={inventory ?? undefined}
                assetTraces={assetTraces}
                style={panelStyle}
                onSelectQuickSlot={(id) => setQuickGearId(id)}
                onToggleQuickEquip={() => {}}
                onSelectHardware={(serial, trace) => togglePart('BAG', serial, trace.slot || '', trace.name || serial)}
                onEmptySlotClick={
                  selection && selection.source !== 'BAG' && selection.kind !== 'device'
                    ? () => moveSelectionTo('BAG')
                    : undefined
                }
              />
            </div>

            <div style={{ flex: 0.85, minHeight: 0, display: 'flex' }}>
              <CartDrawer
                open
                disableKeyboardNav
                variant="bulky"
                totalSlots={12}
                selectedId={selectedId}
                inventory={inventory ?? undefined}
                carts={carts}
                activeCartId={activeCartId}
                onSelectCart={setSelectedCartId}
                assetTraces={assetTraces}
                devices={devices}
                style={panelStyle}
                onSelectDevice={(devId) => toggleDevice('CART', devId, devices[devId]?.name || devId)}
                onSelectSerial={(serial, trace) => togglePart('CART', serial, trace.slot || '', trace.name || serial)}
                onEmptySlotClick={
                  selection && selection.source !== 'CART'
                    ? () => moveSelectionTo('CART')
                    : undefined
                }
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
