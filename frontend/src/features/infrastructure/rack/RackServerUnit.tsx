import React, { useMemo, useState } from 'react';
import { Power } from 'lucide-react';
import { AssetTrace, DeviceState, PendingUsb, StorageBay } from '../../../types/simulation';
import { RackChassisFrame } from '../../../components/hardware/RackChassisFrame';
import { getDevicePowerPresentation, SelectedRackPort } from './rackHelpers';
import { DevicePowerInlets, Rj45Jack, UsbPortIcon, VgaDb15Port } from './PhysicalConnectors';
import './RackServerUnit.css';

function getUsbMountForPort(dev: DeviceState, portKey: string) {
  const usbPortsMap = dev.bios?.usbPorts || {};
  if (usbPortsMap[portKey]) return usbPortsMap[portKey];
  if (
    Object.keys(usbPortsMap).length === 0 &&
    dev.bios?.usbInserted &&
    ((dev.bios.usbPort || 'front1') === portKey || (dev.bios.usbPort === 'front' && portKey === 'front1'))
  ) {
    return {
      serial: dev.bios.usbSerial || '',
      name: dev.bios.usbInserted.includes('server') ? 'USB Vértice OS Server ISO' : 'USB Vértice OS Desktop ISO',
      iso: dev.bios.usbInserted,
    };
  }
  return null;
}

function getServerConfig(dev: DeviceState) {
  const isBackup = dev.deviceId === 'SRV-BACKUP';
  if (isBackup) {
    return {
      isBackup: true,
      rol: 'NAS / Respaldos',
      bays: 12,
      used: 5,
      tipo: 'HDD',
      size: '8 TB',
      cols: 6,
      swPort: 'p5-nas',
      toma: 'C4',
    };
  }
  return {
    isBackup: false,
    rol: 'Cómputo / Apps',
    bays: 8,
    used: 3,
    tipo: 'SSD',
    size: '1 TB',
    cols: 4,
    swPort: 'p2-srv',
    toma: 'C3',
  };
}

function bayCssClass(b: StorageBay): string {
  if (b.latchState === 'PULLED') return 'empty';
  if (b.latchState === 'OPEN') return b.slotState === 'OCCUPIED' ? 'open' : 'blank open';
  if (b.slotState === 'OCCUPIED') return 'lock';
  if (b.slotState === 'EMPTY') return 'empty';
  return 'blank';
}

