import React, { useMemo, useState } from 'react';
import { Activity, ArrowLeftRight, Network, Shield, Terminal } from 'lucide-react';
import { DeviceState } from '../../../types/simulation';

interface FirewallL4PanelProps {
  dev: DeviceState;
  isPowered: boolean;
  onOpenConsole?: (deviceId: string) => void;
}

type FirewallTab = 'acl' | 'nat' | 'dhcp' | 'sessions' | null;

/**
 * Compact Layer-4/5 security panel for Firewall Console CLI,
 * ACL rules, NAT translations, DHCP pools/leases, and active sessions (conntrack).
 */
export const FirewallL4Panel: React.FC<FirewallL4PanelProps> = ({
  dev,
  isPowered,
  onOpenConsole,
}) => {
  const [activeTab, setActiveTab] = useState<FirewallTab>(null);
  const rules = useMemo(() => dev.firewallRules || [], [dev.firewallRules]);
  const natRules = useMemo(() => dev.natRules || [], [dev.natRules]);
  const dhcpPools = useMemo(() => dev.dhcpPools || [], [dev.dhcpPools]);
  const sessions = useMemo(() => dev.activeSessions || [], [dev.activeSessions]);

  const toggleTab = (tab: Exclude<FirewallTab, null>) =>
    setActiveTab((cur) => (cur === tab ? null : tab));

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
            title={isPowered ? `Abrir Consola CLI (${dev.deviceId}#)` : 'Enciende el firewall para abrir Consola'}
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
            borderColor: activeTab === 'acl' ? '#38bdf8' : undefined,
            color: activeTab === 'acl' ? '#38bdf8' : undefined,
          }}
          onClick={() => toggleTab('acl')}
        >
          <Shield size={11} />
          Reglas (ACL) ({rules.length})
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
            borderColor: activeTab === 'nat' ? '#38bdf8' : undefined,
            color: activeTab === 'nat' ? '#38bdf8' : undefined,
          }}
          onClick={() => toggleTab('nat')}
        >
          <ArrowLeftRight size={11} />
          NAT ({natRules.length})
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
            borderColor: activeTab === 'dhcp' ? '#38bdf8' : undefined,
            color: activeTab === 'dhcp' ? '#38bdf8' : undefined,
          }}
          onClick={() => toggleTab('dhcp')}
        >
          <Network size={11} />
          DHCP ({dhcpPools.length})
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
            borderColor: activeTab === 'sessions' ? '#38bdf8' : undefined,
            color: activeTab === 'sessions' ? '#38bdf8' : undefined,
          }}
          onClick={() => toggleTab('sessions')}
        >
          <Activity size={11} />
          Sesiones (L5) ({sessions.length})
        </button>
      </div>

      {activeTab === 'acl' && (
        <div className="fw-console-box" style={{ marginTop: 6, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700 }}>
            REGLAS ACL DE FIREWALL · {dev.deviceId}
          </div>
          {rules.length === 0 ? (
            <div style={{ fontSize: '10px', color: '#64748b' }}>Sin reglas ACL configuradas.</div>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '54px 56px 100px 100px 46px 52px 1fr', gap: 6, fontSize: '9.5px', color: '#64748b', borderBottom: '1px solid #1e252d', paddingBottom: 2 }}>
                <span>ID</span>
                <span>Acción</span>
                <span>Origen</span>
                <span>Destino</span>
                <span>Proto</span>
                <span>Puerto</span>
                <span>Zona</span>
              </div>
              {rules.map((r) => (
                <div key={r.id} style={{ display: 'grid', gridTemplateColumns: '54px 56px 100px 100px 46px 52px 1fr', gap: 6, fontSize: '10px', color: '#e2e8f0' }}>
                  <span>{r.id}</span>
                  <span style={{ color: r.action === 'ALLOW' ? '#4ade80' : '#f87171', fontWeight: 700 }}>{r.action}</span>
                  <span>{r.sourceCidr || 'ANY'}</span>
                  <span>{r.dstCidr || 'ANY'}</span>
                  <span>{r.protocol || 'ANY'}</span>
                  <span>{r.port > 0 ? r.port : 'ANY'}</span>
                  <span style={{ color: '#94a3b8' }}>{r.zone || 'ANY'}</span>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {activeTab === 'nat' && (
        <div className="fw-console-box" style={{ marginTop: 6, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700 }}>
            REGLAS NAT / PAT · {dev.deviceId}
          </div>
          {natRules.length === 0 ? (
            <div style={{ fontSize: '10px', color: '#64748b' }}>Sin reglas NAT configuradas.</div>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '58px 86px 108px 64px 108px 1fr', gap: 6, fontSize: '9.5px', color: '#64748b', borderBottom: '1px solid #1e252d', paddingBottom: 2 }}>
                <span>ID</span>
                <span>Tipo</span>
                <span>Origen</span>
                <span>Salida</span>
                <span>IP Traducida</span>
                <span>Puerto</span>
              </div>
              {natRules.map((n) => (
                <div key={n.id} style={{ display: 'grid', gridTemplateColumns: '58px 86px 108px 64px 108px 1fr', gap: 6, fontSize: '10px', color: '#e2e8f0' }}>
                  <span>{n.id}</span>
                  <span style={{ color: '#38bdf8', fontWeight: 700 }}>{n.type}</span>
                  <span>{n.srcCidr}</span>
                  <span>{n.outIface || '-'}</span>
                  <span>{n.translatedIp || '-'}</span>
                  <span style={{ color: '#94a3b8' }}>
                    {n.originalPort > 0 || n.translatedPort > 0
                      ? `${n.originalPort || '*'} -> ${n.translatedPort || '*'}`
                      : '-'}
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {activeTab === 'dhcp' && (
        <div className="fw-console-box" style={{ marginTop: 6, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700 }}>
            POOLS Y LEASES DHCP · {dev.deviceId}
          </div>
          {dhcpPools.length === 0 ? (
            <div style={{ fontSize: '10px', color: '#64748b' }}>Sin pools DHCP configurados.</div>
          ) : (
            dhcpPools.map((pool) => {
              const leases = Object.entries(pool.leases || {});
              return (
                <div key={pool.poolId} style={{ borderBottom: '1px solid #1e252d', paddingBottom: 4 }}>
                  <div style={{ fontSize: '10px', color: '#e2e8f0', fontWeight: 700 }}>
                    {pool.poolId} · VLAN {pool.vlanId} · {pool.networkCidr}
                  </div>
                  <div style={{ fontSize: '9.5px', color: '#94a3b8' }}>
                    Rango: {pool.rangeStart} - {pool.rangeEnd} · GW: {pool.gateway}
                  </div>
                  {leases.length === 0 ? (
                    <div style={{ fontSize: '9.5px', color: '#64748b', marginTop: 2 }}>Sin leases activos.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 3 }}>
                      {leases.map(([mac, ip]) => (
                        <div key={mac} style={{ fontSize: '10px', color: '#cbd5e1' }}>
                          {mac} -&gt; <span style={{ color: '#4ade80' }}>{ip}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'sessions' && (
        <div className="fw-console-box" style={{ marginTop: 6, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700 }}>
            SESIONES ACTIVAS (CONNTRACK L5) · {dev.deviceId}
          </div>
          {sessions.length === 0 ? (
            <div style={{ fontSize: '10px', color: '#64748b' }}>Sin sesiones activas registradas.</div>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '56px 136px 136px 88px 1fr', gap: 6, fontSize: '9.5px', color: '#64748b', borderBottom: '1px solid #1e252d', paddingBottom: 2 }}>
                <span>Proto</span>
                <span>Origen</span>
                <span>Destino</span>
                <span>Estado</span>
                <span>Tick</span>
              </div>
              {sessions.map((s) => (
                <div key={s.sessionId} style={{ display: 'grid', gridTemplateColumns: '56px 136px 136px 88px 1fr', gap: 6, fontSize: '10px', color: '#e2e8f0' }}>
                  <span style={{ color: '#38bdf8', fontWeight: 700 }}>{s.protocol}</span>
                  <span>{s.srcIp}:{s.srcPort}</span>
                  <span>{s.dstIp}:{s.dstPort}</span>
                  <span style={{ color: '#4ade80' }}>{s.state}</span>
                  <span style={{ color: '#94a3b8' }}>{s.startedTick}</span>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
};
