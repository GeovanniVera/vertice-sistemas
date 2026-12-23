import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Mail,
  MapPin,
  Package,
  Search,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import { CatalogItem, WorldState } from '../../../types/simulation';
import { OrderDetailModal } from './store/OrderDetailModal';
import { StoreProductSvg } from './store/StoreProductSvg';
import { StripeCheckoutModal } from './store/StripeCheckoutModal';
import {
  CartEntry,
  STORE_CATEGORIES,
  STORE_STATUS_META,
  StoreCategory,
  StoreView,
  StripePhase,
  formatMxn,
  mapItemCategory,
} from './store/storeUtils';
import './VerticeStorePage.css';

interface VerticeStorePageProps {
  worldState: WorldState;
  catalog: CatalogItem[];
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

/** Storefront UI for compras.vertice.com backed by WorldState and StoreInventoryEngine. */
export const VerticeStorePage: React.FC<VerticeStorePageProps> = ({
  worldState,
  catalog,
  onAction,
}) => {
  const [view, setView] = useState<StoreView>('home');
  const [activeCategory, setActiveCategory] = useState<StoreCategory>('Todo');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cardQtys, setCardQtys] = useState<Record<string, number>>({});
  const [toast, setToast] = useState<string | null>(null);

  const [stripePhase, setStripePhase] = useState<StripePhase>('closed');
  const [stripeError, setStripeError] = useState('');
  const [approvedOrderId, setApprovedOrderId] = useState('');
  const baselineOrderCountRef = useRef(worldState.storeOrders.length);
  const pendingTotalRef = useRef(0);

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [readOrderIds, setReadOrderIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  // Watch WorldState.storeOrders for backend confirmation of PURCHASE_ORDER
  useEffect(() => {
    if (stripePhase !== 'processing') return;
    if (worldState.storeOrders.length > baselineOrderCountRef.current) {
      const latest = worldState.storeOrders[worldState.storeOrders.length - 1];
      setApprovedOrderId(latest?.orderId || 'ORD-CONFIRMADA');
      setCart([]);
      setStripePhase('success');
      return;
    }
    const timer = setTimeout(() => {
      const required = pendingTotalRef.current;
      if (worldState.balanceMxn < required) {
        setStripeError(
          `Fondos insuficientes en finanzas (${formatMxn(worldState.balanceMxn)} disponibles vs ${formatMxn(required)} requeridos).`
        );
      } else {
        setStripeError(
          'Pago rechazado: verifica salida a Internet en la subred TI (10.0.50.0/24 → router-06.vertice.local).'
        );
      }
      setStripePhase('rejected');
    }, 2000);
    return () => clearTimeout(timer);
  }, [stripePhase, worldState.storeOrders, worldState.balanceMxn]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      const cat = mapItemCategory(item);
      const matchCat = activeCategory === 'Todo' || cat === activeCategory;
      const matchQ =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [catalog, activeCategory, searchQuery]);

  const cartTotals = useMemo(() => {
    const total = cart.reduce((sum, entry) => {
      const item = catalog.find((c) => c.sku === entry.sku);
      return sum + (item ? item.unitPrice * entry.qty : 0);
    }, 0);
    const subtotal = total / 1.16;
    const iva = total - subtotal;
    const totalItems = cart.reduce((sum, e) => sum + e.qty, 0);
    return { total, subtotal, iva, totalItems };
  }, [cart, catalog]);

  const ordersReversed = useMemo(
    () => worldState.storeOrders.slice().reverse(),
    [worldState.storeOrders]
  );

  const unreadCount = useMemo(
    () => ordersReversed.filter((o) => !readOrderIds[o.orderId]).length,
    [ordersReversed, readOrderIds]
  );

  const addToCart = (item: CatalogItem, qty: number) => {
    setCart((prev) => {
      const existing = prev.find((e) => e.sku === item.sku);
      if (existing) {
        return prev.map((e) => (e.sku === item.sku ? { ...e, qty: e.qty + qty } : e));
      }
      return [...prev, { sku: item.sku, qty }];
    });
    setToast(`Agregado al carrito: ${item.name} (x${qty})`);
  };

  const updateCartQty = (sku: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((e) => (e.sku === sku ? { ...e, qty: e.qty + delta } : e))
        .filter((e) => e.qty > 0)
    );
  };

