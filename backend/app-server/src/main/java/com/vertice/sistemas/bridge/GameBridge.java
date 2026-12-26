package com.vertice.sistemas.bridge;

import com.vertice.sistemas.engine.economy.ContainerRules;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.hardware.BiosBootEngine;
import com.vertice.sistemas.engine.hardware.CableInventoryHelper;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.hardware.PhysicalLinkService;
import com.vertice.sistemas.engine.hardware.PhysicalLinkService.LinkResult;
import com.vertice.sistemas.engine.network.BackupEngine;
import com.vertice.sistemas.engine.network.L2L3Engine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.engine.network.SiemEngine;
import com.vertice.sistemas.engine.os.OsEngine;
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
    private final L2L3Engine l2l3Engine;
    private final MonitoringEngine monitoringEngine;
    private final HardwareEngine hardwareEngine;
    private final BiosBootEngine biosBootEngine;
    private final BackupEngine backupEngine;
    private final SiemEngine siemEngine;
    private final StoreInventoryEngine storeInventoryEngine;
    private final OsEngine osEngine;
    private final Map<String, DomainActionHandler> domainHandlers = new LinkedHashMap<>();

    public GameBridge(NetworkEngine networkEngine,
                      L2L3Engine l2l3Engine,
                      MonitoringEngine monitoringEngine,
                      HardwareEngine hardwareEngine,
                      BiosBootEngine biosBootEngine,
                      BackupEngine backupEngine,
                      SiemEngine siemEngine,
                      StoreInventoryEngine storeInventoryEngine,
                      OsEngine osEngine,
                      List<DomainActionHandler> handlers) {
        this.networkEngine = networkEngine;
        this.l2l3Engine = l2l3Engine;
        this.monitoringEngine = monitoringEngine;
        this.hardwareEngine = hardwareEngine;
        this.biosBootEngine = biosBootEngine;
        this.backupEngine = backupEngine;
        this.siemEngine = siemEngine;
        this.storeInventoryEngine = storeInventoryEngine;
        this.osEngine = osEngine;
        if (handlers != null) {
            for (DomainActionHandler h : handlers) {
                for (String act : h.supportedActions()) {
                    this.domainHandlers.put(act, h);
                }
            }
        }
    }

    public OsEngine.TerminalResult executeTerminalCommand(WorldState state, String deviceId, String command) {
        OsEngine.TerminalResult termRes = osEngine.executeCommand(state, deviceId, command);
        if (termRes.stateChanged()) {
            state.l1Dirty = true;
            monitoringEngine.tick(state);
        }
        return termRes;
    }

    public TraceResult navigateUrl(WorldState state, String sourceDeviceId, String url) {
        TraceResult res = l2l3Engine.navigateUrl(state, sourceDeviceId, url);
        monitoringEngine.tick(state);
        return res;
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

        ensureCarts(state);
        PlayerInventory actorInv = state.playerInventories != null ? state.playerInventories.get(playerId) : null;
        if (actorInv != null) {
            KitPrivilegePolicy.syncPrivileges(actorInv);
        }
        KitPrivilegePolicy.KitPrivilege requiredPriv = KitPrivilegePolicy.requiredPrivilegeForAction(action);
        String equipped = actorInv != null ? actorInv.equippedAccessory : null;
        if (requiredPriv != null && !KitPrivilegePolicy.hasPrivilege(equipped, requiredPriv)) {
            return new ActionResult(
                    false,
                    "Requiere equipar " + KitPrivilegePolicy.requiredKitLabel(requiredPriv) + " para " + action + ".",
                    action
            );
        }

        ActionResult result = dispatchAction(state, lockManager, playerId, playerName, action, payload);
        if (result.ok() && !NON_L1_ACTIONS.contains(action)) {
            state.l1Dirty = true;
            networkEngine.recomputeL1Links(state);
            l2l3Engine.recomputeStp(state);
        }
        return result;
    }

    private static final Set<String> NON_L1_ACTIONS = Set.of(
            "MOVE_PLAYER", "GRAB_CART", "DROP_CART", "EQUIP_ACCESSORY",
            "PICKUP_ASSET", "PURCHASE_ORDER", "PICKUP_DOCK_ORDER",
            "STORE_TO_WAREHOUSE", "DISPOSE_ASSET", "MARK_FOR_DISPOSAL", "COLLECT_EWASTE"
    );

    private ActionResult dispatchAction(WorldState state, DeviceLockManager lockManager,
                                        String playerId, String playerName,
                                        String action, Map<String, Object> payload) {
        DomainActionHandler handler = domainHandlers.get(action);
        if (handler != null) {
            return handler.handle(new ActionContext(state, lockManager, playerId, playerName, action, payload, this));
        }
        return switch (action) {
            case "MOVE_PLAYER" -> {
                String floor = str(payload, "floor");
                double x = payload.get("x") instanceof Number n ? n.doubleValue() : 50.0;
                double y = payload.get("y") instanceof Number n ? n.doubleValue() : 50.0;
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (!floor.isBlank()) inv.floor = floor;
                inv.x = Math.max(5.0, Math.min(95.0, x));
                inv.y = Math.max(8.0, Math.min(92.0, y));
                if (inv.pushingCartId != null && state.carts.containsKey(inv.pushingCartId)) {
                    CartUnit cart = state.carts.get(inv.pushingCartId);
                    cart.floor = inv.floor;
                    int rows = "B1".equals(inv.floor) ? 32 : 24;
                    int tx = payload.get("tx") instanceof Number n ? n.intValue() : (int) Math.floor((inv.x / 100.0) * 40.0);
                    int ty = payload.get("ty") instanceof Number n ? n.intValue() : (int) Math.floor((inv.y / 100.0) * rows);
                    cart.tx = Math.max(1, Math.min(38, tx));
                    cart.ty = Math.max(1, Math.min(rows - 2, ty));
                }
                yield new ActionResult(true, "Movido a " + inv.floor, action);
            }
            case "EQUIP_ACCESSORY" -> {
                String accId = str(payload, "accessoryId");
                boolean forceEquip = payload.get("forceEquip") instanceof Boolean b && b;
                PlayerInventory inv = getOrCreateInventory(state, playerId, playerName);
                if (accId.isBlank() || (!forceEquip && accId.equals(inv.equippedAccessory))) {
                    String prev = inv.equippedAccessory;
                    inv.equippedAccessory = null;
                    KitPrivilegePolicy.syncPrivileges(inv);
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
                KitPrivilegePolicy.syncPrivileges(inv);
                yield new ActionResult(true, "Accesorio equipado: " + accId, action);
            }
            default -> new ActionResult(false, "Acción desconocida: " + action, action);
        };
    }


    PlayerInventory getOrCreateInventory(WorldState state, String playerId, String playerName) {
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
            seedStarterItems(state, inv, playerName);
            return inv;
        });
    }

    private void seedStarterItems(WorldState state, PlayerInventory inv, String playerName) {
        seedStarterStack(state, inv, playerName, "cable-cat6", "Cable Patch Cat6 2m", "patchCable", 6, "SN-INIT-CAT6-");
        seedStarterStack(state, inv, playerName, "cable-fiber", "Jumper Fibra LC OM3", "fiberJumper", 6, "SN-INIT-FIB-");
        seedStarterStack(state, inv, playerName, "cable-c13", "Cable Poder IEC C13", "powerCable", 10, "SN-INIT-C13-");
        seedStarterStack(state, inv, playerName, "breaker-20a", "Pastilla Termomagnética 20A", "breaker", 3, "SN-INIT-BRK-");
    }

    private void seedStarterStack(
            WorldState state,
            PlayerInventory inv,
            String playerName,
            String sku,
            String name,
            String slot,
            int qty,
            String prefix
    ) {
        for (int i = 0; i < qty; i++) {
            String serial = StoreInventoryEngine.nextUniqueSerial(state, prefix);
            AssetTrace t = new AssetTrace(serial, sku, name, slot, 1, "INIT");
            t.status = "EN_MOCHILA";
            t.currentLocation = "Mochila (" + playerName + ")";
            t.history.add(new AssetEvent(state.tickCount, "INIT", playerName, t.currentLocation, "Equipo inicial"));
            state.assetTraces.put(serial, t);
            inv.bagSerials.add(serial);
        }
    }

    String resolveRackFaceplateId(WorldState state, String requestedId, String floor) {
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

    String computeDeskPcId(String dept, int tx, int ty) {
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

    private void ensureCarts(WorldState state) {
        if (state.carts == null) state.carts = new LinkedHashMap<>();
        if (!state.carts.isEmpty()) {
            int[][] slots = {{37, 1}, {37, 2}, {37, 3}, {37, 4}};
            int idx = 0;
            for (CartUnit c : state.carts.values()) {
                int[] s = slots[Math.min(idx++, slots.length - 1)];
                boolean legacySpot = ("B1".equals(c.floor) && ((c.ty == 20 || c.ty == 12) && c.tx >= 20 && c.tx <= 23))
                        || ("B1".equals(c.floor) && c.tx == 36 && (c.ty == 1 || c.ty == 2));
                if (legacySpot && c.pushedByPlayerId == null && c.serials.isEmpty() && c.deviceIds.isEmpty()) {
                    c.tx = s[0];
                    c.ty = s[1];
                }
            }
            return;
        }
        state.carts.put("CART-01", new CartUnit("CART-01", "C1", "#38bdf8", "B1", 37, 1));
        state.carts.put("CART-02", new CartUnit("CART-02", "C2", "#4ade80", "B1", 37, 2));
        state.carts.put("CART-03", new CartUnit("CART-03", "C3", "#f59e0b", "B1", 37, 3));
        state.carts.put("CART-04", new CartUnit("CART-04", "C4", "#c084fc", "B1", 37, 4));
    }

    private boolean isCartInDropZone(CartUnit c) {
        return c.tx >= 37 && c.tx <= 38 && c.ty >= 1 && c.ty <= 4;
    }

    CartUnit resolveAccessibleCart(WorldState state, PlayerInventory inv, String requestedCartId) {
        if (state.carts == null || state.carts.isEmpty()) return null;
        if (requestedCartId != null && !requestedCartId.isBlank()) {
            CartUnit c = state.carts.get(requestedCartId);
            if (c == null) return null;
            if (inv.playerId != null && inv.playerId.equals(c.pushedByPlayerId)) return c;
            if (inv.floor != null && inv.floor.equals(c.floor) && isCartInDropZone(c)) return c;
            int rows = "B1".equals(inv.floor) ? 32 : 24;
            double ptx = (inv.x / 100.0) * 40.0;
            double pty = (inv.y / 100.0) * rows;
            if (inv.floor != null && inv.floor.equals(c.floor) && Math.hypot((c.tx + 0.5) - ptx, (c.ty + 0.5) - pty) <= 4.0) return c;
            return null;
        }
        if (inv.pushingCartId != null && state.carts.containsKey(inv.pushingCartId)) {
            return state.carts.get(inv.pushingCartId);
        }
        for (CartUnit c : state.carts.values()) {
            if (inv.floor != null && inv.floor.equals(c.floor) && isCartInDropZone(c)) return c;
        }
        return null;
    }


    String placeUnmountedFurniture(
            WorldState state,
            PlayerInventory inv,
            String playerName,
            String cartId,
            AssetTrace t
    ) {
        CartUnit cart = resolveAccessibleCart(state, inv, cartId);
        if (cart != null && "OK".equals(ContainerRules.checkCartUnitCapacity(state, cart, t.serial, null))) {
            t.status = "EN_CARRITO";
            t.currentLocation = "Diablito " + cart.label + " · " + cart.floor;
            t.history.add(new AssetEvent(state.tickCount, "UNMOUNT", playerName, t.currentLocation, "Desmontado a Diablito " + cart.label));
            state.assetTraces.put(t.serial, t);
            if (!cart.serials.contains(t.serial)) cart.serials.add(t.serial);
            return "Diablito " + cart.label;
        }
        if (inv.handsDeviceId == null) {
            t.status = "EN_MANO";
            t.currentLocation = "Manos de " + playerName;
            t.history.add(new AssetEvent(state.tickCount, "UNMOUNT", playerName, t.currentLocation, "Desmontado a Manos"));
            state.assetTraces.put(t.serial, t);
            inv.handsDeviceId = t.serial;
            return "Manos";
        }
        return null;
    }

    String consumeFurnitureFromHands(
            WorldState state,
            PlayerInventory inv,
            String playerName,
            String requiredSlot,
            String locationLabel
    ) {
        if (inv.handsDeviceId != null) {
            AssetTrace handsTrace = state.assetTraces.get(inv.handsDeviceId);
            if (handsTrace != null && requiredSlot.equals(handsTrace.slot)) {
                String ser = inv.handsDeviceId;
                inv.handsDeviceId = null;
                storeInventoryEngine.recordAssetEvent(state, ser, "INSTALLED", playerName, locationLabel, "Construido desde Manos en " + locationLabel);
                return ser;
            }
        }
        return null;
    }

    private String str(Map<String, Object> payload, String key) {
        if (payload == null) return "";
        Object val = payload.get(key);
        return val != null ? val.toString() : "";
    }
}
