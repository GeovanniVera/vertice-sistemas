package com.vertice.sistemas.bridge;

import com.vertice.sistemas.bridge.GameBridge.ActionResult;
import com.vertice.sistemas.engine.economy.ContainerRules;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.hardware.CableInventoryHelper;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;

@Component
public class FaceplateActionHandler implements DomainActionHandler {

    private static final Set<String> ACTIONS = Set.of(
            "REMOVE_FACEPLATE", "UNPULL_WALL_TRUNK", "CREATE_FACEPLATE",
            "ADVANCE_FACEPLATE_STEP", "ASSIGN_FACEPLATE_PAIR", "CONNECT_WALL_TRUNK",
            "CONNECT_DEVICE_FACEPLATE", "DISCONNECT_DEVICE_FACEPLATE",
            "UNPLUG_FACEPLATE_CABLE", "PLUG_FACEPLATE_CABLE_FROM_BAG",
            "CONNECT_RACK_FACEPLATE_PATCH", "DISCONNECT_RACK_FACEPLATE_PATCH",
            "TOGGLE_FACEPLATE_CABLE_DAMAGE"
    );

    private final NetworkEngine networkEngine;
    private final MonitoringEngine monitoringEngine;
    private final StoreInventoryEngine storeInventoryEngine;

    public FaceplateActionHandler(NetworkEngine networkEngine,
                                  MonitoringEngine monitoringEngine,
                                  StoreInventoryEngine storeInventoryEngine) {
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
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();

        return switch (action) {
            case "REMOVE_FACEPLATE" -> handleRemoveFaceplate(ctx);
            case "UNPULL_WALL_TRUNK" -> handleUnpullWallTrunk(ctx);
            case "CREATE_FACEPLATE" -> handleCreateFaceplate(ctx);
            case "ADVANCE_FACEPLATE_STEP" -> handleAdvanceFaceplateStep(ctx);
            case "ASSIGN_FACEPLATE_PAIR" -> handleAssignFaceplatePair(ctx);
            case "CONNECT_WALL_TRUNK" -> handleConnectWallTrunk(ctx);
            case "CONNECT_DEVICE_FACEPLATE" -> handleConnectDeviceFaceplate(ctx);
            case "DISCONNECT_DEVICE_FACEPLATE" -> handleDisconnectDeviceFaceplate(ctx);
            case "UNPLUG_FACEPLATE_CABLE" -> handleUnplugFaceplateCable(ctx);
            case "PLUG_FACEPLATE_CABLE_FROM_BAG" -> handlePlugFaceplateCableFromBag(ctx);
            case "CONNECT_RACK_FACEPLATE_PATCH" -> handleConnectRackFaceplatePatch(ctx);
            case "DISCONNECT_RACK_FACEPLATE_PATCH" -> handleDisconnectRackFaceplatePatch(ctx);
            case "TOGGLE_FACEPLATE_CABLE_DAMAGE" -> {
                String faceplateId = ctx.str("faceplateId");
                String portId = ctx.str("portId");
                int health = ctx.payload().get("cableHealth") instanceof Number n ? n.intValue() : 0;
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
                refreshNetwork(state);
                yield new ActionResult(true, "Salud de cable en " + fp.label + ":" + portId + " = " + fpPort.cableHealth + "%.", action);
            }
            default -> new ActionResult(false, "Acción de faceplate desconocida: " + action, action);
        };
    }

