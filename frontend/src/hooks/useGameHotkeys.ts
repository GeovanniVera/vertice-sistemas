import { useEffect } from 'react';

export type HudPanel = 'NONE' | 'MAP' | 'BACKPACK' | 'ACCESSORIES' | 'MANUAL';

interface UseGameHotkeysOptions {
  activePanel: HudPanel;
  setActivePanel: (panel: HudPanel) => void;
  onToggleQuickEquip: () => void;
  onSelectGearByIndex?: (index: number) => void;
  onEscapeHand?: () => boolean;
  onTogglePauseMenu?: () => void;
  disabled?: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (el.closest('.xterm') || el.closest('[data-terminal]')) return true;
  return false;
}

/**
 * Global keyboard shortcuts for HUD drawers and quick-equip toggle.
 * Ignores keystrokes when focus is inside inputs, textareas, or interactive terminals.
 */
export function useGameHotkeys({
  activePanel,
  setActivePanel,
  onToggleQuickEquip,
  onSelectGearByIndex,
  onEscapeHand,
  onTogglePauseMenu,
  disabled = false,
}: UseGameHotkeysOptions): void {
  useEffect(() => {
    if (disabled) return;

    const togglePanel = (targetPanel: Exclude<HudPanel, 'NONE'>) => {
      setActivePanel(activePanel === targetPanel ? 'NONE' : targetPanel);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;

      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (activePanel !== 'NONE') {
          e.preventDefault();
          setActivePanel('NONE');
        } else if (onEscapeHand?.()) {
          e.preventDefault();
        } else if (onTogglePauseMenu) {
          e.preventDefault();
          onTogglePauseMenu();
        }
        return;
      }

      if (key === 'm') {
        if (activePanel === 'BACKPACK') return;
        e.preventDefault();
        togglePanel('MAP');
      } else if (key === 'i' || key === 'b') {
        e.preventDefault();
        togglePanel('BACKPACK');
      } else if (key === 'c' || key === 't' || key === 'tab') {
        if (activePanel === 'BACKPACK') return;
        e.preventDefault();
        togglePanel('ACCESSORIES');
      } else if (key === 'h') {
        if (activePanel === 'BACKPACK') return;
        e.preventDefault();
        togglePanel('MANUAL');
      } else if (key === 'v' || key === 'x') {
        e.preventDefault();
        onToggleQuickEquip();
      } else if (key >= '1' && key <= '9' && onSelectGearByIndex) {
        e.preventDefault();
        onSelectGearByIndex(Number(key) - 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePanel, setActivePanel, onToggleQuickEquip, onSelectGearByIndex, onEscapeHand, onTogglePauseMenu, disabled]);
}

/**
 * Closes an open modal on Escape.
 * If focus is inside an editable field or interactive terminal, blurs it first
 * so a second Escape closes the modal cleanly.
 */
export function useEscapeToClose(onClose: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const active = document.activeElement as HTMLElement | null;
      if (isEditableTarget(e.target) || isEditableTarget(active)) {
        e.preventDefault();
        e.stopPropagation();
        active?.blur?.();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, enabled]);
}
