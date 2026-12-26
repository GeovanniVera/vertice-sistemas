package com.vertice.sistemas.bridge;

import com.vertice.sistemas.bridge.GameBridge.ActionResult;
import com.vertice.sistemas.engine.economy.ContainerRules;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.Set;

@Component
public class WorkbenchActionHandler implements DomainActionHandler {

    private static final Set<String> ACTIONS = Set.of(
            "PLACE_ON_WORKBENCH", "PICKUP_FROM_WORKBENCH",
            "STAGE_PART_BENCH", "UNSTAGE_PART_BENCH",
            "INSTALL_WORKBENCH_PART", "REMOVE_WORKBENCH_PART",
            "TOGGLE_INTERNAL_CABLE"
    );

    private final HardwareEngine hardwareEngine;
    private final StoreInventoryEngine storeInventoryEngine;

    public WorkbenchActionHandler(HardwareEngine hardwareEngine,
                                  StoreInventoryEngine storeInventoryEngine) {
        this.hardwareEngine = hardwareEngine;
        this.storeInventoryEngine = storeInventoryEngine;
    }

    @Override
    public Set<String> supportedActions() {
        return ACTIONS;
    }

    @Override
    public ActionResult handle(ActionContext ctx) {
        return switch (ctx.action()) {
            case "PLACE_ON_WORKBENCH" -> handlePlaceOnWorkbench(ctx);
            case "PICKUP_FROM_WORKBENCH" -> handlePickupFromWorkbench(ctx);
            case "STAGE_PART_BENCH" -> handleStagePartBench(ctx);
            case "UNSTAGE_PART_BENCH" -> handleUnstagePartBench(ctx);
            case "INSTALL_WORKBENCH_PART" -> handleInstallWorkbenchPart(ctx);
            case "REMOVE_WORKBENCH_PART" -> handleRemoveWorkbenchPart(ctx);
            case "TOGGLE_INTERNAL_CABLE" -> handleToggleInternalCable(ctx);
            default -> new ActionResult(false, "Acción de taller desconocida: " + ctx.action(), ctx.action());
        };
    }

    private ActionResult handlePlaceOnWorkbench(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String deviceId = ctx.str("deviceId");
        PlayerInventory inv = ctx.inventory();
        if (!deviceId.equals(inv.handsDeviceId)) {
            return new ActionResult(false, "No estás cargando " + deviceId + " en tus manos.", action);
        }
        if (state.workbench.assemblySlotDeviceId != null) {
            return new ActionResult(false, "La mesa de mantenimiento ya está ocupada con " + state.workbench.assemblySlotDeviceId + ".", action);
        }
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        dev.mountingState = "ON_WORKBENCH";
        dev.vgaConnected = true;
        inv.handsDeviceId = null;
        state.workbench.assemblySlotDeviceId = deviceId;
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s colocado en Mesa de Mantenimiento por %s.", state.tickCount, deviceId, playerName));
        return new ActionResult(true, deviceId + " colocado en la Mesa de Mantenimiento (periféricos conectados).", action);
    }

    private ActionResult handlePickupFromWorkbench(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String deviceId = ctx.str("deviceId");
        PlayerInventory inv = ctx.inventory();
        if (inv.handsDeviceId != null) {
            return new ActionResult(false, "Tus manos ya están ocupadas con " + inv.handsDeviceId + ".", action);
        }
        if (!deviceId.equals(state.workbench.assemblySlotDeviceId)) {
            return new ActionResult(false, deviceId + " no está en la mesa de mantenimiento.", action);
        }
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado.", action);
        if (dev.powered) {
            return new ActionResult(false, "Apaga " + deviceId + " antes de levantarlo de la mesa.", action);
        }
        dev.mountingState = "IN_HANDS";
        dev.vgaConnected = false;
        state.workbench.assemblySlotDeviceId = null;
        inv.handsDeviceId = deviceId;
        return new ActionResult(true, deviceId + " levantado de la mesa a tus manos.", action);
    }

