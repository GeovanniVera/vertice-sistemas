import React from 'react';
import { Terminal } from 'lucide-react';

export interface RackToolbarTab {
  id: string;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}

interface RackDeviceToolbarProps {
  deviceId: string;
  isPowered: boolean;
  consoleTitle?: string;
  onOpenConsole?: (deviceId: string) => void;
  tabs: RackToolbarTab[];
}

/**
 * Shared dark-theme toolbar for L2/L3/L4 rack device panels (Console CLI button + inspector tabs).
 */
export const RackDeviceToolbar: React.FC<RackDeviceToolbarProps> = ({
  deviceId,
  isPowered,
  consoleTitle,
  onOpenConsole,
  tabs,
}) => (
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
        onClick={() => onOpenConsole(deviceId)}
        title={isPowered ? (consoleTitle || `Abrir Consola CLI (${deviceId}#)`) : `Enciende ${deviceId} para abrir Consola`}
      >
        <Terminal size={11} />
        Consola
      </button>
    )}
    {tabs.map((tab) => (
      <button
        key={tab.id}
        type="button"
        className="btn-small mm-mono"
        style={{
          padding: '3px 8px',
          fontSize: '10px',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          borderColor: tab.active ? '#38bdf8' : undefined,
          color: tab.active ? '#38bdf8' : undefined,
        }}
        onClick={tab.onClick}
      >
        {tab.icon}
        {tab.label}
      </button>
    ))}
  </div>
);
