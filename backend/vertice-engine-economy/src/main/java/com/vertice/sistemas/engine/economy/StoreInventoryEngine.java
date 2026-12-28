package com.vertice.sistemas.engine.economy;

import com.vertice.sistemas.model.DeviceModel;
import com.vertice.sistemas.model.DeviceModel.*;
import com.vertice.sistemas.model.port.DomainEventSink;
import com.vertice.sistemas.model.port.NetworkReachabilityPort;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Manages the external hardware store catalog, purchase orders,
 * Almacén B1 deliveries, E-Waste disposal, and immutable AssetTrace history.
 */
public class StoreInventoryEngine {

    private final EconomyEngine economyEngine;
    private final NetworkReachabilityPort reachabilityPort;
    private final DomainEventSink domainEventSink;

    public static final List<CatalogItem> CATALOG = List.of(
            new CatalogItem("pc-chassis", "Gabinete PC Base (Sin piezas)", "pc", 2200, "heavy", 1),
            new CatalogItem("mobo-atx", "Placa Base ATX", "motherboard", 1900, "small", 1),
            new CatalogItem("cpu-i5", "Procesador Core i5", "cpu", 2400, "small", 1),
            new CatalogItem("fan-120", "Ventilador PWM 120mm", "coolingFan", 450, "small", 1),
            new CatalogItem("ram-8g", "RAM 8GB DDR4", "ram", 1200, "small", 8192),
            new CatalogItem("disk-500", "SSD SATA 500GB", "disk", 1800, "small", 500),
            new CatalogItem("disk-hdd", "HDD SATA 1TB", "disk", 1400, "small", 1000),
            new CatalogItem("sata-cable", "Cable de Datos SATA III", "sataCable", 90, "small", 1),
            new CatalogItem("ssd-nvme", "SSD M.2 NVMe 1TB", "ssd_nvme", 2400, "small", 1000),
            new CatalogItem("psu-500", "Fuente PSU 500W", "psu", 1500, "small", 500),
            new CatalogItem("psu-750", "Fuente PSU 750W Pro", "psu", 2300, "small", 750),
            new CatalogItem("psu-redundant", "Fuente Redundante Hot-Swap 500W", "psuB", 2600, "small", 500),
            new CatalogItem("nic-1g", "Tarjeta de Red NIC 1GbE", "nic", 350, "small", 1),
            new CatalogItem("wifi-pcie", "Tarjeta Wi-Fi PCIe AX", "wifi", 650, "small", 1),
            new CatalogItem("gpu-basic", "Tarjeta de Video PCIe 2GB", "gpu", 1400, "small", 2),
            new CatalogItem("cmos-cr2032", "Batería CMOS CR2032", "cmosBattery", 80, "small", 1),
            new CatalogItem("monitor-24", "Monitor LED 24\"", "monitor", 2100, "heavy", 1),
            new CatalogItem("peripherals-kit", "Kit Teclado + Mouse", "peripherals", 450, "small", 1),
            new CatalogItem("usb-iso", "USB Vértice OS ISO", "usb", 250, "small", 1),
            new CatalogItem("sfp-10g", "Transceptor Óptico SFP+ 10G", "sfpModule", 420, "small", 10),
            new CatalogItem("breaker-20a", "Pastilla Termomagnética 20A", "breaker", 180, "small", 20),
            new CatalogItem("ups-battery", "Módulo Batería UPS Hot-Swap", "upsBattery", 1600, "small", 100),
            new CatalogItem("desk-workstation", "Mesa Estación de Trabajo", "furniture_desk", 1200, "small", 1),
            new CatalogItem("workbench-table", "Mesa de Ensamblaje (Taller)", "furniture_workbench", 2200, "small", 1),
            new CatalogItem("rack-12u", "Rack Metálico 12U Vacío", "furniture_rack", 3800, "small", 12),
            new CatalogItem("shelf-gabeta", "Gabeta / Repisa Metálica", "furniture_shelf", 1400, "small", 12),
            new CatalogItem("faceplate-6p", "Faceplate 6 Bocas RJ45", "furniture_faceplate", 280, "small", 6)
    );

