package com.vertice.sistemas.bridge;

import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.hardware.BiosBootEngine;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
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
                String providedSerial = str(payload, "serial");
                String serial = !providedSerial.isBlank() ? providedSerial : "SN-" + slot.toUpperCase() + "-" + state.tickCount;
                String model = payload.get("modelName") != null ? payload.get("modelName").toString() : "Repuesto Estándar";
                int cap = payload.get("capacityValue") instanceof Number n ? n.intValue() : 0;
                HardwareComponent oldComp = dev.components.get(slot);
                String oldSerial = oldComp != null ? oldComp.serial : null;
                String res = hardwareEngine.replaceComponent(dev, slot, serial, model, cap);
                if (!"OK".equals(res)) {
                    yield new ActionResult(false, res, action);
                }
                if (oldSerial != null && state.assetTraces.containsKey(oldSerial)) {
                    storeInventoryEngine.recordAssetEvent(state, oldSerial, "REMOVED", playerName, "Almacén B1", "Retirado de " + deviceId);
                }
                if (state.assetTraces.containsKey(serial)) {
                    storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", playerName, deviceId, "Instalado en ranura " + slot);
                }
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
                boolean ok = networkEngine.connectCable(state, devA, portA, devB, portB);
                if (!ok) {
                    yield new ActionResult(false, "No se pudo conectar " + devA + ":" + portA + " <-> " + devB + ":" + portB, action);
                }
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Cable conectado: %s:%s <-> %s:%s (%s).",
                        state.tickCount, devA, portA, devB, portB, playerName));
                yield new ActionResult(true, "Cable conectado correctamente.", action);
            }
            case "DISCONNECT_CABLE" -> {
                String devId = str(payload, "deviceId");
                String portId = str(payload, "portId");
                if (lockManager.isLockedByOther(devId, playerId)) {
                    yield new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
                }
                boolean ok = networkEngine.disconnectCable(state, devId, portId);
                if (!ok) {
                    yield new ActionResult(false, "No había cable conectado en " + devId + ":" + portId, action);
                }
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Cable desconectado en %s:%s (%s).",
                        state.tickCount, devId, portId, playerName));
                yield new ActionResult(true, "Cable desconectado.", action);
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
                    inv.accessories = new ArrayList<>(List.of("xray-glasses", "builder-kit", "electrician-kit", "cable-tester", "punch-tool"));
                }
                if (!inv.accessories.contains(accId) && !"casco-rayos-x".equals(accId) && !"xray-glasses".equals(accId) && !"builder-kit".equals(accId) && !"electrician-kit".equals(accId)) {
                    yield new ActionResult(false, "No tienes el accesorio '" + accId + "' en tu inventario.", action);
                }
                inv.equippedAccessory = accId;
                yield new ActionResult(true, "Accesorio equipado: " + accId, action);
            }
            case "UNMOUNT_DEVICE" -> {
                String deviceId = str(payload, "deviceId");
                if (lockManager.isLockedByOther(deviceId, playerId)) {
                    yield new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
                }
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (inv.handsDeviceId != null) {
                    yield new ActionResult(false, "Tus manos ya están ocupadas cargando " + inv.handsDeviceId + ".", action);
                }
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Dispositivo no encontrado.", action);
                if (!"INSTALLED".equals(dev.mountingState)) {
                    yield new ActionResult(false, deviceId + " no está montado en el rack.", action);
                }
                if (!hardwareEngine.canUnmountFromRack(dev)) {
                    yield new ActionResult(false, "No se puede desmontar " + deviceId + ": apágalo y desconecta PDU, VGA y todos los cables Ethernet.", action);
                }
                dev.mountingState = "IN_HANDS";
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
                inv.handsDeviceId = deviceId;
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s desmontado del Rack por %s.", state.tickCount, deviceId, playerName));
                yield new ActionResult(true, deviceId + " desmontado y cargado en manos.", action);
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
                state.workbench.partsTraySerials.remove(serial);
                dev.components.put(trace.slot, new HardwareComponent(trace.slot, serial, trace.name, 100, trace.capacityValue));
                if ("ram".equals(trace.slot)) {
                    dev.ramTotalMb = Math.max(dev.ramTotalMb, trace.capacityValue);
                } else if ("disk".equals(trace.slot)) {
                    dev.diskTotalGb = Math.max(dev.diskTotalGb, trace.capacityValue);
                } else if ("nic".equals(trace.slot)) {
                    dev.interfaces.putIfAbsent("eth0", new NetInterface("eth0",
                            String.format("02:00:00:99:00:%02x", state.devices.size()), null, null, null));
                }
                storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", playerName, targetDevId, "Instalado en mesa de ensamblaje");
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s (%s) instalado en %s por %s.",
                        state.tickCount, trace.name, serial, targetDevId, playerName));
                yield new ActionResult(true, trace.name + " instalado en " + targetDevId + ".", action);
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
                slot.status = "ON".equals(slot.status) ? "OFF" : "ON";
                hardwareEngine.updatePowerAndUps(state);
                networkEngine.tick(state);
                monitoringEngine.tick(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s (%s) cambiada a %s por %s.",
                        state.tickCount, box.label, slot.label, slot.status, playerName));
                yield new ActionResult(true, slot.label + " → " + slot.status, action);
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
