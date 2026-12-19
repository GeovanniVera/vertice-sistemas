import React, { useState } from 'react';
import {
  AssetTrace,
  DeviceState,
  PlayerInventory,
  WorkbenchState,
} from '../../types/simulation';
import { Package, Server, Wrench, Layers, ArrowUpDown } from 'lucide-react';

interface BuildingMap2DProps {
  devices: Record<string, DeviceState>;
  assetTraces: Record<string, AssetTrace>;
  playerInventories: Record<string, PlayerInventory>;
  workbench: WorkbenchState;
  currentPlayerId: string;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onInspectDevice: (deviceId: string) => void;
  onOpenTerminal: (deviceId: string) => void;
}

interface ZoneDef {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  actionType: 'RACK' | 'WORKBENCH' | 'WAREHOUSE' | 'DEVICE';
  deviceId?: string;
}

const FLOOR_ZONES: Record<'B1' | 'P1' | 'P2' | 'P3', ZoneDef[]> = {
  B1: [
    { id: 'warehouse', label: 'Almacén B1 & E-Waste', x: 6, y: 12, w: 34, h: 36, actionType: 'WAREHOUSE' },
    { id: 'isp', label: 'Acometida ISP & Energía', x: 6, y: 56, w: 34, h: 32, actionType: 'DEVICE', deviceId: 'ROUTER-06' },
    { id: 'mdf', label: 'MDF — Rack 12U (SRV-04 / NAS / SW-CORE)', x: 46, y: 14, w: 38, h: 72, actionType: 'RACK' },
  ],
  P1: [
    { id: 'ventas', label: 'Depto. Ventas (PC-VENTAS-01..04)', x: 6, y: 12, w: 42, h: 74, actionType: 'DEVICE', deviceId: 'PC-VENTAS-01' },
    { id: 'rh', label: 'Recursos Humanos', x: 52, y: 12, w: 32, h: 42, actionType: 'DEVICE', deviceId: 'IDF-P1' },
    { id: 'idf1', label: 'IDF Piso 1', x: 52, y: 60, w: 32, h: 26, actionType: 'DEVICE', deviceId: 'IDF-P1' },
  ],
  P2: [
    { id: 'ti', label: 'Oficina TI / SysAdmin OS', x: 6, y: 12, w: 38, h: 42, actionType: 'DEVICE', deviceId: 'PC-TI-01' },
    { id: 'workbench', label: 'Taller — Mesa de Mantenimiento', x: 48, y: 12, w: 36, h: 46, actionType: 'WORKBENCH' },
    { id: 'idf2', label: 'IDF Piso 2 & Dev/QA', x: 6, y: 60, w: 78, h: 26, actionType: 'DEVICE', deviceId: 'IDF-P2' },
  ],
  P3: [
    { id: 'finanzas', label: 'Finanzas y Administración', x: 6, y: 14, w: 40, h: 70, actionType: 'DEVICE', deviceId: 'PC-TI-01' },
    { id: 'jefe', label: 'Oficina del Jefe / Dirección', x: 50, y: 14, w: 34, h: 70, actionType: 'DEVICE', deviceId: 'PC-TI-01' },
  ],
};

