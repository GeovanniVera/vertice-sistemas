import React from 'react';
import { DeviceState } from '../../../types/simulation';

interface NetworkStatusAppProps {
  device: DeviceState;
  connectedFp?: { faceplateId: string; label: string; portId: string } | null;
}

/**
 * Displays interface link status, IP configuration, gateway, DNS, and faceplate link.
 */
export const NetworkStatusApp: React.FC<NetworkStatusAppProps> = ({ device, connectedFp }) => {
  const eth = device.interfaces?.eth0 || Object.values(device.interfaces || {})[0];
  return (
    <div className="mm-mono" style={{ padding: 12, fontSize: '0.74rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ color: '#38bdf8', fontWeight: 700 }}>INTERFAZ {eth?.portId || 'eth0'}</div>
      <div>
        Estado:{' '}
        <strong style={{ color: eth?.linkUp ? '#22d37f' : '#f85149' }}>
          {eth?.linkUp ? 'LINK UP (1 Gbps)' : 'LINK DOWN'}
        </strong>
      </div>
      <div>IP: {eth?.ip || 'Sin asignar'}</div>
      <div>Gateway: {eth?.gateway || 'N/A'}</div>
      <div>DNS: {eth?.dnsServer || 'N/A'}</div>
      <div>Roseta: {connectedFp ? `${connectedFp.label}:${connectedFp.portId}` : 'Sin conexión'}</div>
    </div>
  );
};