    public StoreInventoryEngine(EconomyEngine economyEngine,
                                NetworkReachabilityPort reachabilityPort,
                                DomainEventSink domainEventSink) {
        this.economyEngine = economyEngine;
        this.reachabilityPort = reachabilityPort != null
                ? reachabilityPort
                : (state, src, host, port) -> new TraceResult(false, "NO_ROUTE", "Network unreachable", null, List.of(), 0);
        this.domainEventSink = domainEventSink != null ? domainEventSink : (state, message) -> {};
    }

    public CatalogItem findSku(String sku) {
        return CATALOG.stream().filter(c -> c.sku().equals(sku)).findFirst().orElse(null);
    }

    public String purchaseOrder(WorldState state, String actor, List<Map<String, Object>> requestedItems) {
        if (requestedItems == null || requestedItems.isEmpty()) {
            return "ERROR: El carrito de compras está vacío.";
        }
        // Validate real L1-L7 reachability to compras.vertice.com (80/tcp) from any powered TI station
        TraceResult inetCheck = null;
        boolean hasTiOnline = false;
        for (DeviceState dev : state.devices.values()) {
            if (!"TI".equalsIgnoreCase(dev.department) || !dev.powered) continue;
            boolean hasIp = dev.interfaces != null && dev.interfaces.values().stream()
                    .anyMatch(i -> i.ip != null && !i.ip.isBlank());
            if (!hasIp) continue;
            TraceResult res = reachabilityPort.tracePacket(state, dev.deviceId, "compras.vertice.com", 80);
            if (res.success()) {
                hasTiOnline = true;
                break;
            }
            if (inetCheck == null || dev.powered) {
                inetCheck = res;
            }
        }
        if (!hasTiOnline) {
            String reason = inetCheck != null ? inetCheck.message() : "No hay ninguna estación de TI encendida con IP configurada.";
            return "ERROR: Sin salida a Internet hacia compras.vertice.com desde TI (" + reason + ").";
        }

        StoreOrder order = new StoreOrder();
        order.orderId = String.format("ORD-2026-%04d", state.storeOrders.size() + 1);
        order.createdAtTick = state.tickCount;
        order.deliverAtTick = state.tickCount + 6;
        order.status = "PAGADO";

        long total = 0;
        for (Map<String, Object> req : requestedItems) {
            String sku = req.get("sku") != null ? req.get("sku").toString() : "";
            int qty = req.get("qty") instanceof Number n ? n.intValue() : 1;
            CatalogItem item = findSku(sku);
            if (item == null || qty <= 0) {
                return "ERROR: SKU inválido en carrito: " + sku;
            }
            order.items.add(new OrderItem(item.sku(), item.name(), qty, item.unitPrice()));
            total += item.unitPrice() * qty;
        }
        order.totalMxn = total;

        if (!economyEngine.charge(state, total, "HARDWARE_PURCHASE", order.orderId,
                "Compra en tienda externa (" + order.items.size() + " artículos)")) {
            return "ERROR: Fondos insuficientes (saldo: $" + state.balanceMxn + " MXN, total: $" + total + " MXN).";
        }

        state.storeOrders.add(order);
        return "OK:" + order.orderId;
    }

    public record ShelfPos(String code, int level, int slot) {}

    private static final List<String> ORDERED_SHELVES = buildOrderedShelves();

    private static List<String> buildOrderedShelves() {
        List<String> list = new ArrayList<>();
        for (int i = 1; i <= 15; i++) list.add("A2_G" + i);
        for (int i = 1; i <= 15; i++) list.add("A1_G" + i);
        return List.copyOf(list);
    }

    public static boolean isValidShelfCode(String code) {
        return code != null && ORDERED_SHELVES.contains(code);
    }

