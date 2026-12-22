import React, { useEffect, useState } from 'react';
import { Backpack, Cable, Cpu, Usb } from 'lucide-react';
import { AssetTrace, PendingUsb, PlayerInventory } from '../../types/simulation';
import { GEAR_CATALOG, GearId } from './gearCatalog';

export const DEFAULT_BACKPACK_GRID_SLOTS = 20;
const GRID_COLS = 4;

interface BackpackSlotItem {
  id: string;
  label: string;
  meta: string;
  kind: 'usb' | 'cable' | 'hardware';
  equipped: boolean;
  onClick: () => void;
}

interface BackpackDrawerProps {
  open: boolean;
  totalSlots?: number;
  quickSlotItemId: GearId;
  quickEquipActive: boolean;
  inventory?: PlayerInventory;
  assetTraces: Record<string, AssetTrace>;
  pendingUsb?: PendingUsb | null;
  onSelectQuickSlot: (id: GearId) => void;
  onToggleQuickEquip: () => void;
  onSelectUsb?: (usb: PendingUsb | null) => void;
}

/**
 * Slide-out field backpack using the u / o / x matrix layout (4x5 grid by default).
 * Supports arrow-key cursor navigation and Enter/Space to equip or unequip items into hands.
 */
export const BackpackDrawer: React.FC<BackpackDrawerProps> = React.memo(({
  open,
  totalSlots = DEFAULT_BACKPACK_GRID_SLOTS,
  quickSlotItemId,
  quickEquipActive,
  inventory,
  assetTraces,
  pendingUsb,
  onSelectQuickSlot,
  onToggleQuickEquip,
  onSelectUsb,
}) => {
  const [cursorIdx, setCursorIdx] = useState(0);

  const playerAssets = Object.values(assetTraces).filter((a) => a.status === 'EN_INVENTARIO');
  const usbDrives = playerAssets.filter((a) => a.sku?.includes('USB-BOOT'));
  const otherHardware = playerAssets.filter((a) => !a.sku?.includes('USB-BOOT'));
  const spareCables = inventory?.sparePatchCables ?? 0;
  const spareFiberJumpers = inventory?.spareFiberJumpers ?? 0;
  const sparePowerCables = inventory?.sparePowerCables ?? 0;

  const items: BackpackSlotItem[] = [];

  for (const usb of usbDrives) {
    const iso = usb.sku.includes('SERVER') ? 'vertice-os-server-iso' : 'vertice-os-desktop-iso';
    const isEquipped = pendingUsb?.serial === usb.serial;
    items.push({
      id: usb.serial,
      label: usb.sku.includes('SERVER') ? 'USB Srv' : 'USB ISO',
      meta: `${usb.name} (${usb.serial})`,
      kind: 'usb',
      equipped: isEquipped,
      onClick: () => onSelectUsb?.(isEquipped ? null : { serial: usb.serial, name: usb.name, iso }),
    });
  }

  if (spareCables > 0) {
    items.push({
      id: 'spare-cat6',
      label: `Cat6 ×${spareCables}`,
      meta: 'Cables de parcheo RJ45 en mochila',
      kind: 'cable',
      equipped: false,
      onClick: () => {},
    });
  }

  if (spareFiberJumpers > 0) {
    items.push({
      id: 'spare-fiber',
      label: `Fibra ×${spareFiberJumpers}`,
      meta: 'Jumpers de fibra óptica LC OM3 en mochila',
      kind: 'cable',
      equipped: false,
      onClick: () => {},
    });
  }

  if (sparePowerCables > 0) {
    items.push({
      id: 'spare-c13',
      label: `C13 ×${sparePowerCables}`,
      meta: 'Cables de poder AC (IEC C13) en mochila',
      kind: 'cable',
      equipped: false,
      onClick: () => {},
    });
  }

  for (const hw of otherHardware) {
    items.push({
      id: hw.serial,
      label: hw.name.slice(0, 10),
      meta: `${hw.name} (${hw.serial})`,
      kind: 'hardware',
      equipped: false,
      onClick: () => {},
    });
  }

  const slotCount = Math.max(totalSlots, items.length);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        setCursorIdx((i) => (i + 1) % slotCount);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        setCursorIdx((i) => (i - 1 + slotCount) % slotCount);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setCursorIdx((i) => (i + GRID_COLS < slotCount ? i + GRID_COLS : i % GRID_COLS));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setCursorIdx((i) => {
          if (i - GRID_COLS >= 0) return i - GRID_COLS;
          const col = i % GRID_COLS;
          const lastRowStart = Math.floor((slotCount - 1) / GRID_COLS) * GRID_COLS;
          return lastRowStart + col < slotCount ? lastRowStart + col : lastRowStart + col - GRID_COLS;
        });
      } else if (e.key === 'Enter' || e.key === ' ') {
        const chosen = items[cursorIdx];
        if (chosen) {
          e.preventDefault();
          e.stopPropagation();
          chosen.onClick();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, slotCount, cursorIdx, items]);

  return (
    <aside className={`vhud-drawer pack${open ? ' open' : ''}`} aria-label="Mochila y accesorios">
      <header className="vhud-drawer-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: '#fde68a' }}>
          <Backpack size={15} /> MOCHILA DE CAMPO
        </span>
      </header>

      <div className="vhud-pack-matrix">
        <div className="vhud-pack-u-top">MOCHILA · ACCESORIOS [1-5] · INVENTARIO</div>
        <div className="vhud-pack-u-left">CORREA</div>

        <div className="vhud-pack-o-col">
          {GEAR_CATALOG.map((gear, idx) => {
            const isSelected = quickSlotItemId === gear.id;
            const isActive = isSelected && quickEquipActive;
            return (
              <button
                key={gear.id}
                type="button"
                className={`vhud-o-slot${isActive ? ' on' : ''}${isSelected ? ' selected' : ''}`}
                title={`[${idx + 1}] ${gear.name}: ${gear.description}`}
                onClick={() => {
                  if (isSelected) onToggleQuickEquip();
                  else onSelectQuickSlot(gear.id);
                }}
              >
                <span className="num">{idx + 1}</span>
                {gear.renderIcon(16)}
              </button>
            );
          })}
        </div>

        <div className="vhud-pack-x-grid">
          {Array.from({ length: slotCount }, (_, i) => {
            const item = items[i];
            const isCursor = open && i === cursorIdx;
            if (!item) {
              return (
                <div key={`empty-${i}`} className={`vhud-x-slot empty${isCursor ? ' cursor' : ''}`}>
                  ·
                </div>
              );
            }
            const icon =
              item.kind === 'usb' ? (
                <Usb size={15} color="#38bdf8" />
              ) : item.kind === 'cable' ? (
                <Cable size={15} color="#4ade80" />
              ) : (
                <Cpu size={15} color="#c084fc" />
              );
            return (
              <button
                key={item.id}
                type="button"
                className={`vhud-x-slot${item.equipped ? ' equipped' : ''}${isCursor ? ' cursor' : ''}`}
                title={item.meta}
                onClick={() => {
                  setCursorIdx(i);
                  item.onClick();
                }}
              >
                {icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="vhud-homebar" style={{ font: '500 9.5px/1 monospace', color: 'var(--vh-muted)' }}>
        <span>Flechas: mover · Enter: en mano · [1-5]</span>
        <span>
          {items.length}/{slotCount}
        </span>
      </div>
    </aside>
  );
});
