import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { AssetTrace, DeviceState, PlayerInventory } from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';
import { animateCardboardTransfer } from './animateCardboardTransfer';
import { CardboardRackPanel, CardboardSlotItem } from './CardboardRackPanel';
import { getBagSlotTargets } from './inventoryGrouping';
import { renderInventorySlotIcon } from './inventoryIcons';
import { useInventoryTransfer } from './useInventoryTransfer';
import { GridNavPanel, useMultiGridKeyboardNav } from './useMultiGridKeyboardNav';
import './WarehouseTransportTheme.css';

interface PlayerInventoryModalProps {
  open: boolean;
  inventory?: PlayerInventory | null;
  devices: Record<string, DeviceState>;
  assetTraces: Record<string, AssetTrace>;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

/**
 * Right-side slide-out personal inventory drawer opened with [I].
 * Displays MOCHILA (left, 3x4) and MANOS with player sprite (right).
 */
export const PlayerInventoryModal: React.FC<PlayerInventoryModalProps> = ({
  open,
  inventory,
  devices,
  assetTraces,
  onAction,
  onClose,
}) => {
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
  } = useInventoryTransfer(onAction);

  useEscapeToClose(() => {
    if (selection) clearSelection();
    else onClose();
  }, open);

  const carryId = inventory?.handsDeviceId || null;
  const carryDev = carryId ? devices[carryId] : null;
  const carryTrace = carryId ? assetTraces[carryId] : null;
  const carryLabel = carryDev?.name || carryTrace?.name || carryId || '';

  const bagTargets = useMemo(
    () => getBagSlotTargets(inventory, assetTraces),
    [inventory, assetTraces]
  );

  const bagItems: (CardboardSlotItem | null)[] = useMemo(
    () =>
      bagTargets.map((t) => {
        const iso = t.sku?.includes('SERVER') ? 'vertice-os-server-iso' : 'vertice-os-desktop-iso';
        return {
          id: t.serial,
          label: t.name,
          meta: `${t.name} (${t.qty} en slot · ${t.serial})`,
          qty: t.qty,
          icon: renderInventorySlotIcon(
            {
              kind: t.slot === 'monitor' ? 'monitor' : 'hardware',
              slot: t.slot,
              label: t.name,
              iso: t.slot === 'usb' ? iso : undefined,
            },
            32
          ),
        };
      }),
    [bagTargets]
  );

  const runTransfer = (
    srcPanelId: string,
    srcSlotIdx: number,
    dstPanelId: string,
    dstSlotIdx: number,
    label: string,
    commitFn: () => void
  ) => {
    if (isAnimating) return;
    void animateCardboardTransfer(
      srcPanelId,
      srcSlotIdx,
      dstPanelId,
      dstSlotIdx,
      label,
      setIsAnimating,
      commitFn
    );
  };

  const resolveSelectedBagIdx = () =>
    selection?.kind === 'part'
      ? Math.max(0, bagTargets.findIndex((t) => t.serial === selection.serial))
      : 0;

