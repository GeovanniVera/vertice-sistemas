import React, { useMemo, useState } from 'react';
import { Globe, Layers, Route, Terminal, Trash2 } from 'lucide-react';
import { DeviceState, NetInterface } from '../../../types/simulation';

interface RouterL3PanelProps {
  dev: DeviceState;
  isPowered: boolean;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onOpenConsole?: (deviceId: string) => void;
}

type RouterTab = 'ifaces' | 'arp' | 'routes' | null;

function maskToCidr(mask?: string): number {
  if (!mask) return 24;
  const parts = mask.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return 24;
  let bits = 0;
  for (const octet of parts) {
    bits += octet.toString(2).split('1').length - 1;
  }
  return bits;
}

function networkAddress(ip: string, mask?: string): string {
  const ipParts = ip.split('.').map((p) => Number.parseInt(p, 10));
  const maskParts = (mask || '255.255.255.0').split('.').map((p) => Number.parseInt(p, 10));
  if (ipParts.length !== 4 || maskParts.length !== 4) return ip;
  return ipParts.map((oct, i) => oct & (maskParts[i] ?? 255)).join('.');
}

function inferVlan(iface: NetInterface): string {
  if (iface.vlanId && iface.vlanId > 0) return String(iface.vlanId);
  const m = iface.portId.match(/^(?:vlan|eth\d+\.)(\d+)$/i);
  return m ? m[1] : '-';
}

/**
 * Compact Layer-3 router panel for Console CLI, IP/VLAN subinterfaces,
 * live ARP table, and connected/static routing table.
 */
