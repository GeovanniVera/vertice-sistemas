import { CatalogItem, StoreOrder } from '../../../../types/simulation';

export type StoreView = 'home' | 'cart' | 'inbox' | 'orders';
export type StripePhase = 'closed' | 'form' | 'processing' | 'success' | 'rejected';

export interface CartEntry {
  sku: string;
  qty: number;
}

export const STORE_CATEGORIES = [
  'Todo',
  'Componentes PC',
  'Almacenamiento y Cables',
  'Energía (UPS/PDU)',
  'Periféricos',
  'Mobiliario y Racks',
] as const;

export type StoreCategory = (typeof STORE_CATEGORIES)[number];

/** Maps a backend CatalogItem slot to its VérticeStore storefront category. */
export const mapItemCategory = (item: CatalogItem): Exclude<StoreCategory, 'Todo'> => {
  const s = item.slot;
  if (s === 'disk' || s === 'ssd_nvme' || s === 'sataCable' || s === 'usb') {
    return 'Almacenamiento y Cables';
  }
  if (s === 'psu' || s === 'psuB' || s === 'breaker' || s === 'upsBattery') {
    return 'Energía (UPS/PDU)';
  }
  if (s === 'monitor' || s === 'peripherals') {
    return 'Periféricos';
  }
  if (s.startsWith('furniture_')) {
    return 'Mobiliario y Racks';
  }
  return 'Componentes PC';
};

export const formatMxn = (amount: number): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(amount);

export const STORE_STATUS_META: Record<
  StoreOrder['status'],
  { label: string; stepIndex: number; bg: string; color: string }
> = {
  PAGADO: { label: 'Confirmado (Pagado)', stepIndex: 0, bg: '#dbeafe', color: '#1e40af' },
  EN_TRANSITO: { label: 'En ruta al Andén B1', stepIndex: 1, bg: '#fef3c7', color: '#92400e' },
  ENTREGADO_ANDEN: { label: 'Entregado en Andén B1', stepIndex: 2, bg: '#d1fae5', color: '#065f46' },
  RECOGIDO_ANDEN: { label: 'Entregado en Andén B1', stepIndex: 2, bg: '#d1fae5', color: '#065f46' },
  ENTREGADO_ALMACEN: { label: 'Entregado en Andén B1', stepIndex: 2, bg: '#d1fae5', color: '#065f46' },
};
