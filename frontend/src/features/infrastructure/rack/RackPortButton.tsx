import React from 'react';
import { DeviceState, NetInterface } from '../../../types/simulation';
import { isFiberPort, SelectedRackPort } from './rackHelpers';

interface RackPortButtonProps {
  dev: DeviceState;
  iface: NetInterface;
  isRj45Jack?: boolean;
  selectedPort: SelectedRackPort | null;
  registerPortRef: (deviceId: string, portId: string) => (el: HTMLButtonElement | null) => void;
  onSelectPort: (port: SelectedRackPort) => void;
}

/**
 * Renders a single RJ45 jack or SFP+/LC fiber port button on a rack-mounted device.
 */
export const RackPortButton: React.FC<RackPortButtonProps> = ({
  dev,
  iface,
  isRj45Jack = false,
  selectedPort,
  registerPortRef,
  onSelectPort,
}) => {
  const fiber = isFiberPort(iface);
  const connected = Boolean(iface.connectedDeviceId);
  const isSelected =
    selectedPort?.deviceId === dev.deviceId && selectedPort?.portId === iface.portId;
  const isLinkUp = iface.linkUp;
  const missingSfp = fiber && dev.type === 'switch' && !iface.hasSfpModule;

  const borderColor = isSelected
    ? '#38bdf8'
    : missingSfp
      ? '#ef4444'
      : isLinkUp
        ? fiber
          ? '#eab308'
          : '#22c55e'
        : connected
          ? '#f97316'
          : fiber
            ? '#eab308'
            : '#334155';

  const bgColor = isSelected
    ? 'rgba(56, 189, 248, 0.22)'
    : isLinkUp
      ? fiber
        ? 'rgba(234, 179, 8, 0.18)'
        : 'rgba(34, 197, 94, 0.16)'
      : connected
        ? 'rgba(249, 115, 22, 0.16)'
        : fiber
          ? 'rgba(234, 179, 8, 0.08)'
          : '#090c10';

  const ledColor = missingSfp
    ? '#ef4444'
    : isLinkUp
      ? '#4ade80'
      : connected
        ? '#f97316'
        : fiber
          ? '#facc15'
          : '#475569';

  const statusText = missingSfp
    ? 'SIN MÓDULO SFP+'
    : isLinkUp
      ? `LINK UP → ${iface.connectedDeviceId}:${iface.connectedPortId}`
      : connected
        ? `SIN ENLACE → ${iface.connectedDeviceId}:${iface.connectedPortId}`
        : 'CABLE DESCONECTADO (Libre)';

  const tooltip = `${dev.deviceId}:${iface.portId} (${fiber ? 'LC Fibra / SFP+' : 'RJ45'}) — ${statusText}`;

  if (isRj45Jack) {
    const shortNum = iface.portId.replace(/^pp/, '');
    return (
      <button
        ref={registerPortRef(dev.deviceId, iface.portId)}
        onClick={() => onSelectPort({ deviceId: dev.deviceId, portId: iface.portId })}
        title={tooltip}
        className="mm-mono"
        style={{
          position: 'relative',
          width: '100%',
          height: 30,
          padding: '2px 1px',
          borderRadius: 3,
          border: `1px solid ${borderColor}`,
          background: bgColor,
          color: '#e2e8f0',
          fontSize: '0.58rem',
          fontWeight: 700,
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span style={{ width: '70%', height: 3, borderRadius: 2, background: ledColor }} />
        <span style={{ width: '62%', height: 9, borderRadius: 1, background: '#050709', border: '1px solid #1e293b' }} />
        <span style={{ lineHeight: 1 }}>{shortNum}</span>
      </button>
    );
  }

  return (
    <button
      ref={registerPortRef(dev.deviceId, iface.portId)}
      onClick={() => onSelectPort({ deviceId: dev.deviceId, portId: iface.portId })}
      title={tooltip}
      className="mm-mono"
      style={{
        position: 'relative',
        minWidth: 52,
        height: 30,
        padding: '3px 8px',
        borderRadius: 4,
        border: `1.5px solid ${borderColor}`,
        background: bgColor,
        color: '#e2e8f0',
        fontSize: '0.68rem',
        fontWeight: 700,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: ledColor, flexShrink: 0 }} />
      <span>{iface.portId}</span>
    </button>
  );
};

export const RackEar: React.FC<{ side: 'left' | 'right'; label?: string }> = ({ side, label }) => (
  <div
    className="mm-mono"
    style={{
      background: '#080a0d',
      borderRight: side === 'left' ? '1px solid #262e36' : undefined,
      borderLeft: side === 'right' ? '1px solid #262e36' : undefined,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '6px 0',
      fontSize: '0.66rem',
      color: '#64748b',
      fontWeight: 700,
    }}
  >
    <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#1e293b', border: '1px solid #334155' }} />
    <span>{label || ''}</span>
    <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#1e293b', border: '1px solid #334155' }} />
  </div>
);
