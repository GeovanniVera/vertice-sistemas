package com.vertice.sistemas.engine.economy;

import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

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
            new CatalogItem("disk-500", "SSD NVMe 500GB", "disk", 1800, "small", 500),
            new CatalogItem("psu-500", "Fuente PSU 500W", "psu", 1500, "small", 500),
            new CatalogItem("nic-1g", "Tarjeta de Red NIC 1GbE", "nic", 350, "small", 1),
            new CatalogItem("gpu-basic", "Tarjeta de Video PCIe 2GB", "gpu", 1400, "small", 2),
            new CatalogItem("cmos-cr2032", "Batería CMOS CR2032", "cmosBattery", 80, "small", 1),
            new CatalogItem("monitor-24", "Monitor LED 24\"", "monitor", 2100, "heavy", 1),
            new CatalogItem("peripherals-kit", "Kit Teclado + Mouse", "peripherals", 450, "small", 1),
            new CatalogItem("usb-iso", "USB Vértice OS ISO", "usb", 250, "small", 1),
            new CatalogItem("breaker-20a", "Pastilla Termomagnética 20A", "breaker", 180, "small", 20),
            new CatalogItem("ups-battery", "Módulo Batería UPS Hot-Swap", "upsBattery", 1600, "small", 100)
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

    public void tick(WorldState state) {
        for (StoreOrder order : state.storeOrders) {
            if ("PAGADO".equals(order.status) && state.tickCount >= order.createdAtTick + 2) {
                order.status = "EN_TRANSITO";
            }
            if (!"ENTREGADO_ALMACEN".equals(order.status) && state.tickCount >= order.deliverAtTick) {
                order.status = "ENTREGADO_ALMACEN";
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
                        trace.status = "EN_ALMACEN";
                        trace.currentLocation = order.deliveryLocation;
                        trace.history.add(new AssetEvent(order.createdAtTick, "ORDERED", "StoreEngine", "Tienda Externa", "Orden " + order.orderId));
                        trace.history.add(new AssetEvent(state.tickCount, "DELIVERED_WAREHOUSE", "StoreEngine", order.deliveryLocation, "Recibido en Almacén B1"));
                        state.assetTraces.put(serial, trace);
                    }
                }
                MonitoringEngine.appendEvent(state, String.format("[tick=%d] Pedido %s entregado en %s.",
                        state.tickCount, order.orderId, order.deliveryLocation));
            }
        }
    }

    public void recordAssetEvent(WorldState state, String serial, String type, String actor, String location, String note) {
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace == null) return;
        trace.history.add(new AssetEvent(state.tickCount, type, actor, location, note));
        trace.currentLocation = location;
        switch (type) {
            case "PICKED_UP" -> trace.status = "EN_MANO";
            case "STAGED_WORKBENCH" -> trace.status = "EN_MANTENIMIENTO";
            case "INSTALLED" -> trace.status = "INSTALADO";
            case "REMOVED" -> trace.status = "EN_ALMACEN";
            case "FAILED" -> trace.status = "DANADO";
            case "DISPOSED" -> trace.status = "DESECHADO";
            default -> {}
        }
    }

    public String pickupAsset(WorldState state, String serial, String actor) {
        AssetTrace trace = state.assetTraces.get(serial);
        if (trace == null) return "ERROR: Serial no encontrado.";
        if ("DESECHADO".equals(trace.status)) return "ERROR: La pieza fue desechada en E-Waste y no puede recogerse.";
        if (!"EN_ALMACEN".equals(trace.status)) return "ERROR: La pieza no está en Almacén B1 (estado actual: " + trace.status + ").";
        recordAssetEvent(state, serial, "PICKED_UP", actor, "Mochila de " + actor, "Recogido del Almacén B1");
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
