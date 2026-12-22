import React from 'react';
import { Play, RotateCcw, ShoppingCart, Trash2 } from 'lucide-react';
import { CatalogItem, WorldState } from '../../../types/simulation';
import { TopologyPanel } from '../../network/TopologyPanel';

interface BrowserWebPagesProps {
  url: string;
  worldState: WorldState;
  catalog: CatalogItem[];
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

/**
 * Renders the simulated intranet/external web application corresponding to a resolved URL.
 */
export const BrowserWebPages: React.FC<BrowserWebPagesProps> = ({
  url,
  worldState,
  catalog,
  onAction,
}) => {
  const host = url.split(':')[0];

  if (host === 'topologia.vertice.local') {
    return (
      <TopologyPanel
        devices={worldState.devices}
        faceplates={worldState.faceplates || {}}
        l1Links={worldState.l1Links}
        powerLinks={worldState.powerLinks}
        upsUnits={worldState.upsUnits || {}}
        pduUnits={worldState.pduUnits || {}}
        breakerBoxes={worldState.breakerBoxes || {}}
        racks={worldState.racks || {}}
        locks={{}}
        currentPlayerId="sysadmin"
        onAction={onAction}
        onOpenTerminal={() => {}}
        onInspectDevice={() => {}}
      />
    );
  }

  if (host === 'ventas.vertice.local' || host === '10.0.100.10') {
    return (
      <div className="webapp-page">
        <h2>Portal Comercial — Ventas Vértice</h2>
        <p className="text-ok">Conexión HTTP 200 OK desde SRV-04 (nginx).</p>
        <p>
          Registros SQL activos en sistema: <strong>{worldState.appRecordCount}</strong>
        </p>
      </div>
    );
  }

  if (host === 'monitoring.vertice.local') {
    return (
      <div className="webapp-page">
        <h3>Monitoreo de Infraestructura</h3>
        {worldState.activeTicket && (
          <div
            className={`ticket-card ${worldState.activeTicket.status === 'RESUELTO' ? 'resolved' : 'active'}`}
          >
            <strong>
              {worldState.activeTicket.ticketId}: {worldState.activeTicket.title}
            </strong>{' '}
            ({worldState.activeTicket.status})
            <div>
              Ventas conectadas: {worldState.activeTicket.ventasReachableCount}/
              {worldState.activeTicket.ventasTotalCount}
            </div>
          </div>
        )}
        <div className="alerts-list">
          {worldState.alerts.map((a) => (
            <div key={a.alertId} className={`alert-row ${a.severity.toLowerCase()}`}>
              <strong>
                [{a.severity}] {a.code}
              </strong>{' '}
              — {a.message}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (host === 'siem.vertice.local') {
    return (
      <div className="webapp-page">
        <h3>SIEM — Correlación de Eventos</h3>
        {worldState.siemIncidents.map((inc) => (
          <div key={inc.incidentId} className="alert-row critical">
            <strong>
              [{inc.severity}] {inc.ruleCode}
            </strong>{' '}
            — {inc.summary}
          </div>
        ))}
        <div className="event-log">
          {worldState.siemLogs
            .slice(-15)
            .reverse()
            .map((l, i) => (
              <div key={i} className="event-line">
                [{l.sourceDeviceId}/{l.logFile}] ({l.timestamp}) {l.message}
              </div>
            ))}
        </div>
      </div>
    );
  }

  if (host === 'nas.vertice.local' || host === 'srv-backup.vertice.local' || host === '10.0.100.20') {
    const nas = worldState.devices['SRV-BACKUP'];
    return (
      <div className="webapp-page">
        <h3>NAS SRV-BACKUP ({nas ? `${nas.diskUsedGb}/${nas.diskTotalGb} GB` : ''})</h3>
        {worldState.backupJobs.map((job) => (
          <div key={job.jobId} className="job-card">
            <span>
              <strong>{job.jobId}</strong> ({job.category}) — {job.lastStatus}
            </span>
            <button className="btn-small" onClick={() => onAction('RUN_BACKUP', { jobId: job.jobId })}>
              <Play size={12} /> Ejecutar
            </button>
          </div>
        ))}
        <h4>Snapshots</h4>
        {worldState.snapshots
          .slice()
          .reverse()
          .map((s) => (
            <div key={s.snapshotId} className="job-card">
              <span>
                {s.snapshotId} ({s.category}) · {s.systemDate}
              </span>
              <button className="btn-small" onClick={() => onAction('RESTORE_SNAPSHOT', { snapshotId: s.snapshotId })}>
                <RotateCcw size={12} /> Restaurar
              </button>
            </div>
          ))}
      </div>
    );
  }

  if (host === 'compras.vertice.com') {
    return (
      <div className="webapp-page">
        <h3>
          <ShoppingCart size={15} /> Tienda Externa de Hardware — Saldo: ${worldState.balanceMxn.toLocaleString()} MXN
        </h3>
        {catalog.map((item) => (
          <div key={item.sku} className="job-card">
            <span>
              <strong>{item.name}</strong> — ${item.unitPrice.toLocaleString()} MXN
            </span>
            <button
              className="btn-small"
              onClick={() => onAction('PURCHASE_ORDER', { items: [{ sku: item.sku, qty: 1 }] })}
            >
              Comprar
            </button>
          </div>
        ))}
        <h4>Libro Contable (Ledger)</h4>
        <div className="event-log">
          {worldState.ledger
            .slice(-8)
            .reverse()
            .map((e) => (
              <div key={e.entryId} className="event-line">
                {e.amount} MXN [{e.category}] {e.referenceId}
              </div>
            ))}
        </div>
      </div>
    );
  }

  if (host === 'almacen.vertice.local') {
    return (
      <div className="webapp-page">
        <h3>Intranet Almacén B1 — Trazabilidad AssetTrace</h3>
        {Object.values(worldState.assetTraces).map((a) => (
          <div key={a.serial} className="job-card">
            <span>
              <strong>{a.serial}</strong> ({a.name}) · {a.status} · {a.currentLocation}
            </span>
            <div className="device-actions">
              {a.status === 'EN_ALMACEN' && (
                <button className="btn-small" onClick={() => onAction('PICKUP_ASSET', { serial: a.serial })}>
                  Recoger
                </button>
              )}
              {a.status !== 'DESECHADO' && a.status !== 'INSTALADO' && (
                <button className="btn-small" onClick={() => onAction('DISPOSE_ASSET', { serial: a.serial })}>
                  <Trash2 size={12} /> Baja
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="webapp-page">
      <h3>200 OK — {url}</h3>
      <p>Servidor web respondiendo correctamente.</p>
    </div>
  );
};