interface RackServerFrontProps {
  dev: DeviceState;
  unitLabel: string;
  bagDisks?: AssetTrace[];
  pendingUsb?: PendingUsb | null;
  onSelectUsb?: (usb: PendingUsb | null) => void;
  onClearUsb?: () => void;
  registerPortRef: (deviceId: string, portId: string) => (el: HTMLButtonElement | null) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const RackServerFront: React.FC<RackServerFrontProps> = ({
  dev,
  unitLabel,
  bagDisks = [],
  pendingUsb,
  onSelectUsb,
  onClearUsb,
  registerPortRef,
  onAction,
}) => {
  const cfg = useMemo(() => getServerConfig(dev), [dev]);
  const [confirmOff, setConfirmOff] = useState(false);
  const [idLed, setIdLed] = useState(false);
  const [selBay, setSelBay] = useState(0);

  const bays: StorageBay[] = useMemo(() => {
    if (dev.storageBays && dev.storageBays.length > 0) return dev.storageBays;
    return Array.from({ length: cfg.bays }, (_, i) => ({
      bayIndex: i,
      slotState: i < cfg.used ? 'OCCUPIED' : 'BLANK',
      latchState: 'LOCKED',
      diskSerial: i < cfg.used ? `SN-${dev.deviceId}-BAY${String(i + 1).padStart(2, '0')}` : null,
      diskModel: i < cfg.used ? `${cfg.tipo} ${cfg.size}` : null,
      diskHealth: cfg.isBackup && i === 2 ? 31 : 100,
      capacityGb: cfg.isBackup ? 8000 : 1000,
    }));
  }, [dev.storageBays, dev.deviceId, cfg]);

  const pwr = getDevicePowerPresentation(dev);
  const psuA = dev.psuAOn ?? dev.pduConnected;
  const psuB = dev.psuBOn ?? dev.pduConnected;
  const hasPower = pwr.hasAC;
  const isOn = pwr.isOn;
  const sysLedCls = pwr.ledTone === 'green' ? ' ok' : pwr.ledTone === 'amber' ? ' ambar' : '';
  const hasBayFault = (b: StorageBay) => b.slotState === 'OCCUPIED' && b.diskHealth < 50;
  const healthCls = !hasPower ? '' : !psuA || !psuB || bays.some(hasBayFault) ? 'ambar' : 'ok';

  const occupiedCount = bays.filter((b) => b.slotState === 'OCCUPIED').length;
  const watts = !isOn
    ? 0
    : !cfg.isBackup
      ? 380
      : Math.max(260, Math.min(320, 260 + (occupiedCount - 4) * 15));

  const curBay = bays[selBay] || bays[0];

  const handlePwrClick = () => {
    if (!dev.powered) {
      setConfirmOff(false);
      onAction('TOGGLE_POWER', { deviceId: dev.deviceId });
    } else if (confirmOff) {
      setConfirmOff(false);
      onAction('TOGGLE_POWER', { deviceId: dev.deviceId });
    } else {
      setConfirmOff(true);
    }
  };

  const bayAction = (op: string, diskSerial?: string) => {
    onAction('SERVER_BAY_ACTION', {
      deviceId: dev.deviceId,
      bayIndex: selBay,
      op,
      ...(diskSerial ? { diskSerial } : {}),
    });
  };

  const handleUsbSlotClick = (portKey: string) => {
    const mount = getUsbMountForPort(dev, portKey);
    if (mount) {
      onAction('UNPLUG_USB_TO_BAG', { deviceId: dev.deviceId, usbPort: portKey });
      if (mount.serial) {
        onSelectUsb?.({ serial: mount.serial, name: mount.name, iso: mount.iso });
      }
      return;
    }
    if (pendingUsb) {
      onAction('PLUG_USB_FROM_BAG', {
        deviceId: dev.deviceId,
        serial: pendingUsb.serial,
        iso: pendingUsb.iso,
        usbPort: portKey,
      });
      onClearUsb?.();
    }
  };

  return (
    <div style={{ minWidth: 0 }}>
      {/* Hidden port ref anchor so front rack SVG cables keep pointing cleanly to eth0 */}
      <button
        ref={registerPortRef(dev.deviceId, 'eth0')}
        type="button"
        style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', width: 1, height: 1 }}
        tabIndex={-1}
        aria-hidden="true"
      />

      <RackChassisFrame
        uHeight={2}
        side="front"
        label={`${dev.deviceId} · ${cfg.rol} (2U)`}
        uLabel={unitLabel}
        specs={`${cfg.bays} bahías ${cfg.tipo} · ${watts} W`}
        statusBadge={
          <span
            className="mm-mono"
            style={{ fontSize: '9.5px', fontWeight: 700, padding: '2px 7px', borderRadius: 4, ...pwr.badgeStyle }}
          >
            {pwr.label}
          </span>
        }
        onUnmount={() => onAction('UNMOUNT_DEVICE', { deviceId: dev.deviceId })}
      >
        <div className="srv-chasis" style={{ background: 'transparent', border: 0, padding: '2px 0', minHeight: 0 }}>
        <div className="srv-bahias" style={{ gridTemplateColumns: `repeat(${cfg.cols}, minmax(0, 1fr))` }}>
          {bays.map((b, i) => {
            const numStr = String(i + 1).padStart(2, '0');
            const label =
              b.slotState === 'OCCUPIED'
                ? b.diskModel || `${cfg.tipo} ${cfg.size}`
                : b.slotState === 'BLANK'
                  ? 'Tapa ciega'
                  : 'Vacío';

            return (
              <button
                key={i}
                type="button"
                className={`srv-bay mm-mono ${bayCssClass(b)}${selBay === i ? ' sel' : ''}`}
                onClick={() => setSelBay(i)}
                aria-label={`Bahía ${numStr}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <b>{numStr}</b>
                  <i className={`srv-led${isOn && b.slotState === 'OCCUPIED' && b.latchState === 'LOCKED' ? ' ok' : ''}`} />
                  <i className={`srv-led${hasPower && hasBayFault(b) ? ' ambar' : ''}`} />
                </div>
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="srv-ctrl-col mm-mono">
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="srv-btn"
              disabled={!hasPower}
              onClick={handlePwrClick}
              style={{ flex: 1, opacity: hasPower ? 1 : 0.4, cursor: hasPower ? 'pointer' : 'not-allowed' }}
              title={hasPower ? 'Encender / Apagar servidor' : 'Sin suministro eléctrico'}
            >
              <Power size={11} style={{ verticalAlign: '-1px', marginRight: 4 }} />
              {confirmOff ? '¿Apagar?' : 'PWR'}
            </button>
            <button
              type="button"
              className="srv-btn"
              disabled={!hasPower}
              style={{ background: hasPower && idLed ? '#1565d8' : '#15171a', opacity: hasPower ? 1 : 0.4 }}
              onClick={() => setIdLed((v) => !v)}
            >
              ID
            </button>
          </div>

          <div style={{ display: 'flex', gap: 12, fontSize: '10.5px', alignItems: 'center' }}>
            <span>
              <i className={`srv-led${sysLedCls}`} /> SYST
            </span>
            <span>
              <i className={`srv-led ${healthCls}`} /> HLTH
            </span>
          </div>

          <div style={{ fontSize: '11px' }}>
            <strong>{dev.deviceId}</strong> · {unitLabel} · {watts} W
          </div>
          <div style={{ fontSize: '10px', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span>{cfg.rol}</span>
            {(cfg.isBackup ? ['front1'] : ['front1', 'front2']).map((portKey, idx) => {
              const mount = getUsbMountForPort(dev, portKey);
              const ready = !mount && Boolean(pendingUsb);
              const shortLbl = mount ? `USB${idx + 1}: ISO` : cfg.isBackup ? 'USB' : `USB${idx + 1}`;
              return (
                <UsbPortIcon
                  key={portKey}
                  label={shortLbl}
                  connected={Boolean(mount)}
                  ready={ready}
                  title={
                    mount
                      ? `${mount.name} (${mount.iso}) — Clic para retirar`
                      : ready
                        ? `Clic para conectar ${pendingUsb!.name} en ${portKey}`
                        : `Puerto ${portKey} libre (toma una USB de la Mochila [I])`
                  }
                  onClick={() => handleUsbSlotClick(portKey)}
                />
              );
            })}
          </div>
        </div>
        </div>
      </RackChassisFrame>

      <div className="srv-bay-bar mm-mono" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div>
            <strong>Bahía {String(selBay + 1).padStart(2, '0')}</strong>
            {' · '}
            <span>
              {curBay.slotState === 'OCCUPIED'
                ? 'Ocupado'
                : curBay.slotState === 'BLANK'
                  ? 'Tapa ciega'
                  : 'Vacío'}
            </span>
            {' · '}
            <span style={{ color: '#94a3b8' }}>
              {curBay.latchState === 'LOCKED'
                ? 'Cerrada'
                : curBay.latchState === 'OPEN'
                  ? 'Pestaña abierta'
                  : 'Charola afuera'}
            </span>
            {curBay.slotState === 'OCCUPIED' && (
              <span style={{ color: curBay.diskHealth < 50 ? '#ffb347' : '#7ee2a0' }}>
                {' '}· {curBay.diskHealth < 50 ? 'Dañado' : 'Saludable'} ({curBay.diskHealth}%)
              </span>
            )}
          </div>
          {dev.powered && (
            <span style={{ color: '#fbbf24', fontSize: '0.68rem' }}>
              ⚠ Servidor encendido: se recomienda apagarlo antes de manipular charolas o discos.
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {curBay.latchState === 'LOCKED' && (
            <button type="button" className="srv-btn" onClick={() => bayAction('OPEN_LATCH')}>
              Abrir pestaña
            </button>
          )}

          {curBay.latchState === 'OPEN' && (
            <>
              <button type="button" className="srv-btn" onClick={() => bayAction('PULL_TRAY')}>
                Sacar charola
              </button>
              <button type="button" className="srv-btn" onClick={() => bayAction('CLOSE_LATCH')}>
                Cerrar pestaña
              </button>
            </>
          )}

          {curBay.latchState === 'PULLED' && curBay.slotState === 'BLANK' && (
            <>
              <button type="button" className="srv-btn" onClick={() => bayAction('REMOVE_BLANK')}>
                Retirar tapa ciega
              </button>
              <button type="button" className="srv-btn" onClick={() => bayAction('PUSH_TRAY')}>
                Meter charola
              </button>
            </>
          )}

          {curBay.latchState === 'PULLED' && curBay.slotState === 'OCCUPIED' && (
            <>
              <button type="button" className="srv-btn" onClick={() => bayAction('REMOVE_DISK')}>
                Quitar disco (a mochila)
              </button>
              <button type="button" className="srv-btn" onClick={() => bayAction('PUSH_TRAY')}>
                Meter charola
              </button>
            </>
          )}

          {curBay.latchState === 'PULLED' && curBay.slotState === 'EMPTY' && (
            <>
              {bagDisks.length > 0 ? (
                bagDisks.map((d) => (
                  <button
                    key={d.serial}
                    type="button"
                    className="srv-btn"
                    style={{ borderColor: '#38bdf8', color: '#7dd3fc' }}
                    onClick={() => bayAction('INSERT_DISK', d.serial)}
                  >
                    Conectar {d.name} ({d.health ?? 100}%)
                  </button>
                ))
              ) : (
                <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                  Sin discos en inventario
                </span>
              )}
              <button type="button" className="srv-btn" onClick={() => bayAction('INSTALL_BLANK')}>
                Poner tapa ciega
              </button>
              <button type="button" className="srv-btn" onClick={() => bayAction('PUSH_TRAY')}>
                Meter charola
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface RackServerRearProps {
  dev: DeviceState;
  uLabel?: string;
  psuAPlugged?: boolean;
  psuBPlugged?: boolean;
  psuASourceText?: string;
  psuBSourceText?: string;
  selectedPowerDeviceId?: string | null;
  onPowerInletClick?: (dev: DeviceState, isPlugged: boolean, psuIndex: number) => void;
  pendingUsb?: PendingUsb | null;
  onSelectUsb?: (usb: PendingUsb | null) => void;
  onClearUsb?: () => void;
  onSelectPort: (port: SelectedRackPort) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const RackServerRear: React.FC<RackServerRearProps> = ({
  dev,
  uLabel,
  psuAPlugged,
  psuBPlugged,
  psuASourceText = 'Sin toma AC',
  psuBSourceText = 'Sin toma AC',
  selectedPowerDeviceId,
  onPowerInletClick,
  pendingUsb,
  onSelectUsb,
  onClearUsb,
  onSelectPort,
  onAction,
}) => {
  const cfg = useMemo(() => getServerConfig(dev), [dev]);
  const [auxNics, setAuxNics] = useState<[boolean, boolean]>([false, false]);

  const handleRearUsbClick = (portKey: string) => {
    const mount = getUsbMountForPort(dev, portKey);
    if (mount) {
      onAction('UNPLUG_USB_TO_BAG', { deviceId: dev.deviceId, usbPort: portKey });
      if (mount.serial) {
        onSelectUsb?.({ serial: mount.serial, name: mount.name, iso: mount.iso });
      }
      return;
    }
    if (pendingUsb) {
      onAction('PLUG_USB_FROM_BAG', {
        deviceId: dev.deviceId,
        serial: pendingUsb.serial,
        iso: pendingUsb.iso,
        usbPort: portKey,
      });
      onClearUsb?.();
    }
  };

  const psuA = dev.psuAOn ?? dev.pduConnected;
  const psuB = dev.psuBOn ?? dev.pduConnected;
  const hasPower = Boolean(dev.hasPower && (psuA || psuB));
  const isOn = Boolean(hasPower && dev.powered);
  const eth0 = dev.interfaces?.eth0;
  const eth0Connected = Boolean(eth0?.connectedDeviceId);

  const handleUsbSlotClick = (portKey: string) => {
    const mount = getUsbMountForPort(dev, portKey);
    if (mount) {
      onAction('UNPLUG_USB_TO_BAG', { deviceId: dev.deviceId, usbPort: portKey });
      if (mount.serial) {
        onSelectUsb?.({ serial: mount.serial, name: mount.name, iso: mount.iso });
      }
      return;
    }
    if (pendingUsb) {
      onAction('PLUG_USB_FROM_BAG', {
        deviceId: dev.deviceId,
        serial: pendingUsb.serial,
        iso: pendingUsb.iso,
        usbPort: portKey,
      });
      onClearUsb?.();
    }
  };

  return (
    <RackChassisFrame
      uHeight={2}
      side="rear"
      label={`${dev.deviceId} · Red, Energía PSU-A/B e iDRAC`}
      uLabel={uLabel}
      specs={`PSU-A: ${psuASourceText} · PSU-B: ${psuBSourceText}`}
    >
      <div className="srv-chasis srv-atras" style={{ background: 'transparent', border: 0, padding: '2px 0', minHeight: 0 }}>
        <DevicePowerInlets
          deviceId={dev.deviceId}
          psuCount={2}
          psuAPlugged={psuA}
          psuBPlugged={psuB}
          psuASourceText={psuASourceText}
          psuBSourceText={psuBSourceText}
          selectedPowerDeviceId={selectedPowerDeviceId}
          onSelectSlot={(active, idx) =>
            onPowerInletClick
              ? onPowerInletClick(dev, active, idx ?? 0)
              : onAction('TOGGLE_SWITCH_PSU', { deviceId: dev.deviceId, psuIndex: idx ?? 0 })
          }
        />

        <div className="srv-fan" />
        <div className="srv-fan" />
        <div className="srv-fan" />

        <div style={{ display: 'flex', gap: 8 }}>
          <Rj45Jack
            size="md"
            showLed
            connected={eth0Connected}
            linkUp={Boolean(isOn && eth0?.linkUp)}
            warn={Boolean(isOn && eth0Connected && !eth0?.linkUp)}
            label="eth0"
            sublabel={eth0Connected ? cfg.swPort : 'libre'}
            labelColor="#111"
            onClick={() => onSelectPort({ deviceId: dev.deviceId, portId: 'eth0' })}
            title="Inspeccionar eth0"
          />

          <Rj45Jack
            size="md"
            showLed
            connected={auxNics[0]}
            linkUp={Boolean(isOn && auxNics[0])}
            label="eth1"
            sublabel={auxNics[0] ? 'conectado' : 'libre'}
            labelColor="#111"
            onClick={() => setAuxNics(([a, b]) => [!a, b])}
          />

          <Rj45Jack
            size="md"
            showLed
            connected={auxNics[1]}
            linkUp={Boolean(hasPower && auxNics[1])}
            label="iDRAC"
            sublabel={auxNics[1] ? 'conectado' : 'libre'}
            labelColor="#111"
            onClick={() => setAuxNics(([a, b]) => [a, !b])}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          <VgaDb15Port
            connected={dev.vgaConnected}
            onClick={() => onAction('TOGGLE_VGA', { deviceId: dev.deviceId })}
          />
          {(() => {
            const mount = getUsbMountForPort(dev, 'rear1');
            const ready = !mount && Boolean(pendingUsb);
            return (
              <UsbPortIcon
                label={mount ? 'USB: ISO' : 'USB'}
                textColor="#111"
                connected={Boolean(mount)}
                ready={ready}
                title={
                  mount
                    ? `${mount.name} (${mount.iso}) — Clic para retirar`
                    : ready
                      ? `Clic para conectar ${pendingUsb!.name} en rear1`
                      : 'Puerto rear1 libre (toma una USB de la Mochila [I])'
                }
                onClick={() => handleRearUsbClick('rear1')}
              />
            );
          })()}
        </div>
      </div>
    </RackChassisFrame>
  );
};
