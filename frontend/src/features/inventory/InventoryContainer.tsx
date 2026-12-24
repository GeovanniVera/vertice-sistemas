import React, { useEffect, useState } from 'react';
import './InventoryContainer.css';

const GRID_COLS = 4;

export interface InventorySlotItem {
  id: string;
  label: string;
  meta: string;
  icon: React.ReactNode;
  equipped?: boolean;
  onClick: () => void;
  onHover?: (hovered: boolean) => void;
}

export type InventoryTheme = 'amber' | 'gray' | 'blue';
export type InventoryVariant = 'grid' | 'bulky' | 'strip';

interface InventoryContainerProps {
  open?: boolean;
  title: string;
  headerIcon?: React.ReactNode;
  bannerText?: string;
  footerHint?: string;
  variant?: InventoryVariant;
  theme?: InventoryTheme;
  columns?: number;
  totalSlots?: number;
  items: InventorySlotItem[];
  selectedId?: string | null;
  activeCursorIdx?: number | null;
  accentColor?: string;
  headerExtra?: React.ReactNode;
  canDropHere?: boolean;
  disableKeyboardNav?: boolean;
  drawerClassName?: string;
  style?: React.CSSProperties;
  ariaLabel?: string;
  leftRail?: React.ReactNode;
  onEmptySlotClick?: () => void;
}

export const InventoryContainer: React.FC<InventoryContainerProps> = React.memo(({
  open = true,
  title,
  headerIcon,
  bannerText,
  footerHint = 'Clic: seleccionar / mover',
  variant = 'grid',
  theme = 'amber',
  columns,
  totalSlots = 20,
  items,
  selectedId = null,
  activeCursorIdx = undefined,
  accentColor,
  headerExtra,
  canDropHere = false,
  disableKeyboardNav = false,
  drawerClassName = '',
  style,
  ariaLabel,
  leftRail,
  onEmptySlotClick,
}) => {
  const [cursorIdx, setCursorIdx] = useState(0);
  const slotCount = Math.max(totalSlots, items.length + (canDropHere && variant === 'strip' ? 1 : 0));

  useEffect(() => {
    if (!open || disableKeyboardNav || variant === 'strip') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const cols = columns || (variant === 'bulky' ? 2 : GRID_COLS);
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
        setCursorIdx((i) => (i + cols < slotCount ? i + cols : i % cols));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setCursorIdx((i) => {
          if (i - cols >= 0) return i - cols;
          const col = i % cols;
          const lastRowStart = Math.floor((slotCount - 1) / cols) * cols;
          return lastRowStart + col < slotCount ? lastRowStart + col : lastRowStart + col - cols;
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
  }, [open, disableKeyboardNav, variant, slotCount, cursorIdx, items]);

  if (variant === 'strip') {
    return (
      <div className="inv-strip" style={style} aria-label={ariaLabel || title}>
        <span className="inv-strip-title">{title}</span>
        <div className="inv-strip-slots">
          {Array.from({ length: slotCount }, (_, i) => {
            const item = items[i];
            if (!item) {
              if (canDropHere && onEmptySlotClick) {
                return (
                  <button
                    key={`strip-empty-${i}`}
                    type="button"
                    className="vhud-x-slot empty ready"
                    style={{ minWidth: 64, height: 36, flexDirection: 'row', padding: '0 8px' }}
                    title="Clic para mover aquí"
                    onClick={onEmptySlotClick}
                  >
                    +
                  </button>
                );
              }
              return (
                <div
                  key={`strip-empty-${i}`}
                  className="vhud-x-slot empty"
                  style={{ minWidth: 64, height: 36, padding: '0 8px' }}
                >
                  ·
                </div>
              );
            }
            const isSelected = Boolean(item.equipped || (selectedId != null && selectedId === item.id));
            return (
              <button
                key={item.id}
                type="button"
                className={`vhud-x-slot${isSelected ? ' equipped' : ''}`}
                style={{ minWidth: 74, height: 36, flexDirection: 'row', padding: '0 8px', whiteSpace: 'nowrap' }}
                title={item.meta}
                onMouseEnter={() => item.onHover?.(true)}
                onMouseLeave={() => item.onHover?.(false)}
                onClick={item.onClick}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const headerColor =
    theme === 'amber' ? '#fde68a' : theme === 'gray' ? '#cbd5e1' : '#7dd3fc';

  const effectiveCursorIdx = activeCursorIdx !== undefined ? activeCursorIdx : (disableKeyboardNav ? -1 : cursorIdx);

  const gridStyle: React.CSSProperties = {
    ...(variant === 'bulky'
      ? { flex: 1, gridTemplateColumns: 'repeat(2, 1fr)', gridAutoRows: 'minmax(74px, 1fr)', gap: 8 }
      : { flex: 1 }),
    ...(columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : {}),
  };

  const gridNode = (
    <div className="vhud-pack-x-grid" style={leftRail && !columns ? undefined : gridStyle}>
      {Array.from({ length: slotCount }, (_, i) => {
        const item = items[i];
        const isCursor = open && i === effectiveCursorIdx;
        if (!item) {
          if (canDropHere && onEmptySlotClick) {
            return (
              <button
                key={`empty-${i}`}
                type="button"
                className={`vhud-x-slot empty ready${isCursor ? ' cursor' : ''}`}
                title="Clic para mover aquí"
                onClick={onEmptySlotClick}
              >
                +
              </button>
            );
          }
          return (
            <div key={`empty-${i}`} className={`vhud-x-slot empty${isCursor ? ' cursor' : ''}`}>
              ·
            </div>
          );
        }
        const isSelected = Boolean(item.equipped || (selectedId != null && selectedId === item.id));
        return (
          <button
            key={item.id}
            type="button"
            className={`vhud-x-slot${isSelected ? ' equipped' : ''}${isCursor ? ' cursor' : ''}`}
            title={item.meta}
            onMouseEnter={() => item.onHover?.(true)}
            onMouseLeave={() => item.onHover?.(false)}
            onClick={() => {
              setCursorIdx(i);
              item.onClick();
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  const isLarge = style?.position === 'static';

  return (
    <aside
      className={`vhud-drawer inv-panel theme-${theme} ${drawerClassName}${isLarge ? ' large' : ''}${open ? ' open' : ''}`}
      style={accentColor ? { ...style, borderColor: accentColor } : style}
      aria-label={ariaLabel || title}
    >
      <header className="vhud-drawer-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: accentColor || headerColor }}>
          {headerIcon} {title}
        </span>
        {headerExtra}
      </header>

      {leftRail ? (
        <div className="vhud-pack-matrix">
          <div className={`inv-banner theme-${theme} vhud-pack-u-top`}>{bannerText || title}</div>
          {leftRail}
          {gridNode}
        </div>
      ) : (
        <div className="vhud-cart-matrix">
          <div className={`inv-banner theme-${theme}`}>{bannerText || title}</div>
          {gridNode}
        </div>
      )}

      <div className="vhud-homebar" style={{ font: '500 9.5px/1 monospace', color: 'var(--vh-muted)' }}>
        <span>{footerHint}</span>
        <span>
          {items.length}/{slotCount}
        </span>
      </div>
    </aside>
  );
});
