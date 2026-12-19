import React, { useState } from 'react';
import {
  Alert,
  AssetTrace,
  BackupJob,
  BackupSnapshot,
  CatalogItem,
  DeviceState,
  LedgerEntry,
  MetricSample,
  SiemIncident,
  SiemLogEntry,
  StoreOrder,
  TicketState,
} from '../../types/simulation';
import { AlertTriangle, CheckCircle2, Activity, HardDrive, ShieldAlert, Play, RotateCcw, ShoppingCart, Package, Trash2 } from 'lucide-react';

interface MonitoringPanelProps {
  ticket: TicketState | null;
  alerts: Alert[];
  metrics: Record<string, MetricSample>;
  eventLog: string[];
  nasDevice?: DeviceState;
  appRecordCount: number;
  backupJobs: BackupJob[];
  snapshots: BackupSnapshot[];
  siemLogs: SiemLogEntry[];
  siemIncidents: SiemIncident[];
  balanceMxn: number;
  catalog: CatalogItem[];
  ledger: LedgerEntry[];
  storeOrders: StoreOrder[];
  assetTraces: Record<string, AssetTrace>;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const MonitoringPanel: React.FC<MonitoringPanelProps> = ({
  ticket,
  alerts,
  metrics,
  eventLog,
  nasDevice,
  appRecordCount,
  backupJobs,
  snapshots,
  siemLogs,
  siemIncidents,
  balanceMxn,
  catalog,
  ledger,
  storeOrders,
  assetTraces,
  onAction,
}) => {
  const [tab, setTab] = useState<'monitoring' | 'backups' | 'siem' | 'store' | 'warehouse'>('monitoring');

  return (
    <div className="panel monitoring-panel">
      <div className="panel-header">
        <div className="tab-bar">
          <button
            className={`tab-btn ${tab === 'monitoring' ? 'active' : ''}`}
            onClick={() => setTab('monitoring')}
          >
            <Activity size={14} /> Monitoreo ({alerts.length})
          </button>
          <button
            className={`tab-btn ${tab === 'backups' ? 'active' : ''}`}
            onClick={() => setTab('backups')}
          >
            <HardDrive size={14} /> Backups NAS ({snapshots.length})
          </button>
          <button
            className={`tab-btn ${tab === 'siem' ? 'active' : ''}`}
            onClick={() => setTab('siem')}
          >
            <ShieldAlert size={14} /> SIEM ({siemIncidents.length})
          </button>
          <button
            className={`tab-btn ${tab === 'store' ? 'active' : ''}`}
            onClick={() => setTab('store')}
          >
            <ShoppingCart size={14} /> Tienda
          </button>
          <button
            className={`tab-btn ${tab === 'warehouse' ? 'active' : ''}`}
            onClick={() => setTab('warehouse')}
          >
            <Package size={14} /> Almacén ({Object.keys(assetTraces).length})
          </button>
        </div>
      </div>

      {tab === 'monitoring' && (
        <>
          {ticket && (
            <div className={`ticket-card ${ticket.status === 'RESUELTO' ? 'resolved' : 'active'}`}>
              <div className="ticket-top">
                <span className="ticket-id">
                  {ticket.status === 'RESUELTO' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                  {ticket.ticketId} — {ticket.title}
                </span>
                <span className="ticket-badge">
                  {ticket.status} · +{ticket.rewardMxn.toLocaleString()} MXN
                </span>
              </div>
              <p className="ticket-desc">{ticket.description}</p>
              <div className="ticket-progress">
                Estaciones Ventas alcanzando <code>ventas.vertice.local</code>:{' '}
                <strong>{ticket.ventasReachableCount} / {ticket.ventasTotalCount}</strong>
              </div>
            </div>
          )}

          <div className="section-subtitle">Alertas Activas ({alerts.length})</div>
          <div className="alerts-list">
            {alerts.length === 0 ? (
              <div className="empty-state">Sin alertas críticas. Infraestructura nominal.</div>
            ) : (
              alerts.map((a) => (
                <div key={a.alertId} className={`alert-row ${a.severity.toLowerCase()}`}>
                  <span className="alert-code">[{a.severity}] {a.code}</span>
                  <span>{a.message}</span>
                </div>
              ))
            )}
          </div>

          <div className="section-subtitle">Métricas por Dispositivo</div>
          <div className="metrics-table-wrap">
            <table className="metrics-table">
              <thead>
                <tr>
                  <th>Equipo</th>
                  <th>Enlace</th>
                  <th>CPU</th>
                  <th>RAM</th>
                  <th>Temp</th>
                </tr>
              </thead>
              <tbody>
                {Object.values(metrics).map((m) => (
                  <tr key={m.deviceId}>
                    <td>{m.deviceId}</td>
                    <td className={m.linkHealthy ? 'text-ok' : 'text-err'}>
                      {m.linkHealthy ? 'UP' : 'DOWN'}
                    </td>
                    <td>{m.cpuLoadPct}%</td>
                    <td>{m.ramUsedMb} MB</td>
                    <td>{m.cpuTempC.toFixed(1)}°C</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="section-subtitle">Bitácora de Eventos</div>
          <div className="event-log">
            {eventLog.slice(-8).reverse().map((line, idx) => (
              <div key={idx} className="event-line">{line}</div>
            ))}
          </div>
        </>
      )}

      {tab === 'backups' && (
        <div className="tab-content">
          <div className="nas-summary">
            <div>
              <strong>NAS SRV-BACKUP:</strong>{' '}
              {nasDevice ? `${nasDevice.diskUsedGb} / ${nasDevice.diskTotalGb} GB usados` : 'No disponible'}
            </div>
            <div>
              <strong>Registros SQL vivos (Ventas):</strong> {appRecordCount}
            </div>
          </div>

          <div className="section-subtitle">Trabajos de Respaldo (cron)</div>
          <div className="alerts-list">
            {backupJobs.map((job) => (
              <div key={job.jobId} className="job-card">
                <div>
                  <strong>{job.jobId}</strong> ({job.category}) · {job.sourceDeviceId} → {job.targetNasId}
                  <div className="device-meta">
                    Estado: <span className={job.lastStatus === 'OK' ? 'text-ok' : 'text-err'}>{job.lastStatus}</span> · Retención: {job.retentionCount} · {job.estimatedSizeGb} GB
                  </div>
                </div>
                <button
                  className="btn-small"
                  onClick={() => onAction('RUN_BACKUP', { jobId: job.jobId })}
                >
                  <Play size={12} /> Ejecutar
                </button>
              </div>
            ))}
          </div>

          <div className="section-subtitle">Snapshots Guardados ({snapshots.length})</div>
          <div className="alerts-list">
            {snapshots.length === 0 ? (
              <div className="empty-state">No hay snapshots aún. Ejecuta un respaldo manual o espera el ciclo cron.</div>
            ) : (
              snapshots
                .slice()
                .reverse()
                .map((snap) => (
                  <div key={snap.snapshotId} className="job-card">
                    <div>
                      <strong>{snap.snapshotId}</strong> ({snap.category})
                      <div className="device-meta">
                        Fecha: {snap.systemDate} · {snap.sizeGb} GB {snap.category === 'sql' ? `· ${snap.savedAppRecordCount} registros` : ''}
                      </div>
                    </div>
                    <button
                      className="btn-small"
                      onClick={() => onAction('RESTORE_SNAPSHOT', { snapshotId: snap.snapshotId })}
                    >
                      <RotateCcw size={12} /> Restaurar
                    </button>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {tab === 'siem' && (
        <div className="tab-content">
          <div className="section-subtitle">Incidentes Correlacionados ({siemIncidents.length})</div>
          <div className="alerts-list">
            {siemIncidents.length === 0 ? (
              <div className="empty-state">Sin incidentes correlacionados en el SIEM.</div>
            ) : (
              siemIncidents.map((inc) => (
                <div key={inc.incidentId} className="alert-row critical">
                  <span className="alert-code">[{inc.severity}] {inc.ruleCode} ({inc.sourceDeviceId})</span>
                  <span>{inc.summary}</span>
                </div>
              ))
            )}
          </div>

          <div className="section-subtitle">Logs Centralizados (siem-agent)</div>
          <div className="event-log">
            {siemLogs.slice(-20).reverse().map((l, idx) => (
              <div key={idx} className="event-line">
                <strong>[{l.sourceDeviceId} / {l.logFile}]</strong> ({l.timestamp}) {l.message}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'store' && (
        <div className="tab-content">
          <div className="nas-summary">
            <div><strong>Presupuesto TI:</strong> ${balanceMxn.toLocaleString()} MXN</div>
            <div className="device-meta">Requiere salida a Internet desde PC-TI-01 (ROUTER-06 activo).</div>
          </div>

          <div className="section-subtitle">Catálogo de Hardware (Compras Externas)</div>
          <div className="alerts-list">
            {catalog.map((item) => (
              <div key={item.sku} className="job-card">
                <div>
                  <strong>{item.name}</strong>
                  <div className="device-meta">${item.unitPrice.toLocaleString()} MXN · ranura: {item.slot}</div>
                </div>
                <button
                  className="btn-small"
                  onClick={() =>
                    onAction('PURCHASE_ORDER', { items: [{ sku: item.sku, qty: 1 }] })
                  }
                >
                  Comprar
                </button>
              </div>
            ))}
          </div>

          <div className="section-subtitle">Libro Contable (Ledger)</div>
          <div className="event-log">
            {ledger.length === 0 ? (
              <div className="empty-state">Sin movimientos contables aún.</div>
            ) : (
              ledger.slice().reverse().map((e) => (
                <div key={e.entryId} className="event-line">
                  <strong className={e.amount >= 0 ? 'text-ok' : 'text-err'}>
                    {e.amount >= 0 ? `+${e.amount}` : e.amount} MXN
                  </strong>{' '}
                  [{e.category}] {e.referenceId} — {e.note}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'warehouse' && (
        <div className="tab-content">
          <div className="section-subtitle">Órdenes de Compra ({storeOrders.length})</div>
          <div className="alerts-list">
            {storeOrders.slice().reverse().map((ord) => (
              <div key={ord.orderId} className="job-card">
                <div>
                  <strong>{ord.orderId}</strong> — ${ord.totalMxn.toLocaleString()} MXN
                  <div className="device-meta">Estado: {ord.status} · {ord.deliveryLocation}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="section-subtitle">Trazabilidad AssetTrace ({Object.keys(assetTraces).length})</div>
          <div className="alerts-list">
            {Object.values(assetTraces).length === 0 ? (
              <div className="empty-state">Sin piezas registradas en Almacén B1 todavía.</div>
            ) : (
              Object.values(assetTraces).map((a) => (
                <div key={a.serial} className="job-card">
                  <div>
                    <strong>{a.serial}</strong> ({a.name})
                    <div className="device-meta">
                      Estado: <strong>{a.status}</strong> · Ubicación: {a.currentLocation} · Eventos: {a.history.length}
                    </div>
                  </div>
                  <div className="device-actions">
                    {a.status === 'EN_ALMACEN' && (
                      <button
                        className="btn-small"
                        onClick={() => onAction('PICKUP_ASSET', { serial: a.serial })}
                      >
                        Recoger
                      </button>
                    )}
                    {a.status !== 'DESECHADO' && a.status !== 'INSTALADO' && (
                      <button
                        className="btn-small"
                        onClick={() => onAction('DISPOSE_ASSET', { serial: a.serial })}
                        title="Enviar a Bajas (E-Waste)"
                      >
                        <Trash2 size={12} /> Baja
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