    public ShelfPos findFreeShelfSlot(WorldState state, String preferredShelfCode) {
        return findFreeShelfSlot(state, preferredShelfCode, null);
    }

    public ShelfPos findFreeShelfSlot(WorldState state, String preferredShelfCode, AssetTrace incoming) {
        List<String> candidates = new ArrayList<>();
        if (preferredShelfCode != null && !preferredShelfCode.isBlank()) {
            candidates.add(preferredShelfCode);
        }
        for (String code : ORDERED_SHELVES) {
            if (!code.equals(preferredShelfCode)) candidates.add(code);
        }
        String incomingKey = incoming != null && incoming.sku != null && !incoming.sku.isBlank()
                ? incoming.sku
                : (incoming != null ? incoming.slot : null);
        int maxStack = incoming != null
                ? ContainerRules.maxPerSlot("WAREHOUSE", ContainerRules.sizeForSlot(incoming.slot))
                : 1;

        if (incomingKey != null && maxStack > 1) {
            for (String code : candidates) {
                for (int level = 1; level <= 4; level++) {
                    for (int slot = 1; slot <= 3; slot++) {
                        final int lv = level;
                        final int sl = slot;
                        List<AssetTrace> inSlot = state.assetTraces.values().stream()
                                .filter(a -> "EN_ALMACEN".equals(a.status)
                                        && code.equals(a.shelfCode)
                                        && a.shelfLevel == lv
                                        && a.shelfSlot == sl)
                                .toList();
                        if (!inSlot.isEmpty() && inSlot.size() < maxStack) {
                            String firstKey = inSlot.get(0).sku != null && !inSlot.get(0).sku.isBlank()
                                    ? inSlot.get(0).sku
                                    : inSlot.get(0).slot;
                            if (incomingKey.equals(firstKey)) {
                                return new ShelfPos(code, level, slot);
                            }
                        }
                    }
                }
            }
        }

        for (String code : candidates) {
            for (int level = 1; level <= 4; level++) {
                for (int slot = 1; slot <= 3; slot++) {
                    final int lv = level;
                    final int sl = slot;
                    boolean occupied = state.assetTraces.values().stream()
                            .anyMatch(a -> "EN_ALMACEN".equals(a.status)
                                    && code.equals(a.shelfCode)
                                    && a.shelfLevel == lv
                                    && a.shelfSlot == sl);
                    if (!occupied) {
                        return new ShelfPos(code, level, slot);
                    }
                }
            }
        }
        return null;
    }

    public static String nextUniqueSerial(WorldState state, String prefix) {
        int n = state.assetTraces.size() + 1;
        String candidate = prefix + n;
        while (state.assetTraces.containsKey(candidate)) {
            n++;
            candidate = prefix + n;
        }
        return candidate;
    }

    private static boolean isHeldByAnyPlayer(WorldState state, String serial) {
        if (state.playerInventories == null || serial == null) return false;
        for (PlayerInventory inv : state.playerInventories.values()) {
            if (serial.equals(inv.handsDeviceId)) return true;
            if (inv.bagSerials != null && inv.bagSerials.contains(serial)) return true;
            if (inv.cartSerials != null && inv.cartSerials.contains(serial)) return true;
        }
        return false;
    }

