package com.vertice.sistemas.bridge;

import com.vertice.sistemas.bridge.GameBridge.ActionResult;
import com.vertice.sistemas.engine.economy.ContainerRules;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Component
public class InventoryActionHandler implements DomainActionHandler {

    private static final Set<String> ACTIONS = Set.of(
            "PURCHASE_ORDER", "PICKUP_ASSET", "PICKUP_DOCK_ORDER", "STORE_TO_WAREHOUSE",
            "DISPOSE_ASSET", "MARK_FOR_DISPOSAL", "COLLECT_EWASTE",
            "GRAB_CART", "DROP_CART", "TRANSFER_ASSET"
    );

    private final StoreInventoryEngine storeInventoryEngine;

    public InventoryActionHandler(StoreInventoryEngine storeInventoryEngine) {
        this.storeInventoryEngine = storeInventoryEngine;
    }

    @Override
    public Set<String> supportedActions() {
        return ACTIONS;
    }

    @Override
    public ActionResult handle(ActionContext ctx) {
        return switch (ctx.action()) {
            case "PURCHASE_ORDER" -> handlePurchaseOrder(ctx);
            case "PICKUP_ASSET" -> handlePickupAsset(ctx);
            case "PICKUP_DOCK_ORDER" -> handlePickupDockOrder(ctx);
            case "STORE_TO_WAREHOUSE" -> handleStoreToWarehouse(ctx);
            case "DISPOSE_ASSET" -> handleDisposeAsset(ctx);
            case "MARK_FOR_DISPOSAL" -> handleMarkForDisposal(ctx);
            case "COLLECT_EWASTE" -> handleCollectEwaste(ctx);
            case "GRAB_CART" -> handleGrabCart(ctx);
            case "DROP_CART" -> handleDropCart(ctx);
            case "TRANSFER_ASSET" -> handleTransferAsset(ctx);
            default -> new ActionResult(false, "Acción de inventario desconocida: " + ctx.action(), ctx.action());
        };
    }

    @SuppressWarnings("unchecked")
    private ActionResult handlePurchaseOrder(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        List<Map<String, Object>> items = ctx.payload().get("items") instanceof List<?> list
                ? (List<Map<String, Object>>) list
                : List.of();
        String res = storeInventoryEngine.purchaseOrder(state, playerName, items);
        if (!res.startsWith("OK:")) {
            return new ActionResult(false, res, action);
        }
        String orderId = res.substring(3);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Orden %s pagada por %s.", state.tickCount, orderId, playerName));
        return new ActionResult(true, "Orden " + orderId + " pagada. En tránsito al Almacén B1.", action);
    }

