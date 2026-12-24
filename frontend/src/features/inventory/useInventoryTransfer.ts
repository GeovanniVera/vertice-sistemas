import { useState } from 'react';

export type InventoryZone = 'TRAY' | 'BAG' | 'CART' | 'HANDS';

export type InventorySelection =
  | { source: 'TRAY' | 'BAG' | 'CART' | 'HANDS' | 'WAREHOUSE'; kind: 'part'; serial: string; slot: string; name: string; qty?: number; moveAll?: boolean }
  | { source: 'CART' | 'WORKBENCH' | 'HANDS'; kind: 'device'; deviceId: string; name: string }
  | { source: 'MOUNTED_SLOT'; kind: 'mounted'; slot: string; serial: string; name: string };

/**
 * Shared two-click inventory selection and transfer state for Workbench / Station UIs.
 */
export function useInventoryTransfer(
  onAction: (action: string, payload: Record<string, unknown>) => void,
  activeCartId?: string
) {
  const [selection, setSelection] = useState<InventorySelection | null>(null);

  const selectedId =
    selection?.kind === 'part'
      ? selection.serial
      : selection?.kind === 'device'
        ? selection.deviceId
        : null;

  const togglePart = (
    source: 'TRAY' | 'BAG' | 'CART' | 'HANDS' | 'WAREHOUSE',
    serial: string,
    slot: string,
    name: string,
    qty = 1
  ) => {
    setSelection((prev) => {
      if (prev?.kind === 'part' && prev.serial === serial && prev.source === source) {
        if (qty > 1 && !prev.moveAll) {
          return { ...prev, qty, moveAll: true };
        }
        return null;
      }
      return { source, kind: 'part', serial, slot, name, qty, moveAll: false };
    });
  };

  const toggleDevice = (source: 'CART' | 'WORKBENCH' | 'HANDS', deviceId: string, name: string) => {
    setSelection((prev) =>
      prev?.kind === 'device' && prev.deviceId === deviceId && prev.source === source
        ? null
        : { source, kind: 'device', deviceId, name }
    );
  };

  const toggleMounted = (slot: string, serial: string, name: string) => {
    setSelection((prev) =>
      prev?.kind === 'mounted' && prev.slot === slot
        ? null
        : { source: 'MOUNTED_SLOT', kind: 'mounted', slot, serial, name }
    );
  };

  const moveSelectionTo = (dest: InventoryZone) => {
    if (!selection) return;
    if (selection.kind === 'device') {
      const from = selection.source;
      const to = dest === 'TRAY' ? 'WORKBENCH' : dest;
      if (from !== to) {
        onAction('TRANSFER_ASSET', {
          from,
          to,
          deviceId: selection.deviceId,
          ...(from === 'CART' && activeCartId ? { cartId: activeCartId } : {}),
          ...(to === 'CART' && activeCartId ? { toCartId: activeCartId } : {}),
        });
      }
      setSelection(null);
      return;
    }
    if (dest === 'HANDS') {
      if (selection.kind === 'part' && selection.source !== 'HANDS') {
        const from = selection.source === 'TRAY' ? 'WORKBENCH' : selection.source;
        onAction('TRANSFER_ASSET', {
          from,
          to: 'HANDS',
          serial: selection.serial,
          ...(from === 'CART' && activeCartId ? { cartId: activeCartId } : {}),
        });
        setSelection(null);
      }
      return;
    }

    if (selection.kind === 'mounted') {
      onAction('REMOVE_WORKBENCH_PART', {
        slot: selection.slot,
        to: dest,
        ...(dest === 'CART' && activeCartId ? { cartId: activeCartId } : {}),
      });
      setSelection(null);
      return;
    }

    const from = selection.source === 'TRAY' ? 'WORKBENCH' : selection.source;
    const to = dest === 'TRAY' ? 'WORKBENCH' : dest;
    if (from === to) {
      setSelection(null);
      return;
    }
    if (from === 'BAG' && to === 'WORKBENCH') {
      onAction('STAGE_PART_BENCH', { serial: selection.serial });
    } else if (from === 'WORKBENCH' && to === 'BAG') {
      onAction('UNSTAGE_PART_BENCH', { serial: selection.serial, to: 'BAG' });
    } else {
      onAction('TRANSFER_ASSET', {
        from,
        to,
        serial: selection.serial,
        ...(from === 'CART' && activeCartId ? { cartId: activeCartId } : {}),
        ...(to === 'CART' && activeCartId ? { toCartId: activeCartId } : {}),
      });
    }
    setSelection(null);
  };

  const installSelectedPart = (targetSlot: string) => {
    if (selection?.kind !== 'part') return;
    if (selection.source === 'BAG') {
      onAction('STAGE_PART_BENCH', { serial: selection.serial });
    } else if (selection.source === 'CART') {
      onAction('TRANSFER_ASSET', {
        from: 'CART',
        to: 'WORKBENCH',
        serial: selection.serial,
        ...(activeCartId ? { cartId: activeCartId } : {}),
      });
    }
    onAction('INSTALL_WORKBENCH_PART', { serial: selection.serial, targetSlot });
    setSelection(null);
  };

  return {
    selection,
    selectedId,
    clearSelection: () => setSelection(null),
    togglePart,
    toggleDevice,
    toggleMounted,
    moveSelectionTo,
    installSelectedPart,
  };
}
