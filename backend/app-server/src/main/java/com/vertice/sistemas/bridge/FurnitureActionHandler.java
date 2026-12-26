package com.vertice.sistemas.bridge;

import com.vertice.sistemas.bridge.GameBridge.ActionResult;
import com.vertice.sistemas.engine.economy.ContainerRules;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

@Component
public class FurnitureActionHandler implements DomainActionHandler {

    private static final Set<String> ACTIONS = Set.of(
            "REMOVE_WORKBENCH", "REMOVE_DESK",
            "CREATE_RACK", "REMOVE_RACK",
            "REMOVE_SHELF", "CREATE_SHELF",
            "CREATE_WORKBENCH", "CREATE_DESK",
            "PLACE_PC_ON_DESK", "PLACE_MONITOR_ON_DESK", "PLACE_PERIPHERALS_ON_DESK",
            "CREATE_WORKSTATION", "UNMOUNT_DEVICE", "UNMOUNT_DESK_EXTRAS", "MOUNT_DEVICE"
    );

    private final HardwareEngine hardwareEngine;
    private final NetworkEngine networkEngine;
    private final MonitoringEngine monitoringEngine;
    private final StoreInventoryEngine storeInventoryEngine;

    public FurnitureActionHandler(HardwareEngine hardwareEngine,
                                  NetworkEngine networkEngine,
                                  MonitoringEngine monitoringEngine,
                                  StoreInventoryEngine storeInventoryEngine) {
        this.hardwareEngine = hardwareEngine;
        this.networkEngine = networkEngine;
        this.monitoringEngine = monitoringEngine;
        this.storeInventoryEngine = storeInventoryEngine;
    }

    @Override
    public Set<String> supportedActions() {
        return ACTIONS;
    }

    @Override
    public ActionResult handle(ActionContext ctx) {
        return switch (ctx.action()) {
            case "REMOVE_WORKBENCH" -> handleRemoveWorkbench(ctx);
            case "REMOVE_DESK" -> handleRemoveDesk(ctx);
            case "CREATE_RACK" -> handleCreateRack(ctx);
            case "REMOVE_RACK" -> handleRemoveRack(ctx);
            case "REMOVE_SHELF" -> handleRemoveShelf(ctx);
            case "CREATE_SHELF" -> handleCreateShelf(ctx);
            case "CREATE_WORKBENCH" -> handleCreateWorkbench(ctx);
            case "CREATE_DESK" -> handleCreateDesk(ctx);
            case "PLACE_PC_ON_DESK" -> handlePlacePcOnDesk(ctx);
            case "PLACE_MONITOR_ON_DESK" -> handlePlaceMonitorOnDesk(ctx);
            case "PLACE_PERIPHERALS_ON_DESK" -> handlePlacePeripheralsOnDesk(ctx);
            case "CREATE_WORKSTATION" -> handleCreateWorkstation(ctx);
            case "UNMOUNT_DEVICE" -> handleUnmountDevice(ctx);
            case "UNMOUNT_DESK_EXTRAS" -> handleUnmountDeskExtras(ctx);
            case "MOUNT_DEVICE" -> handleMountDevice(ctx);
            default -> new ActionResult(false, "Acción de mobiliario desconocida: " + ctx.action(), ctx.action());
        };
    }

    private ActionResult handleRemoveWorkbench(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String benchId = ctx.str("benchId");
        WorkbenchSlot bench = state.workbenches.get(benchId);
        if (bench == null) return new ActionResult(false, "Mesa de ensamblaje no encontrada.", action);
        if (state.workbench.assemblySlotDeviceId != null && state.workbenches.size() <= 1) {
            return new ActionResult(false, "Retira primero el equipo de la mesa antes de desmontarla.", action);
        }
        state.workbenches.remove(benchId);
        PlayerInventory inv = ctx.inventory();
        String serial = StoreInventoryEngine.nextUniqueSerial(state, "SN-FURN-WB-");
        AssetTrace t = new AssetTrace(serial, "workbench-table", "Mesa de Ensamblaje (Taller)", "furniture_workbench", 1, "UNMOUNT");
        String placed = ctx.placeUnmountedFurniture(inv, ctx.str("cartId"), t);
        if (placed == null) {
            state.workbenches.put(benchId, bench);
            return new ActionResult(false, "Manos ocupadas y sin Diablito accesible/espacio para desmontar " + benchId + ".", action);
        }
        return new ActionResult(true, "Mesa de Ensamblaje " + benchId + " desmontada a " + placed + ".", action);
    }

