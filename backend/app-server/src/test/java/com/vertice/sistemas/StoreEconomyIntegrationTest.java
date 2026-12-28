package com.vertice.sistemas;

import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.bridge.*;
import com.vertice.sistemas.engine.hardware.*;
import com.vertice.sistemas.engine.os.*;
import com.vertice.sistemas.engine.network.*;
import com.vertice.sistemas.engine.economy.*;
import com.vertice.sistemas.model.DeviceModel.AssetTrace;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class StoreEconomyIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private StoreInventoryEngine storeInventoryEngine;

    @Autowired
    private GameBridge gameBridge;

    @Test
    void purchaseOrderDeliveryAssetTraceAndDisposalLifecycle() {
        GameRoom room = roomRegistry.createRoom("STR-01", "edificio-operando", 33L);
        WorldState state = room.getWorldState();

        // 1. Purchase SSD 500GB ($1,800 MXN)
        GameBridge.ActionResult buyRes = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "PURCHASE_ORDER", Map.of("items", List.of(Map.of("sku", "disk-500", "qty", 1))));
        assertTrue(buyRes.ok());
        assertEquals(23200, state.balanceMxn);
        assertEquals(1, state.ledger.size());
        assertEquals(-1800, state.ledger.get(0).amount);

        // 2. Advance ticks until delivery at Loading Dock B1 (ENTREGADO_ANDEN)
        for (int i = 0; i < 6; i++) {
            state.tickCount++;
            storeInventoryEngine.tick(state);
        }
        String orderId = state.storeOrders.get(0).orderId;
        assertEquals("ENTREGADO_ANDEN", state.storeOrders.get(0).status);
        var orderedTraces = state.assetTraces.values().stream()
                .filter(t -> orderId.equals(t.orderId))
                .toList();
        assertEquals(1, orderedTraces.size());
        AssetTrace trace = orderedTraces.get(0);
        assertEquals("EN_ANDEN", trace.status);
        assertEquals(2, trace.history.size()); // ORDERED + DELIVERED_DOCK

        // 2b. Player picks up from Dock and stores into Warehouse (PASO A ALMACEN)
        assertTrue(gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "PICKUP_DOCK_ORDER", Map.of("orderId", state.storeOrders.get(0).orderId)).ok());
        assertEquals("EN_MOCHILA", trace.status);

        assertTrue(gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "STORE_TO_WAREHOUSE", Map.of("serial", trace.serial)).ok());
        assertEquals("ENTREGADO_ALMACEN", state.storeOrders.get(0).status);
        assertEquals("EN_ALMACEN", trace.status);
        assertEquals(4, trace.history.size()); // ORDERED + DELIVERED_DOCK + PICKED_UP_DOCK + STORED_WAREHOUSE

        // 3. Pickup -> Power off SRV-04 -> Install with serial -> Check INSTALLED
        GameBridge.ActionResult pickup = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "PICKUP_ASSET", Map.of("serial", trace.serial));
        assertTrue(pickup.ok());
        assertEquals("EN_MOCHILA", trace.status);

        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_POWER", Map.of("deviceId", "SRV-04"));
        state.workbench.assemblySlotDeviceId = "SRV-04";
        GameBridge.ActionResult install = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "REPLACE_COMPONENT", Map.of(
                        "deviceId", "SRV-04",
                        "slot", "disk",
                        "serial", trace.serial,
                        "modelName", trace.name,
                        "capacityValue", 500
                ));
        state.workbench.assemblySlotDeviceId = null;
        assertTrue(install.ok());
        assertEquals("INSTALADO", trace.status);
        assertTrue(trace.history.stream().anyMatch(e -> "INSTALLED".equals(e.type)));
    }

    @Test
    void insufficientFundsAndNoInternetBlockCheckout() {
        GameRoom room = roomRegistry.createRoom("STR-02", "edificio-operando", 44L);
        WorldState state = room.getWorldState();
        state.balanceMxn = 500;

        GameBridge.ActionResult tooExpensive = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "PURCHASE_ORDER", Map.of("items", List.of(Map.of("sku", "disk-500", "qty", 1))));
        assertFalse(tooExpensive.ok());
        assertTrue(tooExpensive.message().contains("Fondos insuficientes"));
        assertEquals(500, state.balanceMxn);

        // Cut PC-TI-01 cable -> no Internet
        state.balanceMxn = 25000;
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "DISCONNECT_CABLE", Map.of("deviceId", "PC-TI-01", "portId", "eth0"));
        GameBridge.ActionResult noNet = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "PURCHASE_ORDER", Map.of("items", List.of(Map.of("sku", "cmos-cr2032", "qty", 1))));
        assertFalse(noNet.ok());
        assertTrue(noNet.message().contains("Sin salida a Internet"));
    }

    @Test
    void disposedAssetPreservesImmutableHistory() {
        GameRoom room = roomRegistry.createRoom("STR-03", "edificio-operando", 55L);
        WorldState state = room.getWorldState();

        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PURCHASE_ORDER", Map.of("items", List.of(Map.of("sku", "cmos-cr2032", "qty", 1))));
        for (int i = 0; i < 6; i++) {
            state.tickCount++;
            storeInventoryEngine.tick(state);
        }
        String orderId = state.storeOrders.get(0).orderId;
        String serial = state.assetTraces.values().stream()
                .filter(t -> orderId.equals(t.orderId))
                .findFirst()
                .orElseThrow()
                .serial;

        GameBridge.ActionResult dispose = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "DISPOSE_ASSET", Map.of("serial", serial));
        assertTrue(dispose.ok());

        AssetTrace trace = state.assetTraces.get(serial);
        assertEquals("DESECHADO", trace.status);
        assertEquals(3, trace.history.size()); // ORDERED, DELIVERED_WAREHOUSE, DISPOSED

        // Cannot pick up disposed item
        GameBridge.ActionResult pickupAfter = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "PICKUP_ASSET", Map.of("serial", serial));
        assertFalse(pickupAfter.ok());
    }

    @Test
    void purchaseOrderWorksWithNonDefaultSlash27TiSubnetViaComprasAcl() {
        GameRoom room = roomRegistry.createRoom("STR-27", "edificio-operando", 66L);
        WorldState state = room.getWorldState();

        // Move PC-TI-01 to 10.10.20.2/27 (not 10.0.50.x) and update ROUTER-06 vlan50 + ACL
        var r06 = state.devices.get("ROUTER-06");
        r06.interfaces.get("vlan50").ip = "10.10.20.1";
        r06.interfaces.get("vlan50").subnetMask = "255.255.255.224";
        r06.firewallRules.add(0, new com.vertice.sistemas.model.DeviceModel.FirewallRule("R-TI-27", "ALLOW", "10.10.20.0/27", 80, "tcp"));
        var pcTi = state.devices.get("PC-TI-01");
        pcTi.interfaces.get("eth0").ip = "10.10.20.2";
        pcTi.interfaces.get("eth0").subnetMask = "255.255.255.224";
        pcTi.interfaces.get("eth0").gateway = "10.10.20.1";

        GameBridge.ActionResult ok = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "PURCHASE_ORDER", Map.of("items", List.of(Map.of("sku", "cmos-cr2032", "qty", 1))));
        assertTrue(ok.ok(), "Expected purchase to succeed on /27 TI subnet: " + ok.message());
    }
}
