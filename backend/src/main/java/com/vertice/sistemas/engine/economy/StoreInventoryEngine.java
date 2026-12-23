package com.vertice.sistemas.engine.economy;

import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Manages the external hardware store catalog, purchase orders,
 * Almacén B1 deliveries, E-Waste disposal, and immutable AssetTrace history.
 */
@Component
public class StoreInventoryEngine {

    private final EconomyEngine economyEngine;
    private final NetworkEngine networkEngine;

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
            new CatalogItem("breaker-20a", "Pastilla Termomagnética 20A", "breaker", 180, "small", 20),
            new CatalogItem("ups-battery", "Módulo Batería UPS Hot-Swap", "upsBattery", 1600, "small", 100),
            new CatalogItem("desk-workstation", "Mesa Estación de Trabajo", "furniture_desk", 1200, "small", 1),
            new CatalogItem("workbench-table", "Mesa de Ensamblaje (Taller)", "furniture_workbench", 2200, "small", 1),
            new CatalogItem("rack-12u", "Rack Metálico 12U Vacío", "furniture_rack", 3800, "small", 12),
            new CatalogItem("shelf-gabeta", "Gabeta / Repisa Metálica", "furniture_shelf", 1400, "small", 12),
            new CatalogItem("faceplate-6p", "Faceplate 6 Bocas RJ45", "furniture_faceplate", 280, "small", 6)
    );

    public StoreInventoryEngine(EconomyEngine economyEngine, NetworkEngine networkEngine) {
        this.economyEngine = economyEngine;
        this.networkEngine = networkEngine;
    }

    public CatalogItem findSku(String sku) {
        return CATALOG.stream().filter(c -> c.sku().equals(sku)).findFirst().orElse(null);
    }

    public String purchaseOrder(WorldState state, String actor, List<Map<String, Object>> requestedItems) {
        if (requestedItems == null || requestedItems.isEmpty()) {
            return "ERROR: El carrito de compras está vacío.";
        }
        // Validate Internet salida via ROUTER-06 from any powered station in TI subnet (10.0.50.0/24)
        TraceResult inetCheck = null;
        boolean hasTiOnline = false;
        for (DeviceState dev : state.devices.values()) {
            boolean inTiSubnet = dev.interfaces.values().stream()
                    .anyMatch(i -> i.ip != null && i.ip.startsWith("10.0.50."));
            if (!inTiSubnet) continue;
            TraceResult res = networkEngine.tracePacket(state, dev.deviceId, "router-06.vertice.local", 0);
            if (res.success()) {
                hasTiOnline = true;
                break;
            }
            if (inetCheck == null || dev.powered) {
                inetCheck = res;
            }
        }
        if (!hasTiOnline) {
            String reason = inetCheck != null ? inetCheck.message() : "No hay ninguna estación en la subred TI (10.0.50.0/24).";
            return "ERROR: Sin salida a Internet desde la subred TI (" + reason + ").";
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

    public ShelfPos findFreeShelfSlot(WorldState state, String preferredShelfCode) {
        List<String> candidates = new ArrayList<>();
        if (preferredShelfCode != null && !preferredShelfCode.isBlank()) {
            candidates.add(preferredShelfCode);
        }
        for (String code : ORDERED_SHELVES) {
            if (!code.equals(preferredShelfCode)) candidates.add(code);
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
        return new ShelfPos("A2_G1", 1, 1);
    }

    public void tick(WorldState state) {
        if (state.warehouseWorker == null) {
            state.warehouseWorker = new DeviceModel.WarehouseWorkerState();
        }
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
                        String serial = String.format("SN-%s-%04d",
                                item.sku.toUpperCase().replace("-", ""),
                                state.assetTraces.size() + 1);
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
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Camión entregó pedido %s en %s.",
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
                    worker.status = "GOING_TO_DOCK";
                    worker.carryingOrderId = next.orderId;
                    worker.targetDockSlot = next.dockSlot;
                    worker.targetShelfCode = findFreeShelfSlot(state, null).code();
                    worker.phaseProgress = 0;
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
                        if (orderId != null && orderId.equals(t.orderId) && "EN_MANO".equals(t.status)) {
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
                        worker.status = "GOING_TO_DOCK";
                        worker.carryingOrderId = next.orderId;
                        worker.targetDockSlot = next.dockSlot;
                        worker.targetShelfCode = findFreeShelfSlot(state, null).code();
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
            case "PICKED_UP", "PICKED_UP_DOCK" -> trace.status = "EN_MANO";
            case "STAGED_WORKBENCH" -> trace.status = "EN_MANTENIMIENTO";
            case "INSTALLED" -> trace.status = "INSTALADO";
            case "REMOVED", "STORED_WAREHOUSE", "DELIVERED_WAREHOUSE" -> trace.status = "EN_ALMACEN";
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

    public String storeToWarehouse(WorldState state, String serial, String actor, String preferredShelfCode) {
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace == null) return "ERROR: Serial no encontrado.";
        ShelfPos pos = findFreeShelfSlot(state, preferredShelfCode);
        trace.shelfCode = pos.code();
        trace.shelfLevel = pos.level();
        trace.shelfSlot = pos.slot();
        String loc = "Almacén B1 · " + pos.code() + " (R" + pos.level() + "·C" + pos.slot() + ")";
        recordAssetEvent(state, serial, "STORED_WAREHOUSE", actor, loc, "PASO A ALMACÉN (" + pos.code() + ")");
        if (trace.orderId != null) {
            boolean anyRemainingOnDock = state.assetTraces.values().stream()
                    .anyMatch(t -> trace.orderId.equals(t.orderId) && ("EN_ANDEN".equals(t.status) || "EN_MANO".equals(t.status)));
            if (!anyRemainingOnDock) {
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
