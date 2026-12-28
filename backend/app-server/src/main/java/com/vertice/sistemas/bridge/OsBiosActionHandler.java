package com.vertice.sistemas.bridge;

import com.vertice.sistemas.bridge.GameBridge.ActionResult;
import com.vertice.sistemas.core.DeviceLockManager;
import com.vertice.sistemas.engine.economy.ContainerRules;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.hardware.BiosBootEngine;
import com.vertice.sistemas.engine.hardware.CableInventoryHelper;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.hardware.PhysicalLinkService;
import com.vertice.sistemas.engine.hardware.PhysicalLinkService.LinkResult;
import com.vertice.sistemas.engine.network.BackupEngine;
import com.vertice.sistemas.engine.network.IpCidrUtils;
import com.vertice.sistemas.engine.network.L2L3Engine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.engine.network.SiemEngine;
import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Component
public class OsBiosActionHandler implements DomainActionHandler {

    private static final Set<String> ACTIONS = Set.of(
            "OS_LOGIN", "LOCK_DEVICE", "UNLOCK_DEVICE",
            "TOGGLE_POWER", "TOGGLE_PDU", "TOGGLE_PSU_SWITCH", "TOGGLE_VGA", "TOGGLE_MONITOR_AC",
            "PLUG_DESK_PERIPHERAL_USB", "UNPLUG_DESK_PERIPHERAL_USB",
            "REPLACE_COMPONENT", "SET_BOOT_ORDER", "INSERT_USB",
            "PLUG_USB_FROM_BAG", "UNPLUG_USB_TO_BAG", "SELECT_USB_BOOT",
            "SERVER_BAY_ACTION", "SET_AC_RECOVERY", "INSTALL_OS",
            "CONNECT_CABLE", "DISCONNECT_CABLE",
            "UNPLUG_PC_ETHERNET", "PLUG_PC_CABLE_FROM_BAG", "RETURN_PENDING_CABLE_TO_BAG", "TOGGLE_SFP_MODULE",
            "SET_SWITCHPORT_CONFIG", "CLEAR_MAC_TABLE", "CLEAR_ARP_TABLE",
            "RUN_BACKUP", "RESTORE_SNAPSHOT", "INJECT_FAULT"
    );

    private final NetworkEngine networkEngine;
    private final L2L3Engine l2l3Engine;
    private final MonitoringEngine monitoringEngine;
    private final HardwareEngine hardwareEngine;
    private final BiosBootEngine biosBootEngine;
    private final BackupEngine backupEngine;
    private final SiemEngine siemEngine;
    private final StoreInventoryEngine storeInventoryEngine;
    private final PhysicalLinkService physicalLinkService;

    public OsBiosActionHandler(NetworkEngine networkEngine,
                               L2L3Engine l2l3Engine,
                               MonitoringEngine monitoringEngine,
                               HardwareEngine hardwareEngine,
                               BiosBootEngine biosBootEngine,
                               BackupEngine backupEngine,
                               SiemEngine siemEngine,
                               StoreInventoryEngine storeInventoryEngine,
                               PhysicalLinkService physicalLinkService) {
        this.networkEngine = networkEngine;
        this.l2l3Engine = l2l3Engine;
        this.monitoringEngine = monitoringEngine;
        this.hardwareEngine = hardwareEngine;
        this.biosBootEngine = biosBootEngine;
        this.backupEngine = backupEngine;
        this.siemEngine = siemEngine;
        this.storeInventoryEngine = storeInventoryEngine;
        this.physicalLinkService = physicalLinkService;
    }

    @Override
    public Set<String> supportedActions() {
        return ACTIONS;
    }

