import React, { useState } from 'react';
import { Network, Terminal, Trash2 } from 'lucide-react';
import { DeviceState } from '../../../types/simulation';

interface SwitchL2PanelProps {
  dev: DeviceState;
  isPowered: boolean;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onOpenConsole?: (deviceId: string) => void;
}

/**
 * Compact Layer-2 switch toolbar + live CAM (MAC address) table drawer,
 * shared by SW-CORE (B1) and IDF switches (P1-P3).
 */
export const SwitchL2Panel: React.FC<SwitchL2PanelProps> = ({
  dev,
  isPowered,
  onAction,
  onOpenConsole,
}) => {
  const [showMacTable, setShowMacTable] = useState(false);
  const macEntries = Object.values(dev.macTable || {});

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
            title={isPowered ? `Abrir Consola CLI (${dev.deviceId}#)` : 'Enciende el switch para abrir Consola'}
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
            borderColor: showMacTable ? '#38bdf8' : undefined,
            color: showMacTable ? '#38bdf8' : undefined,
          }}
          onClick={() => setShowMacTable((v) => !v)}
        >
          <Network size={11} />
          Tabla MAC (CAM) ({macEntries.length})
        </button>
      </div>

      {showMacTable && (
        <div
          className="swc-console-box"
          style={{ marginTop: 6, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700 }}>
              TABLA MAC (CAM) · {dev.deviceId}
            </span>
            <button
              type="button"
              className="btn-warn mm-mono"
              disabled={!isPowered || macEntries.length === 0}
              style={{
                padding: '2px 7px',
                fontSize: '9.5px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                opacity: isPowered && macEntries.length > 0 ? 1 : 0.45,
              }}
              onClick={() => onAction('CLEAR_MAC_TABLE', { deviceId: dev.deviceId })}
            >
              <Trash2 size={10} />
              Limpiar
            </button>
          </div>
          {!isPowered ? (
            <span style={{ color: '#64748b' }}>Sin respuesta: switch apagado.</span>
          ) : macEntries.length === 0 ? (
            <span style={{ color: '#64748b' }}>(tabla MAC vacía — genera tráfico L2 para aprender direcciones)</span>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '52px 135px 62px 1fr',
                  gap: 6,
                  fontSize: '9.5px',
                  color: '#64748b',
                  borderBottom: '1px solid #1e252d',
                  paddingBottom: 2,
                }}
              >
                <span>VLAN</span>
                <span>Dirección MAC</span>
                <span>Puerto</span>
                <span>Último visto</span>
              </div>
              {macEntries.map((entry) => (
                <div
                  key={`${entry.vlanId}-${entry.mac}`}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '52px 135px 62px 1fr',
                    gap: 6,
                    fontSize: '10px',
                    color: '#e2e8f0',
                  }}
                >
                  <span style={{ color: '#38bdf8' }}>{entry.vlanId}</span>
                  <span>{entry.mac}</span>
                  <span style={{ color: '#4ade80' }}>{entry.portId}</span>
                  <span style={{ color: '#94a3b8' }}>tick {entry.lastSeenTick}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
