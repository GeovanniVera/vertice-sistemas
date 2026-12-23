package com.vertice.sistemas.bridge;

import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.hardware.BiosBootEngine;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.hardware.PhysicalLinkService;
import com.vertice.sistemas.engine.hardware.PhysicalLinkService.LinkResult;
import com.vertice.sistemas.engine.network.BackupEngine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.engine.network.SiemEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.core.DeviceLockManager;
import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Coordinates player actions from WebSocket clients, enforces DeviceLockManager,
 * and routes mutations to the authoritative simulation engines.
 */
@Component
public class GameBridge {

    private final NetworkEngine networkEngine;
    private final MonitoringEngine monitoringEngine;
    private final HardwareEngine hardwareEngine;
    private final BiosBootEngine biosBootEngine;
    private final BackupEngine backupEngine;
    private final SiemEngine siemEngine;
    private final StoreInventoryEngine storeInventoryEngine;

    public GameBridge(NetworkEngine networkEngine,
                      MonitoringEngine monitoringEngine,
                      HardwareEngine hardwareEngine,
                      BiosBootEngine biosBootEngine,
                      BackupEngine backupEngine,
                      SiemEngine siemEngine,
                      StoreInventoryEngine storeInventoryEngine) {
        this.networkEngine = networkEngine;
        this.monitoringEngine = monitoringEngine;
        this.hardwareEngine = hardwareEngine;
        this.biosBootEngine = biosBootEngine;
        this.backupEngine = backupEngine;
        this.siemEngine = siemEngine;
        this.storeInventoryEngine = storeInventoryEngine;
    }

    public record ActionResult(boolean ok, String message, String action, String reason) {
        public ActionResult(boolean ok, String message, String action) {
            this(ok, message, action, null);
        }
    }