    private ActionResult handleRemoveDesk(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deskId = ctx.str("deskId");
        WorkstationDesk dk = state.desks.get(deskId);
        if (dk == null) return new ActionResult(false, "Mesa no encontrada: " + deskId, action);
        if (dk.deviceId != null || dk.hasMonitor || dk.hasPeripherals) {
            return new ActionResult(false, "La mesa " + deskId + " debe estar completamente vacía para desmontarla.", action);
        }
        state.desks.remove(deskId);
        PlayerInventory inv = ctx.inventory();
        String serial = StoreInventoryEngine.nextUniqueSerial(state, "SN-FURN-DESK-");
        AssetTrace t = new AssetTrace(serial, "desk-workstation", "Mesa Estación de Trabajo", "furniture_desk", 1, "UNMOUNT");
        String placed = ctx.placeUnmountedFurniture(inv, ctx.str("cartId"), t);
        if (placed == null) {
            state.desks.put(deskId, dk);
            return new ActionResult(false, "Manos ocupadas y sin Diablito accesible/espacio para desmontar " + deskId + ".", action);
        }
        return new ActionResult(true, "Mesa " + deskId + " desmontada a " + placed + ".", action);
    }

    private ActionResult handleCreateRack(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String floor = ctx.str("floor");
        int units = ctx.payload().get("units") instanceof Number n ? n.intValue() : 12;
        if (floor.isBlank()) floor = "P1";
        int rNum = state.racks.size() + 1;
        String rackId = String.format("RACK-%s-%02d", floor, rNum);
        while (state.racks.containsKey(rackId)) {
            rNum++;
            rackId = String.format("RACK-%s-%02d", floor, rNum);
        }
        PlayerInventory inv = ctx.inventory();
        String consumed = ctx.bridge().consumeFurnitureFromHands(state, inv, ctx.playerName(), "furniture_rack", rackId);
        if (consumed == null) {
            return new ActionResult(false, "Necesitas cargar un Rack Metálico en tus Manos para construirlo.", action);
        }
        RackModel rack = new RackModel(rackId, "Rack " + units + "U (" + floor + ")", floor, units);
        state.racks.put(rackId, rack);
        return new ActionResult(true, "Rack vacío " + rackId + " montado en " + floor + ".", action);
    }

    private ActionResult handleRemoveRack(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String rackId = ctx.str("rackId");
        RackModel rack = state.racks.get(rackId);
        if (rack == null) return new ActionResult(false, "Rack no encontrado: " + rackId, action);
        boolean hasDevices = rack.slots.stream().anyMatch(s -> s.deviceId != null && !s.deviceId.isBlank());
        if (hasDevices) {
            return new ActionResult(false, "El rack " + rackId + " debe estar completamente vacío para desmontarlo.", action);
        }
        state.racks.remove(rackId);
        PlayerInventory inv = ctx.inventory();
        String serial = StoreInventoryEngine.nextUniqueSerial(state, "SN-FURN-RACK-");
        AssetTrace t = new AssetTrace(serial, "rack-12u", "Rack Metálico " + rack.totalUnits + "U", "furniture_rack", rack.totalUnits, "UNMOUNT");
        String placed = ctx.placeUnmountedFurniture(inv, ctx.str("cartId"), t);
        if (placed == null) {
            state.racks.put(rackId, rack);
            return new ActionResult(false, "Manos ocupadas y sin Diablito accesible/espacio para desmontar " + rackId + ".", action);
        }
        return new ActionResult(true, "Rack " + rackId + " desmontado a " + placed + ".", action);
    }

