import React from 'react';
import { CheckCircle2, CreditCard, Lock, Warehouse, X, XCircle } from 'lucide-react';
import { CatalogItem } from '../../../../types/simulation';
import { CartEntry, StripePhase, formatMxn } from './storeUtils';

interface StripeCheckoutModalProps {
  phase: StripePhase;
  total: number;
  balanceMxn: number;
  cart: CartEntry[];
  catalog: CatalogItem[];
  approvedOrderId: string;
  errorMessage: string;
  onClose: () => void;
  onSubmitPayment: (e: React.FormEvent) => void;
  onRetry: () => void;
  onGoOrders: () => void;
}

/** Simulated Stripe Checkout modal backed by EconomyEngine / StoreInventoryEngine. */
export const StripeCheckoutModal: React.FC<StripeCheckoutModalProps> = ({
  phase,
  total,
  balanceMxn,
  cart,
  catalog,
  approvedOrderId,
  errorMessage,
  onClose,
  onSubmitPayment,
  onRetry,
  onGoOrders,
}) => {
  if (phase === 'closed') return null;

  return (
    <div className="vstore-modal-backdrop">
      <div className="vstore-stripe-modal">
        <div className="vstore-stripe-left">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <span
                style={{
                  background: '#131921',
                  color: '#fff',
                  fontWeight: 800,
                  padding: '4px 8px',
                  borderRadius: 4,
                  fontSize: 12,
                }}
              >
                VS
              </span>
              <strong>VérticeStore.mx</strong>
            </div>
            <span style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase' }}>
              Total a pagar (IVA incl.)
            </span>
            <div style={{ fontSize: 24, fontWeight: 800, margin: '4px 0 12px' }}>
              {formatMxn(total)}
            </div>

            <div
              style={{
                background: '#fff',
                border: '1px solid #e2e8f0',
                borderRadius: 6,
                padding: 10,
                fontSize: 11,
                marginBottom: 12,
              }}
            >
              <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Warehouse size={13} color="#007185" /> Entrega física:
              </div>
              <div style={{ color: '#475569', marginTop: 3 }}>
                Almacén Vértice Sistemas — Andén de Descarga B1
              </div>
              <div style={{ color: '#047857', fontWeight: 700, marginTop: 4 }}>
                Saldo disponible: {formatMxn(balanceMxn)}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
              {cart.map((c) => {
                const item = catalog.find((x) => x.sku === c.sku);
                if (!item) return null;
                return (
                  <div key={c.sku} style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>
                      {c.qty}x {item.name}
                    </span>
                    <strong>{formatMxn(item.unitPrice * c.qty)}</strong>
                  </div>
                );
              })}
            </div>
          </div>
          <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 14 }}>
            Stripe Sandbox · Validación en vivo con EconomyEngine
          </div>
        </div>

        <div className="vstore-stripe-right">
          <button
            type="button"
            onClick={onClose}
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: '#64748b',
            }}
          >
            <X size={18} />
          </button>

          {phase === 'form' && (
            <form
              onSubmit={onSubmitPayment}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <h3 style={{ margin: 0, fontSize: 16 }}>Pagar con tarjeta corporativa</h3>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                  Correo de confirmación
                </label>
                <input
                  type="email"
                  className="vstore-input"
                  defaultValue="compras@verticesistemas.local"
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                  Tarjeta (Stripe Test)
                </label>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <CreditCard size={16} color="#635bff" />
                  <input
                    type="text"
                    className="vstore-input"
                    defaultValue="4242 4242 4242 4242"
                    required
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input type="text" className="vstore-input" defaultValue="12/28" required />
                <input type="text" className="vstore-input" defaultValue="424" required />
              </div>
              <button type="submit" className="vstore-stripe-btn">
                <Lock size={14} /> Pagar ahora {formatMxn(total)}
              </button>
            </form>
          )}

          {phase === 'processing' && (
            <div
              style={{
                padding: '36px 0',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 10,
              }}
            >
              <div className="vstore-spinner" />
              <strong>Autorizando cargo con EconomyEngine...</strong>
              <span style={{ fontSize: 11, color: '#64748b' }}>
                Validando saldo y salida a Internet en subred TI.
              </span>
            </div>
          )}

          {phase === 'success' && (
            <div
              style={{
                padding: '22px 0',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 8,
              }}
            >
              <CheckCircle2 size={46} color="#10b981" />
              <h3 style={{ margin: 0 }}>¡Pago aprobado!</h3>
              <div
                style={{
                  background: '#f1f5f9',
                  padding: '6px 14px',
                  borderRadius: 6,
                  fontFamily: 'monospace',
                  fontWeight: 800,
                }}
              >
                {approvedOrderId}
              </div>
              <p style={{ fontSize: 11, color: '#475569', margin: 0 }}>
                El camión de reparto saldrá hacia el Andén B1 en los próximos ticks.
              </p>
              <button
                type="button"
                className="vstore-btn-yellow"
                style={{ marginTop: 8, flex: 'none' }}
                onClick={onGoOrders}
              >
                Ver en Mis Pedidos
              </button>
            </div>
          )}

          {phase === 'rejected' && (
            <div
              style={{
                padding: '22px 0',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 8,
              }}
            >
              <XCircle size={46} color="#ef4444" />
              <h3 style={{ margin: 0, color: '#b91c1c' }}>Pago rechazado</h3>
              <p style={{ fontSize: 12, color: '#475569', margin: 0 }}>{errorMessage}</p>
              <button
                type="button"
                className="vstore-btn-yellow"
                style={{ marginTop: 8, flex: 'none' }}
                onClick={onRetry}
              >
                Volver a intentar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