    private ActionResult handleRemoveFaceplate(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String fpId = ctx.str("faceplateId");
        Faceplate fp = state.faceplates.get(fpId);
        if (fp == null) return new ActionResult(false, "Faceplate no encontrado: " + fpId, action);
        if ("EMPTY_WALL".equals(fp.status)) {
            return new ActionResult(false, "El muro " + fp.label + " ya está vacío.", action);
        }
        boolean inUse = fp.ports.values().stream()
                .anyMatch(p -> (p.deviceId != null && !p.deviceId.isBlank()) || p.cableAttached);
        if (inUse) {
            return new ActionResult(false, "Desconecta todos los puertos y cables de " + fp.label + " antes de desmontarlo.", action);
        }
        boolean wasInstalled = "INSTALLED".equals(fp.status);
        PlayerInventory inv = ctx.inventory();
        if (wasInstalled) {
            String serial = fp.serial != null && !fp.serial.isBlank()
                    ? fp.serial
                    : StoreInventoryEngine.nextUniqueSerial(state, "SN-FURN-FP-");
            AssetTrace t = state.assetTraces.get(serial);
            if (t == null) {
                t = new AssetTrace(serial, "faceplate-6p", "Faceplate 6 Bocas RJ45", "furniture_faceplate", 6, "UNMOUNT");
                state.assetTraces.put(serial, t);
            }
            String placed;
            if ("OK".equals(ContainerRules.checkBagCapacity(state, inv, serial))) {
                t.status = "EN_MOCHILA";
                t.currentLocation = "Mochila de " + playerName;
                t.history.add(new AssetEvent(state.tickCount, "UNMOUNT", playerName, t.currentLocation, "Faceplate desmontado a Mochila"));
                if (!inv.bagSerials.contains(serial)) inv.bagSerials.add(serial);
                placed = "Mochila";
            } else {
                placed = ctx.placeUnmountedFurniture(inv, ctx.str("cartId"), t);
            }
            if (placed == null) {
                return new ActionResult(false, "Mochila y Manos ocupadas y sin Diablito accesible para desmontar " + fp.label + ".", action);
            }
            fp.serial = null;
            fp.status = "CABLE_PULLED";
            refreshNetwork(state);
            return new ActionResult(true, "Faceplate " + fp.label + " desmontado a " + placed + ". Ahora puedes retirar el cable UTP o volver a ponchar.", action);
        }
        if ("CABLE_PULLED".equals(fp.status) || "PUNCH_DOWN".equals(fp.status)) {
            return new ActionResult(false, "Retira primero el cable UTP del ducto antes de sellar el muro.", action);
        }
        fp.status = "EMPTY_WALL";
        fp.ports.values().forEach(p -> {
            p.trunkFaceplateId = null;
            p.trunkPortId = null;
        });
        return new ActionResult(true, "Muro " + fp.label + " sellado (EMPTY_WALL).", action);
    }