    private ActionResult handleRemoveShelf(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String shelfCode = ctx.str("shelfCode");
        if (!StoreInventoryEngine.isValidShelfCode(shelfCode)) {
            return new ActionResult(false, "Gabeta inválida o inexistente: " + shelfCode, action);
        }
        boolean hasBoxes = state.assetTraces.values().stream()
                .anyMatch(a -> "EN_ALMACEN".equals(a.status) && shelfCode.equals(a.shelfCode));
        if (hasBoxes) {
            return new ActionResult(false, "La gabeta " + shelfCode + " debe estar vacía para desmontarla.", action);
        }
        PlayerInventory inv = ctx.inventory();
        String serial = StoreInventoryEngine.nextUniqueSerial(state, "SN-FURN-SHELF-");
        AssetTrace t = new AssetTrace(serial, "shelf-gabeta", "Gabeta / Repisa Metálica", "furniture_shelf", 12, "UNMOUNT");
        String placed = ctx.placeUnmountedFurniture(inv, ctx.str("cartId"), t);
        if (placed == null) {
            return new ActionResult(false, "Manos ocupadas y sin Diablito accesible/espacio para desmontar " + shelfCode + ".", action);
        }
        return new ActionResult(true, "Gabeta " + shelfCode + " desmontada a " + placed + ".", action);
    }

    private ActionResult handleCreateShelf(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String shelfCode = ctx.str("shelfCode");
        if (!StoreInventoryEngine.isValidShelfCode(shelfCode)) {
            return new ActionResult(false, "Gabeta inválida: " + shelfCode, action);
        }
        PlayerInventory inv = ctx.inventory();
        String consumed = ctx.bridge().consumeFurnitureFromHands(state, inv, ctx.playerName(), "furniture_shelf", "Almacén B1 · " + shelfCode);
        if (consumed == null) {
            return new ActionResult(false, "Necesitas cargar una Gabeta / Repisa Metálica en tus Manos.", action);
        }
        return new ActionResult(true, "Gabeta " + shelfCode + " armada en Almacén B1.", action);
    }

