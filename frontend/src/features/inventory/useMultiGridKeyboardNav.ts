import { useEffect, useRef, useState } from 'react';

export interface GridNavPanel {
  id: string;
  cols: number;
  totalSlots: number;
  onActivateSlot: (slotIdx: number) => void;
}

interface UseMultiGridKeyboardNavOptions {
  enabled: boolean;
  panels: GridNavPanel[];
  disableNumberKeys?: boolean;
  onCycleTab?: (dir: -1 | 1) => void;
  onJumpPanel?: (panelIdx: number) => void;
}

/**
 * Shared Arrow-key + [E]/[Enter] cursor navigation across 1..N grid drawers.
 */
export function useMultiGridKeyboardNav({
  enabled,
  panels,
  disableNumberKeys = false,
  onCycleTab,
  onJumpPanel,
}: UseMultiGridKeyboardNavOptions) {
  const [cursor, setCursor] = useState<{ panelIdx: number; slotIdx: number }>({
    panelIdx: 0,
    slotIdx: 0,
  });

  const panelsRef = useRef(panels);
  panelsRef.current = panels;
  const onCycleTabRef = useRef(onCycleTab);
  onCycleTabRef.current = onCycleTab;
  const onJumpPanelRef = useRef(onJumpPanel);
  onJumpPanelRef.current = onJumpPanel;
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const ps = panelsRef.current;
      if (!ps.length) return;
      const cur = cursorRef.current;
      const pIdx = Math.min(cur.panelIdx, ps.length - 1);
      const panel = ps[pIdx];
      const sIdx = Math.min(cur.slotIdx, Math.max(0, panel.totalSlots - 1));
      const key = e.key.toLowerCase();
      const row = Math.floor(sIdx / panel.cols);
      const col = sIdx % panel.cols;

      if (!disableNumberKeys && !e.metaKey && /^[1-9]$/.test(e.key)) {
        const targetIdx = Number(e.key) - 1;
        if (targetIdx < ps.length) {
          e.preventDefault();
          e.stopPropagation();
          setCursor({ panelIdx: targetIdx, slotIdx: 0 });
          onJumpPanelRef.current?.(targetIdx);
        }
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        const dir = e.shiftKey ? -1 : 1;
        const nextIdx = (pIdx + dir + ps.length) % ps.length;
        setCursor({ panelIdx: nextIdx, slotIdx: 0 });
        onJumpPanelRef.current?.(nextIdx);
        return;
      }

      if (e.key === 'ArrowRight' || key === 'd') {
        e.preventDefault();
        e.stopPropagation();
        if (col + 1 < panel.cols && sIdx + 1 < panel.totalSlots) {
          setCursor({ panelIdx: pIdx, slotIdx: sIdx + 1 });
        } else if (pIdx + 1 < ps.length) {
          const next = ps[pIdx + 1];
          const nextSlot = next.cols === 1 ? 0 : Math.min(next.totalSlots - 1, row * next.cols);
          setCursor({ panelIdx: pIdx + 1, slotIdx: nextSlot });
        }
      } else if (e.key === 'ArrowLeft' || key === 'a') {
        e.preventDefault();
        e.stopPropagation();
        if (col > 0) {
          setCursor({ panelIdx: pIdx, slotIdx: sIdx - 1 });
        } else if (pIdx > 0) {
          const prev = ps[pIdx - 1];
          const prevSlot = prev.cols === 1 ? 0 : Math.min(prev.totalSlots - 1, row * prev.cols + (prev.cols - 1));
          setCursor({ panelIdx: pIdx - 1, slotIdx: prevSlot });
        }
      } else if (e.key === 'ArrowDown' || key === 's') {
        e.preventDefault();
        e.stopPropagation();
        if (sIdx + panel.cols < panel.totalSlots) {
          setCursor({ panelIdx: pIdx, slotIdx: sIdx + panel.cols });
        }
      } else if (e.key === 'ArrowUp' || key === 'w') {
        e.preventDefault();
        e.stopPropagation();
        if (sIdx - panel.cols >= 0) {
          setCursor({ panelIdx: pIdx, slotIdx: sIdx - panel.cols });
        }
      } else if (key === 'e' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        panel.onActivateSlot(sIdx);
      } else if (key === 'q') {
        if (onCycleTabRef.current) {
          e.preventDefault();
          e.stopPropagation();
          onCycleTabRef.current(-1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [enabled]);

  return {
    activePanelIdx: Math.min(cursor.panelIdx, Math.max(0, panels.length - 1)),
    activeSlotIdx: cursor.slotIdx,
    setCursor,
  };
}
