import React from 'react';
import {
  Alert,
  BreakerBox,
  DeviceState,
  Faceplate,
  TicketState,
  UpsUnit,
} from '../../types/simulation';

const T568B_GUIDE = [
  { pin: 1, name: 'B/Naranja', c: '#f97316' },
  { pin: 2, name: 'Naranja', c: '#ea580c' },
  { pin: 3, name: 'B/Verde', c: '#22c55e' },
  { pin: 4, name: 'Azul', c: '#3b82f6' },
  { pin: 5, name: 'B/Azul', c: '#60a5fa' },
  { pin: 6, name: 'Verde', c: '#16a34a' },
  { pin: 7, name: 'B/Marrón', c: '#92400e' },
  { pin: 8, name: 'Marrón', c: '#78350f' },
];

interface TabletAppsViewProps {
  activeApp: 'mapa' | 'alertas' | 'notas' | 'escaner';
  activeFloor: 'B1' | 'P1' | 'P2' | 'P3';
  mapFloor: 'B1' | 'P1' | 'P2' | 'P3';
  onSelectMapFloor: (fl: 'B1' | 'P1' | 'P2' | 'P3') => void;
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  upsUnits: Record<string, UpsUnit>;
  breakerBoxes: Record<string, BreakerBox>;
  playerPos?: { tx: number; ty: number };
  activeTicket?: TicketState | null;
  alerts: Alert[];
  notes: string;
  notesRef: React.RefObject<HTMLTextAreaElement>;
  onNotesChange: (val: string) => void;
}

/**
 * Renders the active inner application inside the SysAdmin Tablet (Map, Alerts, Notes, Net Scanner).
 */
export const TabletAppsView: React.FC<TabletAppsViewProps> = ({
  activeApp,
  activeFloor,
  mapFloor,
  onSelectMapFloor,
  devices,
  faceplates,
  upsUnits,
  breakerBoxes,
  playerPos,
  activeTicket,
  alerts,
  notes,
  notesRef,
  onNotesChange,
}) => {
  if (activeApp === 'mapa') {
    return (
      <div className="vhud-card">
        <div className="vhud-card-title">
          <span>Plano · Piso {mapFloor}</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['B1', 'P1', 'P2', 'P3'] as const).map((fl) => (
              <button
                key={fl}
                type="button"
                className="vhud-btn-mini"
                style={{
                  padding: '3px 6px',
                  fontSize: '9.5px',
                  borderColor: mapFloor === fl ? 'var(--vh-accent)' : undefined,
                  color: mapFloor === fl ? '#fff' : undefined,
                }}
                onClick={() => onSelectMapFloor(fl)}
              >
                {fl}
              </button>
            ))}
          </div>
        </div>
        <svg
          viewBox="0 0 330 240"
          style={{
            width: '100%',
            height: 'auto',
            background: '#070a0f',
            borderRadius: 8,
            border: '1px solid var(--vh-line)',
            marginTop: 4,
          }}
        >
          <rect x="4" y="4" width="322" height="232" fill="none" stroke="#1e293b" strokeWidth="1.5" />
          {Object.values(faceplates)
            .filter((fp) => (fp.floor || 'P1') === mapFloor)
            .map((fp) => (
              <rect
                key={fp.faceplateId}
                x={fp.tx * 10 - 3}
                y={fp.ty * 10 - 3}
                width="6"
                height="6"
                rx="1"
                fill={fp.status === 'INSTALLED' ? '#22d37f' : '#f59e0b'}
              />
            ))}
          {Object.values(breakerBoxes)
            .filter((b) => b.floor === mapFloor)
            .map((b) => (
              <rect key={b.boxId} x={b.tx * 10 - 3} y={b.ty * 10 - 3} width="6" height="6" fill="#eab308" />
            ))}
          {Object.values(upsUnits)
            .filter((u) => u.floor === mapFloor)
            .map((u) => (
              <rect key={u.upsId} x={u.tx * 10 - 4} y={u.ty * 10 - 4} width="8" height="8" fill="#38bdf8" />
            ))}
          {mapFloor === activeFloor && playerPos && (
            <circle cx={playerPos.tx * 10} cy={playerPos.ty * 10} r="5" fill="#facc15" stroke="#070a0f" strokeWidth="1.5" />
          )}
        </svg>
        <div className="vhud-card-sub">
          Tu ubicación (punto amarillo) · Rosetas verdes · UPS cyan · Breakers ámbar.
        </div>
      </div>
    );
  }

  if (activeApp === 'alertas') {
    return (
      <>
        {activeTicket && (
          <div className={`vhud-card${activeTicket.status !== 'RESUELTO' ? ' urgent' : ''}`}>
            <div className="vhud-card-title">
              <span>
                {activeTicket.ticketId} · {activeTicket.title}
              </span>
              <span className={`vhud-badge${activeTicket.status !== 'RESUELTO' ? ' warn' : ''}`}>
                {activeTicket.status}
              </span>
            </div>
            <div className="vhud-card-sub">
              Ventas conectadas: {activeTicket.ventasReachableCount}/{activeTicket.ventasTotalCount}
            </div>
          </div>
        )}
        {alerts.length === 0 ? (
          <div className="vhud-card">
            <div className="vhud-card-title">
              <span>Estado general</span>
              <span className="vhud-badge">OK</span>
            </div>
            <div className="vhud-card-sub">Sin alertas activas en este momento.</div>
          </div>
        ) : (
          alerts
            .slice(-6)
            .reverse()
            .map((a) => (
              <div key={a.alertId} className={`vhud-card${a.severity === 'CRITICAL' ? ' urgent' : ''}`}>
                <div className="vhud-card-title">
                  <span>{a.code}</span>
                  <span className={`vhud-badge${a.severity === 'CRITICAL' ? ' warn' : ''}`}>{a.severity}</span>
                </div>
                <div className="vhud-card-sub">{a.message}</div>
              </div>
            ))
        )}
      </>
    );
  }

  if (activeApp === 'notas') {
    return (
      <>
        <div className="vhud-card">
          <div className="vhud-card-title">
            <span>Notas de campo</span>
            <span className="vhud-badge">LOCAL</span>
          </div>
          <textarea
            ref={notesRef}
            className="vhud-note-area"
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Escribe tus notas técnicas aquí..."
          />
        </div>
        <div className="vhud-card">
          <div className="vhud-card-title">
            <span>Norma RJ45 T568B</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4, font: '500 10px/1.2 monospace' }}>
            {T568B_GUIDE.map((g) => (
              <div key={g.pin} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: g.c, display: 'inline-block' }} />
                <span>
                  {g.pin}. {g.name}
                </span>
              </div>
            ))}
          </div>
        </div>
      </>
    );
  }

  const floorDevices = Object.values(devices).filter((d) => d.floor === activeFloor);
  const floorUpCount = floorDevices.filter((d) => Object.values(d.interfaces || {}).some((i) => i.linkUp)).length;

  return (
    <div className="vhud-card">
      <div className="vhud-card-title">
        <span>Dispositivos · {activeFloor}</span>
        <span className="vhud-badge">
          {floorUpCount}/{floorDevices.length} UP
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 4 }}>
        {floorDevices.map((d) => {
          const eth = d.interfaces?.eth0 || Object.values(d.interfaces || {})[0];
          const up = Boolean(eth?.linkUp);
          return (
            <div
              key={d.deviceId}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                font: '500 10.5px/1.3 monospace',
                color: up ? '#bbf7d0' : 'var(--vh-muted)',
              }}
            >
              <span>{d.deviceId}</span>
              <span>{eth?.ip || 'Sin IP'}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