    private ActionResult handlePickupAsset(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String serial = ctx.str("serial");
        AssetTrace trace = state.assetTraces.get(serial);
        PlayerInventory inv = ctx.inventory();
        if (trace != null && "monitor".equals(trace.slot)) {
            if (inv.handsDeviceId != null) {
                return new ActionResult(false, "Tus manos ya están ocupadas cargando " + inv.handsDeviceId + ".", action);
            }
            String res = storeInventoryEngine.pickupAsset(state, serial, playerName);
            if (!"OK".equals(res)) return new ActionResult(false, res, action);
            inv.handsDeviceId = serial;
            storeInventoryEngine.recordAssetEvent(state, serial, "IN_HANDS", playerName, "Manos de " + playerName, "Monitor cargado en manos");
            return new ActionResult(true, "Monitor " + serial + " cargado en manos.", action);
        }
        if (trace != null && "pc".equals(trace.slot)) {
            if (inv.handsDeviceId != null) {
                return new ActionResult(false, "Tus manos ya están ocupadas cargando " + inv.handsDeviceId + ".", action);
            }
            String res = storeInventoryEngine.pickupAsset(state, serial, playerName);
            if (!"OK".equals(res)) return new ActionResult(false, res, action);
            storeInventoryEngine.recordAssetEvent(state, serial, "IN_HANDS", playerName, "Manos de " + playerName, "Gabinete cargado en manos");
            String devId = createCustomPcInHands(state);
            inv.handsDeviceId = devId;
            return new ActionResult(true, "Gabinete " + devId + " cargado en manos. Llévalo a la mesa de mantenimiento para armarlo o a una mesa.", action);
        }
        if (trace != null && ContainerRules.sizeForSlot(trace.slot) == ContainerRules.ItemSize.LARGE) {
            if (inv.handsDeviceId == null) {
                String res = storeInventoryEngine.pickupAsset(state, serial, playerName);
                if (!"OK".equals(res)) return new ActionResult(false, res, action);
                inv.handsDeviceId = serial;
                storeInventoryEngine.recordAssetEvent(state, serial, "IN_HANDS", playerName, "Manos de " + playerName, "Recogido en manos");
                return new ActionResult(true, trace.name + " cargado en manos.", action);
            }
            CartUnit targetCart = ctx.bridge().resolveAccessibleCart(state, inv, ctx.str("cartId"));
            if (targetCart == null) {
                return new ActionResult(false, "Manos ocupadas y no hay ningún Diablito accesible cerca o en la zona de descarga.", action);
            }
            String cartCap = ContainerRules.checkCartUnitCapacity(state, targetCart, serial, null);
            if (!"OK".equals(cartCap)) {
                return new ActionResult(false, "Manos ocupadas y " + cartCap.replace("ERROR: ", ""), action);
            }
            String res = storeInventoryEngine.pickupAsset(state, serial, playerName);
            if (!"OK".equals(res)) return new ActionResult(false, res, action);
            if (!targetCart.serials.contains(serial)) targetCart.serials.add(serial);
            storeInventoryEngine.recordAssetEvent(state, serial, "IN_CART", playerName,
                    "Diablito " + targetCart.label + " · " + targetCart.floor, "Cargado a Diablito " + targetCart.label);
            return new ActionResult(true, trace.name + " cargado al Diablito " + targetCart.label + ".", action);
        }
        String bagCap = ContainerRules.checkBagCapacity(state, inv, serial);
        if (!"OK".equals(bagCap)) {
            return new ActionResult(false, bagCap, action);
        }
        String res = storeInventoryEngine.pickupAsset(state, serial, playerName);
        if (!"OK".equals(res)) {
            return new ActionResult(false, res, action);
        }
        if (!inv.bagSerials.contains(serial)) {
            inv.bagSerials.add(serial);
        }
        return new ActionResult(true, "Pieza " + serial + " recogida en mochila.", action);
    }

