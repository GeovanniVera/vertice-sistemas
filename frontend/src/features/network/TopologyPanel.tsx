import React, { useState } from 'react';
import { DeviceState, Faceplate, LockInfo } from '../../types/simulation';
import { Cable, Power, Lock, Unlock, Zap } from 'lucide-react';

interface TopologyPanelProps {
  devices: Record<string, DeviceState>;
  faceplates?: Record<string, Faceplate>;
  locks: Record<string, LockInfo>;
  currentPlayerId: string;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onOpenTerminal: (deviceId: string) => void;
  onInspectDevice: (deviceId: string) => void;
}

export const TopologyPanel: React.FC<TopologyPanelProps> = ({
  devices,
  faceplates = {},
  locks,
  currentPlayerId,
  onAction,
  onOpenTerminal,
  onInspectDevice,
}) => {
  const [pendingPort, setPendingPort] = useState<{ deviceId: string; portId: string } | null>(null);

  const floors = ['B1', 'P1', 'P2'];
  const faceplatesList = Object.values(faceplates || {});
  const hasFaceplatesModel = faceplatesList.length > 0;
  const rackFaceplate = faceplates['FP-RACK-01'];

  const findPcFaceplateConnection = (deviceId: string) => {
    for (const fp of faceplatesList) {
      if (fp.role !== 'department' || fp.status !== 'INSTALLED') continue;
      for (const pt of Object.values(fp.ports || {})) {
        if (pt.deviceId === deviceId && pt.cableHealth > 0 && pt.trunkPortId) {
          const rPort = rackFaceplate?.ports?.[pt.trunkPortId];
          if (rackFaceplate?.status === 'INSTALLED' && rPort && rPort.cableHealth > 0 && rPort.connectedTo) {
            return { fp, pt, rPort };
          }
        }
      }
    }
    return null;
  };

  const deviceList = Object.values(devices).filter((d) => {
    if (d.type !== 'pc' || !hasFaceplatesModel) return true;
    return Boolean(findPcFaceplateConnection(d.deviceId));
  });

  const handlePortClick = (deviceId: string, portId: string, connectedTo: string | null) => {
    if (connectedTo) {
      onAction('DISCONNECT_CABLE', { deviceId, portId });
      return;
    }
    if (!pendingPort) {
      setPendingPort({ deviceId, portId });
      return;
    }
    if (pendingPort.deviceId === deviceId && pendingPort.portId === portId) {
      setPendingPort(null);
      return;
    }
    onAction('CONNECT_CABLE', {
      devA: pendingPort.deviceId,
      portA: pendingPort.portId,
      devB: deviceId,
      portB: portId,
    });
    setPendingPort(null);
  };

  return (
    <div className="panel topology-panel">
      <div className="panel-header">
        <span>Topología Física & Rack (B1 · P1 · P2)</span>
        <div className="fault-buttons">
          <button
            className="btn-warn"
            onClick={() => onAction('INJECT_FAULT', { faultType: 'CUT_IDF_P1_UPLINK' })}
            title="Desconectar uplink IDF-P1"
          >
            <Zap size={13} /> Cortar IDF-P1
          </button>
          <button
            className="btn-warn"
            onClick={() => onAction('INJECT_FAULT', { faultType: 'BLOCK_VENTAS_PORT_80' })}
            title="Bloquear puerto 80 en SRV-04"
          >
            <Zap size={13} /> Bloquear 80/ufw
          </button>
          <button
            className="btn-warn"
            onClick={() => onAction('INJECT_FAULT', { faultType: 'STOP_NGINX' })}
            title="Detener nginx en SRV-04"
          >
            <Zap size={13} /> Parar nginx
          </button>
          <button
            className="btn-warn"
            onClick={() => onAction('INJECT_FAULT', { faultType: 'KILL_DISK_SRV04' })}
            title="Matar disco en SRV-04"
          >
            <Zap size={13} /> Matar Disco
          </button>
          <button
            className="btn-warn"
            onClick={() => onAction('INJECT_FAULT', { faultType: 'KILL_CMOS_SRV04' })}
            title="Matar batería CMOS en SRV-04"
          >
            <Zap size={13} /> Matar CMOS
          </button>
          <button
            className="btn-warn"
            onClick={() => onAction('INJECT_FAULT', { faultType: 'DEGRADE_FAN_SRV04' })}
            title="Fallar ventilador en SRV-04"
          >
            <Zap size={13} /> Fallar Fan
          </button>
          <button
            className="btn-warn"
            onClick={() => onAction('INJECT_FAULT', { faultType: 'FILL_NAS_DISK' })}
            title="Llenar disco del NAS SRV-BACKUP"
          >
            <Zap size={13} /> Llenar NAS
          </button>
        </div>
      </div>

      {pendingPort && (
        <div className="cable-banner">
          <span>
            Cable en mano desde <strong>{pendingPort.deviceId}:{pendingPort.portId}</strong> — haz clic en un puerto libre para conectar.
          </span>
          <button className="btn-small" onClick={() => setPendingPort(null)}>
            Cancelar
          </button>
        </div>
      )}

      <div className="floors-grid">
        {floors.map((floor) => (
          <div key={floor} className="floor-column">
            <h3 className="floor-title">Nivel {floor}</h3>
            {deviceList
              .filter((d) => d.floor === floor)
              .map((dev) => {
                const lock = locks[dev.deviceId];
                const lockedByOther = lock && lock.playerId !== currentPlayerId;
                const lockedByMe = lock && lock.playerId === currentPlayerId;
                return (
                  <div key={dev.deviceId} className={`device-card ${dev.powered ? 'on' : 'off'}`}>
                    <div className="device-card-header">
                      <div>
                        <strong>{dev.deviceId}</strong>
                        <span className="device-meta"> ({dev.type} · {dev.department})</span>
                      </div>
                      <div className="device-actions">
                        <button
                          className={`btn-icon ${lockedByMe ? 'active' : ''}`}
                          onClick={() =>
                            onAction(lockedByMe ? 'UNLOCK_DEVICE' : 'LOCK_DEVICE', { deviceId: dev.deviceId })
                          }
                          title={lock ? `Bloqueado por ${lock.playerName}` : 'Adquirir candado'}
                        >
                          {lock ? <Lock size={14} /> : <Unlock size={14} />}
                        </button>
                        <button
                          className={`btn-icon ${dev.powered ? 'power-on' : 'power-off'}`}
                          disabled={Boolean(lockedByOther)}
                          onClick={() => onAction('TOGGLE_POWER', { deviceId: dev.deviceId })}
                          title="Encender / Apagar"
                        >
                          <Power size={14} />
                        </button>
                        <button
                          className="btn-small"
                          onClick={() => onInspectDevice(dev.deviceId)}
                          title="Ver Hardware, BIOS y Panel Trasero"
                        >
                          HW/BIOS
                        </button>
                        {dev.osMode !== 'firmware' && (
                          <button
                            className="btn-small"
                            onClick={() => onOpenTerminal(dev.deviceId)}
                          >
                            CLI
                          </button>
                        )}
                      </div>
                    </div>

                    {lock && (
                      <div className="lock-badge">
                        Operando: {lock.playerName}
                      </div>
                    )}

                    <div className="ports-list">
                      {Object.values(dev.interfaces)
                        .filter((iface) => !iface.portId.startsWith('vlan'))
                        .map((iface) => {
                        const isPending =
                          pendingPort?.deviceId === dev.deviceId && pendingPort?.portId === iface.portId;
                        return (
                          <button
                            key={iface.portId}
                            disabled={Boolean(lockedByOther)}
                            onClick={() =>
                              handlePortClick(dev.deviceId, iface.portId, iface.connectedDeviceId)
                            }
                            className={`port-chip ${iface.linkUp ? 'up' : 'down'} ${isPending ? 'pending' : ''}`}
                            title={
                              iface.connectedDeviceId
                                ? `Conectado a ${iface.connectedDeviceId}:${iface.connectedPortId} (clic para desconectar)`
                                : 'Puerto libre (clic para conectar cable)'
                            }
                          >
                            <Cable size={12} />
                            <span>{iface.portId}</span>
                            {iface.ip && <small>{iface.ip}</small>}
                            {iface.connectedDeviceId ? (
                              <small>→ {iface.connectedDeviceId}:{iface.connectedPortId}</small>
                            ) : (() => {
                              const conn = iface.portId === 'eth0' ? findPcFaceplateConnection(dev.deviceId) : null;
                              return conn ? (
                                <small>
                                  → {conn.fp.label}:{conn.pt.portId} → {conn.rPort.connectedTo}
                                </small>
                              ) : null;
                            })()}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
        ))}
      </div>
    </div>
  );
};
