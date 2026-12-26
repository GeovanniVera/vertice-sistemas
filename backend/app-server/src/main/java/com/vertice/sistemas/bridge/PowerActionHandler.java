package com.vertice.sistemas.bridge;

import com.vertice.sistemas.bridge.GameBridge.ActionResult;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.hardware.PhysicalLinkService;
import com.vertice.sistemas.engine.hardware.PhysicalLinkService.LinkResult;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Set;

@Component
public class PowerActionHandler implements DomainActionHandler {

    private static final Set<String> ACTIONS = Set.of(
            "TOGGLE_MAIN_SWITCH", "TOGGLE_BREAKER", "REPLACE_BREAKER", "SIMULATE_BREAKER_FAULT",
            "UPS_TOGGLE_POWER", "UPS_RESET_BREAKER", "UPS_SET_INPUT_BREAKER",
            "UPS_CONNECT_OUTLET", "UPS_DISCONNECT_OUTLET", "UPS_BATTERY_ACTION",
            "PDU_TOGGLE_POWER", "PDU_RESET_TRIP", "PDU_SET_SOURCE",
            "PDU_CONNECT_OUTLET", "PDU_DISCONNECT_OUTLET", "UNPLUG_DEVICE_POWER", "TOGGLE_SWITCH_PSU"
    );

    private final HardwareEngine hardwareEngine;
    private final NetworkEngine networkEngine;
    private final MonitoringEngine monitoringEngine;
    private final StoreInventoryEngine storeInventoryEngine;
    private final PhysicalLinkService physicalLinkService;

    public PowerActionHandler(HardwareEngine hardwareEngine,
                              NetworkEngine networkEngine,
                              MonitoringEngine monitoringEngine,
                              StoreInventoryEngine storeInventoryEngine,
                              PhysicalLinkService physicalLinkService) {
        this.hardwareEngine = hardwareEngine;
        this.networkEngine = networkEngine;
        this.monitoringEngine = monitoringEngine;
        this.storeInventoryEngine = storeInventoryEngine;
        this.physicalLinkService = physicalLinkService;
    }

    @Override
    public Set<String> supportedActions() {
        return ACTIONS;
    }