  const submitStripePayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    baselineOrderCountRef.current = worldState.storeOrders.length;
    pendingTotalRef.current = cartTotals.total;
    setStripePhase('processing');
    onAction('PURCHASE_ORDER', {
      items: cart.map((c) => ({ sku: c.sku, qty: c.qty })),
    });
  };

  const selectedOrder = useMemo(
    () => worldState.storeOrders.find((o) => o.orderId === selectedOrderId) || null,
    [worldState.storeOrders, selectedOrderId]
  );

  return (
    <div className="vstore-root">
      <header className="vstore-header">
        <div className="vstore-header-top">
          <button type="button" className="vstore-logo-btn" onClick={() => setView('home')}>
            <span className="vstore-logo-title">
              Vértice<span>Store</span>
              <small style={{ fontSize: 11, color: '#cbd5e1', marginLeft: 2 }}>.mx</small>
            </span>
            <span className="vstore-logo-sub">Hardware &amp; Redes</span>
          </button>

          <div
            className="vstore-hdr-item"
            title="Dirección física fija del almacén"
            onClick={() => setToast('Entrega fija: Almacén Vértice Sistemas — Andén B1')}
          >
            <MapPin size={15} />
            <div className="vstore-hdr-meta">
              <span className="vstore-hdr-small">Enviar a Almacén</span>
              <span className="vstore-hdr-bold">Planta B1 · Andén</span>
            </div>
          </div>

          <div className="vstore-search-wrap">
            <select
              className="vstore-search-select"
              value={activeCategory}
              onChange={(e) => {
                setActiveCategory(e.target.value as StoreCategory);
                setView('home');
              }}
            >
              {STORE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="vstore-search-input"
              placeholder="Buscar en VérticeStore (ej. Gabinete, SSD, SATA, Rack 12U...)"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (view !== 'home') setView('home');
              }}
            />
            <button type="button" className="vstore-search-btn" onClick={() => setView('home')}>
              <Search size={16} />
            </button>
          </div>

          <span className="vstore-balance-pill" title="Saldo real en WorldState">
            Saldo: {formatMxn(worldState.balanceMxn)}
          </span>

          <button type="button" className="vstore-hdr-item" onClick={() => setView('inbox')}>
            <Mail size={16} />
            {unreadCount > 0 && <span className="vstore-badge-count">{unreadCount}</span>}
            <div className="vstore-hdr-meta">
              <span className="vstore-hdr-small">Bandeja</span>
              <span className="vstore-hdr-bold">Correos</span>
            </div>
          </button>

          <button type="button" className="vstore-hdr-item" onClick={() => setView('orders')}>
            <Package size={16} />
            <div className="vstore-hdr-meta">
              <span className="vstore-hdr-small">Historial</span>
              <span className="vstore-hdr-bold">
                Mis Pedidos ({worldState.storeOrders.length})
              </span>
            </div>
          </button>

          <button type="button" className="vstore-hdr-item" onClick={() => setView('cart')}>
            <ShoppingCart size={18} />
            {cartTotals.totalItems > 0 && (
              <span className="vstore-badge-count">{cartTotals.totalItems}</span>
            )}
            <div className="vstore-hdr-meta">
              <span className="vstore-hdr-small">Carrito</span>
              <span className="vstore-hdr-bold">{cartTotals.totalItems}</span>
            </div>
          </button>
        </div>

        <nav className="vstore-subnav">
          {STORE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`vstore-subnav-btn${activeCategory === cat && view === 'home' ? ' active' : ''}`}
              onClick={() => {
                setActiveCategory(cat);
                setView('home');
              }}
            >
              {cat}
            </button>
          ))}
          <span className="vstore-subnav-ship">
            <Truck size={13} /> Envío directo al Andén B1 (IVA incluido)
          </span>
        </nav>
      </header>

      <main className="vstore-main">
        {view === 'home' && (
          <>
            {activeCategory === 'Todo' && !searchQuery && (
              <div className="vstore-hero-grid">
                {[
                  {
                    cat: 'Componentes PC' as StoreCategory,
                    bg: 'linear-gradient(135deg, #0f2027, #2c5364)',
                    tagBg: '#cc0c39',
                    tagColor: '#fff',
                    tag: 'Taller P2/B1',
                    title: 'Componentes Internos PC',
                    sub: 'Gabinetes, Mobos, CPU, RAM y GPU',
                    cta: 'Explorar Componentes',
                  },
                  {
                    cat: 'Almacenamiento y Cables' as StoreCategory,
                    bg: 'linear-gradient(135deg, #0052d4, #4364f7)',
                    tagBg: '#ffd814',
                    tagColor: '#131921',
                    tag: 'SATA & NVMe',
                    title: 'Almacenamiento y Cables',
                    sub: 'SSD, HDD, Cables SATA III y USB ISO',
                    cta: 'Ver Almacenamiento',
                  },
                  {
                    cat: 'Energía (UPS/PDU)' as StoreCategory,
                    bg: 'linear-gradient(135deg, #11998e, #38ef7d)',
                    tagBg: '#fff',
                    tagColor: '#065f46',
                    tag: 'Alta disponibilidad',
                    title: 'Energía y Protecciones',
                    sub: 'Fuentes PSU, Baterías UPS y Pastillas',
                    cta: 'Ver Energía',
                  },
                  {
                    cat: 'Mobiliario y Racks' as StoreCategory,
                    bg: 'linear-gradient(135deg, #d31027, #ea384d)',
                    tagBg: '#febd69',
                    tagColor: '#131921',
                    tag: 'Infraestructura',
                    title: 'Racks, Mesas y Gabetas',
                    sub: 'Racks 12U, Faceplates y Mobiliario',
                    cta: 'Ver Mobiliario',
                  },
                ].map((promo) => (
                  <div
                    key={promo.cat}
                    className="vstore-promo-card"
                    onClick={() => setActiveCategory(promo.cat)}
                  >
                    <div className="vstore-promo-banner" style={{ background: promo.bg }}>
                      <span
                        className="vstore-promo-tag"
                        style={{ background: promo.tagBg, color: promo.tagColor }}
                      >
                        {promo.tag}
                      </span>
                      <div>
                        <h3 className="vstore-promo-title">{promo.title}</h3>
                        <p className="vstore-promo-sub">{promo.sub}</p>
                      </div>
                    </div>
                    <div className="vstore-promo-foot">
                      <span>{promo.cta}</span>
                      <ChevronRight size={14} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="vstore-filter-bar">
              <span>
                Mostrando <strong>{filteredCatalog.length}</strong> productos en{' '}
                <strong style={{ color: '#007185' }}>{activeCategory}</strong>
                {searchQuery ? ` para "${searchQuery}"` : ''}
              </span>
              {(activeCategory !== 'Todo' || searchQuery) && (
                <button
                  type="button"
                  className="vstore-link-btn"
                  style={{ color: '#cc0c39' }}
                  onClick={() => {
                    setActiveCategory('Todo');
                    setSearchQuery('');
                  }}
                >
                  ✕ Limpiar filtros
                </button>
              )}
            </div>

            {filteredCatalog.length === 0 ? (
              <div className="vstore-panel" style={{ textAlign: 'center', padding: 36 }}>
                <p style={{ fontWeight: 700, fontSize: 15 }}>No se encontraron productos</p>
                <button
                  type="button"
                  className="vstore-btn-yellow"
                  style={{ marginTop: 10, maxWidth: 200 }}
                  onClick={() => {
                    setActiveCategory('Todo');
                    setSearchQuery('');
                  }}
                >
                  Ver todo el catálogo
                </button>
              </div>
            ) : (
              <div className="vstore-grid">
                {filteredCatalog.map((item) => {
                  const qty = cardQtys[item.sku] || 1;
                  return (
                    <div key={item.sku} className="vstore-card">
                      <div>
                        <div className="vstore-card-top">
                          <span className="vstore-cat-pill">{mapItemCategory(item)}</span>
                          <span className="vstore-sku-pill">{item.sku}</span>
                        </div>
                        <div className="vstore-img-box">
                          <StoreProductSvg item={item} />
                        </div>
                        <h3 className="vstore-prod-title">{item.name}</h3>
                        <div>
                          <span className="vstore-price">{formatMxn(item.unitPrice)}</span>
                          <span className="vstore-iva-note">IVA incl.</span>
                        </div>
                        <p className="vstore-ship-note">
                          <Truck size={12} /> Llega al Andén B1
                        </p>
                      </div>

                      <div className="vstore-card-actions">
                        <select
                          className="vstore-qty-select"
                          value={qty}
                          onChange={(e) =>
                            setCardQtys((prev) => ({
                              ...prev,
                              [item.sku]: Number(e.target.value),
                            }))
                          }
                        >
                          {[1, 2, 3, 4, 5, 10].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="vstore-btn-yellow"
                          onClick={() => addToCart(item, qty)}
                        >
                          Agregar al carrito
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {view === 'cart' && (
          <div className="vstore-cart-layout">
            <div className="vstore-panel">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderBottom: '1px solid #e5e7eb',
                  paddingBottom: 10,
                  marginBottom: 6,
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>Carrito de compras</h2>
                  <button
                    type="button"
                    className="vstore-link-btn"
                    onClick={() => setView('home')}
                  >
                    ← Seguir comprando hardware
                  </button>
                </div>
                <span style={{ fontSize: 11, color: '#64748b' }}>Precios IVA incluido</span>
              </div>

              {cart.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 36 }}>
                  <ShoppingCart size={40} color="#cbd5e1" />
                  <p style={{ fontWeight: 700, marginTop: 8 }}>Tu carrito está vacío</p>
                  <button
                    type="button"
                    className="vstore-btn-yellow"
                    style={{ marginTop: 8, maxWidth: 200 }}
                    onClick={() => setView('home')}
                  >
                    Explorar catálogo
                  </button>
                </div>
              ) : (
                cart.map((entry) => {
                  const item = catalog.find((c) => c.sku === entry.sku);
                  if (!item) return null;
                  return (
                    <div key={item.sku} className="vstore-cart-row">
                      <div
                        className="vstore-img-box"
                        style={{ width: 76, height: 76, marginBottom: 0, flexShrink: 0 }}
                      >
                        <StoreProductSvg item={item} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <strong style={{ fontSize: 13 }}>{item.name}</strong>
                        <div style={{ fontSize: 11, color: '#047857', marginTop: 2 }}>
                          Disponible · Envío gratis al Andén B1
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            gap: 12,
                            alignItems: 'center',
                            marginTop: 8,
                          }}
                        >
                          <div className="vstore-qty-box">
                            <button type="button" onClick={() => updateCartQty(item.sku, -1)}>
                              -
                            </button>
                            <span>{entry.qty}</span>
                            <button type="button" onClick={() => updateCartQty(item.sku, 1)}>
                              +
                            </button>
                          </div>
                          <button
                            type="button"
                            className="vstore-link-btn"
                            onClick={() => updateCartQty(item.sku, -entry.qty)}
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <strong style={{ fontSize: 14 }}>
                          {formatMxn(item.unitPrice * entry.qty)}
                        </strong>
                        <div style={{ fontSize: 10, color: '#64748b' }}>
                          {formatMxn(item.unitPrice)} c/u
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="vstore-panel">
              <div
                style={{
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  color: '#065f46',
                  padding: 8,
                  borderRadius: 6,
                  fontSize: 11,
                  marginBottom: 12,
                }}
              >
                Envío GRATIS garantizado al <strong>Almacén Vértice Sistemas (B1)</strong>.
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 12,
                  borderBottom: '1px solid #e5e7eb',
                  paddingBottom: 10,
                  marginBottom: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal (sin IVA):</span>
                  <span>{formatMxn(cartTotals.subtotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>IVA incluido (16%):</span>
                  <span>{formatMxn(cartTotals.iva)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Envío al Almacén:</span>
                  <strong style={{ color: '#047857' }}>GRATIS</strong>
                </div>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  marginBottom: 12,
                }}
              >
                <strong>Total ({cartTotals.totalItems} art.):</strong>
                <strong style={{ fontSize: 18, color: '#cc0c39' }}>
                  {formatMxn(cartTotals.total)}
                </strong>
              </div>
              <button
                type="button"
                className="vstore-btn-yellow"
                style={{ width: '100%', padding: '9px 14px' }}
                disabled={cart.length === 0}
                onClick={() => {
                  setStripeError('');
                  setStripePhase('form');
                }}
              >
                Proceder al pago (Stripe)
              </button>
            </div>
          </div>
        )}

        {view === 'inbox' && (
          <div className="vstore-panel" style={{ padding: 0, overflow: 'hidden' }}>
            <div
              style={{
                background: '#232f3e',
                color: '#fff',
                padding: '12px 16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 15 }}>Bandeja de Correo y Notificaciones</h2>
                <span style={{ fontSize: 11, color: '#cbd5e1' }}>
                  compras@verticesistemas.local (sincronizado con WorldState)
                </span>
              </div>
              <button
                type="button"
                className="vstore-subnav-btn"
                style={{ borderColor: 'rgba(255,255,255,0.25)' }}
                onClick={() => {
                  const next: Record<string, boolean> = {};
                  ordersReversed.forEach((o) => {
                    next[o.orderId] = true;
                  });
                  setReadOrderIds(next);
                }}
              >
                Marcar todo como leído
              </button>
            </div>

            {ordersReversed.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 36, color: '#64748b' }}>
                No hay notificaciones de pedidos todavía.
              </div>
            ) : (
              ordersReversed.map((order) => {
                const isRead = Boolean(readOrderIds[order.orderId]);
                const meta = STORE_STATUS_META[order.status] || STORE_STATUS_META.PAGADO;
                return (
                  <div
                    key={order.orderId}
                    style={{
                      padding: '12px 16px',
                      borderBottom: '1px solid #e5e7eb',
                      background: isRead ? '#fff' : '#eff6ff',
                      borderLeft: isRead ? 'none' : '4px solid #007185',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        <strong>pedidos@verticestore.mx</strong> · Tick {order.createdAtTick}
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 13, marginTop: 2 }}>
                        Orden #{order.orderId} — {meta.label}
                      </div>
                      <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                        Total pagado: <strong>{formatMxn(order.totalMxn)}</strong> · Entrega:{' '}
                        {order.deliveryLocation}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="vstore-btn-yellow"
                      style={{ flex: 'none' }}
                      onClick={() => {
                        setReadOrderIds((prev) => ({ ...prev, [order.orderId]: true }));
                        setSelectedOrderId(order.orderId);
                        setView('orders');
                      }}
                    >
                      Ver en Mis Pedidos
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {view === 'orders' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              className="vstore-panel"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 18 }}>Mis Pedidos</h2>
                <span style={{ fontSize: 11, color: '#64748b' }}>
                  Seguimiento hasta Andén B1 · Para rastrear en almacén/equipos visita{' '}
                  <strong>vertice.almacen.local</strong>
                </span>
              </div>
              <button
                type="button"
                className="vstore-btn-yellow"
                style={{ flex: 'none' }}
                onClick={() => setView('home')}
              >
                + Nuevo pedido
              </button>
            </div>

            {ordersReversed.length === 0 ? (
              <div className="vstore-panel" style={{ textAlign: 'center', padding: 36 }}>
                <Package size={40} color="#cbd5e1" />
                <p style={{ fontWeight: 700, marginTop: 8 }}>Aún no hay pedidos registrados</p>
              </div>
            ) : (
              ordersReversed.map((order) => {
                const meta = STORE_STATUS_META[order.status] || STORE_STATUS_META.PAGADO;
                return (
                  <div key={order.orderId} className="vstore-order-card">
                    <div className="vstore-order-head">
                      <div>
                        <span style={{ color: '#64748b', display: 'block' }}>FOLIO</span>
                        <strong>{order.orderId}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', display: 'block' }}>TOTAL</span>
                        <strong>{formatMxn(order.totalMxn)}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', display: 'block' }}>DESTINO</span>
                        <strong style={{ color: '#007185' }}>{order.deliveryLocation}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', display: 'block' }}>TICKS</span>
                        <strong>
                          Creado #{order.createdAtTick} · Entrega #{order.deliverAtTick}
                        </strong>
                      </div>
                    </div>
                    <div className="vstore-order-body">
                      <div>
                        <span
                          className="vstore-status-badge"
                          style={{ background: meta.bg, color: meta.color }}
                        >
                          {meta.label}
                        </span>
                        <p style={{ margin: '6px 0 0', fontSize: 12, color: '#334155' }}>
                          {order.items && order.items.length > 0
                            ? order.items.map((i) => `${i.qty}x ${i.name}`).join(' • ')
                            : 'Pedido de hardware VérticeStore'}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="vstore-btn-yellow"
                        style={{ flex: 'none' }}
                        onClick={() => setSelectedOrderId(order.orderId)}
                      >
                        Ver ficha del pedido
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </main>

      <StripeCheckoutModal
        phase={stripePhase}
        total={cartTotals.total}
        balanceMxn={worldState.balanceMxn}
        cart={cart}
        catalog={catalog}
        approvedOrderId={approvedOrderId}
        errorMessage={stripeError}
        onClose={() => setStripePhase('closed')}
        onSubmitPayment={submitStripePayment}
        onRetry={() => setStripePhase('form')}
        onGoOrders={() => {
          setStripePhase('closed');
          setView('orders');
        }}
      />

      <OrderDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrderId(null)}
      />

      {toast && <div className="vstore-toast">{toast}</div>}
    </div>
  );
};
