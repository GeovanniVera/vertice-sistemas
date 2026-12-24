import React from 'react';
import { ShoppingCart } from 'lucide-react';
import { AssetTrace, CartUnit, DeviceState, PlayerInventory } from '../../types/simulation';
import { getAccessibleCarts, isCartAccessible } from '../inventory/cartHelpers';
import { InventoryContainer, InventorySlotItem } from '../inventory/InventoryContainer';
import { renderInventorySlotIcon } from '../inventory/inventoryIcons';
import { DEFAULT_BACKPACK_GRID_SLOTS } from './BackpackDrawer';

interface CartDrawerProps {
  open: boolean;
  totalSlots?: number;
  columns?: number;
  variant?: 'grid' | 'bulky';
  inventory?: PlayerInventory;
  carts?: Record<string, CartUnit>;
  activeCartId?: string;
  hideCartTabs?: boolean;
  activeCursorIdx?: number | null;
  onSelectCart?: (cartId: string) => void;
  assetTraces: Record<string, AssetTrace>;
  devices?: Record<string, DeviceState>;
  disableKeyboardNav?: boolean;
  selectedId?: string | null;
  style?: React.CSSProperties;
  onSelectDevice?: (deviceId: string) => void;
  onSelectSerial?: (serial: string, trace: AssetTrace) => void;
  onEmptySlotClick?: () => void;
}

function renderCartIcon(variant: 'grid' | 'bulky', kind: 'device' | 'monitor' | 'hardware', slot: string | undefined, label: string) {
  const size = variant === 'bulky' ? 40 : 22;
  return renderInventorySlotIcon({ kind, slot: kind === 'monitor' ? 'monitor' : slot, label }, size);
}

/**
 * Secondary Cart wrapper built on top of InventoryContainer.
 */