export const RouterL3Panel: React.FC<RouterL3PanelProps> = ({
  dev,
  isPowered,
  onAction,
  onOpenConsole,
}) => {
  const [activeTab, setActiveTab] = useState<RouterTab>(null);
  const interfaces = useMemo(() => Object.values(dev.interfaces || {}), [dev.interfaces]);
  const arpEntries = useMemo(() => Object.values(dev.arpTable || {}), [dev.arpTable]);

  const connectedRoutes = useMemo(() => {
    return interfaces
      .filter((ni) => Boolean(ni.ip) && ni.linkUp && ni.adminUp !== false)
      .map((ni) => {
        const cidr = maskToCidr(ni.subnetMask);
        return {
          networkCidr: `${networkAddress(ni.ip!, ni.subnetMask)}/${cidr}`,
          nextHop: 'Directa',
          outIface: ni.portId,
          type: 'C',
        };
      });
  }, [interfaces]);

  const staticRoutes = useMemo(
    () =>
      (dev.routingTable || []).map((r) => ({
        networkCidr: r.networkCidr,
        nextHop: r.nextHop,
        outIface: r.outIface || '-',
        type: 'S',
      })),
    [dev.routingTable]
  );

  const allRoutes = [...connectedRoutes, ...staticRoutes];
  const toggleTab = (tab: Exclude<RouterTab, null>) => setActiveTab((cur) => (cur === tab ? null : tab));

  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {onOpenConsole && (
          <button
            type="button"
            className="btn-small mm-mono"
            disabled={!isPowered}
            style={{
              padding: '3px 8px',
              fontSize: '10px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              opacity: isPowered ? 1 : 0.45,
              cursor: isPowered ? 'pointer' : 'not-allowed',
            }}
            onClick={() => onOpenConsole(dev.deviceId)}
            title={isPowered ? `Abrir Consola CLI (${dev.deviceId}#)` : 'Enciende el router para abrir Consola'}
          >
            <Terminal size={11} />
            Consola
          </button>
        )}
        <button
          type="button"
          className="btn-small mm-mono"
          style={{
            padding: '3px 8px',
            fontSize: '10px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            borderColor: activeTab === 'ifaces' ? '#38bdf8' : undefined,
            color: activeTab === 'ifaces' ? '#38bdf8' : undefined,
          }}
          onClick={() => toggleTab('ifaces')}
        >
          <Layers size={11} />
          Subinterfaces ({interfaces.length})
        </button>
        <button
          type="button"
          className="btn-small mm-mono"
          style={{
            padding: '3px 8px',
            fontSize: '10px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            borderColor: activeTab === 'arp' ? '#38bdf8' : undefined,
            color: activeTab === 'arp' ? '#38bdf8' : undefined,
          }}
          onClick={() => toggleTab('arp')}
        >
          <Globe size={11} />
          Tabla ARP ({arpEntries.length})
        </button>
        <button
          type="button"
          className="btn-small mm-mono"
          style={{
            padding: '3px 8px',
            fontSize: '10px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            borderColor: activeTab === 'routes' ? '#38bdf8' : undefined,
            color: activeTab === 'routes' ? '#38bdf8' : undefined,
          }}
          onClick={() => toggleTab('routes')}
        >
          <Route size={11} />
          Rutas ({allRoutes.length})
        </button>
      </div>

      {activeTab === 'ifaces' && (
        <div className="rtr-console-box" style={{ marginTop: 6, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700 }}>INTERFACES Y SUBINTERFACES · {dev.deviceId}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '76px 108px 115px 46px 1fr', gap: 6, fontSize: '9.5px', color: '#64748b', borderBottom: '1px solid #1e252d', paddingBottom: 2 }}>
            <span>Interfaz</span><span>IP</span><span>Máscara</span><span>VLAN</span><span>Estado</span>
          </div>
          {interfaces.map((ni) => (
            <div key={ni.portId} style={{ display: 'grid', gridTemplateColumns: '76px 108px 115px 46px 1fr', gap: 6, fontSize: '10px', color: '#e2e8f0' }}>
              <span style={{ color: ni.media === 'LOGICAL_VLAN' ? '#facc15' : '#38bdf8' }}>{ni.portId}</span>
              <span>{ni.ip || 'sin asignar'}</span>
              <span style={{ color: '#94a3b8' }}>{ni.ip ? `${ni.subnetMask}/${maskToCidr(ni.subnetMask)}` : '-'}</span>
              <span>{inferVlan(ni)}</span>
              <span style={{ color: isPowered && ni.linkUp && ni.adminUp !== false ? '#4ade80' : '#94a3b8' }}>
                {isPowered && ni.linkUp && ni.adminUp !== false ? 'UP' : 'DOWN'}
              </span>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'arp' && (
        <div className="rtr-console-box" style={{ marginTop: 6, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700 }}>TABLA ARP · {dev.deviceId}</span>
            <button
              type="button"
              className="btn-warn mm-mono"
              disabled={!isPowered || arpEntries.length === 0}
              style={{ padding: '2px 7px', fontSize: '9.5px', display: 'inline-flex', alignItems: 'center', gap: 4, opacity: isPowered && arpEntries.length > 0 ? 1 : 0.45 }}
              onClick={() => onAction('CLEAR_ARP_TABLE', { deviceId: dev.deviceId })}
            >
              <Trash2 size={10} />
              Limpiar ARP
            </button>
          </div>
          {arpEntries.length === 0 ? (
            <span style={{ color: '#64748b' }}>(tabla ARP vacía)</span>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '108px 132px 76px 1fr', gap: 6, fontSize: '9.5px', color: '#64748b', borderBottom: '1px solid #1e252d', paddingBottom: 2 }}>
                <span>IP</span><span>MAC</span><span>Interfaz</span><span>Tick</span>
              </div>
              {arpEntries.map((e) => (
                <div key={e.ip} style={{ display: 'grid', gridTemplateColumns: '108px 132px 76px 1fr', gap: 6, fontSize: '10px', color: '#e2e8f0' }}>
                  <span style={{ color: '#38bdf8' }}>{e.ip}</span>
                  <span>{e.mac}</span>
                  <span style={{ color: '#4ade80' }}>{e.iface}</span>
                  <span style={{ color: '#94a3b8' }}>tick {e.lastSeenTick}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'routes' && (
        <div className="rtr-console-box" style={{ marginTop: 6, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700 }}>TABLA DE RUTAS · {dev.deviceId}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '130px 110px 76px 1fr', gap: 6, fontSize: '9.5px', color: '#64748b', borderBottom: '1px solid #1e252d', paddingBottom: 2 }}>
            <span>Red / CIDR</span><span>Next-Hop</span><span>Interfaz</span><span>Tipo</span>
          </div>
          {allRoutes.length === 0 ? (
            <span style={{ color: '#64748b' }}>(sin rutas activas)</span>
          ) : (
            allRoutes.map((r, idx) => (
              <div key={`${r.type}-${r.networkCidr}-${idx}`} style={{ display: 'grid', gridTemplateColumns: '130px 110px 76px 1fr', gap: 6, fontSize: '10px', color: '#e2e8f0' }}>
                <span style={{ color: '#38bdf8' }}>{r.networkCidr}</span>
                <span>{r.nextHop}</span>
                <span>{r.outIface}</span>
                <span style={{ color: r.type === 'C' ? '#4ade80' : '#facc15' }}>{r.type}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
