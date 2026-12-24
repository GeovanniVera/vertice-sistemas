import React, { useEffect, useState } from 'react';
import { ArrowLeft, Backpack, Keyboard, Monitor, Mouse, PcCase, Plus, Power, ShoppingCart, Unplug, X } from 'lucide-react';
import {
  CatalogItem,
  PendingCable,
  PendingUsb,
  UsbMount,
  WorkstationDesk,
  WorldState,
} from '../../types/simulation';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';
import { BackpackDrawer, BackpackSlotItem } from '../hud/BackpackDrawer';
import { CartDrawer } from '../hud/CartDrawer';
import { GearId } from '../hud/gearCatalog';
import { DesktopOsModal, NavResult } from './DesktopOsModal';
import { PcTowerPane } from './PcTowerPane';
import { UsbPortKey } from './types';
import './WorkstationModal.css';

interface WorkstationModalProps {
  playerId?: string;
  desk: WorkstationDesk;
  worldState: WorldState;
  catalog: CatalogItem[];
  navResult: NavResult | null;
  loginStatus: { ok: boolean; message: string; seq: number } | null;
  pendingCable?: PendingCable | null;
  pendingUsb?: PendingUsb | null;
  sparePatchCables?: number;
  lastTermOutput: { deviceId: string; output: string; seq: number } | null;
  onStartCable?: (cable: PendingCable) => void;
  onClearCable?: () => void;
  onSelectUsb?: (usb: PendingUsb | null) => void;
  onClearUsb?: () => void;
  onNavigate: (sourceDeviceId: string, url: string) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onExecuteCommand: (deviceId: string, command: string) => void;
  onOpenHardwareBios: (deviceId: string) => void;
  onClose: () => void;
}