    public void tick(WorldState state) {
        if (state.warehouseWorker == null) {
            state.warehouseWorker = new DeviceModel.WarehouseWorkerState();
        }
        if (state.ewasteBin == null) {
            state.ewasteBin = new DeviceModel.EwasteBinState();
        }
        if (state.ewasteWorker == null) {
            state.ewasteWorker = new DeviceModel.EwasteWorkerState();
        }
        if (state.ewasteCollector == null) {
            state.ewasteCollector = new DeviceModel.EwasteCollectorState();
        }
        tickEwasteWorker(state);
        tickEwasteCollector(state);
        for (StoreOrder order : state.storeOrders) {
            if ("PAGADO".equals(order.status) && state.tickCount >= order.createdAtTick + 2) {
                order.status = "EN_TRANSITO";
            }
            if (("PAGADO".equals(order.status) || "EN_TRANSITO".equals(order.status)) && state.tickCount >= order.deliverAtTick) {
                int freeSlot = 13;
                for (int s = 13; s >= 0; s--) {
                    final int candidate = s;
                    boolean used = state.storeOrders.stream()
                            .anyMatch(o -> o != order && "ENTREGADO_ANDEN".equals(o.status) && o.dockSlot == candidate);
                    if (!used) {
                        freeSlot = s;
                        break;
                    }
                }
                order.dockSlot = freeSlot;
                order.status = "ENTREGADO_ANDEN";
                order.deliveryLocation = "Andén B1 · Slot " + (freeSlot + 1);
                for (OrderItem item : order.items) {
                    CatalogItem cat = findSku(item.sku);
                    for (int i = 0; i < item.qty; i++) {
                        String serial = nextUniqueSerial(state,
                                String.format("SN-%s-", item.sku.toUpperCase().replace("-", "")));
                        AssetTrace trace = new AssetTrace();
                        trace.serial = serial;
                        trace.sku = item.sku;
                        trace.name = item.name;
                        trace.slot = cat != null ? cat.slot() : "part";
                        trace.capacityValue = cat != null ? cat.capacityValue() : 1;
                        trace.orderId = order.orderId;
                        trace.status = "EN_ANDEN";
                        trace.currentLocation = order.deliveryLocation;
                        trace.history.add(new AssetEvent(order.createdAtTick, "ORDERED", "StoreEngine", "Tienda Externa", "Orden " + order.orderId));
                        trace.history.add(new AssetEvent(state.tickCount, "DELIVERED_DOCK", "Camión de Reparto", order.deliveryLocation, "ENTREGA en Zona de Descarga B1"));
                        state.assetTraces.put(serial, trace);
                    }
                }
                domainEventSink.appendEvent(state, String.format("[tick=%d] Camión entregó pedido %s en %s.",
                        state.tickCount, order.orderId, order.deliveryLocation));
            }
        }

        tickWarehouseWorker(state);
    }