    @Override
    public ActionResult handle(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerId = ctx.playerId();
        String playerName = ctx.playerName();

        return switch (action) {
            case "TOGGLE_MAIN_SWITCH" -> {
                String boxId = ctx.str("boxId");
                BreakerBox box = state.breakerBoxes.get(boxId);
                if (box == null) yield new ActionResult(false, "Caja de luz no encontrada: " + boxId, action);
                box.mainSwitchOn = !box.mainSwitchOn;
                refreshPowerAndMonitoring(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Interruptor principal de %s %s por %s.",
                        state.tickCount, box.label, box.mainSwitchOn ? "ENCENDIDO" : "APAGADO", playerName));
                yield new ActionResult(true, box.label + ": interruptor principal " + (box.mainSwitchOn ? "ON" : "OFF"), action);
            }
            case "TOGGLE_BREAKER" -> {
                String boxId = ctx.str("boxId");
                String slotId = ctx.str("slotId");
                BreakerBox box = state.breakerBoxes.get(boxId);
                if (box == null) yield new ActionResult(false, "Caja de luz no encontrada: " + boxId, action);
                BreakerSlot slot = box.breakers.get(slotId);
                if (slot == null) yield new ActionResult(false, "Pastilla no encontrada: " + slotId, action);
                if ("BURNED".equals(slot.status)) {
                    yield new ActionResult(false, "La pastilla " + slot.label + " está quemada. Debes reemplazarla con una pastilla nueva.", action);
                }
                String prevStatus = slot.status;
                slot.status = ("TRIPPED".equals(prevStatus) || "ON".equals(prevStatus)) ? "OFF" : "ON";
                refreshPowerAndMonitoring(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s (%s) cambiada a %s por %s.",
                        state.tickCount, box.label, slot.label, slot.status, playerName));
                String feedback = "TRIPPED".equals(prevStatus)
                        ? slot.label + " rearmada a OFF. Vuélvela a subir a ON."
                        : slot.label + " → " + slot.status;
                yield new ActionResult(true, feedback, action);
            }
            case "REPLACE_BREAKER" -> {
                String boxId = ctx.str("boxId");
                String slotId = ctx.str("slotId");
                BreakerBox box = state.breakerBoxes.get(boxId);
                if (box == null) yield new ActionResult(false, "Caja de luz no encontrada: " + boxId, action);
                BreakerSlot slot = box.breakers.get(slotId);
                if (slot == null) yield new ActionResult(false, "Pastilla no encontrada: " + slotId, action);
                if ("ON".equals(slot.status)) {
                    yield new ActionResult(false, "Apaga la pastilla " + slot.label + " antes de reemplazarla.", action);
                }
                PlayerInventory inv = ctx.inventory();
                String bagBreakerSerial = null;
                if (inv.bagSerials != null) {
                    for (String serial : inv.bagSerials) {
                        AssetTrace trace = state.assetTraces.get(serial);
                        if (trace != null && ("breaker-20a".equals(trace.sku) || "breaker".equals(trace.slot))) {
                            bagBreakerSerial = serial;
                            break;
                        }
                    }
                }
                if (bagBreakerSerial == null) {
                    yield new ActionResult(false, "No tienes pastillas de repuesto en tu mochila. Compra Pastilla 20A en la Tienda.", action);
                }
                inv.bagSerials.remove(bagBreakerSerial);
                storeInventoryEngine.recordAssetEvent(state, bagBreakerSerial, "INSTALLED_BREAKER", playerName, box.label, "Instalada en " + slot.label);
                slot.status = "ON";
                slot.amperage = 20;
                slot.maxWatts = Math.max(slot.maxWatts, 2400);
                refreshPowerAndMonitoring(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s (%s) reemplazada con pastilla nueva por %s.",
                        state.tickCount, box.label, slot.label, playerName));
                yield new ActionResult(true, "Pastilla nueva instalada en " + slot.label + " (ON).", action);
            }
            case "SIMULATE_BREAKER_FAULT" -> {
                String boxId = ctx.str("boxId");
                String slotId = ctx.str("slotId");
                String fault = ctx.str("faultType");
                BreakerBox box = state.breakerBoxes.get(boxId);
                if (box == null) yield new ActionResult(false, "Caja de luz no encontrada.", action);
                BreakerSlot slot = box.breakers.get(slotId);
                if (slot == null) yield new ActionResult(false, "Pastilla no encontrada.", action);
                slot.status = "BURNED".equalsIgnoreCase(fault) ? "BURNED" : "TRIPPED";
                refreshPowerAndMonitoring(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Falla eléctrica en %s (%s): %s.",
                        state.tickCount, box.label, slot.label, slot.status));
                yield new ActionResult(true, "Falla eléctrica en " + box.label + " " + slot.label + ": " + slot.status, action);
            }
            case "UPS_TOGGLE_POWER" -> {
                String upsId = ctx.str("upsId");
                UpsUnit ups = state.upsUnits != null ? state.upsUnits.get(upsId) : null;
                if (ups == null) yield new ActionResult(false, "UPS no encontrado: " + upsId, action);
                ups.manualOff = !ups.manualOff;
                if (!ups.manualOff && ups.batteryPct > 0.0) {
                    ups.status = "ONLINE";
                }
                refreshPowerAndMonitoring(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] UPS %s %s por %s.",
                        state.tickCount, ups.upsId, ups.manualOff ? "APAGADO" : "ENCENDIDO", playerName));
                yield new ActionResult(true, ups.upsId + (ups.manualOff ? " apagado." : " encendido."), action);
            }
            case "UPS_RESET_BREAKER" -> {
                String upsId = ctx.str("upsId");
                UpsUnit ups = state.upsUnits != null ? state.upsUnits.get(upsId) : null;
                if (ups == null) yield new ActionResult(false, "UPS no encontrado: " + upsId, action);
                ups.internalBreakerTripped = false;
                refreshPowerAndMonitoring(state);
                yield new ActionResult(true, ups.upsId + ": breaker interno rearmado.", action);
            }
            case "UPS_SET_INPUT_BREAKER" -> {
                String upsId = ctx.str("upsId");
                String inputRef = ctx.str("inputBreakerId");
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
                refreshPowerAndMonitoring(state);
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] UPS %s entrada AC → %s por %s.",
                        state.tickCount, ups.upsId, ups.inputBreakerId != null ? ups.inputBreakerId : "DESCONECTADA", playerName));
                yield new ActionResult(true, ups.upsId + " entrada AC: " + (ups.inputBreakerId != null ? ups.inputBreakerId : "Desconectada"), action);
            }
            case "UPS_CONNECT_OUTLET" -> {
                LinkResult res = physicalLinkService.connectPowerToUps(
                        state, state.playerInventories.get(playerId),
                        ctx.str("upsId"), ctx.str("outletId"), ctx.str("deviceId"),
                        playerName);
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "UPS_DISCONNECT_OUTLET" -> {
                LinkResult res = physicalLinkService.disconnectPowerFromUps(
                        state, state.playerInventories.get(playerId),
                        ctx.str("upsId"), ctx.str("outletId"),
                        playerName);
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "UPS_BATTERY_ACTION" -> handleUpsBatteryAction(ctx);
            case "PDU_TOGGLE_POWER" -> {
                String pduId = ctx.str("pduId");
                PduUnit pdu = state.pduUnits != null ? state.pduUnits.get(pduId) : null;
                if (pdu == null) yield new ActionResult(false, "PDU no encontrada: " + pduId, action);
                pdu.powerOn = !pdu.powerOn;
                refreshPowerAndMonitoring(state);
                yield new ActionResult(true, pdu.pduId + (pdu.powerOn ? " encendida." : " apagada."), action);
            }
            case "PDU_RESET_TRIP" -> {
                String pduId = ctx.str("pduId");
                PduUnit pdu = state.pduUnits != null ? state.pduUnits.get(pduId) : null;
                if (pdu == null) yield new ActionResult(false, "PDU no encontrada: " + pduId, action);
                pdu.tripped = false;
                refreshPowerAndMonitoring(state);
                yield new ActionResult(true, pdu.pduId + ": breaker rearmado.", action);
            }
            case "PDU_SET_SOURCE" -> handlePduSetSource(ctx);
            case "PDU_CONNECT_OUTLET" -> {
                LinkResult res = physicalLinkService.connectPowerToPdu(
                        state, state.playerInventories.get(playerId),
                        ctx.str("pduId"), ctx.str("outletId"), ctx.str("deviceId"));
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "PDU_DISCONNECT_OUTLET" -> {
                LinkResult res = physicalLinkService.disconnectPowerFromPdu(
                        state, state.playerInventories.get(playerId),
                        ctx.str("pduId"), ctx.str("outletId"));
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "UNPLUG_DEVICE_POWER" -> {
                LinkResult res = physicalLinkService.unplugDevicePower(
                        state, state.playerInventories.get(playerId),
                        ctx.str("deviceId"));
                yield new ActionResult(res.ok(), res.message(), action);
            }
            case "TOGGLE_SWITCH_PSU" -> {
                String deviceId = ctx.str("deviceId");
                int psuIndex = ctx.payload().get("psuIndex") instanceof Number n ? n.intValue() : 0;
                DeviceState dev = state.devices.get(deviceId);
                if (dev == null) yield new ActionResult(false, "Equipo no encontrado: " + deviceId, action);
                if (state.pduUnits != null && !state.pduUnits.isEmpty()) {
                    boolean plugged = psuIndex == 0 ? dev.psuAOn : dev.psuBOn;
                    String ref = deviceId + (psuIndex == 0 ? ":psuA" : ":psuB");
                    if (plugged) {
                        LinkResult res = physicalLinkService.unplugDevicePower(
                                state, state.playerInventories.get(playerId),
                                ref);
                        yield new ActionResult(res.ok(), res.message(), action);
                    }
                    yield new ActionResult(false, "Conecta la fuente PSU-" + (psuIndex == 0 ? "A" : "B") + " de " + deviceId + " a una toma de PDU o UPS.", action);
                }
                if (psuIndex == 0) dev.psuAOn = !dev.psuAOn;
                else dev.psuBOn = !dev.psuBOn;
                dev.pduConnected = dev.psuAOn || dev.psuBOn;
                refreshPowerAndMonitoring(state);
                yield new ActionResult(true, deviceId + " PSU-" + (psuIndex == 0 ? "A" : "B") + " actualizada.", action);
            }
            default -> new ActionResult(false, "Acción eléctrica desconocida: " + action, action);
        };
    }

    private ActionResult handleUpsBatteryAction(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String upsId = ctx.str("upsId");
        int slotIndex = ctx.payload().get("slotIndex") instanceof Number n ? n.intValue() : 0;
        String op = ctx.str("op");
        UpsUnit ups = state.upsUnits != null ? state.upsUnits.get(upsId) : null;
        if (ups == null) return new ActionResult(false, "UPS no encontrado: " + upsId, action);
        if (ups.batteries == null || ups.batteries.isEmpty()) {
            ups.batteries = new ArrayList<>();
            ups.batteries.add(new UpsBatterySlot(0, "BAT-" + upsId + "-1", "CONNECTED", ups.batteryPct));
            ups.batteries.add(new UpsBatterySlot(1, "BAT-" + upsId + "-2", "CONNECTED", ups.batteryPct));
        }
        if (slotIndex < 0 || slotIndex >= ups.batteries.size()) {
            return new ActionResult(false, "Bahía de batería inválida: " + slotIndex, action);
        }
        UpsBatterySlot bat = ups.batteries.get(slotIndex);
        PlayerInventory inv = ctx.inventory();

        switch (op != null ? op.toUpperCase() : "") {
            case "DISCONNECT" -> {
                if (!"CONNECTED".equals(bat.status)) return new ActionResult(false, "La batería no está conectada.", action);
                bat.status = "DISCONNECTED";
            }
            case "CONNECT" -> {
                if (!"DISCONNECTED".equals(bat.status)) return new ActionResult(false, "No hay batería desconectada en esa bahía.", action);
                bat.status = "CONNECTED";
            }
            case "REMOVE" -> {
                if ("EMPTY".equals(bat.status)) return new ActionResult(false, "La bahía ya está vacía.", action);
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
                if (!"EMPTY".equals(bat.status)) return new ActionResult(false, "La bahía ya tiene una batería.", action);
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
                    return new ActionResult(false, "No tienes módulos de batería UPS en tu mochila. Compra uno en la Tienda.", action);
                }
                inv.bagSerials.remove(bagBatSerial);
                AssetTrace tr = state.assetTraces.get(bagBatSerial);
                bat.serial = bagBatSerial;
                bat.status = "DISCONNECTED";
                bat.health = tr != null && tr.capacityValue > 0 ? tr.capacityValue : 100.0;
                storeInventoryEngine.recordAssetEvent(state, bagBatSerial, "INSTALLED", playerName, ups.upsId, "Insertada en bahía " + (slotIndex + 1));
            }
            default -> {
                return new ActionResult(false, "Operación de batería desconocida: " + op, action);
            }
        }

        refreshPowerAndMonitoring(state);
        return new ActionResult(true, ups.upsId + " bahía " + (slotIndex + 1) + ": " + bat.status, action);
    }

    private ActionResult handlePduSetSource(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String pduId = ctx.str("pduId");
        String sourceType = ctx.str("sourceType");
        String sourceRef = ctx.str("sourceRef");
        PduUnit pdu = state.pduUnits != null ? state.pduUnits.get(pduId) : null;
        if (pdu == null) return new ActionResult(false, "PDU no encontrada: " + pduId, action);
        pdu.sourceType = (sourceType != null && !sourceType.isBlank()) ? sourceType.toUpperCase() : "NONE";
        pdu.sourceRef = sourceRef;
        if (state.upsUnits != null) {
            if ("UPS".equals(pdu.sourceType) && sourceRef != null && sourceRef.contains(":")) {
                String[] parts = sourceRef.split(":", 2);
                UpsUnit targetUps = state.upsUnits.get(parts[0]);
                if (targetUps != null && targetUps.outlets != null) {
                    for (UpsOutlet o : targetUps.outlets) {
                        if (parts[1].equals(o.outletId) && o.connectedDeviceId != null
                                && !o.connectedDeviceId.isBlank() && !pdu.pduId.equals(o.connectedDeviceId)) {
                            return new ActionResult(false, "La toma " + parts[1] + " de " + targetUps.upsId + " ya está ocupada por " + o.connectedDeviceId + ".", action);
                        }
                    }
                }
            }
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
        refreshPowerAndMonitoring(state);
        return new ActionResult(true, pdu.pduId + " fuente → " + pdu.sourceType, action);
    }

    private void refreshPowerAndMonitoring(WorldState state) {
        state.l1Dirty = true;
        hardwareEngine.updatePowerAndUps(state);
        networkEngine.tick(state);
        monitoringEngine.tick(state);
    }
}