export const BuildingMap2D: React.FC<BuildingMap2DProps> = ({
  devices,
  assetTraces,
  playerInventories,
  workbench,
  currentPlayerId,
  onAction,
  onInspectDevice,
  onOpenTerminal,
}) => {
  const myInv = playerInventories[currentPlayerId];
  const activeFloor: 'B1' | 'P1' | 'P2' | 'P3' = (myInv?.floor as 'B1' | 'P1' | 'P2' | 'P3') || 'P2';
  const [drawer, setDrawer] = useState<'none' | 'RACK' | 'WORKBENCH'>('none');
  const [rackSide, setRackSide] = useState<'front' | 'rear'>('front');

  const zones = FLOOR_ZONES[activeFloor] || [];
  const rackDevices = Object.values(devices).filter((d) => d.floor === 'B1');
  const benchDevice = workbench.assemblySlotDeviceId ? devices[workbench.assemblySlotDeviceId] : null;

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    onAction('MOVE_PLAYER', { floor: activeFloor, x, y });
  };

  const handleZoneClick = (e: React.MouseEvent, z: ZoneDef) => {
    e.stopPropagation();
    onAction('MOVE_PLAYER', { floor: activeFloor, x: z.x + z.w / 2, y: z.y + z.h / 2 });
    if (z.actionType === 'RACK') setDrawer('RACK');
    else if (z.actionType === 'WORKBENCH') setDrawer('WORKBENCH');
    else if (z.deviceId) onInspectDevice(z.deviceId);
  };

  return (
    <div className="panel map-panel">
      <div className="panel-header">
        <div className="floor-tabs">
          <Layers size={14} />
          {(['B1', 'P1', 'P2', 'P3'] as const).map((fl) => (
            <button
              key={fl}
              className={`tab-btn ${activeFloor === fl ? 'active' : ''}`}
              onClick={() => onAction('MOVE_PLAYER', { floor: fl, x: 50, y: 50 })}
            >
              {fl}
            </button>
          ))}
        </div>

        <div className="inv-pills">
          <span className="metric-pill">
            <Server size={13} /> Manos: {myInv?.handsDeviceId || 'Vacías'}
          </span>
          <span className="metric-pill">
            <Package size={13} /> Mochila: {myInv?.bagSerials?.length || 0} pieza(s)
          </span>
        </div>
      </div>

      <div className="map-canvas" onClick={handleMapClick}>
        {zones.map((z) => (
          <div
            key={z.id}
            className="map-zone"
            style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, height: `${z.h}%` }}
            onClick={(e) => handleZoneClick(e, z)}
          >
            <div className="zone-label">{z.label}</div>
            <div className="zone-hint">Clic para interactuar (E)</div>
          </div>
        ))}

        {/* Vertical Riser & Stairs on right wall */}
        <div className="riser-shaft">
          <ArrowUpDown size={16} />
          <span>Riser & Escaleras</span>
        </div>

        {/* Multiplayer Player Avatars */}
        {Object.values(playerInventories)
          .filter((p) => p.floor === activeFloor)
          .map((p) => (
            <div
              key={p.playerId}
              className={`player-token ${p.playerId === currentPlayerId ? 'me' : ''}`}
              style={{ left: `${p.x}%`, top: `${p.y}%` }}
              title={`${p.playerName}${p.handsDeviceId ? ` (cargando ${p.handsDeviceId})` : ''}`}
            >
              <img src="/assets/ingenierosistemas2.png" alt={p.playerName} />
              <span>{p.playerName}</span>
              {p.handsDeviceId && <small className="carry-badge">{p.handsDeviceId}</small>}
            </div>
          ))}
      </div>

      {/* Contextual Rack 12U Dual View Drawer */}
      {drawer === 'RACK' && (
        <div className="contextual-drawer">
          <div className="drawer-header">
            <strong>Rack 12U (MDF B1) — Vista {rackSide === 'front' ? 'Frontal' : 'Trasera'}</strong>
            <div className="device-actions">
              <button className="btn-small" onClick={() => setRackSide(rackSide === 'front' ? 'rear' : 'front')}>
                Voltear Rack ({rackSide === 'front' ? 'Ir a Trasera' : 'Ir a Frontal'})
              </button>
              {myInv?.handsDeviceId && (
                <button
                  className="btn-primary"
                  onClick={() => onAction('MOUNT_DEVICE', { deviceId: myInv.handsDeviceId })}
                >
                  Montar {myInv.handsDeviceId} en Rack
                </button>
              )}
              <button className="btn-small" onClick={() => setDrawer('none')}>Cerrar</button>
            </div>
          </div>
          <div className="drawer-grid">
            {rackDevices.map((dev) => (
              <div key={dev.deviceId} className="rack-slot">
                <div>
                  <strong>{dev.deviceId}</strong> ({dev.mountingState})
                </div>
                {rackSide === 'front' ? (
                  <div className="device-actions">
                    <button
                      className={`btn-small ${dev.powered ? 'power-on' : 'power-off'}`}
                      disabled={dev.mountingState !== 'INSTALLED'}
                      onClick={() => onAction('TOGGLE_POWER', { deviceId: dev.deviceId })}
                    >
                      {dev.powered ? 'Encendido' : 'Apagado'}
                    </button>
                    <button
                      className="btn-small"
                      disabled={dev.mountingState !== 'INSTALLED'}
                      onClick={() => onAction('UNMOUNT_DEVICE', { deviceId: dev.deviceId })}
                    >
                      Desmontar
                    </button>
                    {dev.osMode !== 'firmware' && (
                      <button className="btn-small" onClick={() => onOpenTerminal(dev.deviceId)}>
                        CLI
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="device-actions">
                    <button className="btn-small" onClick={() => onAction('TOGGLE_PDU', { deviceId: dev.deviceId })}>
                      PDU: {dev.pduConnected ? 'ON' : 'OFF'}
                    </button>
                    <button className="btn-small" onClick={() => onAction('TOGGLE_VGA', { deviceId: dev.deviceId })}>
                      VGA: {dev.vgaConnected ? 'ON' : 'OFF'}
                    </button>
                    {Object.values(dev.interfaces)
                      .filter((i) => !i.portId.startsWith('vlan'))
                      .map((iface) => (
                        <button
                          key={iface.portId}
                          className={`port-chip ${iface.linkUp ? 'up' : 'down'}`}
                          onClick={() =>
                            iface.connectedDeviceId &&
                            onAction('DISCONNECT_CABLE', { deviceId: dev.deviceId, portId: iface.portId })
                          }
                        >
                          {iface.portId}: {iface.connectedDeviceId ? `→ ${iface.connectedDeviceId}` : 'Libre'}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Contextual Workbench Drawer */}
      {drawer === 'WORKBENCH' && (
        <div className="contextual-drawer">
          <div className="drawer-header">
            <strong><Wrench size={14} /> Mesa de Mantenimiento (Taller P2)</strong>
            <div className="device-actions">
              {myInv?.handsDeviceId && !benchDevice && (
                <button
                  className="btn-primary"
                  onClick={() => onAction('PLACE_ON_WORKBENCH', { deviceId: myInv.handsDeviceId })}
                >
                  Colocar {myInv.handsDeviceId} en Mesa
                </button>
              )}
              <button className="btn-small" onClick={() => setDrawer('none')}>Cerrar</button>
            </div>
          </div>

          <div className="drawer-grid">
            <div className="rack-slot">
              <strong>assemblySlot (máx. 1 equipo):</strong>
              {benchDevice ? (
                <div className="device-actions">
                  <span>{benchDevice.deviceId} (VGA fijo conectado)</span>
                  <button className="btn-small" onClick={() => onInspectDevice(benchDevice.deviceId)}>
                    Abrir HW/BIOS
                  </button>
                  <button
                    className="btn-small"
                    onClick={() => onAction('PICKUP_FROM_WORKBENCH', { deviceId: benchDevice.deviceId })}
                  >
                    Levantar a Manos
                  </button>
                </div>
              ) : (
                <span className="device-meta">Vacío — trae un equipo desmontado del Rack 12U.</span>
              )}
            </div>

            <div className="rack-slot">
              <strong>partsTray ({workbench.partsTraySerials.length} piezas) & Mochila ({myInv?.bagSerials?.length || 0}):</strong>
              <div className="device-actions">
                {(myInv?.bagSerials || []).map((ser) => (
                  <button
                    key={ser}
                    className="btn-small"
                    onClick={() => onAction('STAGE_PART_BENCH', { serial: ser })}
                  >
                    Dejar {ser} ({assetTraces[ser]?.name || 'Pieza'})
                  </button>
                ))}
                {workbench.partsTraySerials.map((ser) => (
                  <span key={ser} className="port-chip up">
                    En bandeja: {ser}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