    private ActionResult handleUnpullWallTrunk(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String fpId = ctx.str("faceplateId");
        Faceplate fp = state.faceplates.get(fpId);
        if (fp == null) return new ActionResult(false, "Faceplate no encontrado: " + fpId, action);
        if ("INSTALLED".equals(fp.status)) {
            return new ActionResult(false, "Desmonta primero la placa Faceplate de " + fp.label + " antes de retirar el cable UTP.", action);
        }
        if (!"CABLE_PULLED".equals(fp.status) && !"PUNCH_DOWN".equals(fp.status)) {
            return new ActionResult(false, "No hay cable UTP tendido en " + fp.label + ".", action);
        }
        Faceplate counterpart = null;
        if ("department".equals(fp.role)) {
            String rackId = fp.ports.values().stream()
                    .map(p -> p.trunkFaceplateId)
                    .filter(id -> id != null && !id.isBlank())
                    .findFirst().orElse(null);
            if (rackId != null) counterpart = state.faceplates.get(rackId);
        } else {
            counterpart = state.faceplates.values().stream()
                    .filter(f -> "department".equals(f.role)
                            && f.ports.values().stream().anyMatch(p -> fp.faceplateId.equals(p.trunkFaceplateId)))
                    .findFirst().orElse(null);
        }
        if (counterpart != null && "INSTALLED".equals(counterpart.status)) {
            return new ActionResult(false, "Desmonta primero la placa Faceplate de " + counterpart.label + " antes de retirar el cable UTP.", action);
        }
        PlayerInventory inv = ctx.inventory();
        CableInventoryHelper.refund(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, playerName);
        Faceplate deptFp = "department".equals(fp.role) ? fp : counterpart;
        if (deptFp != null) {
            deptFp.ports.values().forEach(p -> {
                p.trunkFaceplateId = null;
                p.trunkPortId = null;
            });
            if ("CABLE_PULLED".equals(deptFp.status) || "PUNCH_DOWN".equals(deptFp.status)) {
                deptFp.status = "CUT_OPEN";
            }
        }
        fp.status = "CUT_OPEN";
        if (counterpart != null && ("CABLE_PULLED".equals(counterpart.status) || "PUNCH_DOWN".equals(counterpart.status))) {
            counterpart.status = "CUT_OPEN";
        }
        refreshNetwork(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Cable UTP retirado de %s (%s).",
                state.tickCount, fp.label, playerName));
        return new ActionResult(true, "Cable UTP retirado del ducto. Muro abierto (CUT_OPEN) y Cat6 devuelto a Mochila.", action);
    }

    private ActionResult handleCreateFaceplate(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        int tx = ctx.payload().get("tx") instanceof Number n ? n.intValue() : -1;
        int ty = ctx.payload().get("ty") instanceof Number n ? n.intValue() : -1;
        String floor = ctx.str("floor");
        if (floor.isBlank()) floor = "P1";
        String role = ctx.str("role");
        if (role.isBlank()) role = "department";
        String initialStatus = ctx.str("status");
        if (!"EMPTY_WALL".equals(initialStatus) && !"CUT_OPEN".equals(initialStatus)) {
            initialStatus = "CUT_OPEN";
        }
        if (tx < 0 || ty < 0) {
            return new ActionResult(false, "Coordenadas de pared inválidas.", action);
        }
        boolean occupiedTile = state.faceplates.values().stream()
                .anyMatch(f -> f.tx == tx && f.ty == ty);
        if (occupiedTile) {
            return new ActionResult(false, "Ya existe un Faceplate en esa pared (" + tx + "," + ty + ").", action);
        }
        String fpId = "FP-W-" + tx + "-" + ty;
        long deptCount = state.faceplates.values().stream().filter(f -> "department".equals(f.role)).count() + 1;
        String label = "rack".equals(role) ? "FP-RK" + deptCount : "FP-" + deptCount;
        Faceplate fp = new Faceplate(fpId, label, role, floor, tx, ty, initialStatus, null);
        state.faceplates.put(fpId, fp);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Nuevo Faceplate %s (%s) abierto en pared (%d,%d) por %s.",
                state.tickCount, label, fpId, tx, ty, playerName));
        return new ActionResult(true, "Faceplate " + label + " iniciado en pared (" + tx + "," + ty + ").", action);
    }

    private ActionResult handleAdvanceFaceplateStep(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String faceplateId = ctx.str("faceplateId");
        Faceplate fp = state.faceplates.get(faceplateId);
        if (fp == null) {
            return new ActionResult(false, "Faceplate no encontrado: " + faceplateId, action);
        }
        String requested = ctx.str("targetStatus");
        String nextStatus = switch (fp.status) {
            case "EMPTY_WALL" -> "CUT_OPEN";
            case "CUT_OPEN" -> "CABLE_PULLED";
            case "CABLE_PULLED" -> "INSTALLED".equals(requested) ? "INSTALLED" : "PUNCH_DOWN";
            case "PUNCH_DOWN" -> "INSTALLED";
            default -> null;
        };
        if (nextStatus == null) {
            return new ActionResult(false, "El Faceplate " + fp.label + " ya está instalado.", action);
        }
        if ("INSTALLED".equals(nextStatus)) {
            String rawStd = ctx.str("wiringStandard");
            String std = "T568A".equalsIgnoreCase(rawStd) ? "T568A" : "T568B";
            if (ctx.payload().get("pins") instanceof List<?> rawPins && !rawPins.isEmpty()) {
                List<String> expected = "T568A".equals(std)
                        ? List.of("wg", "g", "wo", "bl", "wbl", "o", "wbr", "br")
                        : List.of("wo", "o", "wg", "bl", "wbl", "g", "wbr", "br");
                if (rawPins.size() != 8) {
                    return new ActionResult(false, "Ponchado incompleto: se requieren los 8 hilos.", action);
                }
                for (int i = 0; i < 8; i++) {
                    String actual = rawPins.get(i) != null ? rawPins.get(i).toString() : "";
                    if (!expected.get(i).equals(actual)) {
                        return new ActionResult(false, "Ponchado incorrecto para norma " + std + " en Pin " + (i + 1) + ".", action);
                    }
                }
            }
            PlayerInventory inv = ctx.inventory();
            String serial = ctx.str("serial");
            boolean fromHands = false;
            if (serial == null || serial.isBlank()) {
                if (inv.handsDeviceId != null) {
                    AssetTrace ht = state.assetTraces.get(inv.handsDeviceId);
                    if (ht != null && ("furniture_faceplate".equals(ht.slot) || "faceplate-6p".equals(ht.sku))) {
                        serial = inv.handsDeviceId;
                        fromHands = true;
                    }
                }
                if (serial == null || serial.isBlank()) {
                    serial = inv.bagSerials.stream().filter(s -> {
                        AssetTrace t = state.assetTraces.get(s);
                        if (t != null && ("furniture_faceplate".equals(t.slot) || "faceplate-6p".equals(t.sku))) return true;
                        return s.startsWith("FP-") || s.startsWith("ROS-") || s.contains("OUTLET");
                    }).findFirst().orElse(null);
                }
            }
            if (serial == null || serial.isBlank()) {
                return new ActionResult(false, "Necesitas un Faceplate 6 Bocas RJ45 en tu Mochila o Manos para instalarlo.", action);
            }
            if (fromHands) {
                inv.handsDeviceId = null;
            } else {
                inv.bagSerials.remove(serial);
            }
            fp.serial = serial;
            fp.wiringStandard = "T568A".equalsIgnoreCase(ctx.str("wiringStandard")) ? "T568A" : "T568B";
            if (state.assetTraces.containsKey(serial)) {
                storeInventoryEngine.recordAssetEvent(state, serial, "INSTALLED", playerName,
                        fp.faceplateId, "Faceplate 6P ponchado " + fp.wiringStandard + " en " + fp.label);
            }
        }
        if ("CABLE_PULLED".equals(nextStatus)) {
            PlayerInventory inv = ctx.inventory();
            if (!CableInventoryHelper.consume(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, playerName, fp.faceplateId)) {
                return new ActionResult(false, CableInventoryHelper.missingMessage(CableInventoryHelper.CableKind.COPPER_RJ45), action);
            }
            String rackPortId = ctx.str("rackPortId");
            String deptPortId = ctx.str("portId");
            if (deptPortId == null || deptPortId.isBlank()) deptPortId = "p1";
            String reqRackId = ctx.str("rackFaceplateId");
            if (reqRackId.isBlank()) reqRackId = ctx.str("idfFaceplateId");
            String targetRackId = ctx.resolveRackFaceplateId(reqRackId, fp.floor);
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
        refreshNetwork(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Faceplate %s (%s) -> %s por %s.",
                state.tickCount, fp.label, faceplateId, nextStatus, playerName));
        return new ActionResult(true, "Faceplate " + fp.label + " actualizado a " + nextStatus + ".", action);
    }

    private ActionResult handleAssignFaceplatePair(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String faceplateId = ctx.str("faceplateId");
        String portId = ctx.str("portId");
        String rackPortId = ctx.str("rackPortId");
        Faceplate fp = state.faceplates.get(faceplateId);
        String reqRackId = ctx.str("rackFaceplateId");
        if (reqRackId.isBlank()) reqRackId = ctx.str("idfFaceplateId");
        String targetRackId = ctx.resolveRackFaceplateId(reqRackId, fp != null ? fp.floor : null);
        Faceplate rackFp = state.faceplates.get(targetRackId);
        FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
        if (fp == null || !"department".equals(fp.role) || fpPort == null || rackFp == null || !rackFp.ports.containsKey(rackPortId)) {
            return new ActionResult(false, "Faceplate o puerto de par inválido.", action);
        }
        boolean inUse = state.faceplates.values().stream()
                .filter(f -> "department".equals(f.role))
                .flatMap(f -> f.ports.values().stream())
                .anyMatch(p -> targetRackId.equals(p.trunkFaceplateId) && rackPortId.equals(p.trunkPortId) && p != fpPort);
        if (inUse) {
            return new ActionResult(false, "El par " + targetRackId + ":" + rackPortId + " ya está asignado a otro Faceplate.", action);
        }
        fpPort.trunkFaceplateId = targetRackId;
        fpPort.trunkPortId = rackPortId;
        refreshNetwork(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Par aplicado: %s:%s <-> %s:%s (%s).",
                state.tickCount, fp.label, portId, targetRackId, rackPortId, playerName));
        return new ActionResult(true, "Par aplicado: " + fp.label + ":" + portId + " ↔ " + targetRackId + ":" + rackPortId + ".", action);
    }

    private ActionResult handleConnectWallTrunk(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String fromId = ctx.str("fromFaceplateId");
        String toId = ctx.str("toFaceplateId");
        Faceplate fpA = state.faceplates.get(fromId);
        Faceplate fpB = state.faceplates.get(toId);
        if (fpA == null || fpB == null || fromId.equals(toId)) {
            return new ActionResult(false, "Faceplate inválido para pasar mazo UTP.", action);
        }
        if (fpA.floor != null && fpB.floor != null && !fpA.floor.equals(fpB.floor)) {
            return new ActionResult(false, "Ambos faceplates deben estar en el mismo piso (" + fpA.floor + ").", action);
        }
        if (fpA.role != null && fpA.role.equals(fpB.role)) {
            return new ActionResult(false, "Conecta un faceplate de departamento con uno de salida en IDF/MDF.", action);
        }
        if ("EMPTY_WALL".equals(fpA.status) || "EMPTY_WALL".equals(fpB.status)) {
            return new ActionResult(false, "Primero abre ambas paredes antes de pasar el cable.", action);
        }
        Faceplate deptFp = "department".equals(fpA.role) ? fpA : fpB;
        Faceplate rackFp = "rack".equals(fpA.role) ? fpA : fpB;
        for (int i = 1; i <= Faceplate.MAX_PORTS; i++) {
            String pid = "p" + i;
            boolean rackPortInUse = state.faceplates.values().stream()
                    .filter(f -> "department".equals(f.role) && !f.faceplateId.equals(deptFp.faceplateId))
                    .flatMap(f -> f.ports.values().stream())
                    .anyMatch(p -> rackFp.faceplateId.equals(p.trunkFaceplateId) && pid.equals(p.trunkPortId));
            if (rackPortInUse) {
                return new ActionResult(false, "El par " + rackFp.label + ":" + pid + " ya está asignado a otro Faceplate.", action);
            }
        }
        PlayerInventory inv = ctx.inventory();
        if (!CableInventoryHelper.consume(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, playerName, deptFp.faceplateId)) {
            return new ActionResult(false, CableInventoryHelper.missingMessage(CableInventoryHelper.CableKind.COPPER_RJ45), action);
        }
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
        refreshNetwork(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Mazo UTP pasado: %s <-> %s (%s).",
                state.tickCount, deptFp.label, rackFp.label, playerName));
        return new ActionResult(true, "Mazo UTP conectado: " + deptFp.label + " ↔ " + rackFp.label + ". Poncha ambos lados.", action);
    }

    private ActionResult handleConnectDeviceFaceplate(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String faceplateId = ctx.str("faceplateId");
        String portId = ctx.str("portId");
        String deviceId = ctx.str("deviceId");
        Faceplate fp = state.faceplates.get(faceplateId);
        DeviceState dev = state.devices.get(deviceId);
        if (fp == null || dev == null) {
            return new ActionResult(false, "Faceplate o dispositivo no encontrado.", action);
        }
        if (!"INSTALLED".equals(fp.status)) {
            return new ActionResult(false, "El Faceplate " + fp.label + " aún no está instalado.", action);
        }
        long occupied = fp.ports.values().stream().filter(p -> p.deviceId != null).count();
        if (occupied >= Faceplate.MAX_PORTS) {
            return new ActionResult(false, "Capacidad máxima alcanzada (6/6 puertos) en " + fp.label + ". Instala otro Faceplate.", action);
        }
        FaceplatePort fpPort = fp.ports.get(portId);
        if (fpPort == null) {
            return new ActionResult(false, "Puerto inválido (solo p1..p6): " + portId, action);
        }
        if (fpPort.deviceId != null) {
            return new ActionResult(false, "El puerto " + portId + " de " + fp.label + " ya está ocupado por " + fpPort.deviceId, action);
        }
        if (fpPort.cableHealth <= 0) {
            return new ActionResult(false, "El cable en " + fp.label + ":" + portId + " está dañado (cableHealth=0).", action);
        }
        boolean wasAlreadyAttached = false;
        for (Faceplate other : state.faceplates.values()) {
            if (!"department".equals(other.role)) continue;
            for (FaceplatePort op : other.ports.values()) {
                if (deviceId.equals(op.deviceId)) {
                    op.deviceId = null;
                    op.connectedTo = null;
                    op.cableAttached = false;
                    wasAlreadyAttached = true;
                }
            }
        }
        NetInterface eth0 = dev.interfaces.get("eth0");
        boolean cableInHand = wasAlreadyAttached || fpPort.cableAttached || (eth0 != null && eth0.cableAttached);
        PlayerInventory inv = ctx.inventory();
        if (!cableInHand) {
            if (!CableInventoryHelper.consume(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, playerName, fp.label + ":" + portId)) {
                return new ActionResult(false, CableInventoryHelper.missingMessage(CableInventoryHelper.CableKind.COPPER_RJ45), action);
            }
        }
        fpPort.deviceId = deviceId;
        fpPort.connectedTo = deviceId + ":eth0";
        fpPort.cableAttached = true;
        if (eth0 != null) {
            eth0.cableAttached = false;
        }
        refreshNetwork(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s conectado a %s:%s (%s).",
                state.tickCount, deviceId, fp.label, portId, playerName));
        return new ActionResult(true, deviceId + " conectado a " + fp.label + ":" + portId + ".", action);
    }

    private ActionResult handleDisconnectDeviceFaceplate(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String faceplateId = ctx.str("faceplateId");
        String portId = ctx.str("portId");
        Faceplate fp = state.faceplates.get(faceplateId);
        FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
        if (fp == null || fpPort == null || fpPort.deviceId == null) {
            return new ActionResult(false, "No hay dispositivo conectado en ese puerto del Faceplate.", action);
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
        PlayerInventory inv = ctx.inventory();
        CableInventoryHelper.refund(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, playerName);
        refreshNetwork(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s desconectado de %s:%s (%s).",
                state.tickCount, prev, fp.label, portId, playerName));
        return new ActionResult(true, prev + " desconectado de " + fp.label + ":" + portId + ".", action);
    }

    private ActionResult handleUnplugFaceplateCable(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String faceplateId = ctx.str("faceplateId");
        String portId = ctx.str("portId");
        Faceplate fp = state.faceplates.get(faceplateId);
        FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
        if (fp == null || fpPort == null) {
            return new ActionResult(false, "Faceplate o puerto no encontrado.", action);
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
            refreshNetwork(state);
            MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s:%s desconectado de %s; extremo del cable en mano (%s).",
                    state.tickCount, fp.label, portId, prevDevId, playerName));
            return new ActionResult(true, fp.label + ":" + portId + " desconectado. Cable en mano desde " + prevDevId + ":eth0.", action);
        }
        if (fpPort.cableAttached) {
            fpPort.cableAttached = false;
            PlayerInventory inv = ctx.inventory();
            CableInventoryHelper.refund(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, playerName);
            refreshNetwork(state);
            MonitoringEngine.appendEvent(state, String.format("[tick=%d] Cable retirado de %s:%s y guardado en mochila (%s).",
                    state.tickCount, fp.label, portId, playerName));
            return new ActionResult(true, "Cable desconectado de " + fp.label + ":" + portId + " y guardado en mochila.", action);
        }
        return new ActionResult(false, "No hay cable conectado en " + fp.label + ":" + portId + ".", action);
    }

    private ActionResult handlePlugFaceplateCableFromBag(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String faceplateId = ctx.str("faceplateId");
        String portId = ctx.str("portId");
        Faceplate fp = state.faceplates.get(faceplateId);
        FaceplatePort fpPort = fp != null ? fp.ports.get(portId) : null;
        if (fp == null || fpPort == null || !"INSTALLED".equals(fp.status)) {
            return new ActionResult(false, "Faceplate o puerto inválido.", action);
        }
        if (fpPort.deviceId != null || fpPort.cableAttached) {
            return new ActionResult(false, "El puerto " + fp.label + ":" + portId + " ya tiene un cable.", action);
        }
        if (fpPort.cableHealth <= 0) {
            return new ActionResult(false, "El cable interno en " + fp.label + ":" + portId + " está dañado.", action);
        }
        PlayerInventory inv = ctx.inventory();
        if (!CableInventoryHelper.consume(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, playerName, fp.label + ":" + portId)) {
            return new ActionResult(false, CableInventoryHelper.missingMessage(CableInventoryHelper.CableKind.COPPER_RJ45), action);
        }
        fpPort.cableAttached = true;
        return new ActionResult(true, "Cable conectado a " + fp.label + ":" + portId + ". Conecta el otro extremo a la PC.", action);
    }

    private ActionResult handleConnectRackFaceplatePatch(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String rackPortId = ctx.str("rackPortId");
        String patchPortId = ctx.str("patchPortId");
        String reqRackId = ctx.str("rackFaceplateId");
        if (reqRackId.isBlank()) reqRackId = ctx.str("idfFaceplateId");
        String targetRackId = ctx.resolveRackFaceplateId(reqRackId, null);
        Faceplate rackFp = state.faceplates.get(targetRackId);
        if (rackFp == null || !rackFp.ports.containsKey(rackPortId)) {
            return new ActionResult(false, "Puerto de Faceplate inválido: " + targetRackId + ":" + rackPortId, action);
        }

        String reqTargetDevId = ctx.str("targetDeviceId");
        if (reqTargetDevId.isBlank()) {
            String floorPpId = "PP-" + (rackFp.floor != null ? rackFp.floor : "B1") + "-01";
            reqTargetDevId = state.devices.containsKey(floorPpId) ? floorPpId : "PATCH-PANEL-01";
        }
        DeviceState targetDev = state.devices.get(reqTargetDevId);
        if (targetDev == null || !targetDev.interfaces.containsKey(patchPortId)) {
            return new ActionResult(false, "Puerto destino no válido: " + reqTargetDevId + ":" + patchPortId, action);
        }
        NetInterface targetIface = targetDev.interfaces.get(patchPortId);
        boolean isDirectSwitch = "switch".equals(targetDev.type);
        if (isDirectSwitch && !"COPPER_RJ45".equals(targetIface.media)) {
            return new ActionResult(false, "Solo puedes conectar cable UTP a un puerto RJ45 del switch.", action);
        }

        FaceplatePort rackPort = rackFp.ports.get(rackPortId);
        if (rackPort.cableHealth <= 0) {
            return new ActionResult(false, "El puerto " + rackPortId + " de " + targetRackId + " tiene el cable dañado.", action);
        }
        if (rackPort.deviceId != null) {
            return new ActionResult(false, "El puerto " + rackPortId + " de " + targetRackId + " ya está patcheado.", action);
        }
        String targetRef = targetDev.deviceId + ":" + patchPortId;
        boolean targetInUse = state.faceplates.values().stream()
                .filter(f -> "rack".equals(f.role))
                .flatMap(f -> f.ports.values().stream())
                .anyMatch(p -> targetRef.equals(p.connectedTo));
        if (targetInUse) {
            return new ActionResult(false, "El puerto " + targetRef + " ya está ocupado.", action);
        }
        PlayerInventory inv = ctx.inventory();
        if (!rackPort.cableAttached) {
            if (!CableInventoryHelper.consume(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, playerName, targetRackId + ":" + rackPortId)) {
                return new ActionResult(false, CableInventoryHelper.missingMessage(CableInventoryHelper.CableKind.COPPER_RJ45), action);
            }
        }
        rackPort.deviceId = targetDev.deviceId;
        rackPort.connectedTo = targetRef;
        rackPort.cableAttached = true;
        rackPort.directSwitchWarning = isDirectSwitch;
        refreshNetwork(state);
        if (isDirectSwitch) {
            MonitoringEngine.appendEvent(state, String.format("[tick=%d] ADVERTENCIA: %s:%s conectado directo a %s (sin Patch Panel).",
                    state.tickCount, targetRackId, rackPortId, targetRef));
            return new ActionResult(true, targetRackId + ":" + rackPortId + " → " + targetRef + " (Advertencia: conexión directa sin Patch Panel).", action);
        }
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s:%s patcheado a %s (%s).",
                state.tickCount, targetRackId, rackPortId, targetRef, playerName));
        return new ActionResult(true, targetRackId + ":" + rackPortId + " conectado a " + targetRef + ".", action);
    }

    private ActionResult handleDisconnectRackFaceplatePatch(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String rackPortId = ctx.str("rackPortId");
        String reqRackId = ctx.str("rackFaceplateId");
        if (reqRackId.isBlank()) reqRackId = ctx.str("idfFaceplateId");
        String targetRackId = ctx.resolveRackFaceplateId(reqRackId, null);
        Faceplate rackFp = state.faceplates.get(targetRackId);
        FaceplatePort rackPort = rackFp != null ? rackFp.ports.get(rackPortId) : null;
        if (rackFp == null || rackPort == null || rackPort.connectedTo == null) {
            return new ActionResult(false, "Ese puerto de " + targetRackId + " no está patcheado.", action);
        }
        String prevRef = rackPort.connectedTo;
        rackPort.deviceId = null;
        rackPort.connectedTo = null;
        rackPort.cableAttached = false;
        rackPort.directSwitchWarning = false;
        PlayerInventory inv = ctx.inventory();
        CableInventoryHelper.refund(state, inv, CableInventoryHelper.CableKind.COPPER_RJ45, playerName);
        refreshNetwork(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s:%s desconectado de %s (%s).",
                state.tickCount, targetRackId, rackPortId, prevRef, playerName));
        return new ActionResult(true, targetRackId + ":" + rackPortId + " desconectado.", action);
    }

    private void refreshNetwork(WorldState state) {
        state.l1Dirty = true;
        networkEngine.tick(state);
        monitoringEngine.tick(state);
    }
}
