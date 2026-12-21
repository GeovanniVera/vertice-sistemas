import React from 'react';
import { Package, Truck, X } from 'lucide-react';
import { AssetTrace, PlayerInventory, StoreOrder } from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';

interface WarehouseModalProps {
  orders: StoreOrder[];
  assetTraces: Record<string, AssetTrace>;
  inventory?: PlayerInventory | null;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

export const WarehouseModal: React.FC<WarehouseModalProps> = ({
  orders,
  assetTraces,
  inventory,
  onAction,
  onClose,
}) => {
  useEscapeToClose(onClose);
  const inWarehouse = Object.values(assetTraces).filter((a) => a.status === 'EN_ALMACEN');

  return (
    <div className="modal-backdrop" style={{ zIndex: 1000 }} onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 560, width: '92vw', background: '#0d0f10', border: '1px solid #2a3137' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ borderBottom: '1px solid #20262b' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#38bdf8',
              }}
            >
              <Package size={18} />
            </div>
            <div>
              <h3 className="mm-mono" style={{ margin: 0, fontSize: '0.96rem', color: '#f1f5f9' }}>
                ALMACÉN · RECEPCIÓN DE PEDIDOS (B1)
              </h3>
              <p className="mm-mono" style={{ margin: '2px 0 0', fontSize: '0.72rem', color: '#94a3b8' }}>
                Manos: <strong style={{ color: '#e2e8f0' }}>{inventory?.handsDeviceId || 'Vacías'}</strong> · Mochila:{' '}
                <strong style={{ color: '#e2e8f0' }}>{inventory?.bagSerials?.length ?? 0}</strong> piezas
              </p>
            </div>
          </div>
          <button className="btn-secondary" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '62vh', overflowY: 'auto' }}>
          {orders.length > 0 && (
            <div>
              <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8', marginBottom: 6 }}>
                ÓRDENES RECIENTES ({orders.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {orders.slice(-4).reverse().map((o) => (
                  <div
                    key={o.orderId}
                    className="mm-mono"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '7px 10px',
                      background: '#13171a',
                      border: '1px solid #242b30',
                      borderRadius: 6,
                      fontSize: '0.74rem',
                      color: '#cbd5e1',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Truck size={13} color={o.status === 'ENTREGADO_ALMACEN' ? '#4ade80' : '#fbbf24'} />
                      {o.orderId} · ${o.totalMxn.toLocaleString()} MXN
                    </span>
                    <span style={{ color: o.status === 'ENTREGADO_ALMACEN' ? '#4ade80' : '#fbbf24', fontWeight: 700 }}>
                      {o.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8', marginBottom: 6 }}>
              DISPONIBLE EN ESTANTERÍA ({inWarehouse.length})
            </div>
            {inWarehouse.length === 0 ? (
              <div className="mm-mono" style={{ fontSize: '0.78rem', color: '#64748b', padding: '10px 0' }}>
                No hay entregas pendientes en el almacén. Compra piezas desde el Portal Tienda en tu PC.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {inWarehouse.map((asset) => {
                  const isHeavy = asset.slot === 'pc' || asset.slot === 'monitor';
                  const handsBusy = isHeavy && Boolean(inventory?.handsDeviceId);
                  return (
                    <div
                      key={asset.serial}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 10px',
                        background: '#111417',
                        border: '1px solid #242b30',
                        borderRadius: 6,
                      }}
                    >
                      <div className="mm-mono">
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#f1f5f9' }}>
                          {asset.name}{' '}
                          <span
                            style={{
                              fontSize: '0.66rem',
                              padding: '1px 5px',
                              borderRadius: 4,
                              marginLeft: 4,
                              background: isHeavy ? 'rgba(245, 158, 11, 0.16)' : 'rgba(56, 189, 248, 0.14)',
                              color: isHeavy ? '#fbbf24' : '#38bdf8',
                            }}
                          >
                            {isHeavy ? 'MANOS (Pesado)' : 'MOCHILA'}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                          Serial: {asset.serial} · Slot: {asset.slot}
                        </div>
                      </div>
                      <button
                        className="btn-primary"
                        style={{ fontSize: '0.73rem', padding: '6px 10px' }}
                        disabled={handsBusy}
                        onClick={() => onAction('PICKUP_ASSET', { serial: asset.serial })}
                        title={handsBusy ? 'Tus manos ya están ocupadas' : undefined}
                      >
                        {isHeavy ? 'Cargar en Manos' : 'Guardar en Mochila'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
