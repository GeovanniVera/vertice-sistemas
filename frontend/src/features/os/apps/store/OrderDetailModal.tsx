import React from 'react';
import { X } from 'lucide-react';
import { StoreOrder } from '../../../../types/simulation';
import { STORE_STATUS_META, formatMxn } from './storeUtils';

interface OrderDetailModalProps {
  order: StoreOrder | null;
  onClose: () => void;
}

/** Read-only order detail modal synchronized with WorldState.storeOrders. */
export const OrderDetailModal: React.FC<OrderDetailModalProps> = ({ order, onClose }) => {
  if (!order) return null;
  const curStep = (STORE_STATUS_META[order.status] || STORE_STATUS_META.PAGADO).stepIndex;

  return (
    <div className="vstore-modal-backdrop">
      <div
        className="vstore-panel"
        style={{ width: '100%', maxWidth: 640, maxHeight: '85vh', overflowY: 'auto' }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid #e5e7eb',
            paddingBottom: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <h3 style={{ margin: 0 }}>Ficha del Pedido · {order.orderId}</h3>
            <span style={{ fontSize: 11, color: '#64748b' }}>
              Estado sincronizado con WorldState (actualización automática por el juego)
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer' }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="vstore-timeline" style={{ marginBottom: 14 }}>
          {['Pagado', 'En tránsito', 'Entregado en Andén B1'].map((lbl, idx) => {
            const done = idx <= curStep;
            return (
              <div
                key={lbl}
                style={{
                  padding: 8,
                  borderRadius: 6,
                  textAlign: 'center',
                  border: `1px solid ${done ? '#34d399' : '#e2e8f0'}`,
                  background: done ? '#ecfdf5' : '#f8fafc',
                  color: done ? '#065f46' : '#94a3b8',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {lbl}
              </div>
            );
          })}
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginBottom: 12 }}>
          <thead>
            <tr style={{ background: '#f1f5f9', textAlign: 'left' }}>
              <th style={{ padding: 6 }}>Producto</th>
              <th style={{ padding: 6, textAlign: 'center' }}>Cant.</th>
              <th style={{ padding: 6, textAlign: 'right' }}>Importe</th>
            </tr>
          </thead>
          <tbody>
            {(order.items || []).map((it) => (
              <tr key={it.sku} style={{ borderBottom: '1px solid #e5e7eb' }}>
                <td style={{ padding: 6 }}>{it.name}</td>
                <td style={{ padding: 6, textAlign: 'center' }}>{it.qty}</td>
                <td style={{ padding: 6, textAlign: 'right', fontWeight: 700 }}>
                  {formatMxn(it.unitPrice * it.qty)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ textAlign: 'right', fontSize: 12 }}>
          <div>Subtotal: {formatMxn(order.totalMxn / 1.16)}</div>
          <div>IVA incluido (16%): {formatMxn(order.totalMxn - order.totalMxn / 1.16)}</div>
          <strong style={{ fontSize: 15, color: '#cc0c39' }}>
            Total Pagado: {formatMxn(order.totalMxn)}
          </strong>
        </div>
      </div>
    </div>
  );
};
