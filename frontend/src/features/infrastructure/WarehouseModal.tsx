import React, { useState } from 'react';
import { Package, Truck, X } from 'lucide-react';
import { AssetTrace, PlayerInventory, StoreOrder } from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';
import { WAREHOUSE_SHELVES } from '../world/interactions';

interface WarehouseModalProps {
  orders: StoreOrder[];
  assetTraces: Record<string, AssetTrace>;
  inventory?: PlayerInventory | null;
  initialShelfCode?: string;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

export const WarehouseModal: React.FC<WarehouseModalProps> = ({
  orders,
  assetTraces,
  inventory,
  initialShelfCode,
  onAction,
  onClose,
}) => {
  useEscapeToClose(onClose);

  const [selectedShelf, setSelectedShelf] = useState<string>(initialShelfCode || 'A2_G1');
  const [activeWarehouse, setActiveWarehouse] = useState<'A1' | 'A2'>(
    selectedShelf.startsWith('A1') ? 'A1' : 'A2'
  );

  const inWarehouse = Object.values(assetTraces).filter((a) => a.status === 'EN_ALMACEN');
  const shelvesInTab = WAREHOUSE_SHELVES.filter((s) => s.warehouse === activeWarehouse);

  const carriedSerials: string[] = [
    ...(inventory?.handsDeviceId && assetTraces[inventory.handsDeviceId]?.status === 'EN_MANO'
      ? [inventory.handsDeviceId]
      : []),
    ...(inventory?.bagSerials || []).filter((s) => assetTraces[s]?.status === 'EN_MANO'),
  ];

  // Items assigned to selectedShelf (fallback unassigned items into A2_G1 slots)
  const shelfAssets = inWarehouse.filter((a) => {
    if (a.shelfCode) return a.shelfCode === selectedShelf;
    return selectedShelf === 'A2_G1';
  });

  const getSlotAsset = (level: number, slot: number): AssetTrace | undefined => {
    const exact = shelfAssets.find((a) => a.shelfLevel === level && a.shelfSlot === slot);
    if (exact) return exact;
    if (selectedShelf === 'A2_G1') {
      const unassigned = shelfAssets.filter((a) => !a.shelfCode);
      const flatIdx = (level - 1) * 3 + (slot - 1);
      return unassigned[flatIdx];
    }
    return undefined;
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 1000 }} onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 740, width: '94vw', background: '#0d0f10', border: '1px solid #2a3137' }}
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
                ALMACÉN B1 · GABETA {selectedShelf} (4 REPISAS × 3 CAJAS)
              </h3>
              <p className="mm-mono" style={{ margin: '2px 0 0', fontSize: '0.72rem', color: '#94a3b8' }}>
                Total en almacén: <strong style={{ color: '#4ade80' }}>{inWarehouse.length}</strong> · Mochila:{' '}
                <strong style={{ color: '#e2e8f0' }}>{inventory?.bagSerials?.length ?? 0}</strong> · Carrito:{' '}
                <strong style={{ color: '#facc15' }}>{(inventory?.cartSerials?.length ?? 0) + (inventory?.cartDeviceIds?.length ?? 0)}</strong>
              </p>
            </div>
          </div>
          <button className="btn-secondary" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '72vh', overflowY: 'auto' }}>
          {/* Warehouse A1 / A2 tabs + 15 Gabeta selector */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['A1', 'A2'] as const).map((wh) => (
                  <button
                    key={wh}
                    className={activeWarehouse === wh ? 'btn-primary mm-mono' : 'btn-secondary mm-mono'}
                    style={{ fontSize: '0.74rem', padding: '4px 10px' }}
                    onClick={() => {
                      setActiveWarehouse(wh);
                      setSelectedShelf(`${wh}_G1`);
                    }}
                  >
                    Almacén {wh === 'A1' ? '1 (A1)' : '2 (A2)'}
                  </button>
                ))}
              </div>
              {carriedSerials.length > 0 && (
                <button
                  className="btn-primary mm-mono"
                  style={{ fontSize: '0.73rem', padding: '5px 10px' }}
                  onClick={() => onAction('STORE_TO_WAREHOUSE', { shelfCode: selectedShelf })}
                >
                  Guardar {carriedSerials.length} pieza(s) en {selectedShelf}
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 5 }}>
              {shelvesInTab.map((sh) => {
                const count = inWarehouse.filter((a) => (a.shelfCode || 'A2_G1') === sh.code).length;
                const isSel = selectedShelf === sh.code;
                return (
                  <button
                    key={sh.code}
                    className="mm-mono"
                    onClick={() => setSelectedShelf(sh.code)}
                    style={{
                      padding: '5px 6px',
                      borderRadius: 6,
                      border: `1px solid ${isSel ? '#38bdf8' : count > 0 ? '#22c55e55' : '#262d34'}`,
                      background: isSel ? 'rgba(56, 189, 248, 0.16)' : '#13171a',
                      color: isSel ? '#7dd3fc' : count > 0 ? '#86efac' : '#94a3b8',
                      fontSize: '0.7rem',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <strong>{sh.code}</strong>
                    <span>{count}/12</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Gabeta: 4 Repisas x 3 Cajas */}
          <div
            style={{
              background: '#111518',
              border: '2px solid #334155',
              borderRadius: 8,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {[4, 3, 2, 1].map((level) => (
              <div
                key={level}
                style={{
                  borderBottom: level > 1 ? '3px solid #475569' : 'none',
                  paddingBottom: level > 1 ? 8 : 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div className="mm-mono" style={{ fontSize: '0.68rem', color: '#64748b' }}>
                  REPISA {level}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                  {[1, 2, 3].map((slot) => {
                    const asset = getSlotAsset(level, slot);
                    const isHeavy = asset && (asset.slot === 'pc' || asset.slot === 'monitor');
                    const handsBusy = isHeavy && Boolean(inventory?.handsDeviceId);
                    return (
                      <div
                        key={slot}
                        style={{
                          minHeight: 62,
                          borderRadius: 6,
                          padding: '6px 8px',
                          background: asset ? '#1a2026' : '#0b0e11',
                          border: `1px ${asset ? 'solid #d9770688' : 'dashed #2a3137'}`,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: 4,
                        }}
                      >
                        <div className="mm-mono" style={{ fontSize: '0.66rem', color: '#64748b', display: 'flex', justifyContent: 'space-between' }}>
                          <span>Caja {slot}</span>
                          {asset && <span style={{ color: '#fbbf24' }}>{asset.serial}</span>}
                        </div>
                        {asset ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                              <img src="/sprites/npcs/caja_arriba.png" alt="Caja" width={22} height={22} style={{ imageRendering: 'pixelated' }} />
                              <span className="mm-mono" style={{ fontSize: '0.7rem', color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {asset.name}
                              </span>
                            </div>
                            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                              <button
                                className="btn-primary mm-mono"
                                disabled={handsBusy}
                                style={{ fontSize: '0.64rem', padding: '3px 5px' }}
                                onClick={() => onAction('PICKUP_ASSET', { serial: asset.serial })}
                              >
                                {handsBusy ? 'Manos' : 'Mochila'}
                              </button>
                              {!isHeavy && (
                                <button
                                  className="btn-secondary mm-mono"
                                  style={{ fontSize: '0.64rem', padding: '3px 5px' }}
                                  onClick={() => onAction('TRANSFER_ASSET', { from: 'WAREHOUSE', to: 'CART', serial: asset.serial })}
                                >
                                  Carrito
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="mm-mono" style={{ fontSize: '0.68rem', color: '#475569', textAlign: 'center', padding: '6px 0' }}>
                            Espacio libre
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Quick Transfer: Mochila <-> Carrito <-> Gabeta */}
          {((inventory?.bagSerials?.length ?? 0) > 0 || (inventory?.cartSerials?.length ?? 0) > 0) && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div style={{ background: '#11161b', border: '1px solid #222a33', borderRadius: 6, padding: 8 }}>
                <div className="mm-mono" style={{ fontSize: '0.68rem', color: '#38bdf8', fontWeight: 700, marginBottom: 4 }}>
                  MOCHILA ({inventory?.bagSerials?.length ?? 0})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 110, overflowY: 'auto' }}>
                  {(inventory?.bagSerials || []).map((ser) => (
                    <div key={ser} className="mm-mono" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.66rem', color: '#cbd5e1', gap: 4 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{assetTraces[ser]?.name || ser}</span>
                      <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
                        <button className="btn-secondary mm-mono" style={{ fontSize: '0.6rem', padding: '2px 5px' }} onClick={() => onAction('TRANSFER_ASSET', { from: 'BAG', to: 'WAREHOUSE', serial: ser, shelfCode: selectedShelf })}>
                          → {selectedShelf}
                        </button>
                        <button className="btn-secondary mm-mono" style={{ fontSize: '0.6rem', padding: '2px 5px' }} onClick={() => onAction('TRANSFER_ASSET', { from: 'BAG', to: 'CART', serial: ser })}>
                          → Carrito
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ background: '#11161b', border: '1px solid #222a33', borderRadius: 6, padding: 8 }}>
                <div className="mm-mono" style={{ fontSize: '0.68rem', color: '#facc15', fontWeight: 700, marginBottom: 4 }}>
                  CARRITO ({inventory?.cartSerials?.length ?? 0})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 110, overflowY: 'auto' }}>
                  {(inventory?.cartSerials || []).map((ser) => (
                    <div key={ser} className="mm-mono" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.66rem', color: '#cbd5e1', gap: 4 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{assetTraces[ser]?.name || ser}</span>
                      <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
                        <button className="btn-secondary mm-mono" style={{ fontSize: '0.6rem', padding: '2px 5px' }} onClick={() => onAction('TRANSFER_ASSET', { from: 'CART', to: 'WAREHOUSE', serial: ser, shelfCode: selectedShelf })}>
                          → {selectedShelf}
                        </button>
                        <button className="btn-secondary mm-mono" style={{ fontSize: '0.6rem', padding: '2px 5px' }} onClick={() => onAction('TRANSFER_ASSET', { from: 'CART', to: 'BAG', serial: ser })}>
                          → Mochila
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {orders.length > 0 && (
            <div>
              <div className="mm-mono" style={{ fontSize: '0.7rem', color: '#94a3b8', marginBottom: 4 }}>
                ÓRDENES RECIENTES ({orders.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {orders.slice(-3).reverse().map((o) => (
                  <div
                    key={o.orderId}
                    className="mm-mono"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '5px 8px',
                      background: '#13171a',
                      border: '1px solid #242b30',
                      borderRadius: 6,
                      fontSize: '0.7rem',
                      color: '#cbd5e1',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Truck size={12} color={o.status === 'ENTREGADO_ALMACEN' ? '#4ade80' : '#fbbf24'} />
                      {o.orderId} · {o.deliveryLocation}
                    </span>
                    <span style={{ color: o.status === 'ENTREGADO_ALMACEN' ? '#4ade80' : '#fbbf24', fontWeight: 700 }}>
                      {o.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