    private ActionResult handleStagePartBench(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String serial = ctx.str("serial");
        PlayerInventory inv = ctx.inventory();
        if (!inv.bagSerials.contains(serial)) {
            return new ActionResult(false, "No tienes la pieza " + serial + " en tu mochila.", action);
        }
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace != null && ("chassis".equals(trace.slot) || "monitor".equals(trace.slot) || "furniture".equals(trace.slot))) {
            return new ActionResult(false, "Los equipos completos o muebles no van en la bandeja de piezas.", action);
        }
        if (!state.workbench.partsTraySerials.contains(serial) && state.workbench.partsTraySerials.size() >= 8) {
            return new ActionResult(false, "La bandeja de la mesa está llena (máx. 8 piezas).", action);
        }
        inv.bagSerials.remove(serial);
        if (!state.workbench.partsTraySerials.contains(serial)) {
            state.workbench.partsTraySerials.add(serial);
        }
        storeInventoryEngine.recordAssetEvent(state, serial, "STAGED_WORKBENCH", playerName, "Mesa de Mantenimiento (P2)", "Colocada en partsTray");
        return new ActionResult(true, "Pieza " + serial + " colocada en la bandeja de la mesa.", action);
    }

    private ActionResult handleUnstagePartBench(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String serial = ctx.str("serial");
        String to = ctx.str("to");
        if (to.isBlank()) to = "BAG";
        PlayerInventory inv = ctx.inventory();
        if (!state.workbench.partsTraySerials.remove(serial)) {
            return new ActionResult(false, "La pieza " + serial + " no está en la bandeja de la mesa.", action);
        }
        if ("CART".equals(to)) {
            CartUnit cart = ctx.bridge().resolveAccessibleCart(state, inv, ctx.str("cartId"));
            if (cart == null) {
                state.workbench.partsTraySerials.add(serial);
                return new ActionResult(false, "No hay ningún diablito en esta zona.", action);
            }
            String cap = ContainerRules.checkCartUnitCapacity(state, cart, serial, null);
            if (!"OK".equals(cap)) {
                state.workbench.partsTraySerials.add(serial);
                return new ActionResult(false, cap, action);
            }
            if (!cart.serials.contains(serial)) cart.serials.add(serial);
            storeInventoryEngine.recordAssetEvent(state, serial, "IN_CART", playerName, "Diablito " + cart.label + " (" + cart.floor + ")", "Pasada de mesa a diablito");
        } else {
            String cap = ContainerRules.checkBagCapacity(state, inv, serial);
            if (!"OK".equals(cap)) {
                state.workbench.partsTraySerials.add(serial);
                return new ActionResult(false, cap, action);
            }
            if (!inv.bagSerials.contains(serial)) inv.bagSerials.add(serial);
            storeInventoryEngine.recordAssetEvent(state, serial, "IN_BAG", playerName, "Mochila de " + playerName, "Pasada de mesa a mochila");
        }
        return new ActionResult(true, "Pieza " + serial + " movida a " + ("CART".equals(to) ? "Carrito" : "Mochila") + ".", action);
    }

    private ActionResult handleInstallWorkbenchPart(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String serial = ctx.str("serial");
        String targetDevId = state.workbench.assemblySlotDeviceId;
        if (targetDevId == null) {
            return new ActionResult(false, "Coloca primero un gabinete/equipo en la mesa de ensamblaje.", action);
        }
        DeviceState dev = state.devices.get(targetDevId);
        if (dev == null) return new ActionResult(false, "Equipo en mesa no encontrado.", action);
        if (dev.powered) {
            return new ActionResult(false, "Apaga " + targetDevId + " antes de instalar componentes.", action);
        }
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace == null || !state.workbench.partsTraySerials.contains(serial)) {
            return new ActionResult(false, "Coloca la pieza " + serial + " en la bandeja de la mesa primero.", action);
        }
        String requestedSlot = ctx.str("targetSlot");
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
        if (!HardwareEngine.isSlotCompatible(trace.slot, targetSlot)) {
            return new ActionResult(false, "La pieza " + trace.name + " (" + trace.slot + ") no encaja en la ranura " + targetSlot + ".", action);
        }
        String check = hardwareEngine.canInstallComponent(dev, targetSlot);
        if (!"OK".equals(check)) {
            return new ActionResult(false, check, action);
        }
        state.workbench.partsTraySerials.remove(serial);
        int partHealth = Math.max(0, Math.min(100, trace.health));
        dev.components.put(targetSlot, new HardwareComponent(targetSlot, serial, trace.name, partHealth, trace.capacityValue));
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
        return new ActionResult(true, trace.name + " instalado en " + targetDevId + " (" + targetSlot + ").", action);
    }

    private ActionResult handleRemoveWorkbenchPart(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String slot = ctx.str("slot");
        String to = ctx.str("to").toUpperCase();
        String targetDevId = state.workbench.assemblySlotDeviceId;
        if (targetDevId == null) {
            return new ActionResult(false, "No hay ningún equipo en la mesa de ensamblaje.", action);
        }
        DeviceState dev = state.devices.get(targetDevId);
        if (dev == null) return new ActionResult(false, "Equipo no encontrado.", action);
        String check = hardwareEngine.canRemoveComponent(dev, slot);
        if (!"OK".equals(check)) {
            return new ActionResult(false, check, action);
        }
        HardwareComponent removed = dev.components.remove(slot);
        if (removed != null && removed.serial != null && !removed.serial.isBlank()) {
            PlayerInventory inv = ctx.inventory();
            if ("BAG".equals(to)) {
                String cap = ContainerRules.checkBagCapacity(state, inv, removed.serial);
                if (!"OK".equals(cap)) {
                    dev.components.put(slot, removed);
                    return new ActionResult(false, cap, action);
                }
                if (!inv.bagSerials.contains(removed.serial)) inv.bagSerials.add(removed.serial);
                storeInventoryEngine.recordAssetEvent(state, removed.serial, "PICKED_UP", playerName,
                        "Mochila de " + playerName, "Desmontado de " + targetDevId + " (" + slot + ")");
            } else if ("CART".equals(to)) {
                CartUnit targetCart = ctx.bridge().resolveAccessibleCart(state, inv, ctx.str("cartId"));
                if (targetCart == null) {
                    dev.components.put(slot, removed);
                    return new ActionResult(false, "No hay ningún Diablito accesible en la zona de descarga.", action);
                }
                String cap = ContainerRules.checkCartUnitCapacity(state, targetCart, removed.serial, null);
                if (!"OK".equals(cap)) {
                    dev.components.put(slot, removed);
                    return new ActionResult(false, cap, action);
                }
                if (!targetCart.serials.contains(removed.serial)) targetCart.serials.add(removed.serial);
                storeInventoryEngine.recordAssetEvent(state, removed.serial, "IN_CART", playerName,
                        "Diablito " + targetCart.label + " · " + targetCart.floor, "Desmontado de " + targetDevId + " (" + slot + ")");
            } else {
                if (!state.workbench.partsTraySerials.contains(removed.serial) && state.workbench.partsTraySerials.size() >= 8) {
                    dev.components.put(slot, removed);
                    return new ActionResult(false, "La bandeja de la mesa está llena (máx. 8 piezas). Desmonta a Mochila o Diablito.", action);
                }
                if (!state.workbench.partsTraySerials.contains(removed.serial)) {
                    state.workbench.partsTraySerials.add(removed.serial);
                }
                storeInventoryEngine.recordAssetEvent(state, removed.serial, "STAGED_WORKBENCH", playerName,
                        "Mesa de Ensamblaje (B1)", "Desmontado de " + targetDevId + " (" + slot + ")");
            }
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
        return new ActionResult(true, "Componente " + slot + " desmontado a la bandeja.", action);
    }

    private ActionResult handleToggleInternalCable(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String cableId = ctx.str("cableId");
        String targetDevId = state.workbench.assemblySlotDeviceId;
        if (targetDevId == null) {
            return new ActionResult(false, "No hay ningún equipo en la mesa de ensamblaje.", action);
        }
        DeviceState dev = state.devices.get(targetDevId);
        if (dev == null) return new ActionResult(false, "Equipo no encontrado.", action);
        if (dev.powered) {
            return new ActionResult(false, "Apaga el equipo antes de conectar o desconectar cables internos.", action);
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
            return new ActionResult(true, "Cable interno " + cableId + " desconectado.", action);
        }
        boolean hasPsu = dev.components.containsKey("psu")
                || dev.components.containsKey("psuA")
                || dev.components.containsKey("psuB");
        boolean ok = switch (cableId) {
            case "atx24" -> hasPsu && dev.components.containsKey("motherboard");
            case "sata" -> dev.components.containsKey("motherboard") && dev.components.containsKey("disk");
            case "pwrDisk" -> hasPsu && dev.components.containsKey("disk");
            case "sata2" -> dev.components.containsKey("motherboard") && dev.components.containsKey("disk2");
            case "pwrDisk2" -> hasPsu && dev.components.containsKey("disk2");
            default -> false;
        };
        if (!ok) {
            return new ActionResult(false, "Instala ambos componentes antes de conectar el cable " + cableId + ".", action);
        }
        if ("sata".equals(cableId) || "sata2".equals(cableId)) {
            PlayerInventory inv = ctx.inventory();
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
                return new ActionResult(false, "Necesitas un Cable de Datos SATA III en la bandeja o en tu mochila.", action);
            }
            if ("sata".equals(cableId)) dev.sataCableSerial = sataSerial;
            else dev.sataCable2Serial = sataSerial;
            storeInventoryEngine.recordAssetEvent(state, sataSerial, "INSTALLED", playerName, targetDevId, "Cable SATA conectado (" + cableId + ")");
        }
        dev.internalCables.add(cableId);
        return new ActionResult(true, "Cable interno " + cableId + " conectado en " + targetDevId + ".", action);
    }
}