    public ActionResult handleAction(WorldState state, DeviceLockManager lockManager,
                                     String playerId, String playerName,
                                     String action, Map<String, Object> payload) {
        if (action == null) {
            return new ActionResult(false, "Acción nula.", "");
        }

        return switch (action) {
            case "OS_LOGIN" -> {
                String deviceId = str(payload, "deviceId");
                String username = str(payload, "username");
                String password = str(payload, "password");
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null || !dev.powered || !dev.bios.osRunning) {
                    yield new ActionResult(false, "El equipo no está encendido o sin SO.", action);
                }
                boolean valid = dev.users.stream().anyMatch(u ->
                        u.username.equals(username) && u.passwordHash.equals("hash:" + password));
                if (!valid) {
                    NetworkEngine.appendLog(dev, "auth.log",
                            String.format("[%s] Failed password for %s on console", dev.bios.systemDate, username));
                    yield new ActionResult(false, "Credenciales incorrectas.", action);
                }
                NetworkEngine.appendLog(dev, "auth.log",
                        String.format("[%s] session opened for user %s", dev.bios.systemDate, username));
                yield new ActionResult(true, "Sesión iniciada como " + username, action);
            }
            case "LOCK_DEVICE" -> {
                String deviceId = str(payload, "deviceId");
                boolean acquired = lockManager.acquireLock(deviceId, playerId, playerName, state.tickCount);
                yield acquired
                        ? new ActionResult(true, "Candado adquirido en " + deviceId, action)
                        : new ActionResult(false, "El equipo " + deviceId + " está siendo operado por otro jugador.", action);
            }
            case "UNLOCK_DEVICE" -> {
                String deviceId = str(payload, "deviceId");
                lockManager.releaseLock(deviceId, playerId);
                yield new ActionResult(true, "Candado liberado en " + deviceId, action);
            }
            case "TOGGLE_POWER" -> {
                String deviceId = str(payload, "deviceId");
                if (lockManager.isLockedByOther(deviceId, playerId)) {
                    yield new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
                }
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);

                dev.hasPower = hardwareEngine.computeHasPower(state, dev);
                if (!dev.powered) {
                    if (!dev.hasPower) {
                        yield new ActionResult(false, "Sin energía eléctrica en esta zona (" + deviceId + ").", action, "NO_POWER");
                    }
                    dev.powerSwitch = true;
                    dev.powered = true;
                    String post = biosBootEngine.runPostAndBoot(state, dev);
                    hardwareEngine.updatePowerAndUps(state);
                    networkEngine.tick(state);
                    monitoringEngine.tick(state);
                    MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s encendido (POST=%s) por %s.",
                            state.tickCount, deviceId, post, playerName));
                    yield new ActionResult(true, deviceId + " encendido (POST: " + post + ").", action);
                } else {
                    if (dev.bios.osRunning) {
                        NetworkEngine.appendLog(dev, "syslog",
                                String.format("[%s] kernel: [WARN] unclean shutdown detected (power button pressed by %s)",
                                        dev.bios.systemDate, playerName));
                    }
                    dev.powerSwitch = false;
                    dev.powered = false;
                    dev.bios.osRunning = false;
                    hardwareEngine.updatePowerAndUps(state);
                    networkEngine.tick(state);
                    monitoringEngine.tick(state);
                    MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s apagado por %s.",
                            state.tickCount, deviceId, playerName));
                    yield new ActionResult(true, deviceId + " apagado.", action);
                }
            }
            case "TOGGLE_PDU" -> {
                String deviceId = str(payload, "deviceId");
                if (lockManager.isLockedByOther(deviceId, playerId)) {
                    yield new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
                }
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                dev.pduConnected = !dev.pduConnected;
                if (!dev.pduConnected && dev.powered && dev.bios.osRunning) {
                    NetworkEngine.appendLog(dev, "syslog",
                            String.format("[%s] kernel: [WARN] unclean shutdown (PDU disconnected)", dev.bios.systemDate));
                }
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                yield new ActionResult(true, "PDU de " + deviceId + (dev.pduConnected ? " conectado." : " desconectado."), action);
            }
            case "TOGGLE_PSU_SWITCH" -> {
                String deviceId = str(payload, "deviceId");
                if (lockManager.isLockedByOther(deviceId, playerId)) {
                    yield new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
                }
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                dev.psuSwitch = !dev.psuSwitch;
                if (!dev.psuSwitch && dev.powered && dev.bios.osRunning) {
                    NetworkEngine.appendLog(dev, "syslog",
                            String.format("[%s] kernel: [WARN] unclean shutdown (PSU switch OFF)", dev.bios.systemDate));
                }
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                yield new ActionResult(true, "Interruptor PSU de " + deviceId + (dev.psuSwitch ? " encendido (I)." : " apagado (O)."), action);
            }
            case "TOGGLE_VGA" -> {
                String deviceId = str(payload, "deviceId");
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                if (!dev.vgaConnected && dev.rackId != null && !dev.rackId.isBlank()) {
                    DeviceState occupiedBy = state.devices.values().stream()
                            .filter(other -> !other.deviceId.equals(dev.deviceId)
                                    && dev.rackId.equals(other.rackId)
                                    && other.vgaConnected)
                            .findFirst()
                            .orElse(null);
                    if (occupiedBy != null) {
                        yield new ActionResult(
                                false,
                                "El monitor de " + dev.rackId + " ya está ocupado por " + occupiedBy.deviceId
                                        + ". Desconecta su cable VGA primero.",
                                action);
                    }
                }
                dev.vgaConnected = !dev.vgaConnected;
                yield new ActionResult(true, "VGA/Consola física en " + deviceId + (dev.vgaConnected ? " conectada." : " desconectada."), action);
            }
            case "REPLACE_COMPONENT" -> {
                String deviceId = str(payload, "deviceId");
                String slot = str(payload, "slot");
                if (lockManager.isLockedByOther(deviceId, playerId)) {
                    yield new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
                }
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                if (state.workbench == null || !deviceId.equals(state.workbench.assemblySlotDeviceId)) {
                    yield new ActionResult(false, "Debes desmontar y llevar " + deviceId + " a la Mesa de Ensamblaje (P2) para reemplazar componentes internos.", action);
                }
                String serial = str(payload, "serial");
                AssetTrace trace = serial.isBlank() ? null : state.assetTraces.get(serial);
                PlayerInventory inv = state.playerInventories.get(playerId);
                boolean inTray = !serial.isBlank() && state.workbench.partsTraySerials.contains(serial);
                boolean inBag = !serial.isBlank() && inv != null && inv.bagSerials != null && inv.bagSerials.contains(serial);
                if (trace == null || (!inTray && !inBag)) {
                    yield new ActionResult(false, "Necesitas un repuesto compatible en la bandeja de la mesa o en tu mochila.", action);
                }
                if (trace.slot != null && !trace.slot.equals(slot)) {
                    yield new ActionResult(false, "La pieza " + trace.name + " no corresponde a la ranura " + slot + ".", action);
                }
                HardwareComponent oldComp = dev.components.get(slot);
                String oldSerial = oldComp != null ? oldComp.serial : null;
                String res = hardwareEngine.replaceComponent(dev, slot, serial, trace.name, trace.capacityValue);
                if (!"OK".equals(res)) {
                    yield new ActionResult(false, res, action);
                }
                if (inTray) state.workbench.partsTraySerials.remove(serial);
                if (inBag) inv.bagSerials.remove(serial);
                if (oldSerial != null && state.assetTraces.containsKey(oldSerial)) {
                    storeInventoryEngine.recordAssetEvent(state, oldSerial, "REMOVED", playerName, "Almacén B1", "Retirado de " + deviceId);
                }
                storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", playerName, deviceId, "Instalado en ranura " + slot);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s: componente %s reemplazado (%s) por %s.",
                        state.tickCount, deviceId, slot, serial, playerName));
                yield new ActionResult(true, "Componente " + slot + " reemplazado en " + deviceId + ".", action);
            }
            case "SET_BOOT_ORDER" -> {
                String deviceId = str(payload, "deviceId");
                String firstBoot = str(payload, "firstBoot");
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                if ("usb".equals(firstBoot)) {
                    dev.bios.bootOrder = new ArrayList<>(List.of("usb", "disk", "pxe"));
                } else {
                    dev.bios.bootOrder = new ArrayList<>(List.of("disk", "usb", "pxe"));
                }
                yield new ActionResult(true, "Orden de arranque en " + deviceId + ": " + firstBoot + " primero.", action);
            }
            case "INSERT_USB" -> {
                String deviceId = str(payload, "deviceId");
                String iso = str(payload, "iso");
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                dev.bios.usbInserted = iso.isBlank() ? null : iso;
                yield new ActionResult(true, iso.isBlank() ? "USB retirado de " + deviceId : "ISO " + iso + " insertada en " + deviceId, action);
            }
            case "PLUG_USB_FROM_BAG" -> {
                String deviceId = str(payload, "deviceId");
                String serial = str(payload, "serial");
                String usbPort = str(payload, "usbPort");
                if (usbPort.isBlank()) usbPort = "front1";
                String iso = str(payload, "iso");
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                if (dev.bios.usbPorts == null) dev.bios.usbPorts = new LinkedHashMap<>();
                if (dev.bios.usbPorts.containsKey(usbPort)) {
                    yield new ActionResult(false, "El puerto " + usbPort + " ya tiene una USB conectada.", action);
                }
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (!inv.bagSerials.contains(serial)) {
                    yield new ActionResult(false, "No tienes la memoria USB " + serial + " en tu mochila.", action);
                }
                AssetTrace trace = state.assetTraces.get(serial);
                if (trace == null || !"usb".equals(trace.slot)) {
                    yield new ActionResult(false, "El artículo " + serial + " no es una memoria USB.", action);
                }
                if (iso.isBlank()) {
                    iso = (trace.name != null && trace.name.toLowerCase().contains("server"))
                            ? "vertice-os-server-iso"
                            : "vertice-os-desktop-iso";
                }
                inv.bagSerials.remove(serial);
                String mountName = trace.name != null ? trace.name : serial;
                dev.bios.usbPorts.put(usbPort, new UsbMount(serial, mountName, iso));
                dev.bios.usbSerial = serial;
                dev.bios.usbInserted = iso;
                dev.bios.usbPort = usbPort;
                storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", playerName, deviceId, "USB insertada en " + usbPort + " (" + iso + ")");
                yield new ActionResult(true, mountName + " conectada en " + deviceId + " (" + usbPort + ").", action);
            }
            case "UNPLUG_USB_TO_BAG" -> {
                String deviceId = str(payload, "deviceId");
                String usbPort = str(payload, "usbPort");
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                if (dev.bios.usbPorts == null) dev.bios.usbPorts = new LinkedHashMap<>();

                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                UsbMount removed = null;
                if (!usbPort.isBlank()) {
                    removed = dev.bios.usbPorts.remove(usbPort);
                } else if (dev.bios.usbPort != null && dev.bios.usbPorts.containsKey(dev.bios.usbPort)) {
                    removed = dev.bios.usbPorts.remove(dev.bios.usbPort);
                } else if (!dev.bios.usbPorts.isEmpty()) {
                    String firstKey = dev.bios.usbPorts.keySet().iterator().next();
                    removed = dev.bios.usbPorts.remove(firstKey);
                }

                String prevSerial = removed != null ? removed.serial : dev.bios.usbSerial;
                if (removed == null && dev.bios.usbInserted == null && prevSerial == null) {
                    yield new ActionResult(false, "No hay USB conectada en ese puerto.", action);
                }
                if (prevSerial != null && !prevSerial.isBlank() && !inv.bagSerials.contains(prevSerial)) {
                    inv.bagSerials.add(prevSerial);
                    storeInventoryEngine.recordAssetEvent(state, prevSerial, "IN_BAG", playerName, "Mochila", "Retirada de " + deviceId);
                }
                if (!dev.bios.usbPorts.isEmpty()) {
                    Map.Entry<String, UsbMount> next = dev.bios.usbPorts.entrySet().iterator().next();
                    dev.bios.usbPort = next.getKey();
                    dev.bios.usbSerial = next.getValue().serial;
                    dev.bios.usbInserted = next.getValue().iso;
                } else {
                    dev.bios.usbSerial = null;
                    dev.bios.usbInserted = null;
                    dev.bios.usbPort = null;
                }
                yield new ActionResult(true, prevSerial != null ? "USB " + prevSerial + " retirada de " + deviceId + "." : "USB retirada de " + deviceId + ".", action);
            }
            case "SELECT_USB_BOOT" -> {
                String deviceId = str(payload, "deviceId");
                String usbPort = str(payload, "usbPort");
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                UsbMount mount = dev.bios.usbPorts != null ? dev.bios.usbPorts.get(usbPort) : null;
                if (mount == null) {
                    yield new ActionResult(false, "No hay USB conectada en " + usbPort + ".", action);
                }
                dev.bios.usbPort = usbPort;
                dev.bios.usbSerial = mount.serial;
                dev.bios.usbInserted = mount.iso;
                dev.bios.bootOrder = new ArrayList<>(List.of("usb", "disk", "pxe"));
                yield new ActionResult(true, "Arranque desde " + mount.name + " (" + usbPort + ").", action);
            }
            case "SERVER_BAY_ACTION" -> {
                String deviceId = str(payload, "deviceId");
                int bayIndex = payload.get("bayIndex") instanceof Number n ? n.intValue() : -1;
                String op = str(payload, "op");
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Servidor no encontrado.", action);
                ScenarioFactory.ensureServerStorageBays(state, dev);
                if (dev.storageBays == null || bayIndex < 0 || bayIndex >= dev.storageBays.size()) {
                    yield new ActionResult(false, "Bahía de disco inválida.", action);
                }
                StorageBay bay = dev.storageBays.get(bayIndex);
                String bayLabel = String.format("Bahía %02d", bayIndex + 1);
                String riskWarn = dev.powered ? " ⚠ Alerta: servidor encendido (se recomienda apagar antes)." : "";
                PlayerInventory inv = state.playerInventories.get(playerId);

                switch (op) {
                    case "OPEN_LATCH" -> {
                        if (!"LOCKED".equals(bay.latchState)) {
                            yield new ActionResult(false, bayLabel + " no está cerrada.", action);
                        }
                        bay.latchState = "OPEN";
                        yield new ActionResult(true, bayLabel + ": pestaña abierta." + riskWarn, action);
                    }
                    case "CLOSE_LATCH" -> {
                        if (!"OPEN".equals(bay.latchState)) {
                            yield new ActionResult(false, "Mete la charola antes de cerrar la pestaña.", action);
                        }
                        bay.latchState = "LOCKED";
                        yield new ActionResult(true, bayLabel + ": pestaña cerrada y asegurada.", action);
                    }
                    case "PULL_TRAY" -> {
                        if (!"OPEN".equals(bay.latchState)) {
                            yield new ActionResult(false, "Abre primero la pestaña de " + bayLabel + ".", action);
                        }
                        bay.latchState = "PULLED";
                        yield new ActionResult(true, bayLabel + ": charola afuera." + riskWarn, action);
                    }
                    case "PUSH_TRAY" -> {
                        if (!"PULLED".equals(bay.latchState)) {
                            yield new ActionResult(false, bayLabel + ": la charola no está afuera.", action);
                        }
                        bay.latchState = "OPEN";
                        yield new ActionResult(true, bayLabel + ": charola introducida (falta cerrar pestaña).", action);
                    }
                    case "REMOVE_BLANK" -> {
                        if (!"PULLED".equals(bay.latchState) || !"BLANK".equals(bay.slotState)) {
                            yield new ActionResult(false, "Saca la charola de una bahía con tapa ciega.", action);
                        }
                        bay.slotState = "EMPTY";
                        yield new ActionResult(true, bayLabel + ": tapa ciega retirada (slot vacío).", action);
                    }
                    case "INSTALL_BLANK" -> {
                        if (!"PULLED".equals(bay.latchState) || !"EMPTY".equals(bay.slotState)) {
                            yield new ActionResult(false, "Solo puedes poner tapa ciega en un slot vacío con charola afuera.", action);
                        }
                        bay.slotState = "BLANK";
                        yield new ActionResult(true, bayLabel + ": tapa ciega colocada.", action);
                    }
                    case "REMOVE_DISK" -> {
                        if (!"PULLED".equals(bay.latchState) || !"OCCUPIED".equals(bay.slotState)) {
                            yield new ActionResult(false, "Saca la charola de un slot ocupado para retirar el disco.", action);
                        }
                        if (inv == null) yield new ActionResult(false, "Inventario de jugador no encontrado.", action);
                        String serial = (bay.diskSerial != null && !bay.diskSerial.isBlank())
                                ? bay.diskSerial
                                : String.format("SN-%s-BAY%02d-%d", dev.deviceId, bayIndex + 1, state.tickCount);
                        String model = (bay.diskModel != null && !bay.diskModel.isBlank()) ? bay.diskModel : "Disco 1 TB";
                        int health = bay.diskHealth;
                        int capGb = bay.capacityGb > 0 ? bay.capacityGb : 500;

                        AssetTrace trace = state.assetTraces.get(serial);
                        if (trace == null) {
                            trace = new AssetTrace(serial, "disk-500", model, "disk", capGb, "RACK-SWAP");
                            state.assetTraces.put(serial, trace);
                        }
                        trace.health = health;
                        trace.status = health < 50 ? "DANADO" : "EN_ALMACEN";
                        trace.currentLocation = "Mochila (" + playerName + ")";
                        storeInventoryEngine.recordAssetEvent(state, serial, "REMOVED", playerName, deviceId,
                                "Retirado de " + bayLabel + " (salud " + health + "%)");
                        if (!inv.bagSerials.contains(serial)) {
                            inv.bagSerials.add(serial);
                        }

                        bay.slotState = "EMPTY";
                        bay.diskSerial = null;
                        bay.diskModel = null;
                        bay.diskHealth = 0;
                        bay.capacityGb = 0;
                        yield new ActionResult(true, "Disco " + serial + " (" + health + "%) guardado en tu mochila." + riskWarn, action);
                    }
                    case "INSERT_DISK" -> {
                        if (!"PULLED".equals(bay.latchState) || !"EMPTY".equals(bay.slotState)) {
                            yield new ActionResult(false, "La bahía debe estar vacía y con la charola afuera.", action);
                        }
                        if (inv == null) yield new ActionResult(false, "Inventario de jugador no encontrado.", action);
                        String diskSerial = str(payload, "diskSerial");
                        if (diskSerial.isBlank() || !inv.bagSerials.contains(diskSerial)) {
                            yield new ActionResult(false, "No tienes ese disco en tu mochila.", action);
                        }
                        AssetTrace trace = state.assetTraces.get(diskSerial);
                        if (trace == null || !"disk".equals(trace.slot)) {
                            yield new ActionResult(false, "El artículo seleccionado no es un disco duro.", action);
                        }

                        inv.bagSerials.remove(diskSerial);
                        bay.slotState = "OCCUPIED";
                        bay.diskSerial = diskSerial;
                        bay.diskModel = trace.name != null ? trace.name : "SSD NVMe 500GB";
                        bay.diskHealth = Math.max(0, Math.min(100, trace.health));
                        bay.capacityGb = trace.capacityValue > 0 ? trace.capacityValue : 500;

                        trace.status = bay.diskHealth < 50 ? "DANADO" : "INSTALADO";
                        trace.currentLocation = deviceId + " " + bayLabel;
                        storeInventoryEngine.recordAssetEvent(state, diskSerial, "INSTALLED", playerName, deviceId,
                                "Instalado en " + bayLabel + " (salud " + bay.diskHealth + "%)");

                        HardwareComponent mainDisk = dev.components.get("disk");
                        if (mainDisk != null && bay.diskHealth > mainDisk.health) {
                            mainDisk.health = bay.diskHealth;
                            mainDisk.serial = diskSerial;
                            mainDisk.modelName = bay.diskModel;
                            dev.diskTotalGb = Math.max(dev.diskTotalGb, bay.capacityGb);
                        }
                        yield new ActionResult(true, "Disco " + bay.diskModel + " (" + bay.diskHealth + "%) conectado en " + bayLabel + "." + riskWarn, action);
                    }
                    default -> {
                        yield new ActionResult(false, "Operación de bahía desconocida: " + op, action);
                    }
                }
            }
            case "SET_AC_RECOVERY" -> {
                String deviceId = str(payload, "deviceId");
                String mode = str(payload, "mode");
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                dev.bios.acPowerRecovery = mode;
                yield new ActionResult(true, "AC Power Recovery en " + deviceId + ": " + mode, action);
            }
            case "INSTALL_OS" -> {
                String deviceId = str(payload, "deviceId");
                if (lockManager.isLockedByOther(deviceId, playerId)) {
                    yield new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
                }
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                String hostname = str(payload, "hostname");
                String username = str(payload, "username");
                String password = str(payload, "password");
                boolean isSudoer = payload.get("isSudoer") instanceof Boolean b ? b : true;
                String res = biosBootEngine.installOsFromUsb(state, dev, hostname, username, password, isSudoer);
                if (!"OK".equals(res)) {
                    yield new ActionResult(false, res, action);
                }
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s formateado e instalado (%s) por %s.",
                        state.tickCount, deviceId, dev.osMode, playerName));
                yield new ActionResult(true, "SO instalado correctamente en " + deviceId + " (modo " + dev.osMode + ").", action);
            }
            case "CONNECT_CABLE" -> {
                String devA = str(payload, "devA");
                String portA = str(payload, "portA");
                String devB = str(payload, "devB");
                String portB = str(payload, "portB");
                if (lockManager.isLockedByOther(devA, playerId) || lockManager.isLockedByOther(devB, playerId)) {
                    yield new ActionResult(false, "Uno de los equipos está bloqueado por otro jugador.", action);
                }
                LinkResult res = PhysicalLinkService.connectDevicePorts(
                        state, state.playerInventories.get(playerId), devA, portA, devB, portB,
                        playerName, networkEngine, monitoringEngine);
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "DISCONNECT_CABLE" -> {
                String devId = str(payload, "deviceId");
                String portId = str(payload, "portId");
                if (lockManager.isLockedByOther(devId, playerId)) {
                    yield new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
                }
                LinkResult res = PhysicalLinkService.disconnectDevicePort(
                        state, state.playerInventories.get(playerId), devId, portId,
                        playerName, networkEngine, monitoringEngine);
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "REMOVE_WORKBENCH" -> {
                String benchId = str(payload, "benchId");
                WorkbenchSlot bench = state.workbenches.get(benchId);
                if (bench == null) yield new ActionResult(false, "Mesa de ensamblaje no encontrada.", action);
                if (state.workbench.assemblySlotDeviceId != null && state.workbenches.size() <= 1) {
                    yield new ActionResult(false, "Retira primero el equipo de la mesa antes de desmontarla.", action);
                }
                state.workbenches.remove(benchId);
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                String serial = "SN-FURN-WB-" + (state.assetTraces.size() + 1);
                AssetTrace t = new AssetTrace(serial, "workbench-table", "Mesa de Ensamblaje (Taller)", "furniture_workbench", 1, "UNMOUNT");
                t.status = "EN_MANO";
                t.currentLocation = "Carrito de " + playerName;
                state.assetTraces.put(serial, t);
                inv.cartSerials.add(serial);
                yield new ActionResult(true, "Mesa de Ensamblaje " + benchId + " desmontada al Carrito.", action);
            }
            case "REMOVE_DESK" -> {
                String deskId = str(payload, "deskId");
                WorkstationDesk dk = state.desks.get(deskId);
                if (dk == null) yield new ActionResult(false, "Mesa no encontrada: " + deskId, action);
                if (dk.deviceId != null || dk.hasMonitor || dk.hasPeripherals) {
                    yield new ActionResult(false, "La mesa " + deskId + " debe estar completamente vacía para desmontarla.", action);
                }
                state.desks.remove(deskId);
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                String serial = "SN-FURN-DESK-" + (state.assetTraces.size() + 1);
                AssetTrace t = new AssetTrace(serial, "desk-workstation", "Mesa Estación de Trabajo", "furniture_desk", 1, "UNMOUNT");
                t.status = "EN_MANO";
                t.currentLocation = "Carrito de " + playerName;
                state.assetTraces.put(serial, t);
                inv.cartSerials.add(serial);
                yield new ActionResult(true, "Mesa " + deskId + " desmontada al Carrito.", action);
            }
            case "CREATE_RACK" -> {
                String floor = str(payload, "floor");
                int units = payload.get("units") instanceof Number n ? n.intValue() : 12;
                if (floor.isBlank()) floor = "P1";
                String rackId = String.format("RACK-%s-%02d", floor, state.racks.size() + 1);
                RackModel rack = new RackModel(rackId, "Rack " + units + "U (" + floor + ")", floor, units);
                state.racks.put(rackId, rack);
                yield new ActionResult(true, "Rack vacío " + rackId + " montado en " + floor + ".", action);
            }
            case "REMOVE_RACK" -> {
                String rackId = str(payload, "rackId");
                RackModel rack = state.racks.get(rackId);
                if (rack == null) yield new ActionResult(false, "Rack no encontrado: " + rackId, action);
                boolean hasDevices = rack.slots.stream().anyMatch(s -> s.deviceId != null && !s.deviceId.isBlank());
                if (hasDevices) {
                    yield new ActionResult(false, "El rack " + rackId + " debe estar completamente vacío para desmontarlo.", action);
                }
                state.racks.remove(rackId);
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                String serial = "SN-FURN-RACK-" + (state.assetTraces.size() + 1);
                AssetTrace t = new AssetTrace(serial, "rack-12u", "Rack Metálico " + rack.totalUnits + "U", "furniture_rack", rack.totalUnits, "UNMOUNT");
                t.status = "EN_MANO";
                t.currentLocation = "Carrito de " + playerName;
                state.assetTraces.put(serial, t);
                inv.cartSerials.add(serial);
                yield new ActionResult(true, "Rack " + rackId + " desmontado al Carrito.", action);
            }
            case "REMOVE_FACEPLATE" -> {
                String fpId = str(payload, "faceplateId");
                Faceplate fp = state.faceplates.get(fpId);
                if (fp == null) yield new ActionResult(false, "Faceplate no encontrado: " + fpId, action);
                boolean inUse = fp.ports.values().stream().anyMatch(p -> p.deviceId != null && !p.deviceId.isBlank());
                if (inUse) {
                    yield new ActionResult(false, "Desconecta todos los puertos de " + fp.label + " antes de desmontarlo.", action);
                }
                fp.status = "EMPTY_WALL";
                fp.ports.values().forEach(p -> {
                    p.trunkFaceplateId = null;
                    p.trunkPortId = null;
                });
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                String serial = "SN-FURN-FP-" + (state.assetTraces.size() + 1);
                AssetTrace t = new AssetTrace(serial, "faceplate-6p", "Faceplate 6 Bocas RJ45", "furniture_faceplate", 6, "UNMOUNT");
                t.status = "EN_MANO";
                t.currentLocation = "Mochila de " + playerName;
                state.assetTraces.put(serial, t);
                inv.bagSerials.add(serial);
                yield new ActionResult(true, "Faceplate " + fp.label + " desmontado a Mochila.", action);
            }
            case "REMOVE_SHELF" -> {
                String shelfCode = str(payload, "shelfCode");
                boolean hasBoxes = state.assetTraces.values().stream()
                        .anyMatch(a -> "EN_ALMACEN".equals(a.status) && shelfCode.equals(a.shelfCode));
                if (hasBoxes) {
                    yield new ActionResult(false, "La gabeta " + shelfCode + " debe estar vacía para desmontarla.", action);
                }
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                String serial = "SN-FURN-SHELF-" + (state.assetTraces.size() + 1);
                AssetTrace t = new AssetTrace(serial, "shelf-gabeta", "Gabeta / Repisa Metálica", "furniture_shelf", 12, "UNMOUNT");
                t.status = "EN_MANO";
                t.currentLocation = "Carrito de " + playerName;
                state.assetTraces.put(serial, t);
                inv.cartSerials.add(serial);
                yield new ActionResult(true, "Gabeta " + shelfCode + " desmontada al Carrito.", action);
            }
            case "CREATE_WORKBENCH" -> {
                int tx = payload.get("tx") instanceof Number n ? n.intValue() : -1;
                int ty = payload.get("ty") instanceof Number n ? n.intValue() : -1;
                String wh = str(payload, "warehouse");
                if (wh.isBlank()) wh = tx < 19 ? "A1" : "A2";
                if (tx < 1 || ty < 1) {
                    yield new ActionResult(false, "Coordenadas de taller inválidas.", action);
                }
                boolean occupied = state.workbenches.values().stream()
                        .anyMatch(b -> "B1".equals(b.floor) && b.tx == tx && b.ty == ty);
                if (occupied) {
                    yield new ActionResult(false, "Ya existe una Mesa de Ensamblaje en ese slot.", action);
                }
                String benchId = String.format("BENCH-%s-%02d", wh, state.workbenches.size() + 1);
                state.workbenches.put(benchId, new WorkbenchSlot(benchId, "B1", wh, tx, ty));
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s instaló Mesa de Ensamblaje %s en Almacén %s (%d,%d).",
                        state.tickCount, playerName, benchId, wh, tx, ty));
                yield new ActionResult(true, "Mesa de Ensamblaje " + benchId + " instalada en (" + tx + "," + ty + ").", action);
            }
            case "CREATE_DESK" -> {
                int tx = payload.get("tx") instanceof Number n ? n.intValue() : -1;
                int ty = payload.get("ty") instanceof Number n ? n.intValue() : -1;
                String rawDept = str(payload, "department");
                final String dept = rawDept.isBlank() ? (tx >= 16 ? "TI" : "Ventas") : rawDept;
                String rawFloor = str(payload, "floor");
                final String floor = rawFloor.isBlank() ? ("TI".equals(dept) ? "P2" : "P1") : rawFloor;
                if (tx < 1 || ty < 1) {
                    yield new ActionResult(false, "Coordenadas de loseta inválidas.", action);
                }
                boolean occupiedPc = state.devices.values().stream()
                        .anyMatch(d -> "pc".equals(d.type) && floor.equals(d.floor) && d.tx == tx && d.ty == ty);
                boolean occupiedDesk = state.desks.values().stream()
                        .anyMatch(d -> floor.equals(d.floor) && d.tx == tx && d.ty == ty);
                if (occupiedPc || occupiedDesk) {
                    yield new ActionResult(false, "Esa loseta ya tiene una estación o mesa.", action);
                }
                String deskId = String.format("MESA-%s-%d-%d", floor, tx, ty);
                state.desks.put(deskId, new WorkstationDesk(deskId, floor, dept, tx, ty, null));
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Mesa %s construida en %s (%s) por %s.",
                        state.tickCount, deskId, dept, floor, playerName));
                yield new ActionResult(true, "Mesa construida en " + dept + ". Trae una PC armada para instalarla aquí.", action);
            }
            case "PLACE_PC_ON_DESK" -> {
                String deskId = str(payload, "deskId");
                WorkstationDesk desk = state.desks.get(deskId);
                if (desk == null) yield new ActionResult(false, "Mesa no encontrada.", action);
                if (desk.deviceId != null) yield new ActionResult(false, "Esta mesa ya tiene una PC instalada.", action);
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (inv.handsDeviceId == null) {
                    yield new ActionResult(false, "Tus manos están vacías. Trae una PC armada desde el taller/almacén.", action);
                }
                DeviceState dev = state.devices.get(inv.handsDeviceId);
                if (dev == null || !"pc".equals(dev.type)) {
                    yield new ActionResult(false, "Solo puedes colocar una PC de escritorio en esta mesa.", action);
                }
                String oldId = dev.deviceId;
                String newId = computeDeskPcId(desk.department, desk.tx, desk.ty);
                if (oldId.startsWith("PC-CUSTOM-") && !state.devices.containsKey(newId)) {
                    state.devices.remove(oldId);
                    dev.deviceId = newId;
                    dev.name = newId + " (" + desk.department + ")";
                    dev.hostname = newId.toLowerCase();
                    dev.vfsFiles.put("/etc/hostname", dev.hostname);
                    state.devices.put(newId, dev);
                }
                dev.floor = desk.floor;
                dev.department = desk.department;
                dev.tx = desk.tx;
                dev.ty = desk.ty;
                dev.mountingState = "INSTALLED";
                dev.vgaConnected = true;
                desk.deviceId = dev.deviceId;
                inv.handsDeviceId = null;
                if (desk.hasMonitor) dev.vgaConnected = true;
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s montada en %s por %s.",
                        state.tickCount, dev.deviceId, deskId, playerName));
                yield new ActionResult(true, dev.deviceId + " instalada en la mesa.", action);
            }
            case "PLACE_MONITOR_ON_DESK" -> {
                String deskId = str(payload, "deskId");
                WorkstationDesk desk = state.desks.get(deskId);
                if (desk == null) yield new ActionResult(false, "Mesa no encontrada.", action);
                if (desk.hasMonitor) yield new ActionResult(false, "Esta mesa ya tiene un monitor.", action);
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                String carry = inv.handsDeviceId;
                AssetTrace trace = carry != null ? state.assetTraces.get(carry) : null;
                if (trace == null || !"monitor".equals(trace.slot)) {
                    yield new ActionResult(false, "Necesitas cargar un Monitor en tus Manos.", action);
                }
                desk.hasMonitor = true;
                inv.handsDeviceId = null;
                storeInventoryEngine.recordAssetEvent(state, carry, "INSTALLED", playerName, deskId, "Monitor colocado en mesa");
                if (desk.deviceId != null && state.devices.containsKey(desk.deviceId)) {
                    state.devices.get(desk.deviceId).vgaConnected = true;
                }
                yield new ActionResult(true, "Monitor instalado en " + deskId + ".", action);
            }
            case "PLACE_PERIPHERALS_ON_DESK" -> {
                String deskId = str(payload, "deskId");
                WorkstationDesk desk = state.desks.get(deskId);
                if (desk == null) yield new ActionResult(false, "Mesa no encontrada.", action);
                if (desk.hasPeripherals) yield new ActionResult(false, "Esta mesa ya tiene teclado y mouse.", action);
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                String serial = null;
                if (inv.bagSerials != null) {
                    for (String s : inv.bagSerials) {
                        AssetTrace t = state.assetTraces.get(s);
                        if (t != null && "peripherals".equals(t.slot)) {
                            serial = s;
                            break;
                        }
                    }
                }
                if (serial == null) {
                    yield new ActionResult(false, "No tienes Kit Teclado + Mouse en tu Mochila.", action);
                }
                inv.bagSerials.remove(serial);
                desk.hasPeripherals = true;
                storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", playerName, deskId, "Periféricos instalados en mesa");
                yield new ActionResult(true, "Teclado y mouse instalados en " + deskId + ".", action);
            }
            case "CREATE_WORKSTATION" -> {
                int tx = payload.get("tx") instanceof Number n ? n.intValue() : -1;
                int ty = payload.get("ty") instanceof Number n ? n.intValue() : -1;
                String rawDept = str(payload, "department");
                final String dept = rawDept.isBlank() ? (tx >= 16 ? "TI" : "Ventas") : rawDept;
                String rawFloor = str(payload, "floor");
                final String floor = rawFloor.isBlank() ? ("TI".equals(dept) ? "P2" : "P1") : rawFloor;
                if (tx < 1 || ty < 1) {
                    yield new ActionResult(false, "Coordenadas de loseta inválidas.", action);
                }
                boolean occupied = state.devices.values().stream()
                        .anyMatch(d -> "pc".equals(d.type) && d.tx == tx && d.ty == ty);
                if (occupied) {
                    yield new ActionResult(false, "Esa loseta ya está ocupada por otra estación.", action);
                }
                String prefix = "TI".equals(dept) ? "PC-TI-" : "PC-VENTAS-";
                long count = state.devices.values().stream()
                        .filter(d -> d.deviceId.startsWith(prefix))
                        .count() + 1;
                String devId = String.format("%s%02d", prefix, count);
                String host = devId.toLowerCase();
                DeviceState pc = new DeviceState();
                pc.deviceId = devId;
                pc.name = devId + " (" + dept + ")";
                pc.type = "pc";
                pc.floor = floor;
                pc.department = dept;
                pc.tx = tx;
                pc.ty = ty;
                pc.osMode = "desktop";
                pc.hostname = host;
                pc.powered = true;
                pc.pduConnected = true;
                pc.vgaConnected = true;
                pc.ramTotalMb = 4096;
                pc.ramUsedMb = 512;
                pc.diskTotalGb = 250;
                pc.diskUsedGb = 14;
                pc.components.put("cpu", new HardwareComponent("cpu", "CPU-" + devId, "Core i5 12400", 100, 100));
                pc.components.put("ram", new HardwareComponent("ram", "RAM-" + devId, "DDR4 4GB", 100, 4096));
                pc.components.put("disk", new HardwareComponent("disk", "SSD-" + devId, "NVMe 250GB", 100, 250));
                pc.components.put("psu", new HardwareComponent("psu", "PSU-" + devId, "450W 80+", 100, 450));
                pc.components.put("fan", new HardwareComponent("fan", "FAN-" + devId, "120mm PWM", 100, 120));
                pc.components.put("cmos", new HardwareComponent("cmos", "CMOS-" + devId, "CR2032", 100, 3));
                pc.users.add(new OsUser("root", "hash:vertice123", true, true));
                pc.users.add(new OsUser("sysadmin", "hash:vertice123", false, true));
                String mac = String.format("02:00:00:%s:00:%02x", "TI".equals(dept) ? "50" : "10", count);
                pc.interfaces.put("eth0", new NetInterface("eth0", mac, null, null, null));
                pc.services.put("openssh-server", new ServiceState("openssh-server", 22, "tcp", true, 32));
                pc.vfsFiles.put("/etc/hostname", host);
                pc.logs.put("syslog", new ArrayList<>(List.of("[tick=" + state.tickCount + "] Estación instalada en loseta (" + tx + "," + ty + ").")));
                state.devices.put(devId, pc);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Nueva estación %s levantada en (%d,%d) por %s.",
                        state.tickCount, devId, tx, ty, playerName));
                yield new ActionResult(true, "Estación " + devId + " levantada en (" + tx + "," + ty + ").", action);
            }
            case "CREATE_FACEPLATE" -> {
                int tx = payload.get("tx") instanceof Number n ? n.intValue() : -1;
                int ty = payload.get("ty") instanceof Number n ? n.intValue() : -1;
                String floor = str(payload, "floor");
                if (floor.isBlank()) floor = "P1";
                String role = str(payload, "role");
                if (role.isBlank()) role = "department";
                String initialStatus = str(payload, "status");
                if (initialStatus.isBlank()) initialStatus = "CUT_OPEN";
                if (tx < 0 || ty < 0) {
                    yield new ActionResult(false, "Coordenadas de pared inválidas.", action);
                }
                boolean occupiedTile = state.faceplates.values().stream()
                        .anyMatch(f -> f.tx == tx && f.ty == ty);
                if (occupiedTile) {
                    yield new ActionResult(false, "Ya existe un Faceplate en esa pared (" + tx + "," + ty + ").", action);
                }
                String fpId = "FP-W-" + tx + "-" + ty;
                long deptCount = state.faceplates.values().stream().filter(f -> "department".equals(f.role)).count() + 1;
                String label = "rack".equals(role) ? "FP-RK" + deptCount : "FP-" + deptCount;
                Faceplate fp = new Faceplate(fpId, label, role, floor, tx, ty, initialStatus, null);
                state.faceplates.put(fpId, fp);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Nuevo Faceplate %s (%s) abierto en pared (%d,%d) por %s.",
                        state.tickCount, label, fpId, tx, ty, playerName));
                yield new ActionResult(true, "Faceplate " + label + " iniciado en pared (" + tx + "," + ty + ").", action);
            }
            case "ADVANCE_FACEPLATE_STEP" -> {
                String faceplateId = str(payload, "faceplateId");
                Faceplate fp = state.faceplates.get(faceplateId);
                if (fp == null) {
                    yield new ActionResult(false, "Faceplate no encontrado: " + faceplateId, action);
                }
                String requested = str(payload, "targetStatus");
                String nextStatus = switch (fp.status) {
                    case "EMPTY_WALL" -> "CUT_OPEN";
                    case "CUT_OPEN" -> "CABLE_PULLED";
                    case "CABLE_PULLED" -> "INSTALLED".equals(requested) ? "INSTALLED" : "PUNCH_DOWN";
                    case "PUNCH_DOWN" -> "INSTALLED";
                    default -> null;
                };
                if (nextStatus == null) {
                    yield new ActionResult(false, "El Faceplate " + fp.label + " ya está instalado.", action);
                }
                if ("INSTALLED".equals(nextStatus)) {
                    PlayerInventory inv = state.playerInventories.get(playerId);
                    String serial = str(payload, "serial");
                    if ((serial == null || serial.isBlank()) && inv != null) {
                        serial = inv.bagSerials.stream()
                                .filter(s -> s.startsWith("FP-") || s.startsWith("ROS-") || s.contains("OUTLET"))
                                .findFirst().orElse(null);
                    }
                    if (serial != null && !serial.isBlank()) {
                        if (inv != null) inv.bagSerials.remove(serial);
                        fp.serial = serial;
                        if (state.assetTraces.containsKey(serial)) {
                            storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", playerName,
                                    fp.faceplateId, "Faceplate 6P ponchado T568B en " + fp.label);
                        }
                    } else if (fp.serial == null) {
                        fp.serial = "FP-" + fp.label + "-" + (state.tickCount % 1000);
                    }
                }
                if ("CABLE_PULLED".equals(nextStatus)) {
                    String rackPortId = str(payload, "rackPortId");
                    String deptPortId = str(payload, "portId");
                    if (deptPortId == null || deptPortId.isBlank()) deptPortId = "p1";
                    String reqRackId = str(payload, "rackFaceplateId");
                    if (reqRackId.isBlank()) reqRackId = str(payload, "idfFaceplateId");
                    String targetRackId = resolveRackFaceplateId(state, reqRackId, fp.floor);
                    if (rackPortId != null && !rackPortId.isBlank() && "department".equals(fp.role)) {
                        Faceplate rackFp = state.faceplates.get(targetRackId);
                        FaceplatePort deptPort = fp.ports.get(deptPortId);
                        boolean inUse = state.faceplates.values().stream()
                                .filter(f -> "department".equals(f.role))
                                .flatMap(f -> f.ports.values().stream())
                                .anyMatch(p -> targetRackId.equals(p.trunkFaceplateId) && rackPortId.equals(p.trunkPortId));
                        if (rackFp != null && rackFp.ports.containsKey(rackPortId) && deptPort != null && !inUse) {
                            deptPort.trunkFaceplateId = targetRackId;
                            deptPort.trunkPortId = rackPortId;
                        }
                    }
                }
                fp.status = nextStatus;
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Faceplate %s (%s) -> %s por %s.",
                        state.tickCount, fp.label, faceplateId, nextStatus, playerName));
                yield new ActionResult(true, "Faceplate " + fp.label + " actualizado a " + nextStatus + ".", action);
            }
            case "ASSIGN_FACEPLATE_PAIR" -> {
                String faceplateId = str(payload, "faceplateId");
                String portId = str(payload, "portId");
                String rackPortId = str(payload, "rackPortId");
                Faceplate fp = state.faceplates.get(faceplateId);
                String reqRackId = str(payload, "rackFaceplateId");
                if (reqRackId.isBlank()) reqRackId = str(payload, "idfFaceplateId");
                String targetRackId = resolveRackFaceplateId(state, reqRackId, fp != null ? fp.floor : null);
                Faceplate rackFp = state.faceplates.get(targetRackId);
                FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
                if (fp == null || !"department".equals(fp.role) || fpPort == null || rackFp == null || !rackFp.ports.containsKey(rackPortId)) {
                    yield new ActionResult(false, "Faceplate o puerto de par inválido.", action);
                }
                boolean inUse = state.faceplates.values().stream()
                        .filter(f -> "department".equals(f.role))
                        .flatMap(f -> f.ports.values().stream())
                        .anyMatch(p -> targetRackId.equals(p.trunkFaceplateId) && rackPortId.equals(p.trunkPortId) && p != fpPort);
                if (inUse) {
                    yield new ActionResult(false, "El par " + targetRackId + ":" + rackPortId + " ya está asignado a otro Faceplate.", action);
                }
                fpPort.trunkFaceplateId = targetRackId;
                fpPort.trunkPortId = rackPortId;
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Par aplicado: %s:%s <-> %s:%s (%s).",
                        state.tickCount, fp.label, portId, targetRackId, rackPortId, playerName));
                yield new ActionResult(true, "Par aplicado: " + fp.label + ":" + portId + " ↔ " + targetRackId + ":" + rackPortId + ".", action);
            }
            case "CONNECT_WALL_TRUNK" -> {
                String fromId = str(payload, "fromFaceplateId");
                String toId = str(payload, "toFaceplateId");
                Faceplate fpA = state.faceplates.get(fromId);
                Faceplate fpB = state.faceplates.get(toId);
                if (fpA == null || fpB == null || fromId.equals(toId)) {
                    yield new ActionResult(false, "Faceplate inválido para pasar mazo UTP.", action);
                }
                if (fpA.floor != null && fpB.floor != null && !fpA.floor.equals(fpB.floor)) {
                    yield new ActionResult(false, "Ambos faceplates deben estar en el mismo piso (" + fpA.floor + ").", action);
                }
                if (fpA.role != null && fpA.role.equals(fpB.role)) {
                    yield new ActionResult(false, "Conecta un faceplate de departamento con uno de salida en IDF/MDF.", action);
                }
                if ("EMPTY_WALL".equals(fpA.status) || "EMPTY_WALL".equals(fpB.status)) {
                    yield new ActionResult(false, "Primero abre ambas paredes antes de pasar el cable.", action);
                }
                Faceplate deptFp = "department".equals(fpA.role) ? fpA : fpB;
                Faceplate rackFp = "rack".equals(fpA.role) ? fpA : fpB;
                for (int i = 1; i <= Faceplate.MAX_PORTS; i++) {
                    String pid = "p" + i;
                    FaceplatePort deptPort = deptFp.ports.get(pid);
                    if (deptPort != null) {
                        deptPort.trunkFaceplateId = rackFp.faceplateId;
                        deptPort.trunkPortId = pid;
                    }
                }
                if ("CUT_OPEN".equals(deptFp.status)) deptFp.status = "CABLE_PULLED";
                if ("CUT_OPEN".equals(rackFp.status)) rackFp.status = "CABLE_PULLED";
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Mazo UTP pasado: %s <-> %s (%s).",
                        state.tickCount, deptFp.label, rackFp.label, playerName));
                yield new ActionResult(true, "Mazo UTP conectado: " + deptFp.label + " ↔ " + rackFp.label + ". Poncha ambos lados.", action);
            }
            case "CONNECT_DEVICE_FACEPLATE" -> {
                String faceplateId = str(payload, "faceplateId");
                String portId = str(payload, "portId");
                String deviceId = str(payload, "deviceId");
                Faceplate fp = state.faceplates.get(faceplateId);
                DeviceState dev = state.devices.get(deviceId);
                if (fp == null || dev == null) {
                    yield new ActionResult(false, "Faceplate o dispositivo no encontrado.", action);
                }
                if (!"INSTALLED".equals(fp.status)) {
                    yield new ActionResult(false, "El Faceplate " + fp.label + " aún no está instalado.", action);
                }
                long occupied = fp.ports.values().stream().filter(p -> p.deviceId != null).count();
                if (occupied >= Faceplate.MAX_PORTS) {
                    yield new ActionResult(false, "Capacidad máxima alcanzada (6/6 puertos) en " + fp.label + ". Instala otro Faceplate.", action);
                }
                FaceplatePort fpPort = fp.ports.get(portId);
                if (fpPort == null) {
                    yield new ActionResult(false, "Puerto inválido (solo p1..p6): " + portId, action);
                }
                if (fpPort.deviceId != null) {
                    yield new ActionResult(false, "El puerto " + portId + " de " + fp.label + " ya está ocupado por " + fpPort.deviceId, action);
                }
                if (fpPort.cableHealth <= 0) {
                    yield new ActionResult(false, "El cable en " + fp.label + ":" + portId + " está dañado (cableHealth=0).", action);
                }
                // Disconnect device from any previous faceplate port
                for (Faceplate other : state.faceplates.values()) {
                    if (!"department".equals(other.role)) continue;
                    for (FaceplatePort op : other.ports.values()) {
                        if (deviceId.equals(op.deviceId)) {
                            op.deviceId = null;
                            op.connectedTo = null;
                            op.cableAttached = false;
                        }
                    }
                }
                fpPort.deviceId = deviceId;
                fpPort.connectedTo = deviceId + ":eth0";
                fpPort.cableAttached = true;
                if (dev.interfaces.containsKey("eth0")) {
                    dev.interfaces.get("eth0").cableAttached = false;
                }
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s conectado a %s:%s (%s).",
                        state.tickCount, deviceId, fp.label, portId, playerName));
                yield new ActionResult(true, deviceId + " conectado a " + fp.label + ":" + portId + ".", action);
            }
            case "DISCONNECT_DEVICE_FACEPLATE" -> {
                String faceplateId = str(payload, "faceplateId");
                String portId = str(payload, "portId");
                Faceplate fp = state.faceplates.get(faceplateId);
                FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
                if (fp == null || fpPort == null || fpPort.deviceId == null) {
                    yield new ActionResult(false, "No hay dispositivo conectado en ese puerto del Faceplate.", action);
                }
                String prev = fpPort.deviceId;
                fpPort.deviceId = null;
                fpPort.connectedTo = null;
                fpPort.cableAttached = false;
                DeviceState dev = state.devices.get(prev);
                if (dev != null && dev.interfaces.containsKey("eth0")) {
                    dev.interfaces.get("eth0").linkUp = false;
                    dev.interfaces.get("eth0").cableAttached = false;
                }
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s desconectado de %s:%s (%s).",
                        state.tickCount, prev, fp.label, portId, playerName));
                yield new ActionResult(true, prev + " desconectado de " + fp.label + ":" + portId + ".", action);
            }
            case "UNPLUG_PC_ETHERNET" -> {
                String deviceId = str(payload, "deviceId");
                String portId = str(payload, "portId");
                if (portId.isBlank()) portId = "eth0";
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null || !dev.interfaces.containsKey(portId)) {
                    yield new ActionResult(false, "Dispositivo o interfaz no encontrada.", action);
                }
                NetInterface iface = dev.interfaces.get(portId);
                FaceplatePort linkedPort = null;
                Faceplate linkedFp = null;
                for (Faceplate fp : state.faceplates.values()) {
                    if (!"department".equals(fp.role)) continue;
                    for (FaceplatePort pt : fp.ports.values()) {
                        if (deviceId.equals(pt.deviceId)) {
                            linkedPort = pt;
                            linkedFp = fp;
                            break;
                        }
                    }
                    if (linkedPort != null) break;
                }
                if (linkedPort != null) {
                    linkedPort.deviceId = null;
                    linkedPort.connectedTo = null;
                    linkedPort.cableAttached = true;
                    iface.cableAttached = false;
                    iface.linkUp = false;
                    networkEngine.tick(state);
                    monitoringEngine.tick(state);
                    MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s:%s desconectado; extremo del cable en mano (%s:%s) (%s).",
                            state.tickCount, deviceId, portId, linkedFp.label, linkedPort.portId, playerName));
                    yield new ActionResult(true, deviceId + " aislado de la red. Cable en mano desde " + linkedFp.label + ":" + linkedPort.portId + ".", action);
                }
                if (iface.cableAttached) {
                    iface.cableAttached = false;
                    iface.linkUp = false;
                    PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                    inv.sparePatchCables++;
                    networkEngine.tick(state);
                    monitoringEngine.tick(state);
                    MonitoringEngine.appendEvent(state, String.format("[tick=%d] Cable retirado de %s:%s y guardado en mochila (%s).",
                            state.tickCount, deviceId, portId, playerName));
                    yield new ActionResult(true, "Cable desconectado de " + deviceId + ":" + portId + " y guardado en mochila.", action);
                }
                yield new ActionResult(false, "No había cable conectado en " + deviceId + ":" + portId + ".", action);
            }
            case "UNPLUG_FACEPLATE_CABLE" -> {
                String faceplateId = str(payload, "faceplateId");
                String portId = str(payload, "portId");
                Faceplate fp = state.faceplates.get(faceplateId);
                FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
                if (fp == null || fpPort == null) {
                    yield new ActionResult(false, "Faceplate o puerto no encontrado.", action);
                }
                if (fpPort.deviceId != null) {
                    String prevDevId = fpPort.deviceId;
                    fpPort.deviceId = null;
                    fpPort.connectedTo = null;
                    fpPort.cableAttached = false;
                    DeviceState dev = state.devices.get(prevDevId);
                    if (dev != null && dev.interfaces.containsKey("eth0")) {
                        dev.interfaces.get("eth0").cableAttached = true;
                        dev.interfaces.get("eth0").linkUp = false;
                    }
                    networkEngine.tick(state);
                    monitoringEngine.tick(state);
                    MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s:%s desconectado de %s; extremo del cable en mano (%s).",
                            state.tickCount, fp.label, portId, prevDevId, playerName));
                    yield new ActionResult(true, fp.label + ":" + portId + " desconectado. Cable en mano desde " + prevDevId + ":eth0.", action);
                }
                if (fpPort.cableAttached) {
                    fpPort.cableAttached = false;
                    PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                    inv.sparePatchCables++;
                    networkEngine.tick(state);
                    monitoringEngine.tick(state);
                    MonitoringEngine.appendEvent(state, String.format("[tick=%d] Cable retirado de %s:%s y guardado en mochila (%s).",
                            state.tickCount, fp.label, portId, playerName));
                    yield new ActionResult(true, "Cable desconectado de " + fp.label + ":" + portId + " y guardado en mochila.", action);
                }
                yield new ActionResult(false, "No hay cable conectado en " + fp.label + ":" + portId + ".", action);
            }
            case "PLUG_PC_CABLE_FROM_BAG" -> {
                String deviceId = str(payload, "deviceId");
                String portId = str(payload, "portId");
                if (portId.isBlank()) portId = "eth0";
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null || !dev.interfaces.containsKey(portId)) {
                    yield new ActionResult(false, "Dispositivo o interfaz no encontrada.", action);
                }
                NetInterface iface = dev.interfaces.get(portId);
                boolean alreadyLinked = state.faceplates.values().stream()
                        .filter(f -> "department".equals(f.role))
                        .flatMap(f -> f.ports.values().stream())
                        .anyMatch(pt -> deviceId.equals(pt.deviceId));
                if (alreadyLinked || iface.cableAttached) {
                    yield new ActionResult(false, deviceId + ":" + portId + " ya tiene un cable conectado.", action);
                }
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (inv.sparePatchCables <= 0) {
                    yield new ActionResult(false, "No tienes cables Ethernet en tu mochila.", action);
                }
                inv.sparePatchCables--;
                iface.cableAttached = true;
                yield new ActionResult(true, "Cable conectado a " + deviceId + ":" + portId + ". Conecta el otro extremo al Faceplate.", action);
            }
            case "PLUG_FACEPLATE_CABLE_FROM_BAG" -> {
                String faceplateId = str(payload, "faceplateId");
                String portId = str(payload, "portId");
                Faceplate fp = state.faceplates.get(faceplateId);
                FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
                if (fp == null || fpPort == null || !"INSTALLED".equals(fp.status)) {
                    yield new ActionResult(false, "Faceplate o puerto inválido.", action);
                }
                if (fpPort.deviceId != null || fpPort.cableAttached) {
                    yield new ActionResult(false, "El puerto " + fp.label + ":" + portId + " ya tiene un cable.", action);
                }
                if (fpPort.cableHealth <= 0) {
                    yield new ActionResult(false, "El cable interno en " + fp.label + ":" + portId + " está dañado.", action);
                }
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (inv.sparePatchCables <= 0) {
                    yield new ActionResult(false, "No tienes cables Ethernet en tu mochila.", action);
                }
                inv.sparePatchCables--;
                fpPort.cableAttached = true;
                yield new ActionResult(true, "Cable conectado a " + fp.label + ":" + portId + ". Conecta el otro extremo a la PC.", action);
            }
            case "RETURN_PENDING_CABLE_TO_BAG" -> {
                String faceplateId = str(payload, "faceplateId");
                String portId = str(payload, "portId");
                String deviceId = str(payload, "deviceId");
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                boolean returned = false;
                if (!faceplateId.isBlank() && !portId.isBlank()) {
                    Faceplate fp = state.faceplates.get(faceplateId);
                    FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
                    if (fpPort != null && fpPort.deviceId == null && fpPort.cableAttached) {
                        fpPort.cableAttached = false;
                        inv.sparePatchCables++;
                        returned = true;
                    }
                } else if (!deviceId.isBlank()) {
                    DeviceState dev = state.devices.get(deviceId);
                    NetInterface iface = dev != null ? dev.interfaces.get("eth0") : null;
                    if (iface != null && iface.cableAttached) {
                        iface.cableAttached = false;
                        inv.sparePatchCables++;
                        returned = true;
                    }
                }
                yield new ActionResult(returned, returned ? "Cable guardado en tu mochila." : "Sin cambios.", action);
            }
            case "CONNECT_RACK_FACEPLATE_PATCH" -> {
                String rackPortId = str(payload, "rackPortId");
                String patchPortId = str(payload, "patchPortId");
                String reqRackId = str(payload, "rackFaceplateId");
                if (reqRackId.isBlank()) reqRackId = str(payload, "idfFaceplateId");
                String targetRackId = resolveRackFaceplateId(state, reqRackId, null);
                Faceplate rackFp = state.faceplates.get(targetRackId);
                if (rackFp == null || !rackFp.ports.containsKey(rackPortId)) {
                    yield new ActionResult(false, "Puerto de Faceplate inválido: " + targetRackId + ":" + rackPortId, action);
                }

                String reqTargetDevId = str(payload, "targetDeviceId");
                if (reqTargetDevId.isBlank()) {
                    String floorPpId = "PP-" + (rackFp.floor != null ? rackFp.floor : "B1") + "-01";
                    reqTargetDevId = state.devices.containsKey(floorPpId) ? floorPpId : "PATCH-PANEL-01";
                }
                DeviceState targetDev = state.devices.get(reqTargetDevId);
                if (targetDev == null || !targetDev.interfaces.containsKey(patchPortId)) {
                    yield new ActionResult(false, "Puerto destino no válido: " + reqTargetDevId + ":" + patchPortId, action);
                }
                NetInterface targetIface = targetDev.interfaces.get(patchPortId);
                boolean isDirectSwitch = "switch".equals(targetDev.type);
                if (isDirectSwitch && !"COPPER_RJ45".equals(targetIface.media)) {
                    yield new ActionResult(false, "Solo puedes conectar cable UTP a un puerto RJ45 del switch.", action);
                }

                FaceplatePort rackPort = rackFp.ports.get(rackPortId);
                if (rackPort.cableHealth <= 0) {
                    yield new ActionResult(false, "El puerto " + rackPortId + " de " + targetRackId + " tiene el cable dañado.", action);
                }
                if (rackPort.deviceId != null) {
                    yield new ActionResult(false, "El puerto " + rackPortId + " de " + targetRackId + " ya está patcheado.", action);
                }
                String targetRef = targetDev.deviceId + ":" + patchPortId;
                boolean targetInUse = state.faceplates.values().stream()
                        .filter(f -> "rack".equals(f.role))
                        .flatMap(f -> f.ports.values().stream())
                        .anyMatch(p -> targetRef.equals(p.connectedTo));
                if (targetInUse) {
                    yield new ActionResult(false, "El puerto " + targetRef + " ya está ocupado.", action);
                }
                rackPort.deviceId = targetDev.deviceId;
                rackPort.connectedTo = targetRef;
                rackPort.directSwitchWarning = isDirectSwitch;
                networkEngine.recomputeL1Links(state);
                monitoringEngine.tick(state);
                if (isDirectSwitch) {
                    MonitoringEngine.appendEvent(state, String.format("[tick=%d] ADVERTENCIA: %s:%s conectado directo a %s (sin Patch Panel).",
                            state.tickCount, targetRackId, rackPortId, targetRef));
                    yield new ActionResult(true, targetRackId + ":" + rackPortId + " → " + targetRef + " (Advertencia: conexión directa sin Patch Panel).", action);
                }
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s:%s patcheado a %s (%s).",
                        state.tickCount, targetRackId, rackPortId, targetRef, playerName));
                yield new ActionResult(true, targetRackId + ":" + rackPortId + " conectado a " + targetRef + ".", action);
            }
            case "DISCONNECT_RACK_FACEPLATE_PATCH" -> {
                String rackPortId = str(payload, "rackPortId");
                String reqRackId = str(payload, "rackFaceplateId");
                if (reqRackId.isBlank()) reqRackId = str(payload, "idfFaceplateId");
                String targetRackId = resolveRackFaceplateId(state, reqRackId, null);
                Faceplate rackFp = state.faceplates.get(targetRackId);
                FaceplatePort rackPort = rackFp != null ? rackFp.ports.get(rackPortId) : null;
                if (rackFp == null || rackPort == null || rackPort.connectedTo == null) {
                    yield new ActionResult(false, "Ese puerto de " + targetRackId + " no está patcheado.", action);
                }
                String prevRef = rackPort.connectedTo;
                rackPort.deviceId = null;
                rackPort.connectedTo = null;
                rackPort.cableAttached = false;
                rackPort.directSwitchWarning = false;
                networkEngine.recomputeL1Links(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s:%s desconectado de %s (%s).",
                        state.tickCount, targetRackId, rackPortId, prevRef, playerName));
                yield new ActionResult(true, targetRackId + ":" + rackPortId + " desconectado.", action);
            }
            case "TOGGLE_SFP_MODULE" -> {
                String deviceId = str(payload, "deviceId");
                String portId = str(payload, "portId");
                DeviceState dev = state.devices.get(deviceId);
                NetInterface iface = dev != null ? dev.interfaces.get(portId) : null;
                if (dev == null || iface == null || !"FIBER_LC".equals(iface.media)) {
                    yield new ActionResult(false, "Puerto SFP+ no válido: " + deviceId + ":" + portId, action);
                }
                iface.hasSfpModule = !iface.hasSfpModule;
                networkEngine.recomputeL1Links(state);
                monitoringEngine.tick(state);
                yield new ActionResult(true, "Módulo SFP+ en " + deviceId + ":" + portId + (iface.hasSfpModule ? " instalado." : " retirado."), action);
            }
            case "TOGGLE_FACEPLATE_CABLE_DAMAGE" -> {
                String faceplateId = str(payload, "faceplateId");
                String portId = str(payload, "portId");
                int health = payload.get("cableHealth") instanceof Number n ? n.intValue() : 0;
                Faceplate fp = state.faceplates.get(faceplateId);
                FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
                if (fp == null || fpPort == null) {
                    yield new ActionResult(false, "Puerto de Faceplate no encontrado.", action);
                }
                fpPort.cableHealth = Math.max(0, Math.min(100, health));
                if (fpPort.cableHealth <= 0 && fpPort.deviceId != null) {
                    DeviceState dev = state.devices.get(fpPort.deviceId);
                    if (dev != null && dev.interfaces.containsKey("eth0")) {
                        dev.interfaces.get("eth0").linkUp = false;
                    }
                }
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                yield new ActionResult(true, "Salud de cable en " + fp.label + ":" + portId + " = " + fpPort.cableHealth + "%.", action);
            }
            case "RUN_BACKUP" -> {
                String jobId = str(payload, "jobId");
                String res = backupEngine.runBackupJob(state, jobId);
                siemEngine.tick(state);
                monitoringEngine.tick(state);
                if (!"OK".equals(res)) {
                    yield new ActionResult(false, res, action);
                }
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Respaldo %s ejecutado por %s.", state.tickCount, jobId, playerName));
                yield new ActionResult(true, "Respaldo " + jobId + " completado en SRV-BACKUP.", action);
            }
            case "RESTORE_SNAPSHOT" -> {
                String snapshotId = str(payload, "snapshotId");
                String res = backupEngine.restoreSnapshot(state, snapshotId);
                siemEngine.tick(state);
                monitoringEngine.tick(state);
                if (!"OK".equals(res)) {
                    yield new ActionResult(false, res, action);
                }
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Snapshot %s restaurado por %s.", state.tickCount, snapshotId, playerName));
                yield new ActionResult(true, "Snapshot " + snapshotId + " restaurado.", action);
            }
            case "PURCHASE_ORDER" -> {
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> items = payload.get("items") instanceof List<?> list
                        ? (List<Map<String, Object>>) list
                        : List.of();
                String res = storeInventoryEngine.purchaseOrder(state, playerName, items);
                if (!res.startsWith("OK:")) {
                    yield new ActionResult(false, res, action);
                }
                String orderId = res.substring(3);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Orden %s pagada por %s.", state.tickCount, orderId, playerName));
                yield new ActionResult(true, "Orden " + orderId + " pagada. En tránsito al Almacén B1.", action);
            }
            case "PICKUP_ASSET" -> {
                String serial = str(payload, "serial");
                AssetTrace trace = state.assetTraces.get(serial);
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (trace != null && "monitor".equals(trace.slot)) {
                    if (inv.handsDeviceId != null) {
                        yield new ActionResult(false, "Tus manos ya están ocupadas cargando " + inv.handsDeviceId + ".", action);
                    }
                    String res = storeInventoryEngine.pickupAsset(state, serial, playerName);
                    if (!"OK".equals(res)) yield new ActionResult(false, res, action);
                    inv.handsDeviceId = serial;
                    yield new ActionResult(true, "Monitor " + serial + " cargado en manos.", action);
                }
                if (trace != null && "pc".equals(trace.slot)) {
                    if (inv.handsDeviceId != null) {
                        yield new ActionResult(false, "Tus manos ya están ocupadas cargando " + inv.handsDeviceId + ".", action);
                    }
                    String res = storeInventoryEngine.pickupAsset(state, serial, playerName);
                    if (!"OK".equals(res)) yield new ActionResult(false, res, action);
                    long count = state.devices.values().stream().filter(d -> "pc".equals(d.type)).count() + 1;
                    String devId = String.format("PC-CUSTOM-%02d", count);
                    DeviceState pc = new DeviceState();
                    pc.deviceId = devId;
                    pc.name = devId + " (Nueva)";
                    pc.type = "pc";
                    pc.osMode = "desktop";
                    pc.hostname = devId.toLowerCase();
                    pc.mountingState = "IN_HANDS";
                    pc.powered = false;
                    pc.powerSwitch = false;
                    pc.hasPower = false;
                    pc.pduConnected = true;
                    pc.vgaConnected = false;
                    pc.bios.osInstalled = false;
                    pc.bios.osRunning = false;
                    pc.requireInternalCables = true;
                    state.devices.put(devId, pc);
                    inv.handsDeviceId = devId;
                    yield new ActionResult(true, "Gabinete " + devId + " cargado en manos. Llévalo a la mesa de mantenimiento para armarlo o a una mesa.", action);
                }
                String res = storeInventoryEngine.pickupAsset(state, serial, playerName);
                if (!"OK".equals(res)) {
                    yield new ActionResult(false, res, action);
                }
                if (!inv.bagSerials.contains(serial)) {
                    inv.bagSerials.add(serial);
                }
                yield new ActionResult(true, "Pieza " + serial + " recogida en mochila.", action);
            }
            case "PICKUP_DOCK_ORDER" -> {
                String orderId = str(payload, "orderId");
                StoreOrder targetOrder = state.storeOrders.stream()
                        .filter(o -> orderId.equals(o.orderId) && "ENTREGADO_ANDEN".equals(o.status))
                        .findFirst().orElse(null);
                if (targetOrder == null) {
                    yield new ActionResult(false, "Pedido no encontrado en el Andén de Descarga.", action);
                }
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                int picked = 0;
                for (AssetTrace t : state.assetTraces.values()) {
                    if (!targetOrder.orderId.equals(t.orderId) || !"EN_ANDEN".equals(t.status)) continue;
                    boolean isHeavy = "monitor".equals(t.slot) || "pc".equals(t.slot);
                    if (isHeavy) {
                        if (inv.handsDeviceId != null) continue;
                        if (!"OK".equals(storeInventoryEngine.pickupAsset(state, t.serial, playerName))) continue;
                        if ("pc".equals(t.slot)) {
                            long count = state.devices.values().stream().filter(d -> "pc".equals(d.type)).count() + 1;
                            String devId = String.format("PC-CUSTOM-%02d", count);
                            DeviceState pc = new DeviceState();
                            pc.deviceId = devId;
                            pc.name = devId + " (Nueva)";
                            pc.type = "pc";
                            pc.osMode = "desktop";
                            pc.hostname = devId.toLowerCase();
                            pc.mountingState = "IN_HANDS";
                            pc.powered = false;
                            pc.powerSwitch = false;
                            pc.hasPower = false;
                            pc.pduConnected = true;
                            pc.vgaConnected = false;
                            pc.bios.osInstalled = false;
                            pc.bios.osRunning = false;
                            state.devices.put(devId, pc);
                            inv.handsDeviceId = devId;
                        } else {
                            inv.handsDeviceId = t.serial;
                        }
                        picked++;
                    } else {
                        if ("OK".equals(storeInventoryEngine.pickupAsset(state, t.serial, playerName))) {
                            if (!inv.bagSerials.contains(t.serial)) inv.bagSerials.add(t.serial);
                            picked++;
                        }
                    }
                }
                boolean anyLeft = state.assetTraces.values().stream()
                        .anyMatch(t -> targetOrder.orderId.equals(t.orderId) && "EN_ANDEN".equals(t.status));
                if (!anyLeft) {
                    targetOrder.status = "RECOGIDO_ANDEN";
                }
                if (picked == 0) {
                    yield new ActionResult(false, "Tus manos están ocupadas con " + inv.handsDeviceId + ".", action);
                }
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s recogió %d ítem(s) de %s en Andén B1.",
                        state.tickCount, playerName, picked, targetOrder.orderId));
                yield new ActionResult(true, "Recogiste " + picked + " ítem(s) de " + targetOrder.orderId + ". Llévalos al Almacén.", action);
            }
            case "STORE_TO_WAREHOUSE" -> {
                String serial = str(payload, "serial");
                String shelfCode = str(payload, "shelfCode");
                String preferredShelf = shelfCode.isBlank() ? null : shelfCode;
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                int stored = 0;
                if (!serial.isBlank()) {
                    if (inv.bagSerials.remove(serial) || serial.equals(inv.handsDeviceId)) {
                        if (serial.equals(inv.handsDeviceId)) inv.handsDeviceId = null;
                        if ("OK".equals(storeInventoryEngine.storeToWarehouse(state, serial, playerName, preferredShelf))) stored++;
                    }
                } else {
                    if (inv.handsDeviceId != null && state.assetTraces.containsKey(inv.handsDeviceId)) {
                        String hs = inv.handsDeviceId;
                        inv.handsDeviceId = null;
                        if ("OK".equals(storeInventoryEngine.storeToWarehouse(state, hs, playerName, preferredShelf))) stored++;
                    }
                    List<String> toStore = new java.util.ArrayList<>(inv.bagSerials);
                    for (String s : toStore) {
                        AssetTrace t = state.assetTraces.get(s);
                        if (t != null && "EN_MANO".equals(t.status)) {
                            inv.bagSerials.remove(s);
                            if ("OK".equals(storeInventoryEngine.storeToWarehouse(state, s, playerName, preferredShelf))) stored++;
                        }
                    }
                }
                if (stored == 0) {
                    yield new ActionResult(false, "No llevas piezas nuevas para guardar en el Almacén.", action);
                }
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] PASO A ALMACÉN: %s guardó %d ítem(s) en Almacén B1.",
                        state.tickCount, playerName, stored));
                yield new ActionResult(true, "PASO A ALMACÉN: " + stored + " ítem(s) guardados en Almacén B1.", action);
            }
            case "DISPOSE_ASSET" -> {
                String serial = str(payload, "serial");
                String res = storeInventoryEngine.disposeAsset(state, serial, playerName);
                if (!"OK".equals(res)) {
                    yield new ActionResult(false, res, action);
                }
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                inv.bagSerials.remove(serial);
                state.workbench.partsTraySerials.remove(serial);
                yield new ActionResult(true, "Pieza " + serial + " enviada a Bajas (E-Waste).", action);
            }
            case "MOVE_PLAYER" -> {
                String floor = str(payload, "floor");
                double x = payload.get("x") instanceof Number n ? n.doubleValue() : 50.0;
                double y = payload.get("y") instanceof Number n ? n.doubleValue() : 50.0;
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (!floor.isBlank()) inv.floor = floor;
                inv.x = Math.max(5.0, Math.min(95.0, x));
                inv.y = Math.max(8.0, Math.min(92.0, y));
                yield new ActionResult(true, "Movido a " + inv.floor, action);
            }
            case "EQUIP_ACCESSORY" -> {
                String accId = str(payload, "accessoryId");
                boolean forceEquip = payload.get("forceEquip") instanceof Boolean b && b;
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (accId.isBlank() || (!forceEquip && accId.equals(inv.equippedAccessory))) {
                    String prev = inv.equippedAccessory;
                    inv.equippedAccessory = null;
                    yield new ActionResult(true, prev != null ? "Accesorio guardado: " + prev : "Sin accesorio equipado.", action);
                }
                if (inv.accessories == null) {
                    inv.accessories = new ArrayList<>(List.of("xray-glasses", "builder-kit", "electrician-kit", "workshop-kit"));
                }
                if (!inv.accessories.contains(accId) && !"casco-rayos-x".equals(accId) && !"xray-glasses".equals(accId)
                        && !"builder-kit".equals(accId) && !"electrician-kit".equals(accId) && !"workshop-kit".equals(accId)) {
                    yield new ActionResult(false, "No tienes el accesorio '" + accId + "' en tu inventario.", action);
                }
                inv.equippedAccessory = accId;
                yield new ActionResult(true, "Accesorio equipado: " + accId, action);
            }
            case "UNMOUNT_DEVICE" -> {
                String deviceId = str(payload, "deviceId");
                String to = str(payload, "to").toUpperCase();
                if (lockManager.isLockedByOther(deviceId, playerId)) {
                    yield new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
                }
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                boolean toCart = "CART".equals(to);
                if (!toCart && inv.handsDeviceId != null) {
                    yield new ActionResult(false, "Tus manos ya están ocupadas cargando " + inv.handsDeviceId + ".", action);
                }
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                if (!"INSTALLED".equals(dev.mountingState)) {
                    yield new ActionResult(false, deviceId + " no está montado en rack ni estación.", action);
                }
                if (!hardwareEngine.canUnmountFromRack(dev)) {
                    yield new ActionResult(false, "No se puede desmontar " + deviceId + ": apágalo y desconecta PDU/IEC, VGA y cables Ethernet.", action);
                }
                dev.mountingState = toCart ? "IN_CART" : "IN_HANDS";
                dev.rackId = null;
                if (state.racks != null) {
                    for (RackModel r : state.racks.values()) {
                        for (RackUnitSlot s : r.slots) {
                            if (deviceId.equals(s.deviceId)) {
                                s.deviceId = null;
                            }
                        }
                    }
                }
                if (state.desks != null) {
                    for (WorkstationDesk dk : state.desks.values()) {
                        if (deviceId.equals(dk.deviceId)) {
                            dk.deviceId = null;
                        }
                    }
                }
                if (toCart) {
                    if (!inv.cartDeviceIds.contains(deviceId)) inv.cartDeviceIds.add(deviceId);
                } else {
                    inv.handsDeviceId = deviceId;
                }
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s desmontado por %s.", state.tickCount, deviceId, playerName));
                yield new ActionResult(true, deviceId + " desmontado a " + (toCart ? "Carrito" : "Manos") + ".", action);
            }
            case "UNMOUNT_DESK_EXTRAS" -> {
                String deskId = str(payload, "deskId");
                String part = str(payload, "part");
                WorkstationDesk dk = state.desks.get(deskId);
                if (dk == null) yield new ActionResult(false, "Mesa no encontrada: " + deskId, action);
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if ("monitor".equals(part)) {
                    if (!dk.hasMonitor) yield new ActionResult(false, "La mesa no tiene monitor.", action);
                    if (inv.handsDeviceId != null) yield new ActionResult(false, "Manos ocupadas con " + inv.handsDeviceId + ".", action);
                    dk.hasMonitor = false;
                    String serial = "SN-MON-" + (state.assetTraces.size() + 1);
                    AssetTrace t = new AssetTrace(serial, "monitor-24", "Monitor LED 24\"", "monitor", 1, "UNMOUNT");
                    t.status = "EN_MANO";
                    t.currentLocation = "Manos de " + playerName;
                    state.assetTraces.put(serial, t);
                    inv.handsDeviceId = serial;
                    yield new ActionResult(true, "Monitor desmontado de " + deskId + " a Manos.", action);
                } else if ("peripherals".equals(part)) {
                    if (!dk.hasPeripherals) yield new ActionResult(false, "La mesa no tiene periféricos.", action);
                    dk.hasPeripherals = false;
                    String serial = "SN-PER-" + (state.assetTraces.size() + 1);
                    AssetTrace t = new AssetTrace(serial, "peripherals-kit", "Kit Teclado + Mouse", "peripherals", 1, "UNMOUNT");
                    t.status = "EN_MANO";
                    t.currentLocation = "Mochila de " + playerName;
                    state.assetTraces.put(serial, t);
                    inv.bagSerials.add(serial);
                    yield new ActionResult(true, "Periféricos desmontados de " + deskId + " a Mochila.", action);
                }
                yield new ActionResult(false, "Parte desconocida: " + part, action);
            }
            case "MOUNT_DEVICE" -> {
                String deviceId = str(payload, "deviceId");
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (!deviceId.equals(inv.handsDeviceId)) {
                    yield new ActionResult(false, "No estás cargando " + deviceId + " en tus manos.", action);
                }
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);

                String reqRackId = str(payload, "rackId");
                if (reqRackId.isBlank() && inv.floor != null) {
                    reqRackId = "RACK-" + inv.floor;
                }
                RackModel targetRack = state.racks != null ? state.racks.get(reqRackId) : null;
                if (targetRack != null) {
                    int units = Math.max(1, dev.rackUnits);
                    int reqU = payload.get("uPosition") instanceof Number n ? n.intValue() : 0;
                    int chosenStartU = -1;
                    if (reqU > 0) {
                        boolean fits = true;
                        for (int u = reqU; u < reqU + units; u++) {
                            final int fu = u;
                            boolean free = targetRack.slots.stream().anyMatch(s -> s.uPosition == fu && s.deviceId == null);
                            if (!free) { fits = false; break; }
                        }
                        if (!fits) {
                            yield new ActionResult(false, "El slot " + reqU + "U en " + targetRack.rackId + " no tiene espacio disponible.", action);
                        }
                        chosenStartU = reqU;
                    } else {
                        for (int u = 1; u <= targetRack.totalUnits - units + 1; u++) {
                            boolean fits = true;
                            for (int k = 0; k < units; k++) {
                                final int fu = u + k;
                                boolean free = targetRack.slots.stream().anyMatch(s -> s.uPosition == fu && s.deviceId == null);
                                if (!free) { fits = false; break; }
                            }
                            if (fits) { chosenStartU = u; break; }
                        }
                        if (chosenStartU < 0) {
                            yield new ActionResult(false, "No hay slots U libres suficientes en " + targetRack.rackId + ".", action);
                        }
                    }
                    for (int k = 0; k < units; k++) {
                        final int fu = chosenStartU + k;
                        targetRack.slots.stream().filter(s -> s.uPosition == fu).findFirst().ifPresent(s -> s.deviceId = dev.deviceId);
                    }
                    dev.rackId = targetRack.rackId;
                    dev.floor = targetRack.floor;
                }

                dev.mountingState = "INSTALLED";
                inv.handsDeviceId = null;
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.recomputeL1Links(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s montado en %s por %s.",
                        state.tickCount, deviceId, targetRack != null ? targetRack.rackId : "Rack", playerName));
                yield new ActionResult(true, deviceId + " montado en " + (targetRack != null ? targetRack.rackId : "Rack") + ".", action);
            }
            case "PLACE_ON_WORKBENCH" -> {
                String deviceId = str(payload, "deviceId");
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (!deviceId.equals(inv.handsDeviceId)) {
                    yield new ActionResult(false, "No estás cargando " + deviceId + " en tus manos.", action);
                }
                if (state.workbench.assemblySlotDeviceId != null) {
                    yield new ActionResult(false, "La mesa de mantenimiento ya está ocupada con " + state.workbench.assemblySlotDeviceId + ".", action);
                }
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                dev.mountingState = "ON_WORKBENCH";
                dev.vgaConnected = true; // Periféricos fijos de la mesa
                inv.handsDeviceId = null;
                state.workbench.assemblySlotDeviceId = deviceId;
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s colocado en Mesa de Mantenimiento por %s.", state.tickCount, deviceId, playerName));
                yield new ActionResult(true, deviceId + " colocado en la Mesa de Mantenimiento (periféricos conectados).", action);
            }
            case "PICKUP_FROM_WORKBENCH" -> {
                String deviceId = str(payload, "deviceId");
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (inv.handsDeviceId != null) {
                    yield new ActionResult(false, "Tus manos ya están ocupadas con " + inv.handsDeviceId + ".", action);
                }
                if (!deviceId.equals(state.workbench.assemblySlotDeviceId)) {
                    yield new ActionResult(false, deviceId + " no está en la mesa de mantenimiento.", action);
                }
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                if (dev.powered) {
                    yield new ActionResult(false, "Apaga " + deviceId + " antes de levantarlo de la mesa.", action);
                }
                dev.mountingState = "IN_HANDS";
                dev.vgaConnected = false;
                state.workbench.assemblySlotDeviceId = null;
                inv.handsDeviceId = deviceId;
                yield new ActionResult(true, deviceId + " levantado de la mesa a tus manos.", action);
            }
            case "STAGE_PART_BENCH" -> {
                String serial = str(payload, "serial");
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (!inv.bagSerials.contains(serial)) {
                    yield new ActionResult(false, "No tienes la pieza " + serial + " en tu mochila.", action);
                }
                inv.bagSerials.remove(serial);
                if (!state.workbench.partsTraySerials.contains(serial)) {
                    state.workbench.partsTraySerials.add(serial);
                }
                storeInventoryEngine.recordAssetEvent(state, serial, "STAGED_WORKBENCH", playerName, "Mesa de Mantenimiento (P2)", "Colocada en partsTray");
                yield new ActionResult(true, "Pieza " + serial + " colocada en la bandeja de la mesa.", action);
            }
            case "UNSTAGE_PART_BENCH" -> {
                String serial = str(payload, "serial");
                String to = str(payload, "to");
                if (to.isBlank()) to = "BAG";
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (!state.workbench.partsTraySerials.remove(serial)) {
                    yield new ActionResult(false, "La pieza " + serial + " no está en la bandeja de la mesa.", action);
                }
                if ("CART".equals(to)) {
                    if (!inv.cartSerials.contains(serial)) inv.cartSerials.add(serial);
                    storeInventoryEngine.recordAssetEvent(state, serial, "PICKED_UP", playerName, "Carrito de " + playerName, "Pasada de mesa a carrito");
                } else {
                    if (!inv.bagSerials.contains(serial)) inv.bagSerials.add(serial);
                    storeInventoryEngine.recordAssetEvent(state, serial, "PICKED_UP", playerName, "Mochila de " + playerName, "Pasada de mesa a mochila");
                }
                yield new ActionResult(true, "Pieza " + serial + " movida a " + ("CART".equals(to) ? "Carrito" : "Mochila") + ".", action);
            }
            case "TRANSFER_ASSET" -> {
                String from = str(payload, "from").toUpperCase();
                String to = str(payload, "to").toUpperCase();
                String serial = str(payload, "serial");
                String deviceId = str(payload, "deviceId");
                String shelfCode = str(payload, "shelfCode");
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);

                // Heavy / assembled device transfers (WORKBENCH <-> CART <-> HANDS)
                if (!deviceId.isBlank()) {
                    DeviceState dev = state.devices.get(deviceId);
                    if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado: " + deviceId, action);
                    if (dev.powered) yield new ActionResult(false, "Apaga " + deviceId + " antes de moverlo.", action);

                    if ("WORKBENCH".equals(from)) {
                        if (!deviceId.equals(state.workbench.assemblySlotDeviceId)) {
                            yield new ActionResult(false, deviceId + " no está en la mesa.", action);
                        }
                        if ("CART".equals(to)) {
                            state.workbench.assemblySlotDeviceId = null;
                            dev.mountingState = "IN_CART";
                            dev.vgaConnected = false;
                            if (!inv.cartDeviceIds.contains(deviceId)) inv.cartDeviceIds.add(deviceId);
                            yield new ActionResult(true, deviceId + " pasado de la mesa al Carrito.", action);
                        } else if ("HANDS".equals(to)) {
                            if (inv.handsDeviceId != null) yield new ActionResult(false, "Manos ocupadas con " + inv.handsDeviceId + ".", action);
                            state.workbench.assemblySlotDeviceId = null;
                            dev.mountingState = "IN_HANDS";
                            dev.vgaConnected = false;
                            inv.handsDeviceId = deviceId;
                            yield new ActionResult(true, deviceId + " levantado a Manos.", action);
                        }
                    } else if ("CART".equals(from)) {
                        if (!inv.cartDeviceIds.contains(deviceId)) {
                            yield new ActionResult(false, deviceId + " no está en el Carrito.", action);
                        }
                        if ("WORKBENCH".equals(to)) {
                            if (state.workbench.assemblySlotDeviceId != null) {
                                yield new ActionResult(false, "La mesa ya está ocupada con " + state.workbench.assemblySlotDeviceId + ".", action);
                            }
                            inv.cartDeviceIds.remove(deviceId);
                            state.workbench.assemblySlotDeviceId = deviceId;
                            dev.mountingState = "ON_WORKBENCH";
                            dev.vgaConnected = true;
                            yield new ActionResult(true, deviceId + " colocado del Carrito a la Mesa.", action);
                        } else if ("HANDS".equals(to)) {
                            if (inv.handsDeviceId != null) yield new ActionResult(false, "Manos ocupadas con " + inv.handsDeviceId + ".", action);
                            inv.cartDeviceIds.remove(deviceId);
                            inv.handsDeviceId = deviceId;
                            dev.mountingState = "IN_HANDS";
                            yield new ActionResult(true, deviceId + " tomado del Carrito a Manos.", action);
                        }
                    } else if ("HANDS".equals(from) && "CART".equals(to)) {
                        if (!deviceId.equals(inv.handsDeviceId)) yield new ActionResult(false, "No llevas " + deviceId + " en manos.", action);
                        inv.handsDeviceId = null;
                        if (!inv.cartDeviceIds.contains(deviceId)) inv.cartDeviceIds.add(deviceId);
                        dev.mountingState = "IN_CART";
                        yield new ActionResult(true, deviceId + " guardado de Manos al Carrito.", action);
                    }
                    yield new ActionResult(false, "Transferencia de equipo no soportada: " + from + " -> " + to, action);
                }

                // Small parts / furniture serial transfers (WAREHOUSE <-> BAG <-> CART <-> WORKBENCH)
                if (serial.isBlank()) {
                    yield new ActionResult(false, "Falta serial o deviceId para transferir.", action);
                }
                if ("WAREHOUSE".equals(from)) {
                    String res = storeInventoryEngine.pickupAsset(state, serial, playerName);
                    if (!"OK".equals(res)) yield new ActionResult(false, res, action);
                    if ("CART".equals(to)) {
                        if (!inv.cartSerials.contains(serial)) inv.cartSerials.add(serial);
                    } else if ("WORKBENCH".equals(to)) {
                        if (!state.workbench.partsTraySerials.contains(serial)) state.workbench.partsTraySerials.add(serial);
                    } else {
                        if (!inv.bagSerials.contains(serial)) inv.bagSerials.add(serial);
                    }
                    yield new ActionResult(true, serial + " transferido de Almacén a " + to + ".", action);
                }

                boolean removedFromSource = switch (from) {
                    case "BAG" -> inv.bagSerials.remove(serial);
                    case "CART" -> inv.cartSerials.remove(serial);
                    case "WORKBENCH" -> state.workbench.partsTraySerials.remove(serial);
                    default -> false;
                };
                if (!removedFromSource) {
                    yield new ActionResult(false, "El ítem " + serial + " no está en " + from + ".", action);
                }

                switch (to) {
                    case "BAG" -> {
                        if (!inv.bagSerials.contains(serial)) inv.bagSerials.add(serial);
                        storeInventoryEngine.recordAssetEvent(state, serial, "PICKED_UP", playerName, "Mochila de " + playerName, "Transferido desde " + from);
                    }
                    case "CART" -> {
                        if (!inv.cartSerials.contains(serial)) inv.cartSerials.add(serial);
                        storeInventoryEngine.recordAssetEvent(state, serial, "PICKED_UP", playerName, "Carrito de " + playerName, "Transferido desde " + from);
                    }
                    case "WORKBENCH" -> {
                        if (!state.workbench.partsTraySerials.contains(serial)) state.workbench.partsTraySerials.add(serial);
                        storeInventoryEngine.recordAssetEvent(state, serial, "STAGED_WORKBENCH", playerName, "Mesa de Ensamblaje (B1)", "Transferido desde " + from);
                    }
                    case "WAREHOUSE" -> {
                        String preferred = shelfCode.isBlank() ? null : shelfCode;
                        String res = storeInventoryEngine.storeToWarehouse(state, serial, playerName, preferred);
                        if (!"OK".equals(res)) yield new ActionResult(false, res, action);
                    }
                    default -> {
                        inv.bagSerials.add(serial);
                        yield new ActionResult(false, "Destino inválido: " + to, action);
                    }
                }
                yield new ActionResult(true, serial + " movido de " + from + " a " + to + ".", action);
            }
            case "INSTALL_WORKBENCH_PART" -> {
                String serial = str(payload, "serial");
                String targetDevId = state.workbench.assemblySlotDeviceId;
                if (targetDevId == null) {
                    yield new ActionResult(false, "Coloca primero un gabinete/equipo en la mesa de ensamblaje.", action);
                }
                DeviceState dev = state.devices.get(targetDevId);
                if (dev == null) yield new ActionResult(false, "Equipo en mesa no encontrado.", action);
                if (dev.powered) {
                    yield new ActionResult(false, "Apaga " + targetDevId + " antes de instalar componentes.", action);
                }
                AssetTrace trace = state.assetTraces.get(serial);
                if (trace == null || !state.workbench.partsTraySerials.contains(serial)) {
                    yield new ActionResult(false, "Coloca la pieza " + serial + " en la bandeja de la mesa primero.", action);
                }
                String requestedSlot = str(payload, "targetSlot");
                String targetSlot = !requestedSlot.isBlank() ? requestedSlot : trace.slot;
                if ("ram".equals(trace.slot) && requestedSlot.isBlank()) {
                    if (!dev.components.containsKey("ram1") && !dev.components.containsKey("ram")) targetSlot = "ram1";
                    else if (!dev.components.containsKey("ram2")) targetSlot = "ram2";
                    else if (!dev.components.containsKey("ram3")) targetSlot = "ram3";
                    else if (!dev.components.containsKey("ram4")) targetSlot = "ram4";
                    else targetSlot = "ram1";
                } else if ("disk".equals(trace.slot) && requestedSlot.isBlank()) {
                    targetSlot = !dev.components.containsKey("disk") ? "disk" : "disk2";
                } else if ("psu".equals(trace.slot) && requestedSlot.isBlank() && ("server".equals(dev.type) || "nas".equals(dev.type))) {
                    targetSlot = !dev.components.containsKey("psuA") ? "psuA" : "psuB";
                }
                String check = hardwareEngine.canInstallComponent(dev, targetSlot);
                if (!"OK".equals(check)) {
                    yield new ActionResult(false, check, action);
                }
                state.workbench.partsTraySerials.remove(serial);
                dev.components.put(targetSlot, new HardwareComponent(targetSlot, serial, trace.name, 100, trace.capacityValue));
                if ("ram".equals(trace.slot)) {
                    int totalRam = dev.components.values().stream()
                            .filter(c -> c.slot != null && c.slot.startsWith("ram") && c.health > 0)
                            .mapToInt(c -> c.capacityValue)
                            .sum();
                    dev.ramTotalMb = Math.max(dev.ramTotalMb, totalRam);
                } else if ("disk".equals(trace.slot) || "ssd_nvme".equals(trace.slot)) {
                    int totalDisk = dev.components.values().stream()
                            .filter(c -> ("disk".equals(c.slot) || "disk2".equals(c.slot) || "ssd_nvme".equals(c.slot)) && c.health > 0)
                            .mapToInt(c -> c.capacityValue)
                            .sum();
                    dev.diskTotalGb = Math.max(dev.diskTotalGb, totalDisk);
                } else if ("cmosBattery".equals(targetSlot)) {
                    dev.bios.cmosBatteryOk = true;
                } else if ("nic".equals(targetSlot)) {
                    dev.interfaces.putIfAbsent("eth0", new NetInterface("eth0",
                            String.format("02:00:00:99:00:%02x", state.devices.size()), null, null, null));
                }
                storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", playerName, targetDevId, "Instalado en " + targetSlot);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s (%s) instalado en %s [%s] por %s.",
                        state.tickCount, trace.name, serial, targetDevId, targetSlot, playerName));
                yield new ActionResult(true, trace.name + " instalado en " + targetDevId + " (" + targetSlot + ").", action);
            }
            case "REMOVE_WORKBENCH_PART" -> {
                String slot = str(payload, "slot");
                String targetDevId = state.workbench.assemblySlotDeviceId;
                if (targetDevId == null) {
                    yield new ActionResult(false, "No hay ningún equipo en la mesa de ensamblaje.", action);
                }
                DeviceState dev = state.devices.get(targetDevId);
                if (dev == null) yield new ActionResult(false, "Equipo no encontrado.", action);
                String check = hardwareEngine.canRemoveComponent(dev, slot);
                if (!"OK".equals(check)) {
                    yield new ActionResult(false, check, action);
                }
                HardwareComponent removed = dev.components.remove(slot);
                if (removed != null && removed.serial != null && !removed.serial.isBlank()) {
                    if (!state.workbench.partsTraySerials.contains(removed.serial)) {
                        state.workbench.partsTraySerials.add(removed.serial);
                    }
                    storeInventoryEngine.recordAssetEvent(state, removed.serial, "STAGED_WORKBENCH", playerName,
                            "Mesa de Ensamblaje (B1)", "Desmontado de " + targetDevId + " (" + slot + ")");
                }
                if (slot.startsWith("ram")) {
                    dev.ramTotalMb = dev.components.values().stream()
                            .filter(c -> c.slot != null && c.slot.startsWith("ram") && c.health > 0)
                            .mapToInt(c -> c.capacityValue)
                            .sum();
                } else if ("disk".equals(slot) || "disk2".equals(slot) || "ssd_nvme".equals(slot)) {
                    dev.diskTotalGb = dev.components.values().stream()
                            .filter(c -> ("disk".equals(c.slot) || "disk2".equals(c.slot) || "ssd_nvme".equals(c.slot)) && c.health > 0)
                            .mapToInt(c -> c.capacityValue)
                            .sum();
                } else if ("cmosBattery".equals(slot)) {
                    dev.bios.cmosBatteryOk = false;
                }
                if ("psu".equals(slot) || "motherboard".equals(slot)) dev.internalCables.remove("atx24");
                if ("motherboard".equals(slot) || "disk".equals(slot)) {
                    if (dev.internalCables.remove("sata") && dev.sataCableSerial != null) {
                        if (!state.workbench.partsTraySerials.contains(dev.sataCableSerial)) {
                            state.workbench.partsTraySerials.add(dev.sataCableSerial);
                        }
                        storeInventoryEngine.recordAssetEvent(state, dev.sataCableSerial, "STAGED_WORKBENCH", playerName,
                                "Mesa de Ensamblaje (B1)", "Cable SATA desconectado de " + targetDevId);
                        dev.sataCableSerial = null;
                    }
                }
                if ("motherboard".equals(slot) || "disk2".equals(slot)) {
                    if (dev.internalCables.remove("sata2") && dev.sataCable2Serial != null) {
                        if (!state.workbench.partsTraySerials.contains(dev.sataCable2Serial)) {
                            state.workbench.partsTraySerials.add(dev.sataCable2Serial);
                        }
                        storeInventoryEngine.recordAssetEvent(state, dev.sataCable2Serial, "STAGED_WORKBENCH", playerName,
                                "Mesa de Ensamblaje (B1)", "Cable SATA 2 desconectado de " + targetDevId);
                        dev.sataCable2Serial = null;
                    }
                }
                if ("psu".equals(slot) || "disk".equals(slot)) dev.internalCables.remove("pwrDisk");
                if ("psu".equals(slot) || "disk2".equals(slot)) dev.internalCables.remove("pwrDisk2");
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s desmontó %s de %s.",
                        state.tickCount, playerName, slot, targetDevId));
                yield new ActionResult(true, "Componente " + slot + " desmontado a la bandeja.", action);
            }
            case "TOGGLE_INTERNAL_CABLE" -> {
                String cableId = str(payload, "cableId");
                String targetDevId = state.workbench.assemblySlotDeviceId;
                if (targetDevId == null) {
                    yield new ActionResult(false, "No hay ningún equipo en la mesa de ensamblaje.", action);
                }
                DeviceState dev = state.devices.get(targetDevId);
                if (dev == null) yield new ActionResult(false, "Equipo no encontrado.", action);
                if (dev.powered) {
                    yield new ActionResult(false, "Apaga el equipo antes de conectar o desconectar cables internos.", action);
                }
                if (dev.internalCables.contains(cableId)) {
                    dev.internalCables.remove(cableId);
                    if ("sata".equals(cableId) && dev.sataCableSerial != null) {
                        if (!state.workbench.partsTraySerials.contains(dev.sataCableSerial)) {
                            state.workbench.partsTraySerials.add(dev.sataCableSerial);
                        }
                        storeInventoryEngine.recordAssetEvent(state, dev.sataCableSerial, "STAGED_WORKBENCH", playerName,
                                "Mesa de Ensamblaje (B1)", "Cable SATA desconectado");
                        dev.sataCableSerial = null;
                    } else if ("sata2".equals(cableId) && dev.sataCable2Serial != null) {
                        if (!state.workbench.partsTraySerials.contains(dev.sataCable2Serial)) {
                            state.workbench.partsTraySerials.add(dev.sataCable2Serial);
                        }
                        storeInventoryEngine.recordAssetEvent(state, dev.sataCable2Serial, "STAGED_WORKBENCH", playerName,
                                "Mesa de Ensamblaje (B1)", "Cable SATA 2 desconectado");
                        dev.sataCable2Serial = null;
                    }
                    yield new ActionResult(true, "Cable interno " + cableId + " desconectado.", action);
                }
                boolean ok = switch (cableId) {
                    case "atx24" -> dev.components.containsKey("psu") && dev.components.containsKey("motherboard");
                    case "sata" -> dev.components.containsKey("motherboard") && dev.components.containsKey("disk");
                    case "pwrDisk" -> dev.components.containsKey("psu") && dev.components.containsKey("disk");
                    case "sata2" -> dev.components.containsKey("motherboard") && dev.components.containsKey("disk2");
                    case "pwrDisk2" -> dev.components.containsKey("psu") && dev.components.containsKey("disk2");
                    default -> false;
                };
                if (!ok) {
                    yield new ActionResult(false, "Instala ambos componentes antes de conectar el cable " + cableId + ".", action);
                }
                if ("sata".equals(cableId) || "sata2".equals(cableId)) {
                    PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                    String sataSerial = state.workbench.partsTraySerials.stream()
                            .filter(s -> {
                                AssetTrace tr = state.assetTraces.get(s);
                                return tr != null && "sataCable".equals(tr.slot);
                            })
                            .findFirst()
                            .orElse(null);
                    if (sataSerial == null) {
                        sataSerial = inv.bagSerials.stream()
                                .filter(s -> {
                                    AssetTrace tr = state.assetTraces.get(s);
                                    return tr != null && "sataCable".equals(tr.slot);
                                })
                                .findFirst()
                                .orElse(null);
                        if (sataSerial != null) inv.bagSerials.remove(sataSerial);
                    } else {
                        state.workbench.partsTraySerials.remove(sataSerial);
                    }
                    if (sataSerial == null) {
                        yield new ActionResult(false, "Necesitas un Cable de Datos SATA III en la bandeja o en tu mochila.", action);
                    }
                    if ("sata".equals(cableId)) dev.sataCableSerial = sataSerial;
                    else dev.sataCable2Serial = sataSerial;
                    storeInventoryEngine.recordAssetEvent(state, sataSerial, "INSTALLED", playerName, targetDevId, "Cable SATA conectado (" + cableId + ")");
                }
                dev.internalCables.add(cableId);
                yield new ActionResult(true, "Cable interno " + cableId + " conectado en " + targetDevId + ".", action);
            }
            case "TOGGLE_MAIN_SWITCH" -> {
                String boxId = str(payload, "boxId");
                BreakerBox box = state.breakerBoxes.get(boxId);
                if (box == null) yield new ActionResult(false, "Caja de luz no encontrada: " + boxId, action);
                box.mainSwitchOn = !box.mainSwitchOn;
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Interruptor principal de %s %s por %s.",
                        state.tickCount, box.label, box.mainSwitchOn ? "ENCENDIDO" : "APAGADO", playerName));
                yield new ActionResult(true, box.label + ": interruptor principal " + (box.mainSwitchOn ? "ON" : "OFF"), action);
            }
            case "TOGGLE_BREAKER" -> {
                String boxId = str(payload, "boxId");
                String slotId = str(payload, "slotId");
                BreakerBox box = state.breakerBoxes.get(boxId);
                if (box == null) yield new ActionResult(false, "Caja de luz no encontrada: " + boxId, action);
                BreakerSlot slot = box.breakers.get(slotId);
                if (slot == null) yield new ActionResult(false, "Pastilla no encontrada: " + slotId, action);
                if ("BURNED".equals(slot.status)) {
                    yield new ActionResult(false, "La pastilla " + slot.label + " está quemada. Debes reemplazarla con una pastilla nueva.", action);
                }
                String prevStatus = slot.status;
                if ("TRIPPED".equals(prevStatus)) {
                    slot.status = "OFF";
                } else if ("ON".equals(prevStatus)) {
                    slot.status = "OFF";
                } else {
                    slot.status = "ON";
                }
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s (%s) cambiada a %s por %s.",
                        state.tickCount, box.label, slot.label, slot.status, playerName));
                String feedback = "TRIPPED".equals(prevStatus)
                        ? slot.label + " rearmada a OFF. Vuélvela a subir a ON."
                        : slot.label + " → " + slot.status;
                yield new ActionResult(true, feedback, action);
            }
            case "REPLACE_BREAKER" -> {
                String boxId = str(payload, "boxId");
                String slotId = str(payload, "slotId");
                BreakerBox box = state.breakerBoxes.get(boxId);
                if (box == null) yield new ActionResult(false, "Caja de luz no encontrada: " + boxId, action);
                BreakerSlot slot = box.breakers.get(slotId);
                if (slot == null) yield new ActionResult(false, "Pastilla no encontrada: " + slotId, action);
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);

                String bagBreakerSerial = null;
                if (inv.spareBreakers <= 0 && inv.bagSerials != null) {
                    for (String serial : inv.bagSerials) {
                        AssetTrace trace = state.assetTraces.get(serial);
                        if (trace != null && "breaker-20a".equals(trace.sku)) {
                            bagBreakerSerial = serial;
                            break;
                        }
                    }
                }
                if (inv.spareBreakers <= 0 && bagBreakerSerial == null) {
                    yield new ActionResult(false, "No tienes pastillas de repuesto en tu mochila. Compra Pastilla 20A en la Tienda.", action);
                }
                if (inv.spareBreakers > 0) {
                    inv.spareBreakers--;
                } else {
                    inv.bagSerials.remove(bagBreakerSerial);
                    storeInventoryEngine.recordAssetEvent(state, bagBreakerSerial, "INSTALLED_BREAKER", playerName, box.label, "Instalada en " + slot.label);
                }
                slot.status = "ON";
                slot.amperage = 20;
                slot.maxWatts = Math.max(slot.maxWatts, 2400);
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s (%s) reemplazada con pastilla nueva por %s.",
                        state.tickCount, box.label, slot.label, playerName));
                yield new ActionResult(true, "Pastilla nueva instalada en " + slot.label + " (ON).", action);
            }
            case "SIMULATE_BREAKER_FAULT" -> {
                String boxId = str(payload, "boxId");
                String slotId = str(payload, "slotId");
                String fault = str(payload, "faultType");
                BreakerBox box = state.breakerBoxes.get(boxId);
                if (box == null) yield new ActionResult(false, "Caja de luz no encontrada.", action);
                BreakerSlot slot = box.breakers.get(slotId);
                if (slot == null) yield new ActionResult(false, "Pastilla no encontrada.", action);
                slot.status = "BURNED".equalsIgnoreCase(fault) ? "BURNED" : "TRIPPED";
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Falla eléctrica en %s (%s): %s.",
                        state.tickCount, box.label, slot.label, slot.status));
                yield new ActionResult(true, "Falla eléctrica en " + box.label + " " + slot.label + ": " + slot.status, action);
            }
            case "UPS_TOGGLE_POWER" -> {
                String upsId = str(payload, "upsId");
                UpsUnit ups = state.upsUnits != null ? state.upsUnits.get(upsId) : null;
                if (ups == null) yield new ActionResult(false, "UPS no encontrado: " + upsId, action);
                ups.manualOff = !ups.manualOff;
                if (!ups.manualOff && ups.batteryPct > 0.0) {
                    ups.status = "ONLINE";
                }
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] UPS %s %s por %s.",
                        state.tickCount, ups.upsId, ups.manualOff ? "APAGADO" : "ENCENDIDO", playerName));
                yield new ActionResult(true, ups.upsId + (ups.manualOff ? " apagado." : " encendido."), action);
            }
            case "UPS_RESET_BREAKER" -> {
                String upsId = str(payload, "upsId");
                UpsUnit ups = state.upsUnits != null ? state.upsUnits.get(upsId) : null;
                if (ups == null) yield new ActionResult(false, "UPS no encontrado: " + upsId, action);
                ups.internalBreakerTripped = false;
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                yield new ActionResult(true, ups.upsId + ": breaker interno rearmado.", action);
            }
            case "UPS_SET_INPUT_BREAKER" -> {
                String upsId = str(payload, "upsId");
                String inputRef = str(payload, "inputBreakerId");
                UpsUnit ups = state.upsUnits != null ? state.upsUnits.get(upsId) : null;
                if (ups == null) yield new ActionResult(false, "UPS no encontrado: " + upsId, action);
                if (inputRef == null || inputRef.isBlank()) {
                    ups.inputBreakerId = null;
                    ups.connectedBoxId = null;
                    ups.connectedBreakerId = null;
                } else {
                    String[] parts = inputRef.split(":", 2);
                    ups.inputBreakerId = inputRef;
                    ups.connectedBoxId = parts[0];
                    ups.connectedBreakerId = parts.length > 1 ? parts[1] : "b1";
                }
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] UPS %s entrada AC → %s por %s.",
                        state.tickCount, ups.upsId, ups.inputBreakerId != null ? ups.inputBreakerId : "DESCONECTADA", playerName));
                yield new ActionResult(true, ups.upsId + " entrada AC: " + (ups.inputBreakerId != null ? ups.inputBreakerId : "Desconectada"), action);
            }
            case "UPS_CONNECT_OUTLET" -> {
                LinkResult res = PhysicalLinkService.connectPowerToUps(
                        state, state.playerInventories.get(playerId),
                        str(payload, "upsId"), str(payload, "outletId"), str(payload, "deviceId"),
                        playerName, hardwareEngine, networkEngine, monitoringEngine);
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "UPS_DISCONNECT_OUTLET" -> {
                LinkResult res = PhysicalLinkService.disconnectPowerFromUps(
                        state, state.playerInventories.get(playerId),
                        str(payload, "upsId"), str(payload, "outletId"),
                        playerName, hardwareEngine, networkEngine, monitoringEngine);
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "UPS_BATTERY_ACTION" -> {
                String upsId = str(payload, "upsId");
                int slotIndex = payload.get("slotIndex") instanceof Number n ? n.intValue() : 0;
                String op = str(payload, "op");
                UpsUnit ups = state.upsUnits != null ? state.upsUnits.get(upsId) : null;
                if (ups == null) yield new ActionResult(false, "UPS no encontrado: " + upsId, action);
                if (ups.batteries == null || ups.batteries.isEmpty()) {
                    ups.batteries = new ArrayList<>();
                    ups.batteries.add(new UpsBatterySlot(0, "BAT-" + upsId + "-1", "CONNECTED", ups.batteryPct));
                    ups.batteries.add(new UpsBatterySlot(1, "BAT-" + upsId + "-2", "CONNECTED", ups.batteryPct));
                }
                if (slotIndex < 0 || slotIndex >= ups.batteries.size()) {
                    yield new ActionResult(false, "Bahía de batería inválida: " + slotIndex, action);
                }
                UpsBatterySlot bat = ups.batteries.get(slotIndex);
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);

                switch (op != null ? op.toUpperCase() : "") {
                    case "DISCONNECT" -> {
                        if (!"CONNECTED".equals(bat.status)) yield new ActionResult(false, "La batería no está conectada.", action);
                        bat.status = "DISCONNECTED";
                    }
                    case "CONNECT" -> {
                        if (!"DISCONNECTED".equals(bat.status)) yield new ActionResult(false, "No hay batería desconectada en esa bahía.", action);
                        bat.status = "CONNECTED";
                    }
                    case "REMOVE" -> {
                        if ("EMPTY".equals(bat.status)) yield new ActionResult(false, "La bahía ya está vacía.", action);
                        if (bat.serial != null && !bat.serial.isBlank()) {
                            if (!state.assetTraces.containsKey(bat.serial)) {
                                AssetTrace tr = new AssetTrace(bat.serial, "ups-battery", "Módulo Batería UPS Hot-Swap", "upsBattery", (int) Math.round(bat.health), "INIT");
                                tr.status = "EN_MANO";
                                state.assetTraces.put(bat.serial, tr);
                            }
                            if (inv.bagSerials == null) inv.bagSerials = new ArrayList<>();
                            if (!inv.bagSerials.contains(bat.serial)) {
                                inv.bagSerials.add(bat.serial);
                            }
                            storeInventoryEngine.recordAssetEvent(state, bat.serial, "REMOVED", playerName, ups.upsId, "Extraída de bahía " + (slotIndex + 1));
                        }
                        bat.status = "EMPTY";
                        bat.serial = null;
                        bat.health = 0.0;
                    }
                    case "INSERT" -> {
                        if (!"EMPTY".equals(bat.status)) yield new ActionResult(false, "La bahía ya tiene una batería.", action);
                        String bagBatSerial = null;
                        if (inv.bagSerials != null) {
                            for (String s : inv.bagSerials) {
                                AssetTrace tr = state.assetTraces.get(s);
                                if (tr != null && "ups-battery".equals(tr.sku)) {
                                    bagBatSerial = s;
                                    break;
                                }
                            }
                        }
                        if (bagBatSerial == null) {
                            yield new ActionResult(false, "No tienes módulos de batería UPS en tu mochila. Compra uno en la Tienda.", action);
                        }
                        inv.bagSerials.remove(bagBatSerial);
                        AssetTrace tr = state.assetTraces.get(bagBatSerial);
                        bat.serial = bagBatSerial;
                        bat.status = "DISCONNECTED";
                        bat.health = tr != null && tr.capacityValue > 0 ? tr.capacityValue : 100.0;
                        storeInventoryEngine.recordAssetEvent(state, bagBatSerial, "INSTALLED", playerName, ups.upsId, "Insertada en bahía " + (slotIndex + 1));
                    }
                    default -> {
                        yield new ActionResult(false, "Operación de batería desconocida: " + op, action);
                    }
                }

                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                yield new ActionResult(true, ups.upsId + " bahía " + (slotIndex + 1) + ": " + bat.status, action);
            }
            case "PDU_TOGGLE_POWER" -> {
                String pduId = str(payload, "pduId");
                PduUnit pdu = state.pduUnits != null ? state.pduUnits.get(pduId) : null;
                if (pdu == null) yield new ActionResult(false, "PDU no encontrada: " + pduId, action);
                pdu.powerOn = !pdu.powerOn;
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                yield new ActionResult(true, pdu.pduId + (pdu.powerOn ? " encendida." : " apagada."), action);
            }
            case "PDU_RESET_TRIP" -> {
                String pduId = str(payload, "pduId");
                PduUnit pdu = state.pduUnits != null ? state.pduUnits.get(pduId) : null;
                if (pdu == null) yield new ActionResult(false, "PDU no encontrada: " + pduId, action);
                pdu.tripped = false;
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                yield new ActionResult(true, pdu.pduId + ": breaker rearmado.", action);
            }
            case "PDU_SET_SOURCE" -> {
                String pduId = str(payload, "pduId");
                String sourceType = str(payload, "sourceType");
                String sourceRef = str(payload, "sourceRef");
                PduUnit pdu = state.pduUnits != null ? state.pduUnits.get(pduId) : null;
                if (pdu == null) yield new ActionResult(false, "PDU no encontrada: " + pduId, action);
                pdu.sourceType = (sourceType != null && !sourceType.isBlank()) ? sourceType.toUpperCase() : "NONE";
                pdu.sourceRef = sourceRef;
                // Sync UPS outlet link if connecting/disconnecting from a UPS
                if (state.upsUnits != null) {
                    for (UpsUnit u : state.upsUnits.values()) {
                        if (u.outlets != null) {
                            for (UpsOutlet o : u.outlets) {
                                if (pdu.pduId.equals(o.connectedDeviceId)) {
                                    o.connectedDeviceId = null;
                                }
                            }
                        }
                    }
                    if ("UPS".equals(pdu.sourceType) && sourceRef != null && sourceRef.contains(":")) {
                        String[] parts = sourceRef.split(":", 2);
                        UpsUnit targetUps = state.upsUnits.get(parts[0]);
                        if (targetUps != null) {
                            targetUps.connectOutlet(parts[1], pdu.pduId);
                        }
                    }
                }
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                yield new ActionResult(true, pdu.pduId + " fuente → " + pdu.sourceType, action);
            }
            case "PDU_CONNECT_OUTLET" -> {
                LinkResult res = PhysicalLinkService.connectPowerToPdu(
                        state, state.playerInventories.get(playerId),
                        str(payload, "pduId"), str(payload, "outletId"), str(payload, "deviceId"),
                        hardwareEngine, networkEngine, monitoringEngine);
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "PDU_DISCONNECT_OUTLET" -> {
                LinkResult res = PhysicalLinkService.disconnectPowerFromPdu(
                        state, state.playerInventories.get(playerId),
                        str(payload, "pduId"), str(payload, "outletId"),
                        hardwareEngine, networkEngine, monitoringEngine);
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "UNPLUG_DEVICE_POWER" -> {
                LinkResult res = PhysicalLinkService.unplugDevicePower(
                        state, state.playerInventories.get(playerId),
                        str(payload, "deviceId"),
                        hardwareEngine, networkEngine, monitoringEngine);
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "TOGGLE_SWITCH_PSU" -> {
                String deviceId = str(payload, "deviceId");
                int psuIndex = payload.get("psuIndex") instanceof Number n ? n.intValue() : 0;
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Equipo no encontrado: " + deviceId, action);
                if (psuIndex == 0) dev.psuAOn = !dev.psuAOn;
                else dev.psuBOn = !dev.psuBOn;
                dev.pduConnected = dev.psuAOn || dev.psuBOn;
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                yield new ActionResult(true, dev.deviceId + " PSU-" + (psuIndex == 0 ? "A" : "B") + " " + ((psuIndex == 0 ? dev.psuAOn : dev.psuBOn) ? "conectada" : "desconectada"), action);
            }
            case "INJECT_FAULT" -> {
                String faultType = str(payload, "faultType");
                yield injectFault(state, faultType);
            }
            default -> new ActionResult(false, "Acción desconocida: " + action, action);
        };
    }

    private ActionResult injectFault(WorldState state, String faultType) {
        if ("CUT_IDF_P1_UPLINK".equals(faultType)) {
            networkEngine.disconnectCable(state, "IDF-P1", "uplink");
            networkEngine.tick(state);
            monitoringEngine.tick(state);
            MonitoringEngine.appendEvent(state, "[tick=" + state.tickCount + "] Falla inyectada: uplink de IDF-P1 desconectado.");
            return new ActionResult(true, "Falla inyectada: uplink IDF-P1 desconectado.", "INJECT_FAULT");
        }
        if ("BLOCK_VENTAS_PORT_80".equals(faultType)) {
            DeviceState srv04 = state.devices.get("SRV-04");
            if (srv04 != null) {
                srv04.firewallRules.add(0, new FirewallRule("R-FAULT-" + state.tickCount, "DENY", "10.0.10.0/24", 80, "tcp"));
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, "[tick=" + state.tickCount + "] Falla inyectada: ufw bloquea puerto 80 para Ventas en SRV-04.");
                return new ActionResult(true, "Falla inyectada: ufw bloquea puerto 80 en SRV-04.", "INJECT_FAULT");
            }
        }
        if ("STOP_NGINX".equals(faultType)) {
            DeviceState srv04 = state.devices.get("SRV-04");
            if (srv04 != null && srv04.services.containsKey("nginx")) {
                srv04.services.get("nginx").active = false;
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, "[tick=" + state.tickCount + "] Falla inyectada: nginx detenido en SRV-04.");
                return new ActionResult(true, "Falla inyectada: nginx detenido en SRV-04.", "INJECT_FAULT");
            }
        }
        if ("KILL_DISK_SRV04".equals(faultType)) {
            DeviceState srv04 = state.devices.get("SRV-04");
            if (srv04 != null && srv04.components.containsKey("disk")) {
                srv04.components.get("disk").health = 0;
                srv04.bios.postStatus = "NO_DISK";
                srv04.bios.osRunning = false;
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, "[tick=" + state.tickCount + "] Falla inyectada: disco de SRV-04 muerto (health=0).");
                return new ActionResult(true, "Falla inyectada: disco de SRV-04 falló (NO_DISK).", "INJECT_FAULT");
            }
        }
        if ("KILL_CMOS_SRV04".equals(faultType)) {
            DeviceState srv04 = state.devices.get("SRV-04");
            if (srv04 != null && srv04.components.containsKey("cmosBattery")) {
                srv04.components.get("cmosBattery").health = 0;
                srv04.bios.cmosBatteryOk = false;
                srv04.bios.systemDate = "1998-01-01 00:00:00";
                srv04.bios.postStatus = "CMOS_ERROR";
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, "[tick=" + state.tickCount + "] Falla inyectada: batería CMOS agotada en SRV-04 (reloj 1998-01-01).");
                return new ActionResult(true, "Falla inyectada: CMOS agotada en SRV-04.", "INJECT_FAULT");
            }
        }
        if ("DEGRADE_FAN_SRV04".equals(faultType)) {
            DeviceState srv04 = state.devices.get("SRV-04");
            if (srv04 != null && srv04.components.containsKey("coolingFan")) {
                srv04.components.get("coolingFan").health = 0;
                hardwareEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, "[tick=" + state.tickCount + "] Falla inyectada: ventilador de SRV-04 detenido.");
                return new ActionResult(true, "Falla inyectada: ventilador de SRV-04 falló.", "INJECT_FAULT");
            }
        }
        if ("FILL_NAS_DISK".equals(faultType)) {
            DeviceState nas = state.devices.get("SRV-BACKUP");
            if (nas != null) {
                nas.diskUsedGb = nas.diskTotalGb;
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, "[tick=" + state.tickCount + "] Falla inyectada: disco del NAS SRV-BACKUP lleno (100%).");
                return new ActionResult(true, "Falla inyectada: NAS SRV-BACKUP al 100%.", "INJECT_FAULT");
            }
        }
        return new ActionResult(false, "Tipo de falla desconocido: " + faultType, "INJECT_FAULT");
    }

    private PlayerInventory getOrCreateInventory(WorldState state, String playerId, String playerName) {
        return state.playerInventories.computeIfAbsent(playerId, k -> {
            PlayerInventory inv = new PlayerInventory(playerId, playerName);
            String desktopUsb = "SN-USB-DESK-" + playerId;
            String serverUsb = "SN-USB-SRV-" + playerId;
            if (!state.assetTraces.containsKey(desktopUsb)) {
                AssetTrace t1 = new AssetTrace(desktopUsb, "usb-iso", "USB Vértice OS Desktop ISO", "usb", 1, "INIT");
                t1.status = "EN_MOCHILA";
                t1.currentLocation = "Mochila (" + playerName + ")";
                t1.history.add(new AssetEvent(state.tickCount, "INIT", playerName, "Mochila", "USB Desktop inicial"));
                state.assetTraces.put(desktopUsb, t1);
            }
            if (!state.assetTraces.containsKey(serverUsb)) {
                AssetTrace t2 = new AssetTrace(serverUsb, "usb-iso", "USB Vértice OS Server ISO", "usb", 1, "INIT");
                t2.status = "EN_MOCHILA";
                t2.currentLocation = "Mochila (" + playerName + ")";
                t2.history.add(new AssetEvent(state.tickCount, "INIT", playerName, "Mochila", "USB Server inicial"));
                state.assetTraces.put(serverUsb, t2);
            }
            inv.bagSerials.add(desktopUsb);
            inv.bagSerials.add(serverUsb);
            return inv;
        });
    }

    private String resolveRackFaceplateId(WorldState state, String requestedId, String floor) {
        if (requestedId != null && !requestedId.isBlank() && state.faceplates.containsKey(requestedId)) {
            return requestedId;
        }
        if (floor != null && !floor.isBlank()) {
            for (Faceplate f : state.faceplates.values()) {
                if ("rack".equals(f.role) && floor.equals(f.floor) && "INSTALLED".equals(f.status)) {
                    return f.faceplateId;
                }
            }
        }
        return "FP-RACK-01";
    }

    private String computeDeskPcId(String dept, int tx, int ty) {
        String code = switch (dept == null ? "" : dept.toUpperCase()) {
            case "VENTAS" -> "VEN";
            case "RH" -> "RH";
            case "CONTABILIDAD" -> "CON";
            case "TI", "IT" -> "IT";
            case "OPERACIONES" -> "OP";
            case "DIRECCIÓN", "DIRECCION" -> "DIR";
            default -> "PC";
        };
        int lx = tx >= 16 ? tx - 16 : tx;
        int colIdx = Math.max(0, (lx / 2) - 1);
        int[] rows = {10, 12, 14, 18, 20, 22};
        int rowIdx = 0;
        for (int i = 0; i < rows.length; i++) {
            if (rows[i] == ty) {
                rowIdx = i;
                break;
            }
        }
        int pos = colIdx * rows.length + rowIdx + 1;
        return String.format("PC-%s-%02d", code, pos);
    }

    private String str(Map<String, Object> payload, String key) {
        if (payload == null) return "";
        Object val = payload.get(key);
        return val != null ? val.toString() : "";
    }
}
