import React, { useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { AssetTrace, CartUnit, DeviceState, PlayerInventory, WorldState } from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';
import { CardboardRackPanel, CardboardSlotItem } from './CardboardRackPanel';
import { getCartSlotTargets, getBagSlotTargets, getWarehouseSlotTargets } from './inventoryGrouping';
import { isCartAccessible } from './cartHelpers';
import { renderInventorySlotIcon } from './inventoryIcons';
import { useInventoryTransfer } from './useInventoryTransfer';
import { GridNavPanel, useMultiGridKeyboardNav } from './useMultiGridKeyboardNav';
import './WarehouseTransportTheme.css';

interface CartModalProps {
  cartId: string;
  carts: Record<string, CartUnit>;
  devices: Record<string, DeviceState>;
  assetTraces: Record<string, AssetTrace>;
  inventory?: PlayerInventory | null;
  shelfCode?: string;
  ewasteBin?: WorldState['ewasteBin'];
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const CartModal: React.FC<CartModalProps> = ({
  cartId,
  carts,
  devices,
  assetTraces,
  inventory,
  shelfCode,
  ewasteBin,
  onAction,
  onClose,
}) => {
  const currentFloor = shelfCode ? 'B1' : (carts[cartId]?.floor || inventory?.floor || 'B1');

  const floorCarts = useMemo(
    () =>
      Object.values(carts || {})
        .filter((c) => (inventory ? isCartAccessible(c, inventory) : c.floor === currentFloor))
        .sort((a, b) => a.cartId.localeCompare(b.cartId)),
    [carts, inventory, currentFloor]
  );

  const [sourceCartId, setSourceCartId] = useState<string>(cartId);
  const [handsDragOver, setHandsDragOver] = useState(false);
  const [dragSource, setDragSource] = useState<{ panelId: string; slotIdx: number } | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const [hoveredInfo, setHoveredInfo] = useState<string | null>(null);

  const {
    selection,
    selectedId,
    clearSelection,
    togglePart,
    toggleDevice,
    moveSelectionTo,
  } = useInventoryTransfer(onAction, sourceCartId);

  useEscapeToClose(() => {
    if (isAnimating) return;
    if (selection) clearSelection();
    else onClose();
  });

  const activeCart = carts[sourceCartId] || carts[cartId] || floorCarts[0];
  const isPushingThis = Boolean(activeCart && inventory?.pushingCartId === activeCart.cartId);

  const carryId = inventory?.handsDeviceId || null;
  const carryTrace = carryId ? assetTraces[carryId] : null;
  const carryDev = carryId ? devices[carryId] : null;
  const carryLabel = carryDev?.name || carryTrace?.name || carryId || '';

  const bagTargets = useMemo(
    () => getBagSlotTargets(inventory, assetTraces),
    [inventory, assetTraces]
  );

  const shelfSlots = useMemo(() => {
    if (!shelfCode) return [];
    return getWarehouseSlotTargets(assetTraces, shelfCode);
  }, [assetTraces, shelfCode]);

  const animateTransfer = async (
    srcPanelId: string,
    srcSlotIdx: number,
    dstPanelId: string,
    dstSlotIdx: number,
    itemLabel: string,
    commitFn: () => void
  ) => {
    if (isAnimating) return;
    const srcEl = document.querySelector<HTMLElement>(`[data-panel-id="${srcPanelId}"][data-slot-idx="${srcSlotIdx}"]`);
    const dstEl = document.querySelector<HTMLElement>(`[data-panel-id="${dstPanelId}"][data-slot-idx="${dstSlotIdx}"]`);
    if (!srcEl || !dstEl) {
      commitFn();
      return;
    }

    setIsAnimating(true);
    const srcRect = srcEl.getBoundingClientRect();
    const dstRect = dstEl.getBoundingClientRect();

    // Fase 1: Cerrar solapas (~160ms)
    srcEl.classList.add('anim-closing');
    await wait(160);
    srcEl.classList.remove('anim-closing');
    if (srcPanelId !== 'HANDS') {
      srcEl.classList.add('in-transit-empty');
    }

    // Fase 2: Volar en arco (~280ms)
    const sizeW = Math.max(52, Math.min(86, srcRect.width));
    const sizeH = Math.max(52, Math.min(86, srcRect.height));
    const flyEl = document.createElement('div');
    flyEl.className = 'flying-crate';
    flyEl.style.width = `${sizeW}px`;
    flyEl.style.height = `${sizeH}px`;
    flyEl.style.left = `${srcRect.left + srcRect.width / 2 - sizeW / 2}px`;
    flyEl.style.top = `${srcRect.top + srcRect.height / 2 - sizeH / 2}px`;
    flyEl.innerHTML = `<div class="fly-label">${itemLabel}</div>`;
    document.body.appendChild(flyEl);

    const dx = dstRect.left + dstRect.width / 2 - (srcRect.left + srcRect.width / 2);
    const dy = dstRect.top + dstRect.height / 2 - (srcRect.top + srcRect.height / 2);
    const arcLift = Math.min(76, Math.max(24, Math.abs(dx) * 0.12));

    const flight = flyEl.animate(
      [
        { transform: 'translate(0px, 0px) scale(1)' },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - arcLift}px) scale(1.12)` },
        { transform: `translate(${dx}px, ${dy}px) scale(1)` },
      ],
      { duration: 280, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)', fill: 'forwards' }
    );
    await flight.finished;
    flyEl.remove();

    // Fase 3 & 4: Commit + aterrizaje + abrir solapas
    commitFn();
    await wait(20);
    srcEl.classList.remove('in-transit-empty');

    const landedEl = document.querySelector<HTMLElement>(`[data-panel-id="${dstPanelId}"][data-slot-idx="${dstSlotIdx}"]`);
    if (landedEl) {
      landedEl.classList.add('anim-placing');
      await wait(100);
      landedEl.classList.remove('anim-placing');
      landedEl.classList.add('anim-opening');
      await wait(190);
      landedEl.classList.remove('anim-opening');
    }

    setIsAnimating(false);
  };

  const handleTogglePush = () => {
    if (!activeCart) return;
    if (isPushingThis) {
      onAction('DROP_CART', { floor: activeCart.floor, tx: activeCart.tx, ty: activeCart.ty });
    } else {
      onAction('GRAB_CART', { cartId: activeCart.cartId, tx: activeCart.tx, ty: activeCart.ty });
    }
  };

  const resolveSelectedSlotIdx = (srcPanelId: string): number => {
    if (!selection) return 0;
    if (srcPanelId === 'HANDS') return 0;
    if (srcPanelId === 'BAG') {
      return Math.max(
        0,
        bagTargets.findIndex((t) => selection.kind === 'part' && t.serial === selection.serial)
      );
    }
    if (srcPanelId === 'WAREHOUSE') {
      return Math.max(0, shelfSlots.findIndex((a) => selection.kind === 'part' && a?.serial === selection.serial));
    }
    const c = carts[srcPanelId];
    if (!c) return 0;
    const list = getCartSlotTargets(c.deviceIds, c.serials, assetTraces, devices);
    return Math.max(
      0,
      list.findIndex((t) =>
        t.kind === 'device'
          ? selection.kind === 'device' && t.deviceId === selection.deviceId
          : selection.kind === 'part' && t.serial === selection.serial
      )
    );
  };

  const handleActivateHands = () => {
    if (isAnimating) return;
    if (selection && selection.source !== 'HANDS' && !carryId) {
      const srcId =
        selection.source === 'BAG' ? 'BAG' : selection.source === 'WAREHOUSE' ? 'WAREHOUSE' : sourceCartId;
      const srcIdx = resolveSelectedSlotIdx(srcId);
      animateTransfer(srcId, srcIdx, 'HANDS', 0, selection.name, () => moveSelectionTo('HANDS'));
      return;
    }
    if (carryId) {
      if (carryDev) toggleDevice('HANDS', carryId, carryLabel);
      else togglePart('HANDS', carryId, carryTrace?.slot || '', carryLabel);
    } else {
      clearSelection();
    }
  };

  const handleActivateBag = (slotIdx: number) => {
    if (isAnimating) return;
    if (selection && selection.source !== 'BAG') {
      if (selection.kind === 'part') {
        const srcId = selection.source === 'WAREHOUSE' ? 'WAREHOUSE' : selection.source === 'HANDS' ? 'HANDS' : sourceCartId;
        const dstIdx = Math.min(11, bagTargets.length);
        animateTransfer(srcId, resolveSelectedSlotIdx(srcId), 'BAG', dstIdx, selection.name, () => {
          onAction('TRANSFER_ASSET', {
            from: selection.source === 'TRAY' ? 'WORKBENCH' : selection.source,
            to: 'BAG',
            serial: selection.serial,
            ...(selection.moveAll ? { moveAll: true } : {}),
            ...(selection.source === 'WAREHOUSE' && shelfCode ? { shelfCode } : {}),
            ...(selection.source === 'CART' ? { cartId: sourceCartId } : {}),
          });
          clearSelection();
        });
        return;
      }
      clearSelection();
      return;
    }
    const target = bagTargets[slotIdx];
    if (!target) clearSelection();
    else togglePart('BAG', target.serial, target.slot, target.name, target.qty);
  };

  const handleActivateWarehouse = (slotIdx: number) => {
    if (isAnimating || !shelfCode) return;
    if (selection && selection.source !== 'WAREHOUSE') {
      if (selection.kind === 'part') {
        const srcId = selection.source === 'BAG' ? 'BAG' : selection.source === 'HANDS' ? 'HANDS' : sourceCartId;
        const freeIdx = Math.max(0, shelfSlots.findIndex((x) => !x));
        animateTransfer(srcId, resolveSelectedSlotIdx(srcId), 'WAREHOUSE', freeIdx, selection.name, () => {
          onAction('TRANSFER_ASSET', {
            from: selection.source === 'TRAY' ? 'WORKBENCH' : selection.source,
            to: 'WAREHOUSE',
            serial: selection.serial,
            shelfCode,
            ...(selection.moveAll ? { moveAll: true } : {}),
            ...(selection.source === 'CART' ? { cartId: sourceCartId } : {}),
          });
          clearSelection();
        });
        return;
      }
      clearSelection();
      return;
    }
    const asset = shelfSlots[slotIdx];
    if (asset) togglePart('WAREHOUSE', asset.serial, asset.slot, asset.name, asset.qty);
    else clearSelection();
  };

  const handleSelectTargetCart = (targetCartId: string, slotIdx: number) => {
    if (isAnimating) return;
    const targetCart = carts[targetCartId];
    if (!targetCart) return;

    const targetList = getCartSlotTargets(targetCart.deviceIds, targetCart.serials, assetTraces, devices);

    if (selection && !(selection.source === 'CART' && sourceCartId === targetCartId)) {
      const dstIdx = Math.min(11, targetList.length);
      if (selection.kind === 'device') {
        const srcId = selection.source === 'HANDS' ? 'HANDS' : sourceCartId;
        animateTransfer(srcId, resolveSelectedSlotIdx(srcId), targetCartId, dstIdx, selection.name, () => {
          onAction('TRANSFER_ASSET', {
            from: selection.source,
            to: 'CART',
            deviceId: selection.deviceId,
            ...(selection.source === 'CART' ? { cartId: sourceCartId } : {}),
            toCartId: targetCartId,
          });
          clearSelection();
        });
        return;
      }
      if (selection.kind === 'part') {
        const srcId =
          selection.source === 'BAG'
            ? 'BAG'
            : selection.source === 'WAREHOUSE'
              ? 'WAREHOUSE'
              : selection.source === 'HANDS'
                ? 'HANDS'
                : sourceCartId;
        animateTransfer(srcId, resolveSelectedSlotIdx(srcId), targetCartId, dstIdx, selection.name, () => {
          onAction('TRANSFER_ASSET', {
            from: selection.source === 'TRAY' ? 'WORKBENCH' : selection.source,
            to: 'CART',
            serial: selection.serial,
            ...(selection.moveAll ? { moveAll: true } : {}),
            ...(selection.source === 'WAREHOUSE' && shelfCode ? { shelfCode } : {}),
            ...(selection.source === 'CART' ? { cartId: sourceCartId } : {}),
            toCartId: targetCartId,
          });
          clearSelection();
        });
        return;
      }
    }

    const item = targetList[slotIdx];
    if (!item) {
      clearSelection();
      return;
    }
    setSourceCartId(targetCartId);
    if (item.kind === 'device') toggleDevice('CART', item.deviceId, item.name);
    else togglePart('CART', item.serial, item.slot, item.name, item.qty);
  };

  const handleDropIntoPanel = (dstPanelId: string) => {
    if (!dragSource || isAnimating) return;
    const { panelId: srcPanelId, slotIdx: srcSlotIdx } = dragSource;
    setDragSource(null);
    if (srcPanelId === dstPanelId) return;

    const getDstIdx = () => {
      if (dstPanelId === 'HANDS') return 0;
      if (dstPanelId === 'BAG') return Math.min(11, bagTargets.length);
      if (dstPanelId === 'WAREHOUSE') return Math.max(0, shelfSlots.findIndex((x) => !x));
      const dc = carts[dstPanelId];
      if (!dc) return 0;
      return Math.min(11, getCartSlotTargets(dc.deviceIds, dc.serials, assetTraces, devices).length);
    };

    if (srcPanelId === 'HANDS' && carryId) {
      if (dstPanelId === 'WAREHOUSE' && shelfCode && !carryDev) {
        animateTransfer('HANDS', 0, 'WAREHOUSE', getDstIdx(), carryLabel, () =>
          onAction('TRANSFER_ASSET', { from: 'HANDS', to: 'WAREHOUSE', serial: carryId, shelfCode })
        );
      } else if (dstPanelId === 'BAG' && !carryDev) {
        animateTransfer('HANDS', 0, 'BAG', getDstIdx(), carryLabel, () =>
          onAction('TRANSFER_ASSET', { from: 'HANDS', to: 'BAG', serial: carryId })
        );
      } else if (dstPanelId !== 'BAG' && dstPanelId !== 'WAREHOUSE') {
        animateTransfer('HANDS', 0, dstPanelId, getDstIdx(), carryLabel, () =>
          onAction('TRANSFER_ASSET', {
            from: 'HANDS',
            to: 'CART',
            ...(carryDev ? { deviceId: carryId } : { serial: carryId }),
            toCartId: dstPanelId,
          })
        );
      }
      return;
    }

    if (srcPanelId === 'BAG') {
      const t = bagTargets[srcSlotIdx];
      if (!t) return;
      const lbl = t.name;
      if (dstPanelId === 'HANDS' && !carryId) {
        animateTransfer('BAG', srcSlotIdx, 'HANDS', 0, lbl, () =>
          onAction('TRANSFER_ASSET', { from: 'BAG', to: 'HANDS', serial: t.serial })
        );
      } else if (dstPanelId === 'WAREHOUSE' && shelfCode) {
        animateTransfer('BAG', srcSlotIdx, 'WAREHOUSE', getDstIdx(), lbl, () =>
          onAction('TRANSFER_ASSET', { from: 'BAG', to: 'WAREHOUSE', serial: t.serial, shelfCode, ...(t.qty > 1 ? { moveAll: true } : {}) })
        );
      } else if (dstPanelId !== 'HANDS' && dstPanelId !== 'WAREHOUSE') {
        animateTransfer('BAG', srcSlotIdx, dstPanelId, getDstIdx(), lbl, () =>
          onAction('TRANSFER_ASSET', { from: 'BAG', to: 'CART', serial: t.serial, toCartId: dstPanelId, ...(t.qty > 1 ? { moveAll: true } : {}) })
        );
      }
      return;
    }

    if (srcPanelId === 'WAREHOUSE' && shelfCode) {
      const asset = shelfSlots[srcSlotIdx];
      if (!asset) return;
      if (dstPanelId === 'HANDS' && !carryId) {
        animateTransfer('WAREHOUSE', srcSlotIdx, 'HANDS', 0, asset.name, () =>
          onAction('TRANSFER_ASSET', { from: 'WAREHOUSE', to: 'HANDS', serial: asset.serial })
        );
      } else if (dstPanelId === 'BAG') {
        animateTransfer('WAREHOUSE', srcSlotIdx, 'BAG', getDstIdx(), asset.name, () =>
          onAction('TRANSFER_ASSET', { from: 'WAREHOUSE', to: 'BAG', serial: asset.serial, shelfCode, ...(asset.qty > 1 ? { moveAll: true } : {}) })
        );
      } else if (dstPanelId !== 'HANDS' && dstPanelId !== 'WAREHOUSE') {
        animateTransfer('WAREHOUSE', srcSlotIdx, dstPanelId, getDstIdx(), asset.name, () =>
          onAction('TRANSFER_ASSET', { from: 'WAREHOUSE', to: 'CART', serial: asset.serial, shelfCode, toCartId: dstPanelId, ...(asset.qty > 1 ? { moveAll: true } : {}) })
        );
      }
      return;
    }

    const srcCart = carts[srcPanelId];
    if (!srcCart) return;
    const targets = getCartSlotTargets(srcCart.deviceIds, srcCart.serials, assetTraces, devices);
    const item = targets[srcSlotIdx];
    if (!item) return;

    if (dstPanelId === 'HANDS' && !carryId) {
      animateTransfer(srcPanelId, srcSlotIdx, 'HANDS', 0, item.name, () =>
        onAction('TRANSFER_ASSET', {
          from: 'CART',
          to: 'HANDS',
          ...(item.kind === 'device' ? { deviceId: item.deviceId } : { serial: item.serial }),
          cartId: srcPanelId,
        })
      );
    } else if (dstPanelId === 'BAG' && item.kind === 'part') {
      animateTransfer(srcPanelId, srcSlotIdx, 'BAG', getDstIdx(), item.name, () =>
        onAction('TRANSFER_ASSET', { from: 'CART', to: 'BAG', serial: item.serial, cartId: srcPanelId, ...(item.qty > 1 ? { moveAll: true } : {}) })
      );
    } else if (dstPanelId === 'WAREHOUSE' && shelfCode && item.kind === 'part') {
      animateTransfer(srcPanelId, srcSlotIdx, 'WAREHOUSE', getDstIdx(), item.name, () =>
        onAction('TRANSFER_ASSET', { from: 'CART', to: 'WAREHOUSE', serial: item.serial, shelfCode, cartId: srcPanelId, ...(item.qty > 1 ? { moveAll: true } : {}) })
      );
    } else if (dstPanelId !== 'BAG' && dstPanelId !== 'HANDS' && dstPanelId !== 'WAREHOUSE') {
      animateTransfer(srcPanelId, srcSlotIdx, dstPanelId, getDstIdx(), item.name, () =>
        onAction('TRANSFER_ASSET', {
          from: 'CART',
          to: 'CART',
          ...(item.kind === 'device' ? { deviceId: item.deviceId } : { serial: item.serial }),
          cartId: srcPanelId,
          toCartId: dstPanelId,
          ...(item.kind === 'part' && item.qty > 1 ? { moveAll: true } : {}),
        })
      );
    }
  };

  const navPanels: GridNavPanel[] = [
    { id: 'HANDS', cols: 1, totalSlots: 1, onActivateSlot: handleActivateHands },
    { id: 'BAG', cols: 3, totalSlots: 12, onActivateSlot: handleActivateBag },
    ...(shelfCode ? [{ id: 'WAREHOUSE', cols: 3, totalSlots: 12, onActivateSlot: handleActivateWarehouse }] : []),
    ...floorCarts.map((c) => ({
      id: c.cartId,
      cols: 3,
      totalSlots: 12,
      onActivateSlot: (slotIdx: number) => handleSelectTargetCart(c.cartId, slotIdx),
    })),
  ];

  const nav = useMultiGridKeyboardNav({ enabled: !isAnimating, panels: navPanels });

  const navTabs = [
    { id: 'HANDS', label: 'Manos', color: '#e5a93c' },
    { id: 'BAG', label: 'Mochila', color: '#c46a3b' },
    ...(shelfCode ? [{ id: 'WAREHOUSE', label: shelfCode, color: '#fbbf24' }] : []),
    ...floorCarts.map((c) => ({ id: c.cartId, label: c.label, color: c.color || '#6b8e4e' })),
  ];

  const bagItems: (CardboardSlotItem | null)[] = bagTargets.map((t) => {
    const iso = t.sku?.includes('SERVER') ? 'vertice-os-server-iso' : 'vertice-os-desktop-iso';
    return {
      id: t.serial,
      label: t.name,
      meta: `${t.name} (${t.qty} en slot · ${t.serial})`,
      qty: t.qty,
      icon: renderInventorySlotIcon(
        t.kind === 'usb' ? { kind: 'usb', iso, sku: t.sku, label: t.name } : { kind: 'hardware', slot: t.slot, label: t.name },
        34
      ),
    };
  });

  const warehouseItems: (CardboardSlotItem | null)[] = shelfSlots.map((a) =>
    a
      ? {
          id: a.serial,
          label: a.name,
          meta: `${a.name} (${a.qty} en caja · ${a.serial})${a.markedForDisposal ? ' · E-Waste' : ''}`,
          qty: a.qty,
          icon: renderInventorySlotIcon(
            { kind: a.slot === 'monitor' ? 'monitor' : 'hardware', slot: a.slot, label: a.name },
            34
          ),
        }
      : null
  );

  const handsFocused = nav.activePanelIdx === 0;
  const handsSelected = selection?.source === 'HANDS';
  const warehousePanelIdx = shelfCode ? 2 : -1;
  const cartPanelOffset = shelfCode ? 3 : 2;

  const focusedItemLabel = useMemo(() => {
    const pIdx = nav.activePanelIdx;
    const sIdx = nav.activeSlotIdx;
    if (pIdx === 0) return carryId ? carryLabel : null;
    if (pIdx === 1) return bagItems[sIdx]?.meta || null;
    if (shelfCode && pIdx === warehousePanelIdx) return warehouseItems[sIdx]?.meta || null;
    const cart = floorCarts[pIdx - cartPanelOffset];
    if (!cart) return null;
    const targets = getCartSlotTargets(cart.deviceIds, cart.serials, assetTraces, devices);
    const t = targets[sIdx];
    if (!t) return null;
    return t.kind === 'device' ? `${t.name} (${t.deviceId})` : `${t.name} (${t.qty} en slot · ${t.serial})`;
  }, [nav.activePanelIdx, nav.activeSlotIdx, carryId, carryLabel, bagItems, shelfCode, warehousePanelIdx, warehouseItems, floorCarts, cartPanelOffset, assetTraces, devices]);

  return (
    <div
      className="warehouse-bg"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        width: '100vw',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 10,
        boxSizing: 'border-box',
      }}
    >
      {/* Minimalist Topbar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '9px 14px',
          background: 'linear-gradient(180deg, #2a241f 0%, var(--panel-bg) 100%)',
          border: '1px solid var(--panel-border)',
          borderRadius: 10,
          boxShadow: '0 8px 20px -12px rgba(0,0,0,0.8)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h1
            style={{
              margin: 0,
              fontSize: 13,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              color: 'var(--text-cream)',
            }}
          >
            {shelfCode ? `ALMACÉN · GABETA ${shelfCode} (B1)` : `TRANSPORTE · PISO ${currentFloor}`}
          </h1>
          {(selection || hoveredInfo || focusedItemLabel) && (
            <span className="info-pill visible">
              {selection
                ? `En mano: ${selection.name}${
                    selection.kind === 'part' && selection.moveAll ? ` (TODO · x${selection.qty})` : ''
                  }`
                : hoveredInfo || focusedItemLabel}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {selection?.source === 'WAREHOUSE' && (
            <button
              type="button"
              onClick={() => {
                onAction('MARK_FOR_DISPOSAL', { serial: selection.serial });
                clearSelection();
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 10px',
                borderRadius: 6,
                border: '1px solid var(--accent-copper)',
                color: '#f0e9df',
                background: 'rgba(196, 106, 59, 0.24)',
                fontSize: 11,
                fontFamily: 'ui-monospace, monospace',
                fontWeight: 700,
                cursor: 'pointer',
              }}
              title={`E-Waste (${ewasteBin?.serials?.length ?? 0}/${ewasteBin?.capacity ?? 12})`}
            >
              <Trash2 size={12} /> Enviar a E-Waste
            </button>
          )}
          <button
            type="button"
            onClick={selection ? clearSelection : onClose}
            aria-label="Cerrar o cancelar selección"
            style={{
              width: 30,
              height: 30,
              borderRadius: 7,
              border: '1px solid var(--panel-border)',
              background: '#171310',
              color: 'var(--text-cream)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {/* Numbered Navigation Strip (1..7) */}
      <nav className="nav-strip" aria-label="Navegación de inventarios">
        {navTabs.map((tab, idx) => (
          <button
            key={tab.id}
            type="button"
            className={`nav-tab${nav.activePanelIdx === idx ? ' active' : ''}`}
            onClick={() => nav.setCursor({ panelIdx: idx, slotIdx: 0 })}
          >
            <span className="tab-num">{idx + 1}</span>
            <span className="tab-dot" style={{ background: tab.color }} />
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      {/* Simultaneous Panels Row (no horizontal scroll) */}
      <main className={`panels-row ${shelfCode ? 'mode-warehouse' : 'mode-transport'}`}>
        {/* 1: MANOS (player carrying pose) */}
        <section className={`rack-panel${handsFocused ? ' active-panel' : ''}`}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              padding: '8px 9px',
              background: 'var(--panel-head)',
              borderBottom: '1px solid var(--panel-border)',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#e5a93c' }} />
              <h2
                style={{
                  margin: 0,
                  fontSize: 10.5,
                  fontWeight: 800,
                  fontFamily: 'ui-monospace, monospace',
                  color: 'var(--text-cream)',
                }}
              >
                MANOS
              </h2>
            </div>
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                fontFamily: 'ui-monospace, monospace',
                padding: '2px 5px',
                borderRadius: 4,
                border: `1px solid ${carryId ? '#e5a93c' : 'var(--panel-border)'}`,
                background: carryId ? 'rgba(229,169,60,0.14)' : '#27221d',
                color: carryId ? 'var(--text-cream)' : 'var(--text-muted)',
              }}
            >
              {carryId ? '1/1' : '0/1'}
            </span>
          </div>

          <div
            data-panel-id="HANDS"
            data-slot-idx={0}
            className={`hands-bay${handsFocused ? ' focused' : ''}${handsSelected ? ' selected-source' : ''}${
              handsDragOver ? ' drag-over' : ''
            }`}
            draggable={Boolean(carryId)}
            onClick={() => {
              nav.setCursor({ panelIdx: 0, slotIdx: 0 });
              handleActivateHands();
            }}
            onMouseEnter={() => setHoveredInfo(carryId ? carryLabel : null)}
            onMouseLeave={() => setHoveredInfo(null)}
            onDragStart={(e) => {
              if (!carryId || isAnimating) {
                e.preventDefault();
                return;
              }
              setDragSource({ panelId: 'HANDS', slotIdx: 0 });
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setHandsDragOver(true);
            }}
            onDragLeave={() => setHandsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setHandsDragOver(false);
              handleDropIntoPanel('HANDS');
            }}
          >
            <div className="box-flaps">
              <div className="flap flap-left" />
              <div className="flap flap-right" />
              <div className="flap-tape" />
            </div>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <img
                src="/sprites/player/inge_cargando.png"
                alt="Ingeniero"
                draggable={false}
                style={{
                  width: 96,
                  height: 144,
                  objectFit: 'contain',
                  imageRendering: 'pixelated',
                  filter: 'drop-shadow(0 6px 10px rgba(0,0,0,0.65))',
                }}
              />
              {carryId && (
                <div
                  style={{
                    position: 'absolute',
                    top: '46%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    pointerEvents: 'none',
                    filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.85))',
                  }}
                >
                  {renderInventorySlotIcon(
                    {
                      kind: carryTrace?.slot === 'monitor' ? 'monitor' : carryDev ? 'device' : 'hardware',
                      slot: carryTrace?.slot,
                      label: carryLabel,
                    },
                    42
                  )}
                </div>
              )}
            </div>
            <div className={`hands-label${carryId ? '' : ' empty-lbl'}`}>
              {carryId ? carryLabel : 'Manos vacías'}
            </div>
            {handsFocused && (
              <div className="focus-reticle">
                <i className="tl" />
                <i className="tr" />
                <i className="bl" />
                <i className="br" />
              </div>
            )}
          </div>
        </section>

        {/* 2: MOCHILA */}
        <CardboardRackPanel
          panelId="BAG"
          title="MOCHILA"
          accentColor="#c46a3b"
          capacity={12}
          cols={3}
          items={bagItems}
          isActivePanel={nav.activePanelIdx === 1}
          focusedSlotIdx={nav.activePanelIdx === 1 ? nav.activeSlotIdx : -1}
          selectedId={selectedId}
          onHoverItem={(it) => setHoveredInfo(it ? it.meta : null)}
          onSlotClick={(sIdx) => {
            nav.setCursor({ panelIdx: 1, slotIdx: sIdx });
            handleActivateBag(sIdx);
          }}
          onSlotDragStart={(sIdx) => setDragSource({ panelId: 'BAG', slotIdx: sIdx })}
          onSlotDrop={() => handleDropIntoPanel('BAG')}
        />

        {/* 3: GABETA (when opened from Warehouse) */}
        {shelfCode && (
          <CardboardRackPanel
            panelId="WAREHOUSE"
            title={`GABETA ${shelfCode}`}
            accentColor="#fbbf24"
            capacity={12}
            cols={3}
            items={warehouseItems}
            isActivePanel={nav.activePanelIdx === warehousePanelIdx}
            focusedSlotIdx={nav.activePanelIdx === warehousePanelIdx ? nav.activeSlotIdx : -1}
            selectedId={selectedId}
            onHoverItem={(it) => setHoveredInfo(it ? it.meta : null)}
            onSlotClick={(sIdx) => {
              nav.setCursor({ panelIdx: warehousePanelIdx, slotIdx: sIdx });
              handleActivateWarehouse(sIdx);
            }}
            onSlotDragStart={(sIdx) => setDragSource({ panelId: 'WAREHOUSE', slotIdx: sIdx })}
            onSlotDrop={() => handleDropIntoPanel('WAREHOUSE')}
          />
        )}

        {/* 4..7: DIABLITOS */}
        {floorCarts.map((c, idx) => {
          const targets = getCartSlotTargets(c.deviceIds, c.serials, assetTraces, devices);
          const cartItems: (CardboardSlotItem | null)[] = targets.map((t) => ({
            id: t.kind === 'device' ? t.deviceId : t.serial,
            label: t.name,
            meta: t.kind === 'device' ? `${t.name} (${t.deviceId})` : `${t.name} (${t.qty} en slot · ${t.serial})`,
            qty: t.qty,
            icon: renderInventorySlotIcon(
              t.kind === 'device'
                ? { kind: 'device', label: t.name }
                : { kind: t.slot === 'monitor' ? 'monitor' : 'hardware', slot: t.slot, label: t.name },
              34
            ),
          }));

          return (
            <CardboardRackPanel
              key={c.cartId}
              panelId={c.cartId}
              title={`DIABLITO ${c.label}`}
              accentColor={c.color || '#6b8e4e'}
              capacity={12}
              cols={3}
              items={cartItems}
              isActivePanel={nav.activePanelIdx === idx + cartPanelOffset}
              focusedSlotIdx={nav.activePanelIdx === idx + cartPanelOffset ? nav.activeSlotIdx : -1}
              selectedId={selectedId}
              onHoverItem={(it) => setHoveredInfo(it ? it.meta : null)}
              onSlotClick={(sIdx) => {
                nav.setCursor({ panelIdx: idx + cartPanelOffset, slotIdx: sIdx });
                handleSelectTargetCart(c.cartId, sIdx);
              }}
              onSlotDragStart={(sIdx) => setDragSource({ panelId: c.cartId, slotIdx: sIdx })}
              onSlotDrop={() => handleDropIntoPanel(c.cartId)}
            />
          );
        })}
      </main>
    </div>
  );
};
