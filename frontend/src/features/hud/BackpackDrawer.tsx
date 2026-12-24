import React from 'react';
import { Backpack } from 'lucide-react';
import { AssetTrace, PendingUsb, PlayerInventory } from '../../types/simulation';
import { InventoryContainer, InventorySlotItem } from '../inventory/InventoryContainer';
import { renderInventorySlotIcon } from '../inventory/inventoryIcons';
import { GEAR_CATALOG, GearId } from './gearCatalog';

export const DEFAULT_BACKPACK_GRID_SLOTS = 12;

export interface BackpackSlotItem {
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
  columns?: number;
  activeCursorIdx?: number | null;
  quickSlotItemId: GearId;
  quickEquipActive: boolean;
  inventory?: PlayerInventory;
  assetTraces: Record<string, AssetTrace>;
  pendingUsb?: PendingUsb | null;
  extraItems?: BackpackSlotItem[];
  disableKeyboardNav?: boolean;
  hideAccessories?: boolean;
  selectedId?: string | null;
  style?: React.CSSProperties;
  onSelectQuickSlot: (id: GearId) => void;
  onToggleQuickEquip: () => void;
  onSelectUsb?: (usb: PendingUsb | null) => void;
  onSelectHardware?: (serial: string, trace: AssetTrace) => void;
  onEmptySlotClick?: () => void;
}

/**
 * Field backpack wrapper built on top of InventoryContainer.
 */
export const BackpackDrawer: React.FC<BackpackDrawerProps> = React.memo(({
  open,
  totalSlots = DEFAULT_BACKPACK_GRID_SLOTS,
  columns,
  activeCursorIdx,
  quickSlotItemId,
  quickEquipActive,
  inventory,
  assetTraces,
  pendingUsb,
  extraItems = [],
  disableKeyboardNav = false,
  hideAccessories = false,
  selectedId = null,
  style,
  onSelectQuickSlot,
  onToggleQuickEquip,
  onSelectUsb,
  onSelectHardware,
  onEmptySlotClick,
}) => {
  const seenSerials = new Set<string>();
  const playerAssets: AssetTrace[] = [];
  for (const serial of inventory?.bagSerials || []) {
    const t = assetTraces[serial];
    if (t && !seenSerials.has(t.serial)) {
      seenSerials.add(t.serial);
      playerAssets.push(t);
    }
  }

  const usbDrives = playerAssets.filter((a) => a.sku?.includes('USB-BOOT'));
  const otherHardware = playerAssets.filter((a) => !a.sku?.includes('USB-BOOT'));

  const slots: InventorySlotItem[] = [];

  for (const usb of usbDrives) {
    const iso = usb.sku.includes('SERVER') ? 'vertice-os-server-iso' : 'vertice-os-desktop-iso';
    const isEquipped = pendingUsb?.serial === usb.serial;
    slots.push({
      id: usb.serial,
      label: usb.sku.includes('SERVER') ? 'USB Srv' : 'USB ISO',
      meta: `${usb.name} (${usb.serial})`,
      icon: renderInventorySlotIcon({ kind: 'usb', iso, sku: usb.sku, label: usb.name }),
      equipped: isEquipped,
      onClick: () => onSelectUsb?.(isEquipped ? null : { serial: usb.serial, name: usb.name, iso }),
    });
  }

  const groupedHw = new Map<string, AssetTrace[]>();
  for (const hw of otherHardware) {
    const key = hw.sku || hw.slot || hw.serial;
    const arr = groupedHw.get(key) || [];
    arr.push(hw);
    groupedHw.set(key, arr);
  }
  for (const [, list] of groupedHw) {
    const first = list[0];
    const limit =
      first.slot === 'patchCable' ||
      first.slot === 'fiberJumper' ||
      first.slot === 'powerCable' ||
      first.slot === 'sataCable' ||
      first.slot === 'cmosBattery' ||
      first.slot === 'usb'
        ? 12
        : 4;
    for (let i = 0; i < list.length; i += limit) {
      const chunk = list.slice(i, i + limit);
      const rep = chunk[0];
      slots.push({
        id: rep.serial,
        label: chunk.length > 1 ? `${rep.name.slice(0, 7)} ×${chunk.length}` : rep.name.slice(0, 10),
        meta: `${rep.name} (${chunk.length} en slot · ${rep.serial})`,
        icon: renderInventorySlotIcon({ slot: rep.slot, sku: rep.sku, label: rep.name }),
        onClick: () => onSelectHardware?.(rep.serial, rep),
      });
    }
  }

  for (const extra of extraItems) {
    slots.push({
      id: extra.id,
      label: extra.label,
      meta: extra.meta,
      equipped: extra.equipped,
      icon: renderInventorySlotIcon({
        kind: extra.kind,
        iso: extra.id.startsWith('USB-KB-') ? 'usb-keyboard' : extra.id.startsWith('USB-MS-') ? 'usb-mouse' : undefined,
        label: extra.label,
      }),
      onClick: extra.onClick,
    });
  }

  const leftRail = !hideAccessories ? (
    <>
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
    </>
  ) : undefined;

  return (
    <InventoryContainer
      open={open}
      title="MOCHILA DE CAMPO"
      headerIcon={<Backpack size={15} />}
      bannerText={hideAccessories ? 'MOCHILA · INVENTARIO' : 'MOCHILA · ACCESORIOS [1-5] · INVENTARIO'}
      footerHint={hideAccessories ? 'Clic: seleccionar / mover' : 'Flechas: mover · Enter: en mano · [1-5]'}
      variant="grid"
      theme="amber"
      columns={columns}
      totalSlots={totalSlots}
      items={slots}
      selectedId={selectedId}
      activeCursorIdx={activeCursorIdx}
      canDropHere={Boolean(onEmptySlotClick)}
      disableKeyboardNav={disableKeyboardNav}
      drawerClassName="pack"
      style={style}
      ariaLabel="Mochila y accesorios"
      leftRail={leftRail}
      onEmptySlotClick={onEmptySlotClick}
    />
  );
});