    private void tickWarehouseWorker(WorldState state) {
        DeviceModel.WarehouseWorkerState worker = state.warehouseWorker;
        if (worker == null) return;

        List<StoreOrder> dockOrders = state.storeOrders.stream()
                .filter(o -> "ENTREGADO_ANDEN".equals(o.status))
                .sorted((a, b) -> Integer.compare(b.dockSlot, a.dockSlot))
                .toList();

        switch (worker.status) {
            case "IDLE" -> {
                worker.tx = worker.homeX;
                worker.ty = worker.homeY;
                worker.phaseProgress = 0;
                if (dockOrders.size() >= 3) {
                    StoreOrder next = dockOrders.get(0);
                    ShelfPos free = findFreeShelfSlot(state, null);
                    if (free != null) {
                        worker.status = "GOING_TO_DOCK";
                        worker.carryingOrderId = next.orderId;
                        worker.targetDockSlot = next.dockSlot;
                        worker.targetShelfCode = free.code();
                        worker.phaseProgress = 0;
                    }
                }
            }
            case "GOING_TO_DOCK" -> {
                worker.phaseProgress = Math.min(100, worker.phaseProgress + 20);
                if (worker.phaseProgress >= 100) {
                    StoreOrder targetOrder = state.storeOrders.stream()
                            .filter(o -> o.orderId.equals(worker.carryingOrderId) && "ENTREGADO_ANDEN".equals(o.status))
                            .findFirst()
                            .orElse(null);
                    if (targetOrder == null) {
                        worker.status = "IDLE";
                        worker.carryingOrderId = null;
                        worker.targetDockSlot = -1;
                        worker.phaseProgress = 0;
                        return;
                    }
                    targetOrder.status = "RECOGIDO_ANDEN";
                    for (AssetTrace t : state.assetTraces.values()) {
                        if (targetOrder.orderId.equals(t.orderId) && "EN_ANDEN".equals(t.status)) {
                            recordAssetEvent(state, t.serial, "PICKED_UP_DOCK", "Almacenista (Auto)",
                                    "En tránsito a " + worker.targetShelfCode,
                                    "Recogida automática del Andén B1 por Almacenista");
                        }
                    }
                    worker.status = "RETURNING_TO_SHELF";
                    worker.phaseProgress = 0;
                }
            }
            case "RETURNING_TO_SHELF" -> {
                worker.phaseProgress = Math.min(100, worker.phaseProgress + 20);
                if (worker.phaseProgress >= 100) {
                    String orderId = worker.carryingOrderId;
                    String preferredShelf = worker.targetShelfCode;
                    for (AssetTrace t : state.assetTraces.values()) {
                        if (orderId != null && orderId.equals(t.orderId)
                                && "EN_MANO".equals(t.status)
                                && !isHeldByAnyPlayer(state, t.serial)) {
                            storeToWarehouse(state, t.serial, "Almacenista (Auto)", preferredShelf);
                        }
                    }
                    worker.carryingOrderId = null;
                    worker.targetDockSlot = -1;
                    worker.phaseProgress = 0;
                    worker.status = "WALKING_HOME";
                }
            }
            case "WALKING_HOME" -> {
                worker.phaseProgress = Math.min(100, worker.phaseProgress + 34);
                if (worker.phaseProgress >= 100) {
                    worker.phaseProgress = 0;
                    if (!dockOrders.isEmpty()) {
                        StoreOrder next = dockOrders.get(0);
                        ShelfPos free = findFreeShelfSlot(state, null);
                        if (free != null) {
                            worker.status = "GOING_TO_DOCK";
                            worker.carryingOrderId = next.orderId;
                            worker.targetDockSlot = next.dockSlot;
                            worker.targetShelfCode = free.code();
                        } else {
                            worker.status = "IDLE";
                        }
                    } else {
                        worker.status = "IDLE";
                        worker.targetShelfCode = null;
                        worker.tx = worker.homeX;
                        worker.ty = worker.homeY;
                    }
                }
            }
            default -> worker.status = "IDLE";
        }
    }