export const WorkstationModal: React.FC<WorkstationModalProps> = ({
  playerId,
  desk,
  worldState,
  catalog,
  navResult,
  loginStatus,
  pendingCable,
  pendingUsb,
  sparePatchCables = 0,
  lastTermOutput,
  onStartCable,
  onClearCable,
  onSelectUsb,
  onClearUsb,
  onNavigate,
  onAction,
  onExecuteCommand,
  onOpenHardwareBios,
  onClose,
}) => {
  const [view, setView] = useState<'general' | 'monitor' | 'gabinete'>('general');
  const [monitorMode, setMonitorMode] = useState<'front' | 'rear' | 'both'>('front');
  const [towerTab, setTowerTab] = useState<'front' | 'rear' | 'both'>('both');
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedCartId, setSelectedCartId] = useState<string | undefined>(undefined);
  const [quickGearId, setQuickGearId] = useState<GearId>('electrician-kit');

  const device = desk.deviceId ? worldState.devices[desk.deviceId] ?? null : null;
  const activeView =
    view === 'monitor' && !desk.hasMonitor
      ? 'general'
      : view === 'gabinete' && !device
        ? 'general'
        : view;

  useEscapeToClose(() => {
    if (inventoryOpen || cartOpen) {
      setInventoryOpen(false);
      setCartOpen(false);
    } else if (activeView !== 'general') {
      setView('general');
    } else {
      onClose();
    }
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        setCartOpen(false);
        setInventoryOpen((o) => !o);
        return;
      }
      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        setInventoryOpen(false);
        setCartOpen((o) => !o);
        return;
      }
      if (activeView === 'gabinete') {
        if (e.key === '1') {
          e.preventDefault();
          setTowerTab('front');
        } else if (e.key === '2') {
          e.preventDefault();
          setTowerTab('rear');
        } else if (e.key === '3') {
          e.preventDefault();
          setTowerTab('both');
        } else if (e.key === 'g' || e.key === 'G') {
          if (desk.hasMonitor) {
            e.preventDefault();
            setView('monitor');
          }
        } else if (e.key === 'Enter' && (towerTab === 'rear' || towerTab === 'both')) {
          if (target?.tagName !== 'BUTTON') {
            e.preventDefault();
            handleEth0Action();
          }
        }
      } else if (activeView === 'monitor') {
        if (e.key === '1') {
          e.preventDefault();
          setMonitorMode('front');
        } else if (e.key === '2') {
          e.preventDefault();
          setMonitorMode('rear');
        } else if (e.key === '3') {
          e.preventDefault();
          setMonitorMode('both');
        } else if (e.key === 'g' || e.key === 'G') {
          if (device) {
            e.preventDefault();
            setView('gabinete');
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, desk.hasMonitor, towerTab, device?.deviceId, pendingCable, inventoryOpen, cartOpen, worldState.faceplates]);

  const activePlayerId = playerId || 'anon';
  const playerInv = worldState.playerInventories?.[activePlayerId];

  const extraBackpackItems: BackpackSlotItem[] = [];
  if (desk.hasPeripherals) {
    const kbSerial = `USB-KB-${device?.deviceId || desk.deskId}`;
    const msSerial = `USB-MS-${device?.deviceId || desk.deskId}`;
    extraBackpackItems.push({
      id: kbSerial,
      label: desk.keyboardUsbPort ? `Tec (${desk.keyboardUsbPort})` : 'USB Teclado',
      meta: 'Receptor inalámbrico USB Teclado',
      kind: 'usb',
      equipped: pendingUsb?.iso === 'usb-keyboard',
      onClick: () => {
        if (desk.keyboardUsbPort) {
          onAction('UNPLUG_DESK_PERIPHERAL_USB', { deskId: desk.deskId, peripheral: 'keyboard' });
        }
        if (pendingUsb?.iso === 'usb-keyboard') {
          onClearUsb?.();
        } else {
          onSelectUsb?.({ serial: kbSerial, name: 'Receptor USB Teclado', iso: 'usb-keyboard' });
        }
      },
    });
    extraBackpackItems.push({
      id: msSerial,
      label: desk.mouseUsbPort ? `Rat (${desk.mouseUsbPort})` : 'USB Ratón',
      meta: 'Receptor inalámbrico USB Ratón',
      kind: 'usb',
      equipped: pendingUsb?.iso === 'usb-mouse',
      onClick: () => {
        if (desk.mouseUsbPort) {
          onAction('UNPLUG_DESK_PERIPHERAL_USB', { deskId: desk.deskId, peripheral: 'mouse' });
        }
        if (pendingUsb?.iso === 'usb-mouse') {
          onClearUsb?.();
        } else {
          onSelectUsb?.({ serial: msSerial, name: 'Receptor USB Ratón', iso: 'usb-mouse' });
        }
      },
    });
  }

  const inventoryButton = (
    <>
      <button
        type="button"
        className={`ws-btn ${inventoryOpen ? 'active' : ''}`}
        onClick={() => {
          setCartOpen(false);
          setInventoryOpen((o) => !o);
        }}
        title="Abrir/cerrar Mochila [I]"
      >
        <Backpack size={14} /> [I] Mochila
      </button>
      <button
        type="button"
        className={`ws-btn ${cartOpen ? 'active' : ''}`}
        onClick={() => {
          setInventoryOpen(false);
          setCartOpen((o) => !o);
        }}
        title="Abrir/cerrar Carrito [C]"
      >
        <ShoppingCart size={14} /> [C] Carrito
      </button>
    </>
  );

  const monitorAcConnected = desk.monitorAcConnected !== false;
  const roomHasPower = device ? (device.hasPower ?? true) : true;
  const monitorHasPower = monitorAcConnected && roomHasPower;
  const isPcPoweredOn = Boolean(device && (device.hasPower ?? true) && device.powered);
  const gpuDead = Boolean(device?.components?.gpu && device.components.gpu.health <= 0);
  const hasSignal = Boolean(monitorHasPower && device && isPcPoweredOn && device.vgaConnected && !gpuDead);

  const keyboardConnected = Boolean(desk.hasPeripherals && desk.keyboardUsbPort);
  const mouseConnected = Boolean(desk.hasPeripherals && desk.mouseUsbPort);
  const canInteractOs = keyboardConnected && mouseConnected;

  const monitorSprite = !monitorHasPower
    ? '/sprites/workstation/monitor/monitor_frente_apagado.png'
    : !hasSignal
      ? '/sprites/workstation/monitor/monitor_frente_sin_senal.png'
      : '/sprites/workstation/monitor/monitor_frente_login.png';

  const gabineteSprite = isPcPoweredOn
    ? '/sprites/workstation/gabinete/gabinete_frente_encendido.png'
    : '/sprites/workstation/gabinete/gabinete_frente_apagado.png';

  const findConnectedFp = () => {
    if (!device) return null;
    for (const fp of Object.values(worldState.faceplates || {})) {
      for (const [pid, pt] of Object.entries(fp.ports || {})) {
        if (pt.deviceId === device.deviceId) {
          return { faceplateId: fp.faceplateId, label: fp.label, portId: pid };
        }
      }
    }
    return null;
  };

  const getPortMount = (portKey: UsbPortKey): UsbMount | null => {
    if (!device) return null;
    const usbPortsMap = device.bios.usbPorts || {};
    if (usbPortsMap[portKey]) return usbPortsMap[portKey];
    const connectedUsbEntries = Object.entries(usbPortsMap);
    if (
      connectedUsbEntries.length === 0 &&
      device.bios.usbInserted &&
      ((device.bios.usbPort || 'front1') === portKey ||
        (device.bios.usbPort === 'front' && portKey === 'front1'))
    ) {
      return {
        serial: device.bios.usbSerial || '',
        name: device.bios.usbInserted.includes('server')
          ? 'USB Vértice OS Server ISO'
          : 'USB Vértice OS Desktop ISO',
        iso: device.bios.usbInserted,
      };
    }
    return null;
  };

  const handleUsbSlotClick = (portKey: UsbPortKey) => {
    if (!device) return;
    const mount = getPortMount(portKey);
    if (mount) {
      if (mount.iso === 'usb-keyboard') {
        onAction('UNPLUG_DESK_PERIPHERAL_USB', { deskId: desk.deskId, peripheral: 'keyboard' });
        onSelectUsb?.({
          serial: mount.serial || `USB-KB-${device.deviceId}`,
          name: mount.name || 'Receptor USB Teclado',
          iso: 'usb-keyboard',
        });
        return;
      }
      if (mount.iso === 'usb-mouse') {
        onAction('UNPLUG_DESK_PERIPHERAL_USB', { deskId: desk.deskId, peripheral: 'mouse' });
        onSelectUsb?.({
          serial: mount.serial || `USB-MS-${device.deviceId}`,
          name: mount.name || 'Receptor USB Ratón',
          iso: 'usb-mouse',
        });
        return;
      }
      onAction('UNPLUG_USB_TO_BAG', { deviceId: device.deviceId, usbPort: portKey });
      if (mount.serial) {
        onSelectUsb?.({ serial: mount.serial, name: mount.name, iso: mount.iso });
      }
      return;
    }
    if (pendingUsb) {
      if (pendingUsb.iso === 'usb-keyboard') {
        onAction('PLUG_DESK_PERIPHERAL_USB', {
          deskId: desk.deskId,
          peripheral: 'keyboard',
          usbPort: portKey,
        });
        onClearUsb?.();
        return;
      }
      if (pendingUsb.iso === 'usb-mouse') {
        onAction('PLUG_DESK_PERIPHERAL_USB', {
          deskId: desk.deskId,
          peripheral: 'mouse',
          usbPort: portKey,
        });
        onClearUsb?.();
        return;
      }
      onAction('PLUG_USB_FROM_BAG', {
        deviceId: device.deviceId,
        serial: pendingUsb.serial,
        iso: pendingUsb.iso,
        usbPort: portKey,
      });
      onClearUsb?.();
    }
  };

  const handleEth0Action = () => {
    if (!device) return;
    const connectedFp = findConnectedFp();
    const eth = device.interfaces?.eth0;
    const isEthConn = Boolean(connectedFp || eth?.connectedDeviceId || eth?.cableAttached);

    if (pendingCable?.fromKind === 'faceplate_port' && !connectedFp && !eth?.cableAttached) {
      onAction('CONNECT_DEVICE_FACEPLATE', {
        deviceId: device.deviceId,
        iface: 'eth0',
        faceplateId: pendingCable.faceplateId,
        portId: pendingCable.portId,
      });
      onClearCable?.();
      return;
    }
    if (pendingCable?.fromKind === 'pc' && pendingCable.deviceId === device.deviceId) {
      onClearCable?.();
      return;
    }
    if (isEthConn) {
      if (connectedFp) {
        onAction('DISCONNECT_DEVICE_FACEPLATE', {
          faceplateId: connectedFp.faceplateId,
          portId: connectedFp.portId,
        });
      } else {
        onAction('UNPLUG_PC_ETHERNET', { deviceId: device.deviceId, iface: 'eth0' });
      }
      return;
    }
    onStartCable?.({
      fromKind: 'pc',
      deviceId: device.deviceId,
      label: `eth0 (${device.deviceId})`,
    });
  };

  return (
    <div className="ws-backdrop">
      <div className="ws-shell">
        {activeView === 'general' && (
          <>
            <header className="ws-topbar mm-mono">
              <div className="ws-topbar-left">
                <strong>ESTACIÓN DE TRABAJO</strong>
                <span style={{ color: '#94a3b8', fontSize: 12 }}>
                  {desk.deskId} ({desk.department} · {desk.floor})
                </span>
              </div>
              <div className="ws-topbar-right">
                {desk.hasPeripherals && (
                  <button
                    type="button"
                    className="ws-btn danger"
                    onClick={() =>
                      onAction('UNMOUNT_DESK_EXTRAS', { deskId: desk.deskId, part: 'peripherals' })
                    }
                    title="Guardar Teclado y Ratón en tu mochila"
                  >
                    Desmontar Teclado/Ratón
                  </button>
                )}
                {inventoryButton}
                <button type="button" className="ws-btn" onClick={onClose}>
                  <X size={14} /> [ESC] Salir
                </button>
              </div>
            </header>

            <div className="ws-stage-wrap">
              <div className="ws-scene">
                <img
                  src="/sprites/workstation/mesa.png"
                  alt="Mesa"
                  className="ws-sprite"
                  style={{
                    position: 'absolute',
                    left: '0%',
                    top: '51.02%',
                    width: '100%',
                    height: '48.98%',
                  }}
                />

                {desk.hasMonitor ? (
                  <div
                    role="button"
                    tabIndex={0}
                    className="ws-slot-mounted"
                    style={{ left: '6.25%', top: '8.16%', width: '48.00%', height: '48.98%' }}
                    onClick={() => setView('monitor')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setView('monitor');
                    }}
                    title="Clic para abrir vista del Monitor"
                  >
                    <img
                      src={monitorSprite}
                      alt="Monitor"
                      className="ws-sprite"
                      style={{ width: '100%', height: '100%', display: 'block' }}
                    />
                    <span className="ws-slot-badge mm-mono">Monitor (clic para abrir)</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="ws-slot-empty mm-mono"
                    style={{ left: '12%', top: '14%', width: '36%', height: '34%' }}
                    onClick={() => onAction('PLACE_MONITOR_ON_DESK', { deskId: desk.deskId })}
                    title="Montar Monitor (requiere cargarlo en Manos)"
                  >
                    <Monitor size={24} />
                    <span>
                      <Plus size={12} style={{ display: 'inline' }} /> Montar Monitor
                    </span>
                  </button>
                )}

                {device ? (
                  <div
                    role="button"
                    tabIndex={0}
                    className="ws-slot-mounted"
                    style={{ left: '72.50%', top: '6.80%', width: '20.00%', height: '48.98%' }}
                    onClick={() => setView('gabinete')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setView('gabinete');
                    }}
                    title="Clic para abrir vista del Gabinete"
                  >
                    <img
                      src={gabineteSprite}
                      alt="Gabinete"
                      className="ws-sprite"
                      style={{ width: '100%', height: '100%', display: 'block' }}
                    />
                    <span className="ws-slot-badge mm-mono">{device.deviceId}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="ws-slot-empty mm-mono"
                    style={{ left: '72.50%', top: '10%', width: '20.00%', height: '40%' }}
                    onClick={() => onAction('PLACE_PC_ON_DESK', { deskId: desk.deskId })}
                    title="Montar Gabinete / PC armada (requiere cargarla en Manos)"
                  >
                    <PcCase size={24} />
                    <span>
                      <Plus size={12} style={{ display: 'inline' }} /> Montar Gabinete
                    </span>
                  </button>
                )}

                {desk.hasPeripherals ? (
                  <>
                    {keyboardConnected ? (
                      <div
                        role="button"
                        tabIndex={0}
                        className="ws-slot-mounted"
                        style={{ left: '13.50%', top: '54.76%', width: '32.50%', height: '8.84%' }}
                        onClick={() => setView('gabinete')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') setView('gabinete');
                        }}
                        title={`Teclado conectado en ${desk.keyboardUsbPort} — clic para gestionar USB en Gabinete`}
                      >
                        <img
                          src="/sprites/workstation/teclado.png"
                          alt="Teclado"
                          className="ws-sprite"
                          style={{ width: '100%', height: '100%', display: 'block' }}
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="ws-slot-empty mm-mono"
                        style={{
                          left: '13.50%',
                          top: '54.76%',
                          width: '32.50%',
                          height: '10%',
                          flexDirection: 'row',
                          fontSize: 11,
                          borderColor: '#facc15',
                          color: '#fde047',
                        }}
                        onClick={() => {
                          onSelectUsb?.({
                            serial: `USB-KB-${device?.deviceId || desk.deskId}`,
                            name: 'Receptor USB Teclado',
                            iso: 'usb-keyboard',
                          });
                          setView('gabinete');
                        }}
                        title="Conecta el Teclado a uno de los 6 puertos USB del Gabinete"
                      >
                        <Keyboard size={15} /> Conectar Teclado USB
                      </button>
                    )}

                    {mouseConnected ? (
                      <div
                        role="button"
                        tabIndex={0}
                        className="ws-slot-mounted"
                        style={{ left: '50.00%', top: '54.42%', width: '4.00%', height: '8.16%' }}
                        onClick={() => setView('gabinete')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') setView('gabinete');
                        }}
                        title={`Ratón conectado en ${desk.mouseUsbPort} — clic para gestionar USB en Gabinete`}
                      >
                        <img
                          src="/sprites/workstation/raton.png"
                          alt="Ratón"
                          className="ws-sprite"
                          style={{ width: '100%', height: '100%', display: 'block' }}
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="ws-slot-empty mm-mono"
                        style={{
                          left: '48.50%',
                          top: '54.42%',
                          width: '15%',
                          height: '10%',
                          flexDirection: 'row',
                          fontSize: 10,
                          borderColor: '#facc15',
                          color: '#fde047',
                        }}
                        onClick={() => {
                          onSelectUsb?.({
                            serial: `USB-MS-${device?.deviceId || desk.deskId}`,
                            name: 'Receptor USB Ratón',
                            iso: 'usb-mouse',
                          });
                          setView('gabinete');
                        }}
                        title="Conecta el Ratón a uno de los 6 puertos USB del Gabinete"
                      >
                        <Mouse size={14} /> Conectar Ratón
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="ws-slot-empty mm-mono"
                      style={{
                        left: '13.50%',
                        top: '54.76%',
                        width: '32.50%',
                        height: '10%',
                        flexDirection: 'row',
                        fontSize: 11,
                      }}
                      onClick={() => onAction('PLACE_PERIPHERALS_ON_DESK', { deskId: desk.deskId })}
                      title="Montar Teclado y Ratón (desde Mochila)"
                    >
                      <Keyboard size={16} /> + Montar Teclado
                    </button>
                    <button
                      type="button"
                      className="ws-slot-empty mm-mono"
                      style={{
                        left: '48.50%',
                        top: '54.42%',
                        width: '12%',
                        height: '10%',
                        flexDirection: 'row',
                        fontSize: 10,
                      }}
                      onClick={() => onAction('PLACE_PERIPHERALS_ON_DESK', { deskId: desk.deskId })}
                      title="Montar Teclado y Ratón (desde Mochila)"
                    >
                      <Mouse size={14} /> + Ratón
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        )}

        {activeView === 'monitor' && (
          <>
            <header className="ws-topbar mm-mono">
              <div className="ws-topbar-left">
                <button type="button" className="ws-btn" onClick={() => setView('general')}>
                  <ArrowLeft size={14} /> Volver a Estación
                </button>
                <strong>MONITOR {device ? `— ${device.deviceId}` : ''}</strong>
              </div>
              <div className="ws-topbar-right">
                <button
                  type="button"
                  className={`ws-btn ${monitorMode === 'front' ? 'active' : ''}`}
                  onClick={() => setMonitorMode('front')}
                >
                  [1] Frente
                </button>
                <button
                  type="button"
                  className={`ws-btn ${monitorMode === 'rear' ? 'active' : ''}`}
                  onClick={() => setMonitorMode('rear')}
                >
                  [2] Trasero
                </button>
                <button
                  type="button"
                  className={`ws-btn ${monitorMode === 'both' ? 'active' : ''}`}
                  onClick={() => setMonitorMode('both')}
                >
                  [3] Ambos
                </button>
                {device && (
                  <button
                    type="button"
                    className="ws-btn"
                    onClick={() => setView('gabinete')}
                    title="Ir a la vista del Gabinete"
                  >
                    <PcCase size={14} /> [G] Gabinete
                  </button>
                )}
                <button
                  type="button"
                  className="ws-btn danger"
                  disabled={Boolean(device?.vgaConnected) || Boolean(desk.monitorAcConnected)}
                  onClick={() => {
                    onAction('UNMOUNT_DESK_EXTRAS', { deskId: desk.deskId, part: 'monitor' });
                    setView('general');
                  }}
                  title={
                    Boolean(device?.vgaConnected) || Boolean(desk.monitorAcConnected)
                      ? 'Desconecta VGA y cable AC antes de desmontar el monitor'
                      : 'Desmontar monitor a tus manos'
                  }
                >
                  <Unplug size={14} /> Desmontar
                </button>
                {device && !isPcPoweredOn && (
                  <button
                    type="button"
                    className="ws-btn power-float"
                    onClick={() => onAction('TOGGLE_POWER', { deviceId: device.deviceId })}
                    title="Encender el gabinete para ver el arranque"
                  >
                    <Power size={14} /> Encender gabinete
                  </button>
                )}
                {inventoryButton}
              </div>
            </header>

            <div className="ws-monitor-split">
              {(monitorMode === 'front' || monitorMode === 'both') && (
                <div className="ws-monitor-front-pane">
                  {device ? (
                    <div
                      style={{
                        flex: 1,
                        minHeight: 0,
                        pointerEvents: canInteractOs ? 'auto' : 'none',
                      }}
                    >
                      <DesktopOsModal
                        key={device.deviceId}
                        device={device}
                        worldState={worldState}
                        catalog={catalog}
                        navResult={navResult}
                        loginStatus={loginStatus}
                        pendingCable={pendingCable}
                        pendingUsb={pendingUsb}
                        sparePatchCables={sparePatchCables}
                        onStartCable={onStartCable}
                        onClearCable={onClearCable}
                        onSelectUsb={onSelectUsb}
                        onClearUsb={onClearUsb}
                        onNavigate={onNavigate}
                        onAction={onAction}
                        onExecuteCommand={onExecuteCommand}
                        lastTermOutput={lastTermOutput}
                        embeddedMonitorOnly
                        monitorAcConnected={monitorAcConnected}
                        onOpenHardwareBios={() => onOpenHardwareBios(device.deviceId)}
                        onClose={() => setView('general')}
                      />
                    </div>
                  ) : (
                    <div
                      className="mm-mono"
                      style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: '#05070a',
                        color: '#64748b',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <strong style={{ color: '#e2e8f0', letterSpacing: '0.12em' }}>
                        {monitorHasPower ? 'NO SIGNAL' : 'SIN CORRIENTE'}
                      </strong>
                      <span style={{ fontSize: 12 }}>
                        {monitorHasPower
                          ? 'No hay gabinete montado en esta mesa.'
                          : 'Conecta el cable de corriente en la vista Trasero.'}
                      </span>
                    </div>
                  )}

                  {device && monitorHasPower && !canInteractOs && (
                    <div className="ws-monitor-no-periph mm-mono">
                      <strong>
                        {!desk.hasPeripherals
                          ? 'TECLADO Y RATÓN NO MONTADOS'
                          : 'TECLADO O RATÓN SIN CONECTAR AL GABINETE'}
                      </strong>
                      <span>
                        {!desk.hasPeripherals
                          ? 'Vuelve a la Vista General y monta el Kit Teclado + Mouse para interactuar con la pantalla.'
                          : 'Conecta tanto el Teclado como el Ratón en cualquiera de los 6 puertos USB del Gabinete.'}
                      </span>
                      {desk.hasPeripherals && (
                        <button
                          type="button"
                          className="ws-btn"
                          onClick={() => setView('gabinete')}
                        >
                          <PcCase size={14} /> [G] Ir a Gabinete
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(monitorMode === 'rear' || monitorMode === 'both') && (
                <div className={`ws-monitor-rear-pane ${monitorMode === 'both' ? 'side' : ''}`}>
                  <div className="ws-monitor-rear-stage">
                    <img
                      src="/sprites/workstation/monitor/monitor_trasera.png"
                      alt="Monitor Trasera"
                      className="ws-sprite"
                      style={{ width: '100%', height: '100%', display: 'block' }}
                    />

                    <button
                      type="button"
                      className={`ws-hotspot ${monitorAcConnected ? 'connected' : 'disconnected'}`}
                      style={{ left: '23.96%', top: '61.11%', width: '10.94%', height: '9.72%' }}
                      onClick={() => onAction('TOGGLE_MONITOR_AC', { deskId: desk.deskId })}
                      title={monitorAcConnected ? 'Desconectar cable de corriente' : 'Conectar cable de corriente'}
                    >
                      <span className="ws-hotspot-tag mm-mono">
                        AC: {monitorAcConnected ? 'Conectado' : 'Desconectado'}
                      </span>
                    </button>

                    <button
                      type="button"
                      className={`ws-hotspot ${device?.vgaConnected ? 'connected' : 'disconnected'}`}
                      style={{ left: '65.10%', top: '61.81%', width: '13.02%', height: '8.33%' }}
                      onClick={() => {
                        if (device) onAction('TOGGLE_VGA', { deviceId: device.deviceId });
                      }}
                      title={
                        !device
                          ? 'No hay gabinete montado en la mesa'
                          : device.vgaConnected
                            ? 'Desconectar cable VGA'
                            : 'Conectar cable VGA'
                      }
                    >
                      <span className="ws-hotspot-tag mm-mono">
                        VGA: {!device ? 'Sin PC' : device.vgaConnected ? 'Conectado' : 'Desconectado'}
                      </span>
                    </button>
                  </div>

                  <div className="mm-mono" style={{ display: 'flex', gap: 12, fontSize: 12, color: '#94a3b8' }}>
                    <span>Corriente: {monitorAcConnected ? 'Conectada' : 'Desconectada'}</span>
                    <span>·</span>
                    <span>VGA: {!device ? 'Sin gabinete' : device.vgaConnected ? 'Conectado' : 'Desconectado'}</span>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {activeView === 'gabinete' && device && (
          <>
            <header className="ws-topbar mm-mono">
              <div className="ws-topbar-left">
                <button type="button" className="ws-btn" onClick={() => setView('general')}>
                  <ArrowLeft size={14} /> Volver a Estación
                </button>
                <strong>GABINETE — {device.deviceId}</strong>
              </div>
              <div className="ws-topbar-right">
                {desk.hasMonitor && (
                  <button type="button" className="ws-btn" onClick={() => setView('monitor')}>
                    <Monitor size={14} /> [G] Ver Monitor
                  </button>
                )}
                {inventoryButton}
              </div>
            </header>

            <div className="ws-stage-wrap">
              <PcTowerPane
                device={device}
                towerTab={towerTab}
                setTowerTab={setTowerTab}
                hasPower={device.hasPower ?? true}
                isPoweredOn={isPcPoweredOn}
                pendingCable={pendingCable}
                pendingUsb={pendingUsb}
                connectedFp={findConnectedFp()}
                getUsbMount={getPortMount}
                onUsbSlotClick={handleUsbSlotClick}
                onPowerButton={() => onAction('TOGGLE_POWER', { deviceId: device.deviceId })}
                onEth0Action={handleEth0Action}
                deskId={desk.deskId}
                hasDeskMonitor={Boolean(desk.hasMonitor)}
                onClose={() => setView('general')}
                onAction={onAction}
              />
            </div>
          </>
        )}

        <BackpackDrawer
          open={inventoryOpen}
          hideAccessories
          quickSlotItemId={quickGearId}
          quickEquipActive={false}
          inventory={playerInv}
          assetTraces={worldState.assetTraces || {}}
          pendingUsb={pendingUsb}
          extraItems={extraBackpackItems}
          style={{ position: 'fixed', top: 56, right: 12, bottom: 12, zIndex: 80 }}
          onSelectQuickSlot={(id) => setQuickGearId(id)}
          onToggleQuickEquip={() => {}}
          onSelectUsb={(u) => (u ? onSelectUsb?.(u) : onClearUsb?.())}
          onSelectHardware={(_serial, trace) => {
            if (trace.slot === 'peripherals' && !desk.hasPeripherals) {
              onAction('PLACE_PERIPHERALS_ON_DESK', { deskId: desk.deskId });
            }
          }}
        />

        <CartDrawer
          open={cartOpen}
          inventory={playerInv}
          carts={worldState.carts}
          activeCartId={selectedCartId}
          onSelectCart={setSelectedCartId}
          assetTraces={worldState.assetTraces || {}}
          devices={worldState.devices}
          style={{ position: 'fixed', top: 56, right: 12, bottom: 12, zIndex: 80 }}
        />
      </div>
    </div>
  );
};
