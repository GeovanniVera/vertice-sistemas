import React, { useMemo, useState } from 'react';
import { History, MapPin, PackageCheck, Search, Trash2, Warehouse, X } from 'lucide-react';
import { AssetTrace, WorldState } from '../../../types/simulation';
import './AlmacenTracePage.css';

interface AlmacenTracePageProps {
  worldState: WorldState;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

const STATUS_STYLE: Record<string, { label: string; bg: string; color: string }> = {
  EN_TRANSITO: { label: 'En Tránsito', bg: '#fef08a', color: '#854d0e' },
  EN_ANDEN: { label: 'En Andén B1', bg: '#cffafe', color: '#155e75' },
  EN_ALMACEN: { label: 'En Almacén', bg: '#d1fae5', color: '#065f46' },
  EN_MOCHILA: { label: 'En Mochila', bg: '#fef3c7', color: '#92400e' },
  EN_CARRITO: { label: 'En Diablito', bg: '#ffedd5', color: '#9a3412' },
  EN_MANO: { label: 'En Manos', bg: '#fde68a', color: '#78350f' },
  EN_MANTENIMIENTO: { label: 'En Taller', bg: '#e0e7ff', color: '#3730a3' },
  DANADO: { label: 'Dañado', bg: '#fecaca', color: '#991b1b' },
  INSTALADO: { label: 'Instalado', bg: '#dbeafe', color: '#1e40af' },
  EN_BASURERO: { label: 'En E-Waste', bg: '#fecaca', color: '#991b1b' },
  EN_TRASLADO_EWASTE: { label: 'Traslado E-Waste', bg: '#fed7aa', color: '#9a3412' },
  DESECHADO: { label: 'Trash / Baja', bg: '#fee2e2', color: '#991b1b' },
};

const TRANSIT_STATUSES = new Set([
  'EN_MANO',
  'EN_MOCHILA',
  'EN_CARRITO',
  'EN_MANTENIMIENTO',
  'EN_ANDEN',
  'EN_TRASLADO_EWASTE',
]);

const getStatusStyle = (status: string) =>
  STATUS_STYLE[status] || { label: status, bg: '#e2e8f0', color: '#334155' };

const FILTER_STATUSES = [
  'TODOS',
  'EN_TRANSITO',
  'EN_ANDEN',
  'EN_ALMACEN',
  'EN_MOCHILA',
  'EN_CARRITO',
  'EN_MANO',
  'EN_MANTENIMIENTO',
  'INSTALADO',
  'EN_BASURERO',
  'DESECHADO',
] as const;

export const AlmacenTracePage: React.FC<AlmacenTracePageProps> = ({
  worldState,
  onAction,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('TODOS');
  const [drawerSerial, setDrawerSerial] = useState<string | null>(null);

  const allTraces = useMemo(
    () =>
      Object.values(worldState.assetTraces || {}).sort((a, b) =>
        b.serial.localeCompare(a.serial)
      ),
    [worldState.assetTraces]
  );

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { TODOS: allTraces.length, EN_TRANSITO: 0 };
    allTraces.forEach((t) => {
      counts[t.status] = (counts[t.status] || 0) + 1;
      if (TRANSIT_STATUSES.has(t.status)) {
        counts.EN_TRANSITO += 1;
      }
    });
    return counts;
  }, [allTraces]);

