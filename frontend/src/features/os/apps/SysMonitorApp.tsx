import React from 'react';
import { DeviceState } from '../../../types/simulation';

/**
 * Displays live hardware temperatures, capacity, and component health for the workstation.
 */
export const SysMonitorApp: React.FC<{ device: DeviceState }> = ({ device }) => {
  const compEntries = Object.values(device.components || {});
  return (
    <div className="mm-mono" style={{ padding: 12, fontSize: '0.74rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ color: '#38bdf8', fontWeight: 700 }}>HARDWARE · {device.deviceId}</div>
      <div>
        CPU: {device.cpuTempC.toFixed(0)}°C · RAM: {device.ramTotalMb} MB · Disco: {device.diskTotalGb} GB
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6, marginTop: 4 }}>
        {compEntries.map((c) => (
          <div
            key={c.slot}
            style={{
              padding: '5px 8px',
              borderRadius: 6,
              background: 'var(--h-surface)',
              border: '1px solid var(--h-border)',
            }}
          >
            <strong>{c.slot.toUpperCase()}</strong>:{' '}
            <span style={{ color: c.health <= 0 ? '#f85149' : '#22d37f' }}>{c.health}%</span>
          </div>
        ))}
      </div>
    </div>
  );
};