  const handleActivateHands = () => {
    if (isAnimating) return;
    if (selection && selection.source !== 'HANDS' && !carryId) {
      runTransfer('BAG', resolveSelectedBagIdx(), 'HANDS', 0, selection.name, () =>
        moveSelectionTo('HANDS')
      );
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
        const dstIdx = Math.min(11, bagTargets.length);
        runTransfer('HANDS', 0, 'BAG', dstIdx, selection.name, () => {
          onAction('TRANSFER_ASSET', {
            from: 'HANDS',
            to: 'BAG',
            serial: selection.serial,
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

  const handleDropIntoPanel = (dstPanelId: string) => {
    if (!dragSource || isAnimating) return;
    const { panelId: srcPanelId, slotIdx: srcSlotIdx } = dragSource;
    setDragSource(null);
    if (srcPanelId === dstPanelId) return;

    if (srcPanelId === 'HANDS' && carryId && dstPanelId === 'BAG' && !carryDev) {
      const dstIdx = Math.min(11, bagTargets.length);
      runTransfer('HANDS', 0, 'BAG', dstIdx, carryLabel, () =>
        onAction('TRANSFER_ASSET', { from: 'HANDS', to: 'BAG', serial: carryId })
      );
      return;
    }

    if (srcPanelId === 'BAG' && dstPanelId === 'HANDS' && !carryId) {
      const t = bagTargets[srcSlotIdx];
      if (!t) return;
      runTransfer('BAG', srcSlotIdx, 'HANDS', 0, t.name, () =>
        onAction('TRANSFER_ASSET', { from: 'BAG', to: 'HANDS', serial: t.serial })
      );
    }
  };

  // Left-to-right order: [0: HANDS, 1: BAG]
  const navPanels: GridNavPanel[] = [
    { id: 'HANDS', cols: 1, totalSlots: 1, onActivateSlot: handleActivateHands },
    { id: 'BAG', cols: 3, totalSlots: 12, onActivateSlot: handleActivateBag },
  ];

  const nav = useMultiGridKeyboardNav({
    enabled: open && !isAnimating,
    panels: navPanels,
    disableNumberKeys: true,
  });

  if (!open) return null;

  const handsFocused = nav.activePanelIdx === 0;
  const handsSelected = Boolean(selection && selection.source === 'HANDS');
  const focusedItemLabel =
    nav.activePanelIdx === 0 ? (carryId ? carryLabel : null) : bagItems[nav.activeSlotIdx]?.meta || null;

  return (
    <aside
      className="warehouse-bg"
      aria-label="Inventario personal"
      style={{
        position: 'absolute',
        top: 12,
        right: 12,
        bottom: 12,
        width: 580,
        maxWidth: 'calc(100vw - 24px)',
        zIndex: 35,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 10,
        borderRadius: 14,
        border: '1.5px solid var(--accent-amber)',
        boxShadow: '-12px 0 42px rgba(0, 0, 0, 0.72)',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '8px 11px',
          background: 'linear-gradient(180deg, #2a241f 0%, var(--panel-bg) 100%)',
          border: '1px solid var(--panel-border)',
          borderRadius: 9,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
          <h2
            style={{
              margin: 0,
              fontSize: 11.5,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              fontFamily: 'ui-monospace, monospace',
              color: 'var(--text-cream)',
            }}
          >
            INVENTARIO
          </h2>
          {selection && (
            <span
              style={{
                padding: '2px 7px',
                borderRadius: 5,
                fontSize: 10,
                fontWeight: 700,
                fontFamily: 'ui-monospace, monospace',
                color: 'var(--accent-amber-bright)',
                background: 'rgba(229, 169, 60, 0.14)',
                border: '1px solid rgba(229, 169, 60, 0.45)',
              }}
            >
              {selection.name}
              {selection.kind === 'part' && selection.qty && selection.qty > 1
                ? selection.moveAll
                  ? ` (x${selection.qty})`
                  : ` (1/${selection.qty})`
                : ''}
            </span>
          )}
          {(hoveredInfo || focusedItemLabel) && (
            <span
              style={{
                padding: '2px 7px',
                borderRadius: 5,
                fontSize: 10,
                fontWeight: 700,
                fontFamily: 'ui-monospace, monospace',
                color: 'var(--text-cream)',
                background: 'rgba(240, 233, 223, 0.08)',
                border: '1px solid var(--panel-border)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: 240,
              }}
            >
              {hoveredInfo || focusedItemLabel}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            if (selection) clearSelection();
            else onClose();
          }}
          aria-label="Cerrar inventario"
          style={{
            width: 26,
            height: 26,
            borderRadius: 6,
            border: '1px solid var(--panel-border)',
            background: '#171310',
            color: 'var(--text-cream)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <X size={14} />
        </button>
      </header>

      {/* Left-to-right: 1: MANOS (Left), 2: MOCHILA (Right) */}
      <main className="panels-row mode-personal-drawer">
        {/* 1: MANOS (Left) */}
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

        {/* 2: MOCHILA (Right) */}
        <CardboardRackPanel
          panelId="BAG"
          title="MOCHILA DE CAMPO"
          accentColor="#c46a3b"
          capacity={12}
          cols={3}
          items={bagItems}
          isActivePanel={nav.activePanelIdx === 1}
          focusedSlotIdx={nav.activePanelIdx === 1 ? nav.activeSlotIdx : -1}
          selectedId={selection?.source === 'BAG' ? selectedId : null}
          onSlotClick={(idx) => {
            nav.setCursor({ panelIdx: 1, slotIdx: idx });
            handleActivateBag(idx);
          }}
          onSlotDragStart={(idx) => {
            if (isAnimating) return;
            setDragSource({ panelId: 'BAG', slotIdx: idx });
          }}
          onSlotDrop={() => handleDropIntoPanel('BAG')}
          onHoverItem={(item) => setHoveredInfo(item ? item.meta : null)}
        />
      </main>
    </aside>
  );
};