export const CartDrawer: React.FC<CartDrawerProps> = React.memo(({
  open,
  totalSlots = DEFAULT_BACKPACK_GRID_SLOTS,
  columns,
  variant = 'grid',
  inventory,
  carts,
  activeCartId,
  hideCartTabs = false,
  activeCursorIdx,
  onSelectCart,
  assetTraces,
  devices = {},
  disableKeyboardNav = false,
  selectedId = null,
  style,
  onSelectDevice,
  onSelectSerial,
  onEmptySlotClick,
}) => {
  const allCarts = carts ? Object.values(carts).sort((a, b) => a.cartId.localeCompare(b.cartId)) : [];
  const accessibleCarts = getAccessibleCarts(carts, inventory);
  const usingPhysicalCarts = allCarts.length > 0;
  const activeCart = usingPhysicalCarts
    ? accessibleCarts.find((c) => c.cartId === activeCartId) || accessibleCarts[0] || null
    : null;

  const cartDeviceIds = usingPhysicalCarts ? (activeCart?.deviceIds || []) : [];
  const cartSerials = usingPhysicalCarts ? (activeCart?.serials || []) : [];

  const slots: InventorySlotItem[] = [];

  for (const devId of cartDeviceIds) {
    const dev = devices[devId];
    const label = devId.slice(0, 10);
    slots.push({
      id: devId,
      label,
      meta: dev ? `${dev.name || devId} (${dev.type.toUpperCase()})` : devId,
      icon: renderCartIcon(variant, 'device', undefined, label),
      onClick: () => onSelectDevice?.(devId),
    });
  }

  const groupedSerials = new Map<string, { serial: string; trace?: AssetTrace }[]>();
  for (const serial of cartSerials) {
    const trace = assetTraces[serial];
    const key = trace?.sku || trace?.slot || serial;
    const arr = groupedSerials.get(key) || [];
    arr.push({ serial, trace });
    groupedSerials.set(key, arr);
  }

  for (const [, list] of groupedSerials) {
    const first = list[0].trace;
    const sl = first?.slot || '';
    const limit =
      sl === 'patchCable' || sl === 'fiberJumper' || sl === 'powerCable' || sl === 'sataCable' || sl === 'cmosBattery' || sl === 'usb'
        ? 24
        : sl === 'cpu' || sl === 'coolingFan' || sl.startsWith('ram') || sl === 'disk' || sl === 'disk2' || sl === 'ssd_nvme' || sl === 'gpu' || sl === 'nic' || sl === 'wifi' || sl === 'peripherals'
          ? 8
          : 1;
    for (let i = 0; i < list.length; i += limit) {
      const chunk = list.slice(i, i + limit);
      const { serial, trace } = chunk[0];
      const baseName = trace?.name || serial;
      const label = chunk.length > 1 ? `${baseName.slice(0, 7)} ×${chunk.length}` : baseName.slice(0, 10);
      const kind = trace?.slot === 'monitor' ? 'monitor' : 'hardware';
      slots.push({
        id: serial,
        label,
        meta: trace ? `${trace.name} (${chunk.length} en slot · ${serial})` : serial,
        icon: renderCartIcon(variant, kind, trace?.slot, label),
        onClick: () => {
          if (trace) onSelectSerial?.(serial, trace);
        },
      });
    }
  }

  const bannerText = usingPhysicalCarts
    ? activeCart
      ? `DIABLITO ${activeCart.label} (${activeCart.floor}) · ${cartDeviceIds.length + cartSerials.length} ÍTEM(S)`
      : `SIN DIABLITO EN ZONA · ${allCarts.map((c) => `${c.label}:${c.floor}`).join(' · ')}`
    : 'CARRITO · EQUIPOS Y PIEZAS';

  if (!open) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%', height: '100%', minHeight: 0, ...style }}>
      {open && usingPhysicalCarts && !hideCartTabs && (
        <div
          style={{
            display: 'flex',
            gap: 4,
            flexWrap: 'wrap',
            alignItems: 'center',
            padding: '4px 6px',
            background: '#0f172a',
            border: '1px solid #334155',
            borderRadius: 6,
          }}
        >
          {allCarts.map((c) => {
            const ok = isCartAccessible(c, inventory);
            const isActive = activeCart?.cartId === c.cartId;
            return (
              <button
                key={c.cartId}
                type="button"
                disabled={!ok}
                onClick={() => onSelectCart?.(c.cartId)}
                title={
                  ok
                    ? `Diablito ${c.label} en ${c.floor} (${c.serials.length + c.deviceIds.length} ítems)`
                    : `Diablito ${c.label} estacionado en ${c.floor} (${c.tx},${c.ty}) — Acércalo con [R] o déjalo en Zona de Descarga`
                }
                style={{
                  fontSize: '0.68rem',
                  fontFamily: 'monospace',
                  fontWeight: 700,
                  padding: '2px 7px',
                  borderRadius: 4,
                  border: `1px solid ${isActive ? c.color : ok ? '#475569' : '#1e293b'}`,
                  background: isActive ? 'rgba(56,189,248,0.16)' : ok ? '#1e293b' : '#090d16',
                  color: ok ? c.color : '#475569',
                  cursor: ok ? 'pointer' : 'not-allowed',
                }}
              >
                {c.label} · {c.floor}
              </button>
            );
          })}
        </div>
      )}
      <InventoryContainer
        open={open}
        title={activeCart ? `DIABLITO ${activeCart.label}` : 'CARRITO DE SERVICIO'}
        headerIcon={<ShoppingCart size={15} />}
        bannerText={bannerText}
        footerHint={activeCart ? 'Flechas: mover · Enter: seleccionar' : 'Acerca un Diablito [R] o déjalo en Zona de Descarga'}
        variant={variant}
        theme="gray"
        columns={columns}
        totalSlots={totalSlots}
        items={slots}
        selectedId={selectedId}
        activeCursorIdx={activeCursorIdx}
        accentColor={activeCart?.color}
        canDropHere={Boolean(onEmptySlotClick && (!usingPhysicalCarts || activeCart))}
        disableKeyboardNav={disableKeyboardNav}
        drawerClassName="cart"
        style={
          usingPhysicalCarts
            ? {
                flex: 1,
                minHeight: 0,
                ...(style?.position ? { position: style.position } : {}),
                ...(style?.width ? { width: style.width } : {}),
              }
            : style
        }
        ariaLabel="Carrito de servicio"
        onEmptySlotClick={onEmptySlotClick}
      />
    </div>
  );
});
