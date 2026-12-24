import React from 'react';
import { CatalogItem } from '../../../../types/simulation';
import { hasInventorySprite, renderInventorySlotIcon } from '../../../inventory/inventoryIcons';

/** Renders product sprites from /sprites/inventario when available, with SVG fallback for furniture/sheets. */
export const StoreProductSvg: React.FC<{ item: CatalogItem }> = ({ item }) => {
  const s = item.slot;
  if (hasInventorySprite(s)) {
    return (
      <div style={{ width: 82, height: 82, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {renderInventorySlotIcon({ slot: s, sku: item.sku, label: item.name }, 72)}
      </div>
    );
  }
  if (s === 'furniture_rack') {
    return (
      <svg viewBox="0 0 120 120" width="82" height="82">
        <rect x="30" y="10" width="60" height="100" rx="3" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
        <rect x="36" y="18" width="48" height="14" rx="1" fill="#334155" />
        <circle cx="43" cy="25" r="2" fill="#22c55e" />
        <rect x="36" y="38" width="48" height="14" rx="1" fill="#334155" />
        <rect x="36" y="58" width="48" height="14" rx="1" fill="#0f172a" />
        <rect x="36" y="78" width="48" height="22" rx="1" fill="#475569" />
      </svg>
    );
  }
  if (s === 'furniture_shelf' || s === 'furniture_workbench' || s === 'furniture_desk') {
    return (
      <svg viewBox="0 0 120 120" width="82" height="82">
        <rect x="16" y="28" width="88" height="12" rx="2" fill="#475569" />
        <rect x="22" y="40" width="8" height="58" fill="#1e293b" />
        <rect x="90" y="40" width="8" height="58" fill="#1e293b" />
        <rect x="30" y="58" width="60" height="8" rx="1" fill="#64748b" />
        <rect x="30" y="78" width="60" height="8" rx="1" fill="#64748b" />
      </svg>
    );
  }
  if (s === 'furniture_faceplate') {
    return (
      <svg viewBox="0 0 120 120" width="82" height="82">
        <rect x="28" y="16" width="64" height="88" rx="5" fill="#fff" stroke="#cbd5e1" strokeWidth="3" />
        <rect x="38" y="38" width="18" height="14" rx="2" fill="#1e293b" />
        <rect x="64" y="38" width="18" height="14" rx="2" fill="#1e293b" />
        <rect x="38" y="64" width="18" height="14" rx="2" fill="#1e293b" />
        <rect x="64" y="64" width="18" height="14" rx="2" fill="#1e293b" />
      </svg>
    );
  }
  if (s === 'psu' || s === 'psuB' || s === 'upsBattery' || s === 'breaker') {
    return (
      <svg viewBox="0 0 120 120" width="82" height="82">
        <rect x="16" y="34" width="88" height="52" rx="4" fill="#111827" stroke="#374151" strokeWidth="2" />
        <circle cx="44" cy="60" r="14" fill="#1f2937" stroke="#475569" strokeWidth="2" />
        <path d="M82 46 L74 61 H81 L78 74 L90 58 H82 Z" fill="#facc15" />
      </svg>
    );
  }
  if (s === 'monitor') {
    return (
      <svg viewBox="0 0 120 120" width="82" height="82">
        <rect x="12" y="22" width="96" height="62" rx="4" fill="#1e293b" />
        <rect x="18" y="28" width="84" height="50" rx="2" fill="#0284c7" />
        <rect x="52" y="84" width="16" height="12" fill="#475569" />
        <rect x="38" y="96" width="44" height="6" rx="2" fill="#334155" />
      </svg>
    );
  }
  if (s === 'disk' || s === 'ssd_nvme') {
    return (
      <svg viewBox="0 0 120 120" width="82" height="82">
        <rect x="26" y="20" width="68" height="80" rx="4" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
        <rect x="36" y="30" width="48" height="44" rx="2" fill="#334155" />
        <circle cx="60" cy="52" r="14" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
        <rect x="36" y="82" width="28" height="6" rx="1" fill="#f59e0b" />
      </svg>
    );
  }
  if (s === 'sataCable' || s === 'usb') {
    return (
      <svg viewBox="0 0 120 120" width="82" height="82">
        <path d="M26 78 C26 42 94 42 94 78" fill="none" stroke="#ef4444" strokeWidth="6" strokeLinecap="round" />
        <rect x="18" y="76" width="16" height="22" rx="2" fill="#1e293b" />
        <rect x="86" y="76" width="16" height="22" rx="2" fill="#1e293b" />
      </svg>
    );
  }
  if (s === 'motherboard') {
    return (
      <svg viewBox="0 0 120 120" width="82" height="82">
        <rect x="20" y="18" width="80" height="84" rx="4" fill="#064e3b" stroke="#0f172a" strokeWidth="2" />
        <rect x="34" y="30" width="28" height="28" rx="2" fill="#334155" stroke="#94a3b8" />
        <rect x="72" y="28" width="6" height="36" fill="#f59e0b" />
        <rect x="82" y="28" width="6" height="36" fill="#f59e0b" />
        <rect x="32" y="72" width="54" height="8" rx="1" fill="#1e293b" />
      </svg>
    );
  }
  if (s === 'pc') {
    return (
      <svg viewBox="0 0 120 120" width="82" height="82">
        <rect x="34" y="14" width="52" height="92" rx="4" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
        <rect x="42" y="24" width="36" height="8" rx="1" fill="#334155" />
        <circle cx="60" cy="68" r="11" fill="none" stroke="#38bdf8" strokeWidth="3" />
        <circle cx="60" cy="92" r="3" fill="#22c55e" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 120" width="82" height="82">
      <rect x="24" y="24" width="72" height="72" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="2" />
      <rect x="36" y="36" width="48" height="48" rx="3" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
      <circle cx="60" cy="60" r="10" fill="#0284c7" />
    </svg>
  );
};