    @Override
    public ActionResult handle(ActionContext ctx) {
        return switch (ctx.action()) {
            case "OS_LOGIN" -> handleOsLogin(ctx);
            case "LOCK_DEVICE" -> {
                String deviceId = ctx.str("deviceId");
                boolean acquired = ctx.lockManager().acquireLock(deviceId, ctx.playerId(), ctx.playerName(), ctx.state().tickCount);
                yield acquired
                        ? new ActionResult(true, "Candado adquirido en " + deviceId, ctx.action())
                        : new ActionResult(false, "El equipo " + deviceId + " está siendo operado por otro jugador.", ctx.action());
            }
            case "UNLOCK_DEVICE" -> {
                String deviceId = ctx.str("deviceId");
                ctx.lockManager().releaseLock(deviceId, ctx.playerId());
                yield new ActionResult(true, "Candado liberado en " + deviceId, ctx.action());
            }
            case "TOGGLE_POWER" -> handleTogglePower(ctx);
            case "TOGGLE_PDU" -> handleTogglePdu(ctx);
            case "TOGGLE_PSU_SWITCH" -> handleTogglePsuSwitch(ctx);
            case "TOGGLE_VGA" -> handleToggleVga(ctx);
            case "TOGGLE_MONITOR_AC" -> handleToggleMonitorAc(ctx);
            case "PLUG_DESK_PERIPHERAL_USB" -> handlePlugDeskPeripheralUsb(ctx);
            case "UNPLUG_DESK_PERIPHERAL_USB" -> handleUnplugDeskPeripheralUsb(ctx);
            case "REPLACE_COMPONENT" -> handleReplaceComponent(ctx);
            case "SET_BOOT_ORDER" -> handleSetBootOrder(ctx);
            case "INSERT_USB" -> handleInsertUsb(ctx);
            case "PLUG_USB_FROM_BAG" -> handlePlugUsbFromBag(ctx);
            case "UNPLUG_USB_TO_BAG" -> handleUnplugUsbToBag(ctx);
            case "SELECT_USB_BOOT" -> handleSelectUsbBoot(ctx);
            case "SERVER_BAY_ACTION" -> handleServerBayAction(ctx);
            case "SET_AC_RECOVERY" -> handleSetAcRecovery(ctx);
            case "INSTALL_OS" -> handleInstallOs(ctx);
            case "CONNECT_CABLE" -> handleConnectCable(ctx);
            case "DISCONNECT_CABLE" -> handleDisconnectCable(ctx);
            case "UNPLUG_PC_ETHERNET" -> handleUnplugPcEthernet(ctx);
            case "PLUG_PC_CABLE_FROM_BAG" -> handlePlugPcCableFromBag(ctx);
            case "RETURN_PENDING_CABLE_TO_BAG" -> handleReturnPendingCableToBag(ctx);
            case "TOGGLE_SFP_MODULE" -> handleToggleSfpModule(ctx);
            case "SET_SWITCHPORT_CONFIG" -> handleSetSwitchportConfig(ctx);
            case "CLEAR_MAC_TABLE" -> handleClearMacTable(ctx);
            case "CLEAR_ARP_TABLE" -> handleClearArpTable(ctx);
            case "RUN_BACKUP" -> handleRunBackup(ctx);
            case "RESTORE_SNAPSHOT" -> handleRestoreSnapshot(ctx);
            case "INJECT_FAULT" -> injectFault(ctx.state(), ctx.str("faultType"));
            default -> new ActionResult(false, "Acción de OS/BIOS desconocida: " + ctx.action(), ctx.action());
        };
    }