    private ActionResult handleCreateWorkbench(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        int tx = ctx.payload().get("tx") instanceof Number n ? n.intValue() : -1;
        int ty = ctx.payload().get("ty") instanceof Number n ? n.intValue() : -1;
        String wh = ctx.str("warehouse");
        if (wh.isBlank()) wh = tx < 19 ? "A1" : "A2";
        if (tx < 1 || ty < 1) {
            return new ActionResult(false, "Coordenadas de taller inválidas.", action);
        }
        boolean occupied = state.workbenches.values().stream()
                .anyMatch(b -> "B1".equals(b.floor) && b.tx == tx && b.ty == ty);
        if (occupied) {
            return new ActionResult(false, "Ya existe una Mesa de Ensamblaje en ese slot.", action);
        }
        int bNum = state.workbenches.size() + 1;
        String benchId = String.format("BENCH-%s-%02d", wh, bNum);
        while (state.workbenches.containsKey(benchId)) {
            bNum++;
            benchId = String.format("BENCH-%s-%02d", wh, bNum);
        }
        PlayerInventory inv = ctx.inventory();
        String consumed = ctx.bridge().consumeFurnitureFromHands(state, inv, ctx.playerName(), "furniture_workbench", benchId);
        if (consumed == null) {
            return new ActionResult(false, "Necesitas cargar una Mesa de Ensamblaje en tus Manos para construirla.", action);
        }
        state.workbenches.put(benchId, new WorkbenchSlot(benchId, "B1", wh, tx, ty));
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s instaló Mesa de Ensamblaje %s en Almacén %s (%d,%d).",
                state.tickCount, ctx.playerName(), benchId, wh, tx, ty));
        return new ActionResult(true, "Mesa de Ensamblaje " + benchId + " instalada en (" + tx + "," + ty + ").", action);
    }

    private ActionResult handleCreateDesk(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        int tx = ctx.payload().get("tx") instanceof Number n ? n.intValue() : -1;
        int ty = ctx.payload().get("ty") instanceof Number n ? n.intValue() : -1;
        String rawDept = ctx.str("department");
        final String dept = rawDept.isBlank() ? (tx >= 16 ? "TI" : "Ventas") : rawDept;
        String rawFloor = ctx.str("floor");
        final String floor = rawFloor.isBlank() ? ("TI".equals(dept) ? "P2" : "P1") : rawFloor;
        if (tx < 1 || ty < 1) {
            return new ActionResult(false, "Coordenadas de loseta inválidas.", action);
        }
        boolean occupiedPc = state.devices.values().stream()
                .anyMatch(d -> "pc".equals(d.type) && floor.equals(d.floor) && d.tx == tx && d.ty == ty);
        boolean occupiedDesk = state.desks.values().stream()
                .anyMatch(d -> floor.equals(d.floor) && d.tx == tx && d.ty == ty);
        if (occupiedPc || occupiedDesk) {
            return new ActionResult(false, "Esa loseta ya tiene una estación o mesa.", action);
        }
        String deskId = String.format("MESA-%s-%d-%d", floor, tx, ty);
        PlayerInventory inv = ctx.inventory();
        String consumed = ctx.bridge().consumeFurnitureFromHands(state, inv, ctx.playerName(), "furniture_desk", deskId);
        if (consumed == null) {
            return new ActionResult(false, "Necesitas cargar una Mesa Estación de Trabajo en tus Manos para construirla.", action);
        }
        state.desks.put(deskId, new WorkstationDesk(deskId, floor, dept, tx, ty, null));
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Mesa %s construida en %s (%s) por %s.",
                state.tickCount, deskId, dept, floor, ctx.playerName()));
        return new ActionResult(true, "Mesa construida en " + dept + ". Trae una PC armada para instalarla aquí.", action);
    }

    private ActionResult handlePlacePcOnDesk(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deskId = ctx.str("deskId");
        WorkstationDesk desk = state.desks.get(deskId);
        if (desk == null) return new ActionResult(false, "Mesa no encontrada.", action);
        if (desk.deviceId != null) return new ActionResult(false, "Esta mesa ya tiene una PC instalada.", action);
        PlayerInventory inv = ctx.inventory();
        if (inv.handsDeviceId == null) {
            return new ActionResult(false, "Tus manos están vacías. Trae una PC armada desde el taller/almacén.", action);
        }
        DeviceState dev = state.devices.get(inv.handsDeviceId);
        if (dev == null || !"pc".equals(dev.type)) {
            return new ActionResult(false, "Solo puedes colocar una PC de escritorio en esta mesa.", action);
        }
        if (!dev.components.containsKey("motherboard")
                || !dev.components.containsKey("cpu")
                || !dev.components.containsKey("psu")) {
            return new ActionResult(false, "Ensambla al menos Placa Base, CPU y Fuente PSU antes de instalar " + dev.deviceId + " en la mesa.", action);
        }
        String oldId = dev.deviceId;
        String newId = ctx.bridge().computeDeskPcId(desk.department, desk.tx, desk.ty);
        if (oldId.startsWith("PC-CUSTOM-") && !state.devices.containsKey(newId)) {
            state.devices.remove(oldId);
            dev.deviceId = newId;
            dev.name = newId + " (" + desk.department + ")";
            dev.hostname = newId.toLowerCase();
            dev.vfsFiles.put("/etc/hostname", dev.hostname);
            state.devices.put(newId, dev);
            for (HardwareComponent comp : dev.components.values()) {
                if (comp != null && comp.serial != null && state.assetTraces.containsKey(comp.serial)) {
                    state.assetTraces.get(comp.serial).currentLocation = newId;
                }
            }
        }
        dev.floor = desk.floor;
        dev.department = desk.department;
        dev.tx = desk.tx;
        dev.ty = desk.ty;
        dev.mountingState = "INSTALLED";
        dev.vgaConnected = desk.hasMonitor;
        desk.deviceId = dev.deviceId;
        inv.handsDeviceId = null;
        hardwareEngine.updatePowerAndUps(state);
        networkEngine.tick(state);
        monitoringEngine.tick(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s montada en %s por %s.",
                state.tickCount, dev.deviceId, deskId, ctx.playerName()));
        return new ActionResult(true, dev.deviceId + " instalada en la mesa.", action);
    }

    private ActionResult handlePlaceMonitorOnDesk(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deskId = ctx.str("deskId");
        WorkstationDesk desk = state.desks.get(deskId);
        if (desk == null) return new ActionResult(false, "Mesa no encontrada.", action);
        if (desk.hasMonitor) return new ActionResult(false, "Esta mesa ya tiene un monitor.", action);
        PlayerInventory inv = ctx.inventory();
        String carry = inv.handsDeviceId;
        AssetTrace trace = carry != null ? state.assetTraces.get(carry) : null;
        if (trace == null || !"monitor".equals(trace.slot)) {
            return new ActionResult(false, "Necesitas cargar un Monitor en tus Manos.", action);
        }
        desk.hasMonitor = true;
        desk.monitorSerial = carry;
        inv.handsDeviceId = null;
        storeInventoryEngine.recordAssetEvent(state, carry, "INSTALLED", ctx.playerName(), deskId, "Monitor colocado en mesa");
        if (desk.deviceId != null && state.devices.containsKey(desk.deviceId)) {
            state.devices.get(desk.deviceId).vgaConnected = true;
        }
        return new ActionResult(true, "Monitor instalado en " + deskId + ".", action);
    }

    private ActionResult handlePlacePeripheralsOnDesk(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deskId = ctx.str("deskId");
        WorkstationDesk desk = state.desks.get(deskId);
        if (desk == null) return new ActionResult(false, "Mesa no encontrada.", action);
        if (desk.hasPeripherals) return new ActionResult(false, "Esta mesa ya tiene teclado y mouse.", action);
        PlayerInventory inv = ctx.inventory();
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
            return new ActionResult(false, "No tienes Kit Teclado + Mouse en tu Mochila.", action);
        }
        inv.bagSerials.remove(serial);
        desk.hasPeripherals = true;
        desk.peripheralsSerial = serial;
        storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", ctx.playerName(), deskId, "Periféricos instalados en mesa");
        return new ActionResult(true, "Teclado y mouse instalados en " + deskId + ".", action);
    }

    private ActionResult handleCreateWorkstation(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        int tx = ctx.payload().get("tx") instanceof Number n ? n.intValue() : -1;
        int ty = ctx.payload().get("ty") instanceof Number n ? n.intValue() : -1;
        String rawDept = ctx.str("department");
        final String dept = rawDept.isBlank() ? (tx >= 16 ? "TI" : "Ventas") : rawDept;
        String rawFloor = ctx.str("floor");
        final String floor = rawFloor.isBlank() ? ("TI".equals(dept) ? "P2" : "P1") : rawFloor;
        if (tx < 1 || ty < 1) {
            return new ActionResult(false, "Coordenadas de loseta inválidas.", action);
        }
        boolean occupied = state.devices.values().stream()
                .anyMatch(d -> "pc".equals(d.type) && d.tx == tx && d.ty == ty);
        if (occupied) {
            return new ActionResult(false, "Esa loseta ya está ocupada por otra estación.", action);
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
                state.tickCount, devId, tx, ty, ctx.playerName()));
        return new ActionResult(true, "Estación " + devId + " levantada en (" + tx + "," + ty + ").", action);
    }

    private ActionResult handleUnmountDevice(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        String to = ctx.str("to").toUpperCase();
        if (ctx.lockManager().isLockedByOther(deviceId, ctx.playerId())) {
            return new ActionResult(false, "Equipo bloqueado por otro jugador.", action);
        }
        PlayerInventory inv = ctx.inventory();
        boolean toCart = "CART".equals(to);
        CartUnit targetCart = null;
        if (toCart) {
            targetCart = ctx.bridge().resolveAccessibleCart(state, inv, ctx.str("cartId"));
            if (targetCart == null) {
                return new ActionResult(false, "No hay ningún Diablito accesible en la zona de descarga o cerca de ti.", action);
            }
            String cap = ContainerRules.checkCartUnitCapacity(state, targetCart, null, deviceId);
            if (!"OK".equals(cap)) {
                return new ActionResult(false, cap, action);
            }
        } else if (inv.handsDeviceId != null) {
            return new ActionResult(false, "Tus manos ya están ocupadas cargando " + inv.handsDeviceId + ".", action);
        }
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        if (!"INSTALLED".equals(dev.mountingState)) {
            return new ActionResult(false, deviceId + " no está montado en rack ni estación.", action);
        }
        if (!hardwareEngine.canUnmountFromRack(state, dev)) {
            return new ActionResult(false, "No se puede desmontar " + deviceId + ": apágalo y desconecta PDU/IEC, VGA y cables Ethernet.", action);
        }
        dev.mountingState = toCart ? "IN_CART" : "IN_HANDS";
        dev.rackId = null;
        if (state.racks != null) {
            for (RackModel r : state.racks.values()) {
                for (RackUnitSlot s : r.slots) {
                    if (deviceId.equals(s.deviceId)) s.deviceId = null;
                }
            }
        }
        if (state.desks != null) {
            for (WorkstationDesk dk : state.desks.values()) {
                if (deviceId.equals(dk.deviceId)) {
                    if (dev.bios.usbPorts != null) {
                        if (dk.keyboardUsbPort != null) dev.bios.usbPorts.remove(dk.keyboardUsbPort);
                        if (dk.mouseUsbPort != null) dev.bios.usbPorts.remove(dk.mouseUsbPort);
                    }
                    dk.keyboardUsbPort = null;
                    dk.mouseUsbPort = null;
                    dk.deviceId = null;
                }
            }
        }
        if (toCart && targetCart != null) {
            if (!targetCart.deviceIds.contains(deviceId)) targetCart.deviceIds.add(deviceId);
        } else {
            inv.handsDeviceId = deviceId;
        }
        state.l1Dirty = true;
        hardwareEngine.updatePowerAndUps(state);
        networkEngine.recomputeL1Links(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s desmontado por %s.", state.tickCount, deviceId, ctx.playerName()));
        return new ActionResult(true, deviceId + " desmontado a " + (toCart && targetCart != null ? "Diablito " + targetCart.label : "Manos") + ".", action);
    }

    private ActionResult handleUnmountDeskExtras(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String deskId = ctx.str("deskId");
        String part = ctx.str("part");
        WorkstationDesk dk = state.desks.get(deskId);
        if (dk == null) return new ActionResult(false, "Mesa no encontrada: " + deskId, action);
        PlayerInventory inv = ctx.inventory();
        if ("monitor".equals(part)) {
            if (!dk.hasMonitor) return new ActionResult(false, "La mesa no tiene monitor.", action);
            if (dk.monitorAcConnected) {
                return new ActionResult(false, "Desconecta el cable AC del monitor antes de desmontarlo.", action);
            }
            if (dk.deviceId != null && state.devices.containsKey(dk.deviceId) && state.devices.get(dk.deviceId).vgaConnected) {
                return new ActionResult(false, "Desconecta el cable VGA antes de desmontar el monitor.", action);
            }
            if (inv.handsDeviceId != null) return new ActionResult(false, "Manos ocupadas con " + inv.handsDeviceId + ".", action);
            dk.hasMonitor = false;
            String serial = dk.monitorSerial;
            dk.monitorSerial = null;
            if (serial == null || serial.isBlank()) {
                serial = StoreInventoryEngine.nextUniqueSerial(state, "SN-MON-");
                AssetTrace t = new AssetTrace(serial, "monitor-24", "Monitor LED 24\"", "monitor", 1, "UNMOUNT");
                t.status = "EN_MANO";
                t.currentLocation = "Manos de " + playerName;
                state.assetTraces.put(serial, t);
            } else {
                AssetTrace t = state.assetTraces.get(serial);
                if (t != null) {
                    t.status = "EN_MANO";
                    t.currentLocation = "Manos de " + playerName;
                }
                storeInventoryEngine.recordAssetEvent(state, serial, "EN_MANO", playerName, "Manos de " + playerName, "Monitor desmontado de " + deskId);
            }
            inv.handsDeviceId = serial;
            return new ActionResult(true, "Monitor desmontado de " + deskId + " a Manos.", action);
        } else if ("peripherals".equals(part)) {
            if (!dk.hasPeripherals) return new ActionResult(false, "La mesa no tiene periféricos.", action);
            String serial = dk.peripheralsSerial;
            if (serial == null || serial.isBlank()) {
                serial = StoreInventoryEngine.nextUniqueSerial(state, "SN-PER-");
            }
            String cap = ContainerRules.checkBagCapacity(state, inv, serial);
            if (!"OK".equals(cap)) {
                return new ActionResult(false, cap, action);
            }
            if (dk.deviceId != null && state.devices.containsKey(dk.deviceId)) {
                DeviceState d = state.devices.get(dk.deviceId);
                if (d.bios.usbPorts != null) {
                    if (dk.keyboardUsbPort != null) d.bios.usbPorts.remove(dk.keyboardUsbPort);
                    if (dk.mouseUsbPort != null) d.bios.usbPorts.remove(dk.mouseUsbPort);
                }
            }
            dk.keyboardUsbPort = null;
            dk.mouseUsbPort = null;
            dk.hasPeripherals = false;
            dk.peripheralsSerial = null;
            AssetTrace existing = state.assetTraces.get(serial);
            if (existing == null) {
                existing = new AssetTrace(serial, "peripherals-kit", "Kit Teclado + Mouse", "peripherals", 1, "UNMOUNT");
                state.assetTraces.put(serial, existing);
            }
            existing.status = "IN_BAG";
            existing.currentLocation = "Mochila de " + playerName;
            if (!inv.bagSerials.contains(serial)) inv.bagSerials.add(serial);
            storeInventoryEngine.recordAssetEvent(state, serial, "IN_BAG", playerName, "Mochila de " + playerName, "Periféricos desmontados de " + deskId);
            return new ActionResult(true, "Periféricos desmontados de " + deskId + " a Mochila.", action);
        }
        return new ActionResult(false, "Parte desconocida: " + part, action);
    }

    private ActionResult handleMountDevice(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        PlayerInventory inv = ctx.inventory();
        if (!deviceId.equals(inv.handsDeviceId)) {
            return new ActionResult(false, "No estás cargando " + deviceId + " en tus manos.", action);
        }
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);

        String reqRackId = ctx.str("rackId");
        if (reqRackId.isBlank() && inv.floor != null) {
            reqRackId = "RACK-" + inv.floor;
        }
        RackModel targetRack = state.racks != null ? state.racks.get(reqRackId) : null;
        if (targetRack != null) {
            int units = Math.max(1, dev.rackUnits);
            int reqU = ctx.payload().get("uPosition") instanceof Number n ? n.intValue() : 0;
            int chosenStartU = -1;
            if (reqU > 0) {
                boolean fits = true;
                for (int u = reqU; u < reqU + units; u++) {
                    final int fu = u;
                    boolean free = targetRack.slots.stream().anyMatch(s -> s.uPosition == fu && s.deviceId == null);
                    if (!free) { fits = false; break; }
                }
                if (!fits) {
                    return new ActionResult(false, "El slot " + reqU + "U en " + targetRack.rackId + " no tiene espacio disponible.", action);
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
                    return new ActionResult(false, "No hay slots U libres suficientes en " + targetRack.rackId + ".", action);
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
        state.l1Dirty = true;
        hardwareEngine.updatePowerAndUps(state);
        networkEngine.recomputeL1Links(state);
        monitoringEngine.tick(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s montado en %s por %s.",
                state.tickCount, deviceId, targetRack != null ? targetRack.rackId : "Rack", ctx.playerName()));
        return new ActionResult(true, deviceId + " montado en " + (targetRack != null ? targetRack.rackId : "Rack") + ".", action);
    }
}
