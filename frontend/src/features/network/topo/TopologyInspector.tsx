import React from 'react';
import { ChevronDown } from 'lucide-react';
import { Faceplate } from '../../../types/simulation';
import { getDeviceWatts, isFiberInterface } from '../topologyGraph';
import { CanvasNode } from './topologyLayout';

interface TopologyInspectorProps {
  selectedNode: CanvasNode | null;
  faceplates: Record<string, Faceplate>;
  onCollapseGroup: (faceplateId: string) => void;
}

/**
 * Right-hand live inspector sidebar for the selected topology node (device, UPS, breaker, or group).
 */
export const TopologyInspector: React.FC<TopologyInspectorProps> = ({
  selectedNode,
  faceplates,
  onCollapseGroup,
}) => (
  <aside
    style={{
      background: '#0d1117',
      borderLeft: '1px solid #1e293b',
      padding: 12,
      overflowY: 'auto',
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
    }}
  >
    <div className="mm-mono" style={{ fontSize: '0.74rem', fontWeight: 700, color: '#94a3b8' }}>
      INSPECTOR DE NODO (EN VIVO)
    </div>

    {!selectedNode ? (
      <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#64748b', lineHeight: 1.5 }}>
        Haz clic en cualquier dispositivo, ODF, Patch Panel, UPS o grupo de PCs para ver su estado real desde{' '}
        <code>worldState</code>.
      </div>
    ) : selectedNode.kind === 'fp_group' ? (
      <div className="mm-mono" style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.74rem' }}>
        <strong>{selectedNode.label}</strong>
        <span>Piso: {selectedNode.floor}</span>
        <span>PCs: {selectedNode.childDeviceIds?.join(', ')}</span>
      </div>
    ) : selectedNode.kind === 'ups' && selectedNode.ups ? (
      <div className="mm-mono" style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.74rem' }}>
        <strong>{selectedNode.ups.upsId}</strong>
        <span>Piso: {selectedNode.ups.floor}</span>
        <span>Estado: {selectedNode.ups.status}</span>
        <span>Batería: {selectedNode.ups.batteryPct.toFixed(1)}%</span>
        <span>Carga: {selectedNode.ups.loadWatts ?? 0} W</span>
      </div>
    ) : selectedNode.kind === 'breaker' && selectedNode.breaker ? (
      <div className="mm-mono" style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.74rem' }}>
        <strong>
          {selectedNode.breaker.boxId} ({selectedNode.breaker.label})
        </strong>
        <span>Interruptor principal: {selectedNode.breaker.mainSwitchOn ? 'ON' : 'OFF'}</span>
        {Object.values(selectedNode.breaker.breakers || {}).map((b) => (
          <div key={b.slotId} style={{ padding: '4px 6px', background: '#131820', borderRadius: 4 }}>
            {b.slotId}: {b.status} · {b.loadWatts}W / {b.maxWatts}W
          </div>
        ))}
      </div>
    ) : selectedNode.device ? (
      <div className="mm-mono" style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.74rem' }}>
        <div style={{ padding: 8, background: '#131820', borderRadius: 6, border: '1px solid #242f3d' }}>
          <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#f8fafc' }}>
            {selectedNode.device.deviceId}
          </div>
          <div style={{ color: '#94a3b8', marginTop: 3 }}>
            Piso: <strong>{selectedNode.device.floor}</strong>
            {selectedNode.device.rackId ? ` · Rack: ${selectedNode.device.rackId}` : ''}
          </div>
          <div style={{ color: '#94a3b8' }}>
            Energía:{' '}
            <strong style={{ color: selectedNode.hasPower ? '#4ade80' : '#f87171' }}>
              {selectedNode.hasPower ? (selectedNode.powered ? 'ENCENDIDO' : 'APAGADO') : 'SIN LUZ'}
            </strong>{' '}
            · {getDeviceWatts(selectedNode.device)} W
          </div>
          {Object.values(selectedNode.device.interfaces || {}).some((i) => i.ip) && (
            <div style={{ color: '#38bdf8', marginTop: 2 }}>
              IP:{' '}
              {Object.values(selectedNode.device.interfaces || {})
                .filter((i) => i.ip)
                .map((i) => `${i.portId}=${i.ip}`)
                .join(', ')}
            </div>
          )}
        </div>

        {selectedNode.device.type === 'pc' && (
          <button
            type="button"
            className="btn-small mm-mono"
            style={{ width: 'auto', fontSize: '0.7rem' }}
            onClick={() => {
              const fp = Object.values(faceplates).find(
                (f) =>
                  f.role === 'department' &&
                  Object.values(f.ports || {}).some((pt) => pt.deviceId === selectedNode.device!.deviceId)
              );
              if (fp) onCollapseGroup(fp.faceplateId);
            }}
          >
            <ChevronDown size={12} /> Colapsar grupo de roseta
          </button>
        )}

        <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 700 }}>
          INTERFACES ({Object.keys(selectedNode.device.interfaces || {}).length})
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {Object.values(selectedNode.device.interfaces || {}).map((iface) => {
            const fiber = isFiberInterface(iface);
            return (
              <div
                key={iface.portId}
                style={{
                  padding: '6px 8px',
                  background: '#131820',
                  borderRadius: 5,
                  border: `1px solid ${
                    iface.linkUp
                      ? 'rgba(34,197,94,0.4)'
                      : iface.connectedDeviceId
                        ? 'rgba(249,115,22,0.4)'
                        : '#242f3d'
                  }`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span>{iface.portId}</span>
                  <span
                    style={{
                      color: iface.linkUp ? '#4ade80' : iface.connectedDeviceId ? '#fb923c' : '#64748b',
                    }}
                  >
                    {iface.linkUp ? 'LINK_UP' : iface.connectedDeviceId ? 'LINK_DOWN' : 'DISCONNECTED'}
                  </span>
                </div>
                <div style={{ fontSize: '0.66rem', color: '#94a3b8', marginTop: 2 }}>
                  {iface.media || (fiber ? 'FIBER_LC' : 'COPPER_RJ45')}
                  {fiber && selectedNode.device!.type === 'switch'
                    ? ` · SFP+: ${iface.hasSfpModule ? 'OK' : 'FALTA'}`
                    : ''}
                </div>
                <div style={{ fontSize: '0.66rem', color: '#cbd5e1' }}>
                  {iface.connectedDeviceId
                    ? `→ ${iface.connectedDeviceId}:${iface.connectedPortId}`
                    : 'Sin conexión directa'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    ) : null}
  </aside>
);