    private ActionResult handleOsLogin(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        String username = ctx.str("username");
        String password = ctx.str("password");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null || !dev.powered || !dev.bios.osRunning) {
            return new ActionResult(false, "El equipo no está encendido o sin SO.", action);
        }
        boolean valid = dev.users.stream().anyMatch(u ->
                u.username.equals(username) && u.passwordHash.equals("hash:" + password));
        if (!valid) {
            NetworkEngine.appendLog(dev, "auth.log",
                    String.format("[%s] Failed password for %s on console", dev.bios.systemDate, username));
            return new ActionResult(false, "Credenciales incorrectas.", action);
        }
        NetworkEngine.appendLog(dev, "auth.log",
                String.format("[%s] session opened for user %s", dev.bios.systemDate, username));
        return new ActionResult(true, "Sesión iniciada como " + username, action);
    }

    private ActionResult handleTogglePower(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);

        dev.hasPower = hardwareEngine.computeHasPower(state, dev);
        if (!dev.powered) {
            if (!dev.hasPower) {
                return new ActionResult(false, "Sin energía eléctrica en esta zona (" + deviceId + ").", action, "NO_POWER");
            }
            dev.powerSwitch = true;
            dev.powered = true;
            String post = biosBootEngine.runPostAndBoot(state, dev);
            hardwareEngine.updatePowerAndUps(state);
            networkEngine.tick(state);
            monitoringEngine.tick(state);
            MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s encendido (POST=%s) por %s.",
                    state.tickCount, deviceId, post, ctx.playerName()));
            return new ActionResult(true, deviceId + " encendido (POST: " + post + ").", action);
        }
        if (dev.bios.osRunning) {
            NetworkEngine.appendLog(dev, "syslog",
                    String.format("[%s] kernel: [WARN] unclean shutdown detected (power button pressed by %s)",
                            dev.bios.systemDate, ctx.playerName()));
        }
        dev.powerSwitch = false;
        dev.powered = false;
        dev.bios.osRunning = false;
        hardwareEngine.updatePowerAndUps(state);
        networkEngine.tick(state);
        monitoringEngine.tick(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s apagado por %s.",
                state.tickCount, deviceId, ctx.playerName()));
        return new ActionResult(true, deviceId + " apagado.", action);
    }

    private ActionResult handleTogglePdu(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        if (state.pduUnits != null && !state.pduUnits.isEmpty()) {
            if (dev.pduConnected) {
                if (dev.powered && dev.bios.osRunning) {
                    NetworkEngine.appendLog(dev, "syslog",
                            String.format("[%s] kernel: [WARN] unclean shutdown (PDU disconnected)", dev.bios.systemDate));
                }
                LinkResult res = physicalLinkService.unplugDevicePower(
                        state, state.playerInventories.get(ctx.playerId()),
                        deviceId);
                return new ActionResult(res.ok(), res.message(), action);
            }
            return new ActionResult(false, "Conecta el cable C13 desde la vista trasera del rack a una toma de PDU o UPS.", action);
        }
        dev.pduConnected = !dev.pduConnected;
        if (!dev.pduConnected && dev.powered && dev.bios.osRunning) {
            NetworkEngine.appendLog(dev, "syslog",
                    String.format("[%s] kernel: [WARN] unclean shutdown (PDU disconnected)", dev.bios.systemDate));
        }
        hardwareEngine.updatePowerAndUps(state);
        networkEngine.tick(state);
        monitoringEngine.tick(state);
        return new ActionResult(true, "PDU de " + deviceId + (dev.pduConnected ? " conectado." : " desconectado."), action);
    }

    private ActionResult handleTogglePsuSwitch(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        dev.psuSwitch = !dev.psuSwitch;
        if (!dev.psuSwitch && dev.powered && dev.bios.osRunning) {
            NetworkEngine.appendLog(dev, "syslog",
                    String.format("[%s] kernel: [WARN] unclean shutdown (PSU switch OFF)", dev.bios.systemDate));
        }
        hardwareEngine.updatePowerAndUps(state);
        networkEngine.tick(state);
        monitoringEngine.tick(state);
        return new ActionResult(true, "Interruptor PSU de " + deviceId + (dev.psuSwitch ? " encendido (I)." : " apagado (O)."), action);
    }

    private ActionResult handleToggleVga(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        if (!dev.vgaConnected && dev.rackId != null && !dev.rackId.isBlank()) {
            DeviceState occupiedBy = state.devices.values().stream()
                    .filter(other -> !other.deviceId.equals(dev.deviceId)
                            && dev.rackId.equals(other.rackId)
                            && other.vgaConnected)
                    .findFirst()
                    .orElse(null);
            if (occupiedBy != null) {
                return new ActionResult(
                        false,
                        "El monitor de " + dev.rackId + " ya está ocupado por " + occupiedBy.deviceId
                                + ". Desconecta su cable VGA primero.",
                        action);
            }
        }
        dev.vgaConnected = !dev.vgaConnected;
        return new ActionResult(true, "VGA/Consola física en " + deviceId + (dev.vgaConnected ? " conectada." : " desconectada."), action);
    }

    private ActionResult handleToggleMonitorAc(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deskId = ctx.str("deskId");
        WorkstationDesk desk = state.desks.get(deskId);
        if (desk == null) return new ActionResult(false, "Mesa no encontrada.", action);
        if (desk.deviceId != null && ctx.lockManager().isLockedByOther(desk.deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        if (!desk.hasMonitor) return new ActionResult(false, "Esta mesa no tiene monitor instalado.", action);
        desk.monitorAcConnected = !desk.monitorAcConnected;
        return new ActionResult(true, "Cable de corriente del monitor en " + deskId
                + (desk.monitorAcConnected ? " conectado." : " desconectado."), action);
    }

    private ActionResult handlePlugDeskPeripheralUsb(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deskId = ctx.str("deskId");
        String peripheral = ctx.str("peripheral");
        String usbPort = ctx.str("usbPort");
        if (!List.of("front1", "front2", "rear1", "rear2", "rear3", "rear4").contains(usbPort)) {
            return new ActionResult(false, "Puerto USB inválido: " + usbPort, action);
        }
        WorkstationDesk desk = state.desks.get(deskId);
        if (desk == null) return new ActionResult(false, "Mesa no encontrada.", action);
        if (!desk.hasPeripherals) return new ActionResult(false, "Esta mesa no tiene Teclado y Ratón montados.", action);
        if (desk.deviceId == null || !state.devices.containsKey(desk.deviceId)) {
            return new ActionResult(false, "No hay gabinete montado en la mesa.", action);
        }
        if (ctx.lockManager().isLockedByOther(desk.deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        DeviceState dev = state.devices.get(desk.deviceId);
        if (dev.bios.usbPorts == null) dev.bios.usbPorts = new LinkedHashMap<>();
        if (dev.bios.usbPorts.containsKey(usbPort)) {
            return new ActionResult(false, "El puerto " + usbPort + " ya está ocupado.", action);
        }
        boolean isKb = "keyboard".equals(peripheral);
        boolean isMs = "mouse".equals(peripheral);
        if (!isKb && !isMs) {
            return new ActionResult(false, "Periférico inválido: " + peripheral, action);
        }
        String oldPort = isKb ? desk.keyboardUsbPort : desk.mouseUsbPort;
        if (oldPort != null && !oldPort.isBlank()) {
            dev.bios.usbPorts.remove(oldPort);
        }
        String serial = (isKb ? "USB-KB-" : "USB-MS-") + dev.deviceId;
        String label = isKb ? "Teclado USB" : "Ratón USB";
        String iso = isKb ? "usb-keyboard" : "usb-mouse";
        dev.bios.usbPorts.put(usbPort, new UsbMount(serial, label, iso));
        if (isKb) desk.keyboardUsbPort = usbPort;
        else desk.mouseUsbPort = usbPort;
        return new ActionResult(true, label + " conectado en " + usbPort + ".", action);
    }

    private ActionResult handleUnplugDeskPeripheralUsb(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deskId = ctx.str("deskId");
        String peripheral = ctx.str("peripheral");
        WorkstationDesk desk = state.desks.get(deskId);
        if (desk == null) return new ActionResult(false, "Mesa no encontrada.", action);
        if (desk.deviceId != null && ctx.lockManager().isLockedByOther(desk.deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        boolean isKb = "keyboard".equals(peripheral);
        boolean isMs = "mouse".equals(peripheral);
        if (!isKb && !isMs) return new ActionResult(false, "Periférico inválido: " + peripheral, action);
        String port = isKb ? desk.keyboardUsbPort : desk.mouseUsbPort;
        if (desk.deviceId != null && state.devices.containsKey(desk.deviceId) && port != null) {
            DeviceState dev = state.devices.get(desk.deviceId);
            if (dev.bios.usbPorts != null) dev.bios.usbPorts.remove(port);
        }
        if (isKb) desk.keyboardUsbPort = null;
        else desk.mouseUsbPort = null;
        return new ActionResult(true, (isKb ? "Teclado" : "Ratón") + " desconectado del USB.", action);
    }

    private ActionResult handleReplaceComponent(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        String slot = ctx.str("slot");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        if (state.workbench == null || !deviceId.equals(state.workbench.assemblySlotDeviceId)) {
            return new ActionResult(false, "Debes desmontar y llevar " + deviceId + " a la Mesa de Ensamblaje (P2) para reemplazar componentes internos.", action);
        }
        String serial = ctx.str("serial");
        AssetTrace trace = serial.isBlank() ? null : state.assetTraces.get(serial);
        PlayerInventory inv = state.playerInventories.get(ctx.playerId());
        boolean inTray = !serial.isBlank() && state.workbench.partsTraySerials.contains(serial);
        boolean inBag = !serial.isBlank() && inv != null && inv.bagSerials != null && inv.bagSerials.contains(serial);
        if (trace == null || (!inTray && !inBag)) {
            return new ActionResult(false, "Necesitas un repuesto compatible en la bandeja de la mesa o en tu mochila.", action);
        }
        if (trace.slot != null && !trace.slot.equals(slot)) {
            return new ActionResult(false, "La pieza " + trace.name + " no corresponde a la ranura " + slot + ".", action);
        }
        HardwareComponent oldComp = dev.components.get(slot);
        String oldSerial = oldComp != null ? oldComp.serial : null;
        String res = hardwareEngine.replaceComponent(dev, slot, serial, trace.name, trace.capacityValue);
        if (!"OK".equals(res)) {
            return new ActionResult(false, res, action);
        }
        if (inTray) state.workbench.partsTraySerials.remove(serial);
        if (inBag) inv.bagSerials.remove(serial);
        if (oldSerial != null && state.assetTraces.containsKey(oldSerial)) {
            storeInventoryEngine.recordAssetEvent(state, oldSerial, "REMOVED", ctx.playerName(), "Almacén B1", "Retirado de " + deviceId);
        }
        storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", ctx.playerName(), deviceId, "Instalado en ranura " + slot);
        monitoringEngine.tick(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s: componente %s reemplazado (%s) por %s.",
                state.tickCount, deviceId, slot, serial, ctx.playerName()));
        return new ActionResult(true, "Componente " + slot + " reemplazado en " + deviceId + ".", action);
    }

    private ActionResult handleSetBootOrder(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        String firstBoot = ctx.str("firstBoot");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        if ("usb".equals(firstBoot)) {
            dev.bios.bootOrder = new ArrayList<>(List.of("usb", "disk", "pxe"));
        } else {
            dev.bios.bootOrder = new ArrayList<>(List.of("disk", "usb", "pxe"));
        }
        return new ActionResult(true, "Orden de arranque en " + deviceId + ": " + firstBoot + " primero.", action);
    }

    private ActionResult handleInsertUsb(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        String iso = ctx.str("iso");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        dev.bios.usbInserted = iso.isBlank() ? null : iso;
        return new ActionResult(true, iso.isBlank() ? "USB retirado de " + deviceId : "ISO " + iso + " insertada en " + deviceId, action);
    }

    private ActionResult handlePlugUsbFromBag(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        String serial = ctx.str("serial");
        String usbPort = ctx.str("usbPort");
        if (usbPort.isBlank()) usbPort = "front1";
        if (!List.of("front1", "front2", "rear1", "rear2", "rear3", "rear4").contains(usbPort)) {
            return new ActionResult(false, "Puerto USB inválido: " + usbPort, action);
        }
        String iso = ctx.str("iso");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        if (dev.bios.usbPorts == null) dev.bios.usbPorts = new LinkedHashMap<>();
        if (dev.bios.usbPorts.containsKey(usbPort)) {
            return new ActionResult(false, "El puerto " + usbPort + " ya tiene una USB conectada.", action);
        }
        PlayerInventory inv = ctx.inventory();
        if (!inv.bagSerials.contains(serial)) {
            return new ActionResult(false, "No tienes la memoria USB " + serial + " en tu mochila.", action);
        }
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace == null || !"usb".equals(trace.slot)) {
            return new ActionResult(false, "El artículo " + serial + " no es una memoria USB.", action);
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
        storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", ctx.playerName(), deviceId, "USB insertada en " + usbPort + " (" + iso + ")");
        return new ActionResult(true, mountName + " conectada en " + deviceId + " (" + usbPort + ").", action);
    }

    private ActionResult handleUnplugUsbToBag(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        String usbPort = ctx.str("usbPort");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        if (dev.bios.usbPorts == null) dev.bios.usbPorts = new LinkedHashMap<>();

        PlayerInventory inv = ctx.inventory();
        String targetPortKey = null;
        if (!usbPort.isBlank() && dev.bios.usbPorts.containsKey(usbPort)) {
            targetPortKey = usbPort;
        } else if (dev.bios.usbPort != null && dev.bios.usbPorts.containsKey(dev.bios.usbPort)) {
            targetPortKey = dev.bios.usbPort;
        } else if (!dev.bios.usbPorts.isEmpty()) {
            targetPortKey = dev.bios.usbPorts.keySet().iterator().next();
        }
        UsbMount candidate = targetPortKey != null ? dev.bios.usbPorts.get(targetPortKey) : null;
        if (candidate == null && dev.bios.usbInserted == null && dev.bios.usbSerial == null) {
            return new ActionResult(false, "No hay USB conectada en ese puerto.", action);
        }
        if (candidate != null && ("usb-keyboard".equals(candidate.iso) || "usb-mouse".equals(candidate.iso))) {
            dev.bios.usbPorts.remove(targetPortKey);
            for (WorkstationDesk dk : state.desks.values()) {
                if (deviceId.equals(dk.deviceId)) {
                    if ("usb-keyboard".equals(candidate.iso)) dk.keyboardUsbPort = null;
                    if ("usb-mouse".equals(candidate.iso)) dk.mouseUsbPort = null;
                }
            }
            return new ActionResult(true, candidate.name + " desconectado de " + deviceId + ".", action);
        }
        String prevSerial = candidate != null ? candidate.serial : dev.bios.usbSerial;
        if (prevSerial != null && !prevSerial.isBlank() && !inv.bagSerials.contains(prevSerial)) {
            String cap = ContainerRules.checkBagCapacity(state, inv, prevSerial);
            if (!"OK".equals(cap)) {
                return new ActionResult(false, cap, action);
            }
        }
        if (targetPortKey != null) {
            dev.bios.usbPorts.remove(targetPortKey);
        }
        if (prevSerial != null && !prevSerial.isBlank() && !inv.bagSerials.contains(prevSerial)) {
            inv.bagSerials.add(prevSerial);
            AssetTrace t = state.assetTraces.get(prevSerial);
            if (t != null) {
                t.status = "IN_BAG";
                t.currentLocation = "Mochila de " + ctx.playerName();
            }
            storeInventoryEngine.recordAssetEvent(state, prevSerial, "IN_BAG", ctx.playerName(), "Mochila de " + ctx.playerName(), "Retirada de " + deviceId);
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
        return new ActionResult(true, prevSerial != null ? "USB " + prevSerial + " retirada de " + deviceId + "." : "USB retirada de " + deviceId + ".", action);
    }

    private ActionResult handleSelectUsbBoot(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        String usbPort = ctx.str("usbPort");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        UsbMount mount = dev.bios.usbPorts != null ? dev.bios.usbPorts.get(usbPort) : null;
        if (mount == null) {
            return new ActionResult(false, "No hay USB conectada en " + usbPort + ".", action);
        }
        dev.bios.usbPort = usbPort;
        dev.bios.usbSerial = mount.serial;
        dev.bios.usbInserted = mount.iso;
        dev.bios.bootOrder = new ArrayList<>(List.of("usb", "disk", "pxe"));
        return new ActionResult(true, "Arranque desde " + mount.name + " (" + usbPort + ").", action);
    }

    private ActionResult handleServerBayAction(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String deviceId = ctx.str("deviceId");
        int bayIndex = ctx.payload().get("bayIndex") instanceof Number n ? n.intValue() : -1;
        String op = ctx.str("op");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Servidor no encontrado.", action);
        ScenarioFactory.ensureServerStorageBays(state, dev);
        if (dev.storageBays == null || bayIndex < 0 || bayIndex >= dev.storageBays.size()) {
            return new ActionResult(false, "Bahía de disco inválida.", action);
        }
        StorageBay bay = dev.storageBays.get(bayIndex);
        String bayLabel = String.format("Bahía %02d", bayIndex + 1);
        String riskWarn = dev.powered ? " ⚠ Alerta: servidor encendido (se recomienda apagar antes)." : "";
        PlayerInventory inv = state.playerInventories.get(ctx.playerId());

        return switch (op) {
            case "OPEN_LATCH" -> {
                if (!"LOCKED".equals(bay.latchState)) yield new ActionResult(false, bayLabel + " no está cerrada.", action);
                bay.latchState = "OPEN";
                yield new ActionResult(true, bayLabel + ": pestaña abierta." + riskWarn, action);
            }
            case "CLOSE_LATCH" -> {
                if (!"OPEN".equals(bay.latchState)) yield new ActionResult(false, "Mete la charola antes de cerrar la pestaña.", action);
                bay.latchState = "LOCKED";
                yield new ActionResult(true, bayLabel + ": pestaña cerrada y asegurada.", action);
            }
            case "PULL_TRAY" -> {
                if (!"OPEN".equals(bay.latchState)) yield new ActionResult(false, "Abre primero la pestaña de " + bayLabel + ".", action);
                bay.latchState = "PULLED";
                yield new ActionResult(true, bayLabel + ": charola afuera." + riskWarn, action);
            }
            case "PUSH_TRAY" -> {
                if (!"PULLED".equals(bay.latchState)) yield new ActionResult(false, bayLabel + ": la charola no está afuera.", action);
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
                if (!inv.bagSerials.contains(serial)) inv.bagSerials.add(serial);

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
                String diskSerial = ctx.str("diskSerial");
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
            default -> new ActionResult(false, "Operación de bahía desconocida: " + op, action);
        };
    }

    private ActionResult handleSetAcRecovery(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        String mode = ctx.str("mode");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        dev.bios.acPowerRecovery = mode;
        return new ActionResult(true, "AC Power Recovery en " + deviceId + ": " + mode, action);
    }

    private ActionResult handleInstallOs(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        String hostname = ctx.str("hostname");
        String username = ctx.str("username");
        String password = ctx.str("password");
        boolean isSudoer = ctx.payload().get("isSudoer") instanceof Boolean b ? b : true;
        String res = biosBootEngine.installOsFromUsb(state, dev, hostname, username, password, isSudoer);
        if (!"OK".equals(res)) {
            return new ActionResult(false, res, action);
        }
        monitoringEngine.tick(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s formateado e instalado (%s) por %s.",
                state.tickCount, deviceId, dev.osMode, ctx.playerName()));
        return new ActionResult(true, "SO instalado correctamente en " + deviceId + " (modo " + dev.osMode + ").", action);
    }

    private ActionResult handleConnectCable(ActionContext ctx) {
        String action = ctx.action();
        String devA = ctx.str("devA");
        String portA = ctx.str("portA");
        String devB = ctx.str("devB");
        String portB = ctx.str("portB");
        DeviceLockManager lockManager = ctx.lockManager();
        if (lockManager.isLockedByOther(devA, ctx.playerId()) || lockManager.isLockedByOther(devB, ctx.playerId())) {
            return new ActionResult(false, "Uno de los equipos está bloqueado por otro jugador.", action);
        }
        LinkResult res = physicalLinkService.connectDevicePorts(
                ctx.state(), ctx.state().playerInventories.get(ctx.playerId()), devA, portA, devB, portB,
                ctx.playerName());
        return new ActionResult(res.ok(), res.message(), action);
    }

    private ActionResult handleDisconnectCable(ActionContext ctx) {
        String action = ctx.action();
        String devId = ctx.str("deviceId");
        String portId = ctx.str("portId");
        if (ctx.lockManager().isLockedByOther(devId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        LinkResult res = physicalLinkService.disconnectDevicePort(
                ctx.state(), ctx.state().playerInventories.get(ctx.playerId()), devId, portId,
                ctx.playerName());
        return new ActionResult(res.ok(), res.message(), action);
    }

    private ActionResult handleUnplugPcEthernet(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String deviceId = ctx.str("deviceId");
        String portId = ctx.str("portId");
        if (portId.isBlank()) portId = "eth0";
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null || !dev.interfaces.containsKey(portId)) {
            return new ActionResult(false, "Dispositivo o interfaz no encontrada.", action);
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
            return new ActionResult(true, deviceId + " aislado de la red. Cable en mano desde " + linkedFp.label + ":" + linkedPort.portId + ".", action);
        }
        if (iface.cableAttached) {
            iface.cableAttached = false;
            iface.linkUp = false;
            PlayerInventory inv = ctx.inventory();
            CableInventoryHelper.refund(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, playerName);
            networkEngine.tick(state);
            monitoringEngine.tick(state);
            MonitoringEngine.appendEvent(state, String.format("[tick=%d] Cable retirado de %s:%s y guardado en mochila (%s).",
                    state.tickCount, deviceId, portId, playerName));
            return new ActionResult(true, "Cable desconectado de " + deviceId + ":" + portId + " y guardado en mochila.", action);
        }
        return new ActionResult(false, "No había cable conectado en " + deviceId + ":" + portId + ".", action);
    }

    private ActionResult handlePlugPcCableFromBag(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        String portId = ctx.str("portId");
        if (portId.isBlank()) portId = "eth0";
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null || !dev.interfaces.containsKey(portId)) {
            return new ActionResult(false, "Dispositivo o interfaz no encontrada.", action);
        }
        NetInterface iface = dev.interfaces.get(portId);
        boolean alreadyLinked = state.faceplates.values().stream()
                .filter(f -> "department".equals(f.role))
                .flatMap(f -> f.ports.values().stream())
                .anyMatch(pt -> deviceId.equals(pt.deviceId));
        if (alreadyLinked || iface.cableAttached) {
            return new ActionResult(false, deviceId + ":" + portId + " ya tiene un cable conectado.", action);
        }
        PlayerInventory inv = ctx.inventory();
        if (!CableInventoryHelper.consume(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, ctx.playerName(), deviceId + ":" + portId)) {
            return new ActionResult(false, CableInventoryHelper.missingMessage(CableInventoryHelper.CableKind.COPPER_RJ45), action);
        }
        iface.cableAttached = true;
        return new ActionResult(true, "Cable conectado a " + deviceId + ":" + portId + ". Conecta el otro extremo al Faceplate.", action);
    }

    private ActionResult handleReturnPendingCableToBag(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String faceplateId = ctx.str("faceplateId");
        String portId = ctx.str("portId");
        String deviceId = ctx.str("deviceId");
        PlayerInventory inv = ctx.inventory();
        boolean returned = false;
        if (!faceplateId.isBlank() && !portId.isBlank()) {
            Faceplate fp = state.faceplates.get(faceplateId);
            FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
            if (fpPort != null && fpPort.deviceId == null && fpPort.cableAttached) {
                fpPort.cableAttached = false;
                CableInventoryHelper.refund(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, ctx.playerName());
                returned = true;
            }
        } else if (!deviceId.isBlank()) {
            DeviceState dev = state.devices.get(deviceId);
            NetInterface iface = dev != null ? dev.interfaces.get("eth0") : null;
            if (iface != null && iface.cableAttached) {
                iface.cableAttached = false;
                CableInventoryHelper.refund(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, ctx.playerName());
                returned = true;
            }
        }
        return new ActionResult(returned, returned ? "Cable guardado en tu mochila." : "Sin cambios.", action);
    }

    private ActionResult handleToggleSfpModule(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        String portId = ctx.str("portId");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) {
            return new ActionResult(false, "Puerto SFP+ no válido: " + deviceId + ":" + portId, action);
        }
        if ("passive".equals(dev.osMode) || "patch_panel".equals(dev.type) || "odf".equals(dev.type)) {
            return new ActionResult(false, "Los dispositivos pasivos no llevan módulos SFP+.", action);
        }
        NetInterface iface = dev.interfaces.get(portId);
        if (iface == null || !"FIBER_LC".equals(iface.media)) {
            return new ActionResult(false, "Puerto SFP+ no válido: " + deviceId + ":" + portId, action);
        }
        PlayerInventory inv = state.playerInventories.computeIfAbsent(
                ctx.playerId(), k -> new PlayerInventory(ctx.playerId(), ctx.playerName()));
        if (iface.hasSfpModule) {
            iface.hasSfpModule = false;
            String serial = StoreInventoryEngine.nextUniqueSerial(state, "SN-SFP-");
            AssetTrace trace = new AssetTrace(serial, "sfp-10g", "Transceptor Óptico SFP+ 10G", "sfpModule", 10, "RECOVERED");
            trace.status = "EN_MOCHILA";
            trace.currentLocation = "Mochila de " + ctx.playerName();
            trace.history.add(new AssetEvent(state.tickCount, "REMOVED_SFP", ctx.playerName(), deviceId + ":" + portId, "Retirado del puerto"));
            state.assetTraces.put(serial, trace);
            if ("OK".equals(ContainerRules.checkBagCapacity(state, inv, serial))) {
                inv.bagSerials.add(serial);
            } else if (inv.handsDeviceId == null) {
                trace.status = "EN_MANO";
                inv.handsDeviceId = serial;
            }
        } else {
            String foundSerial = findSfpInInventory(state, inv);
            if (foundSerial == null) {
                return new ActionResult(false, "Necesitas un Transceptor Óptico SFP+ 10G en tu mochila (cómpralo en la Tienda).", action);
            }
            if (!inv.bagSerials.remove(foundSerial) && foundSerial.equals(inv.handsDeviceId)) {
                inv.handsDeviceId = null;
            }
            storeInventoryEngine.recordAssetEvent(state, foundSerial, "INSTALLED_SFP", ctx.playerName(), deviceId + ":" + portId, "Instalado en puerto SFP+");
            iface.hasSfpModule = true;
        }
        state.l1Dirty = true;
        networkEngine.recomputeL1Links(state);
        monitoringEngine.tick(state);
        return new ActionResult(true, "Módulo SFP+ en " + deviceId + ":" + portId + (iface.hasSfpModule ? " instalado." : " retirado."), action);
    }

    private static String findSfpInInventory(WorldState state, PlayerInventory inv) {
        if (inv == null) return null;
        if (inv.handsDeviceId != null) {
            AssetTrace t = state.assetTraces.get(inv.handsDeviceId);
            if (t != null && ("sfp-10g".equals(t.sku) || "sfpModule".equals(t.slot))) return inv.handsDeviceId;
        }
        for (String serial : inv.bagSerials) {
            AssetTrace t = state.assetTraces.get(serial);
            if (t != null && ("sfp-10g".equals(t.sku) || "sfpModule".equals(t.slot))) return serial;
        }
        return null;
    }

    private String deriveDepartmentCidr(WorldState state, String department, String fallbackCidr) {
        if (state == null || state.devices == null) return fallbackCidr;
        for (DeviceState dev : state.devices.values()) {
            if (!department.equalsIgnoreCase(dev.department) || dev.interfaces == null) continue;
            for (NetInterface ni : dev.interfaces.values()) {
                if (ni.ip != null && IpCidrUtils.isValidIpv4(ni.ip)) {
                    String mask = IpCidrUtils.isValidIpv4(ni.subnetMask) ? ni.subnetMask : "255.255.255.0";
                    return IpCidrUtils.networkAddress(ni.ip, mask) + "/" + IpCidrUtils.maskToCidr(mask);
                }
            }
        }
        return fallbackCidr;
    }

    private ActionResult handleSetSwitchportConfig(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        String portId = ctx.str("portId");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null || !"switch".equalsIgnoreCase(dev.type)) {
            return new ActionResult(false, "Switch no encontrado: " + deviceId, action);
        }
        NetInterface iface = dev.interfaces.get(portId);
        if (iface == null) {
            return new ActionResult(false, "Puerto no encontrado: " + deviceId + ":" + portId, action);
        }
        String mode = ctx.str("switchportMode").toUpperCase();
        if (!"ACCESS".equals(mode) && !"TRUNK".equals(mode)) {
            mode = "ACCESS";
        }
        int accessVlan = ctx.payload().get("accessVlan") instanceof Number n ? n.intValue() : iface.accessVlan;
        if (accessVlan < 1 || accessVlan > 4094) {
            return new ActionResult(false, "VLAN inválida (debe ser 1..4094).", action);
        }
        String allowedVlans = ctx.str("allowedVlans");
        iface.switchportMode = mode;
        iface.accessVlan = accessVlan;
        if (!allowedVlans.isBlank()) {
            iface.allowedVlans = allowedVlans;
        }
        l2l3Engine.recomputeStp(state);
        monitoringEngine.tick(state);
        return new ActionResult(true, String.format("Puerto %s:%s actualizado (%s, VLAN %d, allowed=%s).",
                deviceId, portId, iface.switchportMode, iface.accessVlan, iface.allowedVlans), action);
    }

    private ActionResult handleClearMacTable(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null || !"switch".equalsIgnoreCase(dev.type)) {
            return new ActionResult(false, "Switch no encontrado: " + deviceId, action);
        }
        if (dev.macTable != null) {
            dev.macTable.clear();
        }
        return new ActionResult(true, "Tabla MAC de " + deviceId + " limpiada.", action);
    }

    private ActionResult handleClearArpTable(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) {
            return new ActionResult(false, "Dispositivo no encontrado: " + deviceId, action);
        }
        if (dev.arpTable != null) {
            dev.arpTable.clear();
        }
        return new ActionResult(true, "Tabla ARP de " + deviceId + " limpiada.", action);
    }

    private ActionResult handleRunBackup(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String jobId = ctx.str("jobId");
        String res = backupEngine.runBackupJob(state, jobId);
        siemEngine.tick(state);
        monitoringEngine.tick(state);
        if (!"OK".equals(res)) {
            return new ActionResult(false, res, action);
        }
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Respaldo %s ejecutado por %s.", state.tickCount, jobId, ctx.playerName()));
        return new ActionResult(true, "Respaldo " + jobId + " completado en SRV-BACKUP.", action);
    }

    private ActionResult handleRestoreSnapshot(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String snapshotId = ctx.str("snapshotId");
        String res = backupEngine.restoreSnapshot(state, snapshotId);
        siemEngine.tick(state);
        monitoringEngine.tick(state);
        if (!"OK".equals(res)) {
            return new ActionResult(false, res, action);
        }
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Snapshot %s restaurado por %s.", state.tickCount, snapshotId, ctx.playerName()));
        return new ActionResult(true, "Snapshot " + snapshotId + " restaurado.", action);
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
                String ventasCidr = deriveDepartmentCidr(state, "Ventas", "10.0.10.0/24");
                srv04.firewallRules.add(0, new FirewallRule("R-FAULT-" + state.tickCount, "DENY", ventasCidr, 80, "tcp"));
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
}