  const filteredTraces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTraces.filter((t) => {
      const matchStatus =
        statusFilter === 'TODOS' ||
        (statusFilter === 'EN_TRANSITO' ? TRANSIT_STATUSES.has(t.status) : t.status === statusFilter);
      const matchQ =
        !q ||
        t.serial.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.sku.toLowerCase().includes(q) ||
        t.currentLocation.toLowerCase().includes(q) ||
        (t.orderId || '').toLowerCase().includes(q) ||
        (t.shelfCode || '').toLowerCase().includes(q);
      return matchStatus && matchQ;
    });
  }, [allTraces, statusFilter, searchQuery]);

  const selectedTrace: AssetTrace | null = useMemo(
    () => (drawerSerial ? worldState.assetTraces?.[drawerSerial] || null : null),
    [worldState.assetTraces, drawerSerial]
  );

  return (
    <div className="valm-root">
      <header className="valm-header">
        <div className="valm-title-wrap">
          <Warehouse size={20} color="#38bdf8" />
          <div>
            <h2 className="valm-title">vertice.almacen.local · Trazabilidad de Activos</h2>
            <div className="valm-sub">
              Ubicación actual e historial completo (Andén → Almacén → Taller → Estación / Trash)
            </div>
          </div>
        </div>
        <span style={{ fontSize: 11, color: '#cbd5e1' }}>
          Total activos registrados: <strong>{allTraces.length}</strong>
        </span>
      </header>

      <div className="valm-body">
        {/* Toolbar de búsqueda y filtros */}
        <div className="valm-toolbar">
          <div className="valm-search-row">
            <div className="valm-search-box">
              <Search size={14} color="#64748b" />
              <input
                type="text"
                className="valm-search-input"
                placeholder="Buscar por serial, nombre, SKU, orden o ubicación (ej. Andén, A1_G1, PC-VENTAS...)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="valm-chips">
            {FILTER_STATUSES.map((st) => {
              const count = statusCounts[st] || 0;
              const label = st === 'TODOS' ? 'Todos' : getStatusStyle(st).label;
              return (
                <button
                  key={st}
                  type="button"
                  className={`valm-chip${statusFilter === st ? ' active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Tabla principal: dónde están hoy */}
        <div className="valm-table-wrap">
          <table className="valm-table">
            <thead>
              <tr>
                <th>Serial</th>
                <th>Componente / SKU</th>
                <th>Estado</th>
                <th>Ubicación Hoy</th>
                <th>Orden</th>
                <th style={{ textAlign: 'right' }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filteredTraces.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: '#64748b' }}>
                    No hay activos que coincidan con el filtro actual.
                  </td>
                </tr>
              ) : (
                filteredTraces.map((trace) => {
                  const st = getStatusStyle(trace.status);
                  const isSel = drawerSerial === trace.serial;
                  return (
                    <tr
                      key={trace.serial}
                      className={isSel ? 'selected' : undefined}
                      onClick={() => setDrawerSerial(trace.serial)}
                    >
                      <td className="valm-serial">{trace.serial}</td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{trace.name}</div>
                        <div style={{ fontSize: 10.5, color: '#64748b' }}>{trace.sku}</div>
                      </td>
                      <td>
                        <span
                          className="valm-badge"
                          style={{ background: st.bg, color: st.color }}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <MapPin size={12} color="#0284c7" />
                          <span>{trace.currentLocation}</span>
                        </div>
                        {trace.shelfCode && (
                          <div style={{ fontSize: 10.5, color: '#64748b', marginLeft: 17 }}>
                            Gabeta {trace.shelfCode}
                            {trace.shelfLevel ? ` · Nivel ${trace.shelfLevel}` : ''}
                          </div>
                        )}
                      </td>
                      <td style={{ fontFamily: 'monospace', fontSize: 11 }}>{trace.orderId || '—'}</td>
                      <td
                        style={{ textAlign: 'right', whiteSpace: 'nowrap' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="valm-btn valm-btn-primary"
                            onClick={() => setDrawerSerial(trace.serial)}
                          >
                            <History size={12} /> Trazar
                          </button>
                          {trace.status === 'EN_ALMACEN' && (
                            <button
                              type="button"
                              className="valm-btn"
                              onClick={() => onAction('PICKUP_ASSET', { serial: trace.serial })}
                            >
                              <PackageCheck size={12} /> Recoger
                            </button>
                          )}
                          {!['DESECHADO', 'INSTALADO', 'EN_BASURERO', 'EN_TRASLADO_EWASTE', 'EN_MANO'].includes(trace.status) && (
                            <button
                              type="button"
                              className="valm-btn valm-btn-danger"
                              onClick={() => onAction('DISPOSE_ASSET', { serial: trace.serial })}
                            >
                              <Trash2 size={12} /> Baja
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Drawer derecho: historial completo de dónde estuvo */}
      {selectedTrace && (
        <div className="valm-drawer-backdrop" onClick={() => setDrawerSerial(null)}>
          <aside className="valm-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="valm-drawer-head">
              <div>
                <div style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700 }}>
                  HISTORIAL DE TRAZABILIDAD
                </div>
                <div style={{ fontWeight: 800, fontSize: 14, fontFamily: 'monospace' }}>
                  {selectedTrace.serial}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerSerial(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#cbd5e1',
                  cursor: 'pointer',
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="valm-drawer-body">
              <div className="valm-info-card">
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Componente</span>
                  <strong>{selectedTrace.name}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>SKU / Slot</span>
                  <strong>
                    {selectedTrace.sku} ({selectedTrace.slot})
                  </strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Ubicación Hoy</span>
                  <strong style={{ color: '#0284c7' }}>{selectedTrace.currentLocation}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Estado Actual</span>
                  <strong>{getStatusStyle(selectedTrace.status).label}</strong>
                </div>
              </div>

              <div>
                <h4 style={{ margin: '0 0 10px', fontSize: 12.5, color: '#334155' }}>
                  Recorrido histórico ({selectedTrace.history?.length || 0} eventos)
                </h4>
                {!selectedTrace.history || selectedTrace.history.length === 0 ? (
                  <p style={{ color: '#64748b', fontSize: 12 }}>Sin eventos registrados.</p>
                ) : (
                  <div className="valm-timeline">
                    {selectedTrace.history.map((ev, idx) => (
                      <div key={idx} className="valm-tl-item">
                        <span className="valm-tl-dot" />
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 11,
                            color: '#64748b',
                            marginBottom: 2,
                          }}
                        >
                          <strong style={{ color: '#0f172a' }}>{ev.type}</strong>
                          <span>Tick #{ev.tick}</span>
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#0284c7' }}>
                          {ev.location}
                        </div>
                        <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                          {ev.note} · <span style={{ color: '#64748b' }}>Actor: {ev.actor}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