    private ActionResult handlePickupDockOrder(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String orderId = ctx.str("orderId");
        StoreOrder targetOrder = state.storeOrders.stream()
                .filter(o -> orderId.equals(o.orderId) && "ENTREGADO_ANDEN".equals(o.status))
                .findFirst().orElse(null);
        if (targetOrder == null) {
            return new ActionResult(false, "Pedido no encontrado en el Andén de Descarga.", action);
        }
        PlayerInventory inv = ctx.inventory();
        int picked = 0;
        for (AssetTrace t : state.assetTraces.values()) {
            if (!targetOrder.orderId.equals(t.orderId) || !"EN_ANDEN".equals(t.status)) continue;
            boolean isHeavy = "monitor".equals(t.slot) || "pc".equals(t.slot);
            if (isHeavy) {
                if (inv.handsDeviceId != null) continue;
                if (!"OK".equals(storeInventoryEngine.pickupAsset(state, t.serial, playerName))) continue;
                if ("pc".equals(t.slot)) {
                    String devId = createCustomPcInHands(state);
                    inv.handsDeviceId = devId;
                    storeInventoryEngine.recordAssetEvent(state, t.serial, "IN_HANDS", playerName, "Manos de " + playerName, "Gabinete recogido del Andén B1");
                } else {
                    inv.handsDeviceId = t.serial;
                    storeInventoryEngine.recordAssetEvent(state, t.serial, "IN_HANDS", playerName, "Manos de " + playerName, "Monitor recogido del Andén B1");
                }
                picked++;
            } else {
                String bagCap = ContainerRules.checkBagCapacity(state, inv, t.serial);
                if (!"OK".equals(bagCap)) continue;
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
            return new ActionResult(false, "No hay espacio en tus manos o mochila para recoger más ítems de " + targetOrder.orderId + ".", action);
        }
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s recogió %d ítem(s) de %s en Andén B1.",
                state.tickCount, playerName, picked, targetOrder.orderId));
        return new ActionResult(true, "Recogiste " + picked + " ítem(s) de " + targetOrder.orderId + ". Llévalos al Almacén.", action);
    }

    private String createCustomPcInHands(WorldState state) {
        long count = state.devices.values().stream().filter(d -> "pc".equals(d.type)).count() + 1;
        String devId = String.format("PC-CUSTOM-%02d", count);
        while (state.devices.containsKey(devId)) {
            count++;
            devId = String.format("PC-CUSTOM-%02d", count);
        }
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
        return devId;
    }

    private ActionResult handleStoreToWarehouse(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String serial = ctx.str("serial");
        String shelfCode = ctx.str("shelfCode");
        String preferredShelf = shelfCode.isBlank() ? null : shelfCode;
        PlayerInventory inv = ctx.inventory();
        int stored = 0;
        String lastErr = null;
        if (!serial.isBlank()) {
            boolean fromBag = inv.bagSerials.remove(serial);
            boolean fromHands = serial.equals(inv.handsDeviceId);
            if (fromBag || fromHands) {
                if (fromHands) inv.handsDeviceId = null;
                String res = storeInventoryEngine.storeToWarehouse(state, serial, playerName, preferredShelf);
                if ("OK".equals(res)) {
                    stored++;
                } else {
                    lastErr = res;
                    if (fromHands) inv.handsDeviceId = serial;
                    if (fromBag) inv.bagSerials.add(serial);
                }
            }
        } else {
            if (inv.handsDeviceId != null && state.assetTraces.containsKey(inv.handsDeviceId)) {
                String hs = inv.handsDeviceId;
                inv.handsDeviceId = null;
                String res = storeInventoryEngine.storeToWarehouse(state, hs, playerName, preferredShelf);
                if ("OK".equals(res)) stored++;
                else {
                    lastErr = res;
                    inv.handsDeviceId = hs;
                }
            }
            List<String> toStore = new ArrayList<>(inv.bagSerials);
            for (String s : toStore) {
                AssetTrace t = state.assetTraces.get(s);
                if (t != null && ("EN_MANO".equals(t.status) || "EN_MOCHILA".equals(t.status))) {
                    inv.bagSerials.remove(s);
                    String res = storeInventoryEngine.storeToWarehouse(state, s, playerName, preferredShelf);
                    if ("OK".equals(res)) stored++;
                    else {
                        lastErr = res;
                        inv.bagSerials.add(s);
                    }
                }
            }
        }
        if (stored == 0) {
            return new ActionResult(false, lastErr != null ? lastErr : "No llevas piezas nuevas para guardar en el Almacén.", action);
        }
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] PASO A ALMACÉN: %s guardó %d ítem(s) en Almacén B1.",
                state.tickCount, playerName, stored));
        return new ActionResult(true, "PASO A ALMACÉN: " + stored + " ítem(s) guardados en Almacén B1.", action);
    }

    private ActionResult handleDisposeAsset(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String serial = ctx.str("serial");
        String res = storeInventoryEngine.disposeAsset(state, serial, playerName);
        if (!"OK".equals(res)) {
            return new ActionResult(false, res, action);
        }
        PlayerInventory inv = ctx.inventory();
        if (serial.equals(inv.handsDeviceId)) inv.handsDeviceId = null;
        inv.bagSerials.remove(serial);
        if (state.carts != null) {
            state.carts.values().forEach(c -> c.serials.remove(serial));
        }
        if (state.ewasteBin != null && state.ewasteBin.serials != null) {
            state.ewasteBin.serials.remove(serial);
        }
        state.workbench.partsTraySerials.remove(serial);
        return new ActionResult(true, "Pieza " + serial + " enviada a Bajas (E-Waste).", action);
    }

    private ActionResult handleMarkForDisposal(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String serial = ctx.str("serial");
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace == null) return new ActionResult(false, "Artículo no encontrado.", action);
        if (!"EN_ALMACEN".equals(trace.status)) {
            return new ActionResult(false, "Deja primero el artículo en un anaquel del Almacén para que lo recoja el Almacenista #2.", action);
        }
        trace.markedForDisposal = true;
        return new ActionResult(true, trace.name + " marcado para E-Waste — Almacenista #2 lo llevará al contenedor.", action);
    }

    private ActionResult handleCollectEwaste(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        boolean simulate = Boolean.TRUE.equals(ctx.payload().get("simulate"));
        if (!simulate && (state.ewasteBin == null || state.ewasteBin.serials.isEmpty())) {
            return new ActionResult(false, "El contenedor E-Waste está vacío.", action);
        }
        if (!"IDLE".equals(state.ewasteCollector.status)) {
            return new ActionResult(false, "El recolector E-Waste ya está en camino.", action);
        }
        state.ewasteCollector.status = "ARRIVING";
        state.ewasteCollector.phaseProgress = 0;
        return new ActionResult(true, simulate ? "Simulación de recolección E-Waste iniciada." : "Recolector E-Waste solicitado al estacionamiento B1.", action);
    }

    private ActionResult handleGrabCart(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerId = ctx.playerId();
        PlayerInventory inv = ctx.inventory();
        if (inv.pushingCartId != null && state.carts.containsKey(inv.pushingCartId)) {
            return new ActionResult(false, "Ya estás empujando " + inv.pushingCartId + ". Suéltalo con [R] primero.", action);
        }
        String reqId = ctx.str("cartId");
        int rows = "B1".equals(inv.floor) ? 32 : 24;
        double ptx = ctx.payload().get("tx") instanceof Number n ? n.doubleValue() : (inv.x / 100.0) * 40.0;
        double pty = ctx.payload().get("ty") instanceof Number n ? n.doubleValue() : (inv.y / 100.0) * rows;
        CartUnit chosen = null;
        double bestDist = Double.MAX_VALUE;
        for (CartUnit c : state.carts.values()) {
            if (!reqId.isBlank() && !reqId.equals(c.cartId)) continue;
            if (!inv.floor.equals(c.floor) || c.pushedByPlayerId != null) continue;
            double d = Math.hypot((c.tx + 0.5) - ptx, (c.ty + 0.5) - pty);
            if (d <= 4.0 && d < bestDist) {
                bestDist = d;
                chosen = c;
            }
        }
        if (chosen == null) {
            return new ActionResult(false, "No hay ningún diablito libre cerca para empujar.", action);
        }
        chosen.pushedByPlayerId = playerId;
        inv.pushingCartId = chosen.cartId;
        return new ActionResult(true, "Empujando Diablito " + chosen.label + " (" + chosen.cartId + ").", action);
    }

    private ActionResult handleDropCart(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        PlayerInventory inv = ctx.inventory();
        if (inv.pushingCartId == null || !state.carts.containsKey(inv.pushingCartId)) {
            return new ActionResult(false, "No estás empujando ningún diablito.", action);
        }
        CartUnit cart = state.carts.get(inv.pushingCartId);
        int rows = "B1".equals(inv.floor) ? 32 : 24;
        int tx = ctx.payload().get("tx") instanceof Number n ? n.intValue() : (int) Math.floor((inv.x / 100.0) * 40.0);
        int ty = ctx.payload().get("ty") instanceof Number n ? n.intValue() : (int) Math.floor((inv.y / 100.0) * rows);
        tx = Math.max(1, Math.min(38, tx));
        ty = Math.max(1, Math.min(rows - 2, ty));
        if (tx >= 36 && tx <= 37 && ty >= 1 && ty <= 5) {
            int chosenRow = Math.max(1, Math.min(4, ty));
            final int checkRow = chosenRow;
            boolean chosenBusy = state.carts.values().stream()
                    .anyMatch(c -> !c.cartId.equals(cart.cartId) && inv.floor.equals(c.floor) && c.pushedByPlayerId == null && c.tx == 37 && c.ty == checkRow);
            if (chosenBusy) {
                for (int r = 1; r <= 4; r++) {
                    final int rr = r;
                    boolean busy = state.carts.values().stream()
                            .anyMatch(c -> !c.cartId.equals(cart.cartId) && inv.floor.equals(c.floor) && c.pushedByPlayerId == null && c.tx == 37 && c.ty == rr);
                    if (!busy) {
                        chosenRow = r;
                        break;
                    }
                }
            }
            tx = 37;
            ty = chosenRow;
        }
        cart.floor = inv.floor;
        cart.tx = tx;
        cart.ty = ty;
        cart.pushedByPlayerId = null;
        inv.pushingCartId = null;
        return new ActionResult(true, "Diablito " + cart.label + " estacionado en " + cart.floor + " (" + cart.tx + "," + cart.ty + ").", action);
    }

    private ActionResult handleTransferAsset(ActionContext ctx) {
        WorldState state = ctx.state();
        String action = ctx.action();
        String playerName = ctx.playerName();
        String from = ctx.str("from").toUpperCase();
        String to = ctx.str("to").toUpperCase();
        String serial = ctx.str("serial");
        String deviceId = ctx.str("deviceId");
        String shelfCode = ctx.str("shelfCode");
        String cartId = ctx.str("cartId");
        String toCartId = ctx.str("toCartId");
        PlayerInventory inv = ctx.inventory();

        if (!deviceId.isBlank()) {
            return transferHeavyDevice(ctx, state, inv, action, from, to, deviceId, cartId, toCartId);
        }
        if (serial.isBlank()) {
            return new ActionResult(false, "Falta serial o deviceId para transferir.", action);
        }
        CartUnit srcCart = "CART".equals(from) ? ctx.bridge().resolveAccessibleCart(state, inv, cartId) : null;
        if ("CART".equals(from) && srcCart == null) {
            return new ActionResult(false, "No hay ningún diablito origen accesible en esta zona.", action);
        }
        CartUnit dstCart = "CART".equals(to) ? ctx.bridge().resolveAccessibleCart(state, inv, toCartId.isBlank() ? cartId : toCartId) : null;
        if ("CART".equals(to) && dstCart == null) {
            return new ActionResult(false, "No hay ningún diablito destino accesible en esta zona.", action);
        }
        boolean moveAll = Boolean.TRUE.equals(ctx.payload().get("moveAll"));
        List<String> serialBatch = new ArrayList<>();
        if (moveAll && !"HANDS".equals(to)) {
            AssetTrace refTrace = state.assetTraces.get(serial);
            String matchSku = refTrace != null && refTrace.sku != null && !refTrace.sku.isBlank()
                    ? refTrace.sku : (refTrace != null ? refTrace.slot : null);
            if ("BAG".equals(from)) {
                for (String s : new ArrayList<>(inv.bagSerials)) {
                    AssetTrace t = state.assetTraces.get(s);
                    String k = t != null && t.sku != null && !t.sku.isBlank() ? t.sku : (t != null ? t.slot : null);
                    if (matchSku != null && matchSku.equals(k)) serialBatch.add(s);
                }
            } else if ("CART".equals(from) && srcCart != null) {
                for (String s : new ArrayList<>(srcCart.serials)) {
                    AssetTrace t = state.assetTraces.get(s);
                    String k = t != null && t.sku != null && !t.sku.isBlank() ? t.sku : (t != null ? t.slot : null);
                    if (matchSku != null && matchSku.equals(k)) serialBatch.add(s);
                }
            } else if ("WAREHOUSE".equals(from)) {
                for (AssetTrace t : new ArrayList<>(state.assetTraces.values())) {
                    if (!"EN_ALMACEN".equals(t.status)) continue;
                    if (!shelfCode.isBlank() && !shelfCode.equals(t.shelfCode)) continue;
                    String k = t.sku != null && !t.sku.isBlank() ? t.sku : t.slot;
                    if (matchSku != null && matchSku.equals(k)) serialBatch.add(t.serial);
                }
            }
        }
        if (serialBatch.isEmpty()) serialBatch.add(serial);

        int movedCount = 0;
        String lastErr = null;
        for (String ser : serialBatch) {
            String res = transferSingleSerial(state, inv, playerName, from, to, ser, shelfCode, srcCart, dstCart);
            if ("OK".equals(res)) {
                movedCount++;
            } else {
                lastErr = res;
                break;
            }
        }
        if (movedCount == 0) {
            return new ActionResult(false, lastErr != null ? lastErr : "No se pudo transferir.", action);
        }
        return new ActionResult(true, movedCount > 1
                ? movedCount + " unidades movidas de " + from + " a " + to + "."
                : serial + " movido de " + from + " a " + to + ".", action);
    }

    private ActionResult transferHeavyDevice(
            ActionContext ctx, WorldState state, PlayerInventory inv, String action,
            String from, String to, String deviceId, String cartId, String toCartId
    ) {
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) return new ActionResult(false, "Dispositivo no encontrado: " + deviceId, action);
        if (dev.powered) return new ActionResult(false, "Apaga " + deviceId + " antes de moverlo.", action);

        if ("WORKBENCH".equals(from)) {
            if (!deviceId.equals(state.workbench.assemblySlotDeviceId)) {
                return new ActionResult(false, deviceId + " no está en la mesa.", action);
            }
            if ("CART".equals(to)) {
                CartUnit cart = ctx.bridge().resolveAccessibleCart(state, inv, toCartId.isBlank() ? cartId : toCartId);
                if (cart == null) return new ActionResult(false, "No hay ningún diablito en esta zona.", action);
                String cap = ContainerRules.checkCartUnitCapacity(state, cart, null, deviceId);
                if (!"OK".equals(cap)) return new ActionResult(false, cap, action);
                state.workbench.assemblySlotDeviceId = null;
                dev.mountingState = "IN_CART";
                dev.vgaConnected = false;
                if (!cart.deviceIds.contains(deviceId)) cart.deviceIds.add(deviceId);
                return new ActionResult(true, deviceId + " pasado de la mesa a Diablito " + cart.label + ".", action);
            } else if ("HANDS".equals(to)) {
                if (inv.handsDeviceId != null) return new ActionResult(false, "Manos ocupadas con " + inv.handsDeviceId + ".", action);
                state.workbench.assemblySlotDeviceId = null;
                dev.mountingState = "IN_HANDS";
                dev.vgaConnected = false;
                inv.handsDeviceId = deviceId;
                return new ActionResult(true, deviceId + " levantado a Manos.", action);
            }
        } else if ("CART".equals(from)) {
            CartUnit srcCart = ctx.bridge().resolveAccessibleCart(state, inv, cartId);
            if (srcCart == null || !srcCart.deviceIds.contains(deviceId)) {
                return new ActionResult(false, deviceId + " no está en un diablito accesible.", action);
            }
            if ("WORKBENCH".equals(to)) {
                if (state.workbench.assemblySlotDeviceId != null) {
                    return new ActionResult(false, "La mesa ya está ocupada con " + state.workbench.assemblySlotDeviceId + ".", action);
                }
                srcCart.deviceIds.remove(deviceId);
                state.workbench.assemblySlotDeviceId = deviceId;
                dev.mountingState = "ON_WORKBENCH";
                dev.vgaConnected = true;
                return new ActionResult(true, deviceId + " colocado de Diablito " + srcCart.label + " a la Mesa.", action);
            } else if ("HANDS".equals(to)) {
                if (inv.handsDeviceId != null) return new ActionResult(false, "Manos ocupadas con " + inv.handsDeviceId + ".", action);
                srcCart.deviceIds.remove(deviceId);
                inv.handsDeviceId = deviceId;
                dev.mountingState = "IN_HANDS";
                return new ActionResult(true, deviceId + " tomado de Diablito " + srcCart.label + " a Manos.", action);
            } else if ("CART".equals(to)) {
                CartUnit dstCart = ctx.bridge().resolveAccessibleCart(state, inv, toCartId);
                if (dstCart == null) return new ActionResult(false, "Diablito destino no accesible en esta zona.", action);
                String cap = ContainerRules.checkCartUnitCapacity(state, dstCart, null, deviceId);
                if (!"OK".equals(cap)) return new ActionResult(false, cap, action);
                srcCart.deviceIds.remove(deviceId);
                if (!dstCart.deviceIds.contains(deviceId)) dstCart.deviceIds.add(deviceId);
                return new ActionResult(true, deviceId + " movido de Diablito " + srcCart.label + " a Diablito " + dstCart.label + ".", action);
            }
        } else if ("HANDS".equals(from) && "CART".equals(to)) {
            if (!deviceId.equals(inv.handsDeviceId)) return new ActionResult(false, "No llevas " + deviceId + " en manos.", action);
            CartUnit dstCart = ctx.bridge().resolveAccessibleCart(state, inv, toCartId.isBlank() ? cartId : toCartId);
            if (dstCart == null) return new ActionResult(false, "No hay ningún diablito en esta zona.", action);
            String cap = ContainerRules.checkCartUnitCapacity(state, dstCart, null, deviceId);
            if (!"OK".equals(cap)) return new ActionResult(false, cap, action);
            inv.handsDeviceId = null;
            if (!dstCart.deviceIds.contains(deviceId)) dstCart.deviceIds.add(deviceId);
            dev.mountingState = "IN_CART";
            return new ActionResult(true, deviceId + " guardado de Manos a Diablito " + dstCart.label + ".", action);
        }
        return new ActionResult(false, "Transferencia de equipo no soportada: " + from + " -> " + to, action);
    }

    private String transferSingleSerial(
            WorldState state, PlayerInventory inv, String playerName,
            String from, String to, String serial, String shelfCode,
            CartUnit srcCart, CartUnit dstCart
    ) {
        if ("BAG".equals(to)) {
            String cap = ContainerRules.checkBagCapacity(state, inv, serial);
            if (!"OK".equals(cap)) return cap;
        } else if ("CART".equals(to)) {
            String cap = ContainerRules.checkCartUnitCapacity(state, dstCart, serial, null);
            if (!"OK".equals(cap)) return cap;
        } else if ("HANDS".equals(to) && inv.handsDeviceId != null) {
            return "Tus manos ya están ocupadas con " + inv.handsDeviceId + ".";
        }
        if ("WAREHOUSE".equals(from)) {
            AssetTrace trace = state.assetTraces.get(serial);
            if (trace == null) return "Serial no encontrado: " + serial;
            if ("DESECHADO".equals(trace.status)) return "La pieza fue desechada en E-Waste.";
            if (!"EN_ALMACEN".equals(trace.status) && !"EN_ANDEN".equals(trace.status)) {
                return "La pieza no está disponible en Almacén ni Andén (estado: " + trace.status + ").";
            }
            trace.shelfCode = null;
            trace.shelfLevel = 0;
            trace.shelfSlot = 0;
            if ("CART".equals(to)) {
                if (!dstCart.serials.contains(serial)) dstCart.serials.add(serial);
                storeInventoryEngine.recordAssetEvent(state, serial, "IN_CART", playerName, "Diablito " + dstCart.label + " (" + dstCart.floor + ")", "Transferido desde Almacén");
            } else if ("WORKBENCH".equals(to)) {
                if (!state.workbench.partsTraySerials.contains(serial)) state.workbench.partsTraySerials.add(serial);
                storeInventoryEngine.recordAssetEvent(state, serial, "STAGED_WORKBENCH", playerName, "Mesa de Ensamblaje (B1)", "Transferido desde Almacén");
            } else if ("HANDS".equals(to)) {
                inv.handsDeviceId = serial;
                storeInventoryEngine.recordAssetEvent(state, serial, "IN_HANDS", playerName, "Manos de " + playerName, "Tomado de Almacén");
            } else {
                if (!inv.bagSerials.contains(serial)) inv.bagSerials.add(serial);
                storeInventoryEngine.recordAssetEvent(state, serial, "IN_BAG", playerName, "Mochila de " + playerName, "Transferido desde Almacén");
            }
            return "OK";
        }
        if ("WAREHOUSE".equals(to)) {
            String preferred = shelfCode.isBlank() ? null : shelfCode;
            String res = storeInventoryEngine.storeToWarehouse(state, serial, playerName, preferred);
            if (!"OK".equals(res)) return res;
        }
        boolean removed = switch (from) {
            case "BAG" -> inv.bagSerials.remove(serial);
            case "CART" -> srcCart != null && srcCart.serials.remove(serial);
            case "WORKBENCH" -> state.workbench.partsTraySerials.remove(serial);
            case "HANDS" -> {
                if (serial.equals(inv.handsDeviceId)) {
                    inv.handsDeviceId = null;
                    yield true;
                }
                yield false;
            }
            default -> false;
        };
        if (!removed) return "El ítem " + serial + " no está en " + from + ".";
        switch (to) {
            case "BAG" -> {
                if (!inv.bagSerials.contains(serial)) inv.bagSerials.add(serial);
                storeInventoryEngine.recordAssetEvent(state, serial, "IN_BAG", playerName, "Mochila de " + playerName, "Transferido desde " + from);
            }
            case "CART" -> {
                if (!dstCart.serials.contains(serial)) dstCart.serials.add(serial);
                storeInventoryEngine.recordAssetEvent(state, serial, "IN_CART", playerName, "Diablito " + dstCart.label + " (" + dstCart.floor + ")", "Transferido desde " + from);
            }
            case "HANDS" -> {
                inv.handsDeviceId = serial;
                storeInventoryEngine.recordAssetEvent(state, serial, "IN_HANDS", playerName, "Manos de " + playerName, "Tomado desde " + from);
            }
            case "WORKBENCH" -> {
                if (!state.workbench.partsTraySerials.contains(serial)) state.workbench.partsTraySerials.add(serial);
                storeInventoryEngine.recordAssetEvent(state, serial, "STAGED_WORKBENCH", playerName, "Mesa de Ensamblaje (B1)", "Transferido desde " + from);
            }
            case "WAREHOUSE" -> {}
            default -> {
                inv.bagSerials.add(serial);
                return "Destino inválido: " + to;
            }
        }
        return "OK";
    }
}
