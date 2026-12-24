import React, { useState } from 'react';
import './WarehouseTransportTheme.css';

export interface CardboardSlotItem {
  id: string;
  label: string;
  meta: string;
  qty?: number;
  icon: React.ReactNode;
}

interface CardboardRackPanelProps {
  panelId: string;
  title: string;
  accentColor: string;
  capacity?: number;
  cols?: number;
  items: (CardboardSlotItem | null)[];
  isActivePanel?: boolean;
  focusedSlotIdx?: number;
  selectedId?: string | null;
  headerExtra?: React.ReactNode;
  onSlotClick: (slotIdx: number) => void;
  onSlotDragStart?: (slotIdx: number) => void;
  onSlotDrop?: (slotIdx: number) => void;
  onHoverItem?: (item: CardboardSlotItem | null) => void;
}

export const CardboardRackPanel: React.FC<CardboardRackPanelProps> = ({
  panelId,
  title,
  accentColor,
  capacity = 12,
  cols = 3,
  items,
  isActivePanel = false,
  focusedSlotIdx = -1,
  selectedId = null,
  headerExtra,
  onSlotClick,
  onSlotDragStart,
  onSlotDrop,
  onHoverItem,
}) => {
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const used = items.filter(Boolean).length;
  const rows = Math.ceil(capacity / cols);

  return (
    <section
      className={`rack-panel${isActivePanel ? ' active-panel' : ''}`}
      style={{ ['--accent-color' as string]: accentColor }}
    >
      {/* Header */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              flexShrink: 0,
              background: accentColor,
            }}
          />
          <h2
            style={{
              margin: 0,
              fontSize: 10.5,
              fontWeight: 800,
              letterSpacing: '0.05em',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              color: 'var(--text-cream)',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {title}
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          {headerExtra}
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              padding: '2px 5px',
              borderRadius: 4,
              border: `1px solid ${used > 0 ? accentColor : 'var(--panel-border)'}`,
              background: used > 0 ? 'rgba(229, 169, 60, 0.14)' : '#27221d',
              color: used > 0 ? 'var(--text-cream)' : 'var(--text-muted)',
            }}
          >
            {used}/{capacity}
          </span>
        </div>
      </div>

      {/* 3x4 Grid: dark sunken bays when empty, open Kraft cardboard boxes when filled */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          padding: 7,
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          gap: 6,
          background: '#191512',
        }}
      >
        {Array.from({ length: capacity }, (_, sIdx) => {
          const item = items[sIdx] || null;
          const isFocused = focusedSlotIdx === sIdx;
          const isSelected = Boolean(item && selectedId && item.id === selectedId);
          const isDragOver = dragOverIdx === sIdx;

          return (
            <div
              key={item ? item.id : `empty-${sIdx}`}
              data-panel-id={panelId}
              data-slot-idx={sIdx}
              className={`k-slot ${item ? 'filled' : 'empty'} ${isFocused ? 'focused' : ''} ${
                isSelected ? 'selected-source' : ''
              } ${isDragOver ? 'drag-over' : ''}`}
              title={item ? item.meta : 'Bahía vacía'}
              draggable={Boolean(item && onSlotDragStart)}
              onClick={() => onSlotClick(sIdx)}
              onMouseEnter={() => onHoverItem?.(item)}
              onMouseLeave={() => onHoverItem?.(null)}
              onDragStart={(e) => {
                if (!item || !onSlotDragStart) {
                  e.preventDefault();
                  return;
                }
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(sIdx));
                onSlotDragStart(sIdx);
              }}
              onDragOver={(e) => {
                if (!onSlotDrop) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                setDragOverIdx(sIdx);
              }}
              onDragLeave={() => setDragOverIdx(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverIdx(null);
                onSlotDrop?.(sIdx);
              }}
            >
              {item && (
                <>
                  <div className="k-slot-inner">
                    {item.qty && item.qty > 1 && <span className="qty-sticker">x{item.qty}</span>}
                    <div
                      style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: 0,
                        width: '100%',
                        paddingBottom: 22,
                      }}
                    >
                      {item.icon}
                    </div>
                    <div className="shipping-label">{item.label}</div>
                  </div>
                  <div className="box-flaps">
                    <div className="flap flap-left" />
                    <div className="flap flap-right" />
                    <div className="flap-tape" />
                  </div>
                </>
              )}
              {isFocused && (
                <div className="focus-reticle">
                  <i className="tl" />
                  <i className="tr" />
                  <i className="bl" />
                  <i className="br" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