    public void recordAssetEvent(WorldState state, String serial, String type, String actor, String location, String note) {
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace == null) return;
        trace.history.add(new AssetEvent(state.tickCount, type, actor, location, note));
        trace.currentLocation = location;
        switch (type) {
            case "IN_BAG" -> trace.status = "EN_MOCHILA";
            case "IN_CART" -> trace.status = "EN_CARRITO";
            case "IN_HANDS" -> trace.status = "EN_MANO";
            case "PICKED_UP", "PICKED_UP_DOCK" -> {
                if (location != null && (location.startsWith("Diablito") || location.startsWith("Carrito"))) {
                    trace.status = "EN_CARRITO";
                } else if (location != null && location.startsWith("Mochila")) {
                    trace.status = "EN_MOCHILA";
                } else {
                    trace.status = "EN_MANO";
                }
            }
            case "STAGED_WORKBENCH" -> trace.status = "EN_MANTENIMIENTO";
            case "INSTALLED" -> trace.status = "INSTALADO";
            case "REMOVED", "STORED_WAREHOUSE", "DELIVERED_WAREHOUSE" -> trace.status = "EN_ALMACEN";
            case "EWASTE_BIN" -> trace.status = "EN_BASURERO";
            case "FAILED" -> trace.status = "DANADO";
            case "DISPOSED" -> trace.status = "DESECHADO";
            default -> {}
        }
    }

    public String pickupAsset(WorldState state, String serial, String actor) {
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace == null) return "ERROR: Serial no encontrado.";
        if ("DESECHADO".equals(trace.status)) return "ERROR: La pieza fue desechada en E-Waste y no puede recogerse.";
        if (!"EN_ALMACEN".equals(trace.status) && !"EN_ANDEN".equals(trace.status)) {
            return "ERROR: La pieza no está disponible en Almacén ni Andén (estado: " + trace.status + ").";
        }
        trace.shelfCode = null;
        trace.shelfLevel = 0;
        trace.shelfSlot = 0;
        String evType = "EN_ANDEN".equals(trace.status) ? "PICKED_UP_DOCK" : "PICKED_UP";
        String note = "EN_ANDEN".equals(trace.status) ? "Recogido del Andén de Descarga B1" : "Recogido del Almacén B1";
        recordAssetEvent(state, serial, evType, actor, "Mochila de " + actor, note);
        return "OK";
    }

    public String storeToWarehouse(WorldState state, String serial, String actor) {
        return storeToWarehouse(state, serial, actor, null);
    }

    private void tickEwasteWorker(WorldState state) {
        DeviceModel.EwasteWorkerState ew = state.ewasteWorker;
        DeviceModel.EwasteBinState bin = state.ewasteBin;
        if ("IDLE".equals(ew.status)) {
            if (bin.serials.size() >= bin.capacity) return;
            AssetTrace target = state.assetTraces.values().stream()
                    .filter(a -> "EN_ALMACEN".equals(a.status) && a.markedForDisposal)
                    .findFirst()
                    .orElse(null);
            if (target != null) {
                ew.carryingSerial = target.serial;
                ew.targetShelfCode = target.shelfCode != null ? target.shelfCode : "A2_G1";
                ew.status = "GOING_TO_SHELF";
                ew.phaseProgress = 0;
            }
        } else if ("GOING_TO_SHELF".equals(ew.status)) {
            ew.phaseProgress += 25;
            if (ew.phaseProgress >= 100) {
                AssetTrace t = ew.carryingSerial != null ? state.assetTraces.get(ew.carryingSerial) : null;
                if (t != null && "EN_ALMACEN".equals(t.status)) {
                    t.status = "EN_TRASLADO_EWASTE";
                    t.currentLocation = "En tránsito a Contenedor E-Waste (B1)";
                    t.shelfCode = null;
                    t.shelfLevel = 0;
                    t.shelfSlot = 0;
                    t.history.add(new AssetEvent(state.tickCount, "EWASTE_PICKUP", "Almacenista #2",
                            t.currentLocation, "Retirado del anaquel hacia E-Waste"));
                    ew.status = "CARRYING_TO_BIN";
                    ew.phaseProgress = 0;
                } else {
                    ew.carryingSerial = null;
                    ew.status = "RETURNING_HOME";
                    ew.phaseProgress = 0;
                }
            }
        } else if ("CARRYING_TO_BIN".equals(ew.status)) {
            ew.phaseProgress += 20;
            if (ew.phaseProgress >= 100) {
                if (ew.carryingSerial != null && !bin.serials.contains(ew.carryingSerial)) {
                    if (bin.serials.size() < bin.capacity) {
                        bin.serials.add(ew.carryingSerial);
                        AssetTrace t = state.assetTraces.get(ew.carryingSerial);
                        if (t != null) {
                            t.status = "EN_BASURERO";
                            recordAssetEvent(state, t.serial, "EWASTE_BIN", "Almacenista #2",
                                    "Contenedor E-Waste (B1)", "Depositado para reciclaje");
                        }
                    } else {
                        storeToWarehouse(state, ew.carryingSerial, "Almacenista #2", ew.targetShelfCode);
                    }
                }
                ew.carryingSerial = null;
                ew.status = "RETURNING_HOME";
                ew.phaseProgress = 0;
            }
        } else if ("RETURNING_HOME".equals(ew.status)) {
            ew.phaseProgress += 25;
            if (ew.phaseProgress >= 100) {
                ew.status = "IDLE";
                ew.phaseProgress = 0;
            }
        }
    }

    private void tickEwasteCollector(WorldState state) {
        DeviceModel.EwasteCollectorState col = state.ewasteCollector;
        DeviceModel.EwasteBinState bin = state.ewasteBin;
        if ("IDLE".equals(col.status)) {
            if (bin.serials.size() >= bin.triggerThreshold) {
                col.status = "ARRIVING";
                col.phaseProgress = 0;
            }
        } else if ("ARRIVING".equals(col.status)) {
            col.phaseProgress += 20;
            if (col.phaseProgress >= 100) {
                col.status = "LOADING";
                col.phaseProgress = 0;
            }
        } else if ("LOADING".equals(col.status)) {
            col.phaseProgress += 34;
            if (col.phaseProgress >= 100) {
                long totalPayout = 0;
                int count = 0;
                for (String serial : new ArrayList<>(bin.serials)) {
                    AssetTrace t = state.assetTraces.get(serial);
                    if (t == null) continue;
                    String dRes = disposeAsset(state, serial, "Recolector E-Waste");
                    if (!"OK".equals(dRes)) continue;
                    CatalogItem cat = findSku(t.sku);
                    long itemVal = cat != null ? Math.max(50L, Math.round(cat.unitPrice() * 0.20)) : 50L;
                    totalPayout += itemVal;
                    count++;
                }
                bin.serials.clear();
                if (totalPayout > 0) {
                    economyEngine.credit(state, totalPayout, "EWASTE_RECYCLING",
                            "EWASTE-" + state.tickCount,
                            "Reciclaje de " + count + " artículo(s) E-Waste");
                }
                col.status = "LEAVING";
                col.phaseProgress = 0;
            }
        } else if ("LEAVING".equals(col.status)) {
            col.phaseProgress += 20;
            if (col.phaseProgress >= 100) {
                col.status = "IDLE";
                col.phaseProgress = 0;
            }
        }
    }

    public String storeToWarehouse(WorldState state, String serial, String actor, String preferredShelfCode) {
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace == null) return "ERROR: Serial no encontrado.";
        ShelfPos pos = findFreeShelfSlot(state, preferredShelfCode, trace);
        if (pos == null) {
            return "ERROR: Almacén B1 lleno (sin espacio en los 30 anaqueles).";
        }
        trace.shelfCode = pos.code();
        trace.shelfLevel = pos.level();
        trace.shelfSlot = pos.slot();
        String loc = "Almacén B1 · " + pos.code() + " (R" + pos.level() + "·C" + pos.slot() + ")";
        recordAssetEvent(state, serial, "STORED_WAREHOUSE", actor, loc, "PASO A ALMACÉN (" + pos.code() + ")");
        if (trace.orderId != null) {
            boolean anyRemainingOutside = state.assetTraces.values().stream()
                    .anyMatch(t -> trace.orderId.equals(t.orderId)
                            && ("EN_ANDEN".equals(t.status) || "EN_MANO".equals(t.status)
                                || "EN_MOCHILA".equals(t.status) || "EN_CARRITO".equals(t.status)));
            if (!anyRemainingOutside) {
                for (StoreOrder o : state.storeOrders) {
                    if (trace.orderId.equals(o.orderId)) {
                        o.status = "ENTREGADO_ALMACEN";
                        o.deliveryLocation = loc;
                        break;
                    }
                }
            }
        }
        return "OK";
    }

    public String disposeAsset(WorldState state, String serial, String actor) {
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace == null) return "ERROR: Serial no encontrado.";
        if ("DESECHADO".equals(trace.status)) return "ERROR: Ya fue desechado.";
        if ("INSTALADO".equals(trace.status)) return "ERROR: Retira la pieza del equipo antes de desecharla.";
        recordAssetEvent(state, serial, "DISPOSED", actor, "Contenedor E-Waste (B1)", "Baja definitiva registrada");
        return "OK";
    }
}
