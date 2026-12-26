package com.vertice.sistemas;

import com.vertice.sistemas.bridge.GameBridge;
import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.network.L2L3Engine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.engine.os.OsEngine;
import com.vertice.sistemas.model.DeviceModel.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class EndToEndNewPcAndFirewallTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private GameBridge gameBridge;

    @Autowired
    private StoreInventoryEngine storeInventoryEngine;

    @Autowired
    private HardwareEngine hardwareEngine;

    @Autowired
    private OsEngine osEngine;

    @Autowired
    private NetworkEngine networkEngine;

    @Autowired
    private L2L3Engine l2l3Engine;

    @Test
    void fullLogisticsAssemblyDeskBiosOsAndFirewallLifecycle() {
        GameRoom room = roomRegistry.createRoom("E2E-01", "edificio-operando", 777L);
        WorldState state = room.getWorldState();

        // 1. Order & carry desk, then build empty desk in RH (18, 10)
        AssetTrace deskTrace = new AssetTrace("SN-TEST-DESK-1", "desk-workstation", "Mesa Estación de Trabajo", "furniture_desk", 1, "TEST");
        deskTrace.status = "EN_MANO";
        state.assetTraces.put(deskTrace.serial, deskTrace);
        PlayerInventory inv = state.playerInventories.computeIfAbsent("p1", k -> new PlayerInventory("p1", "Inge"));
        inv.handsDeviceId = deskTrace.serial;
        inv.equippedAccessory = "builder-kit";

        GameBridge.ActionResult deskRes = gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "CREATE_DESK", Map.of("tx", 18, "ty", 13, "department", "RH", "floor", "P1"));
        assertTrue(deskRes.ok(), deskRes.message());
        String deskId = "MESA-P1-18-13";
        assertNotNull(state.desks.get(deskId));
        assertNull(state.desks.get(deskId).deviceId);

        // 2. Order all components, monitor, peripherals, and USB ISO
        List<Map<String, Object>> items = List.of(
                Map.of("sku", "pc-chassis", "qty", 1),
                Map.of("sku", "mobo-atx", "qty", 1),
                Map.of("sku", "cpu-i5", "qty", 1),
                Map.of("sku", "fan-120", "qty", 1),
                Map.of("sku", "ram-8g", "qty", 1),
                Map.of("sku", "disk-500", "qty", 1),
                Map.of("sku", "psu-500", "qty", 1),
                Map.of("sku", "sata-cable", "qty", 1),
                Map.of("sku", "nic-1g", "qty", 1),
                Map.of("sku", "monitor-24", "qty", 1),
                Map.of("sku", "peripherals-kit", "qty", 1),
                Map.of("sku", "usb-iso", "qty", 1)
        );
        GameBridge.ActionResult orderRes = gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PURCHASE_ORDER", Map.of("items", items));
        assertTrue(orderRes.ok(), orderRes.message());

        for (int i = 0; i < 6; i++) {
            state.tickCount++;
            storeInventoryEngine.tick(state);
        }

        // 3. Pick up chassis -> Hands -> Workbench
        String orderId = state.storeOrders.get(0).orderId;
        AssetTrace chassis = state.assetTraces.values().stream()
                .filter(a -> "pc-chassis".equals(a.sku) && orderId.equals(a.orderId))
                .findFirst().orElseThrow();
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PICKUP_ASSET", Map.of("serial", chassis.serial)).ok());
        String customPcId = state.playerInventories.get("p1").handsDeviceId;
        assertNotNull(customPcId);
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PLACE_ON_WORKBENCH", Map.of("deviceId", customPcId)).ok());

        // 4. Pick up small/large parts -> Backpack/Hands -> Tray -> Install on Workbench
        List<String> partSkus = List.of("mobo-atx", "cpu-i5", "fan-120", "ram-8g", "disk-500", "psu-500", "nic-1g");
        for (String sku : partSkus) {
            AssetTrace part = state.assetTraces.values().stream()
                    .filter(a -> sku.equals(a.sku) && orderId.equals(a.orderId))
                    .findFirst().orElseThrow();
            assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                    "PICKUP_ASSET", Map.of("serial", part.serial)).ok());
            String inHands = state.playerInventories.get("p1").handsDeviceId;
            if (part.serial.equals(inHands)) {
                assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                        "TRANSFER_ASSET", Map.of("from", "HANDS", "to", "WORKBENCH", "serial", part.serial)).ok());
            } else {
                assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                        "STAGE_PART_BENCH", Map.of("serial", part.serial)).ok());
            }
            state.playerInventories.get("p1").equippedAccessory = "workshop-kit";
            assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                    "INSTALL_WORKBENCH_PART", Map.of("serial", part.serial)).ok());
        }
        AssetTrace sataCable = state.assetTraces.values().stream()
                .filter(a -> "sata-cable".equals(a.sku) && orderId.equals(a.orderId))
                .findFirst().orElseThrow();
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PICKUP_ASSET", Map.of("serial", sataCable.serial)).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "STAGE_PART_BENCH", Map.of("serial", sataCable.serial)).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_INTERNAL_CABLE", Map.of("cableId", "atx24")).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_INTERNAL_CABLE", Map.of("cableId", "pwrDisk")).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_INTERNAL_CABLE", Map.of("cableId", "sata")).ok());
        assertNotNull(state.devices.get(customPcId).interfaces.get("eth0"), "NIC must add eth0 interface");

        // 5. Pickup assembled PC -> Mount on desk -> auto-renames to PC-RH-01
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PICKUP_FROM_WORKBENCH", Map.of("deviceId", customPcId)).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PLACE_PC_ON_DESK", Map.of("deskId", deskId)).ok());
        assertEquals("PC-RH-01", state.desks.get(deskId).deviceId);
        DeviceState pcRh = state.devices.get("PC-RH-01");
        assertNotNull(pcRh);

        // 6. Mount Monitor and Peripherals
        AssetTrace monitor = state.assetTraces.values().stream()
                .filter(a -> "monitor-24".equals(a.sku) && orderId.equals(a.orderId)).findFirst().orElseThrow();
        AssetTrace periphs = state.assetTraces.values().stream()
                .filter(a -> "peripherals-kit".equals(a.sku) && orderId.equals(a.orderId)).findFirst().orElseThrow();
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PICKUP_ASSET", Map.of("serial", monitor.serial)).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PLACE_MONITOR_ON_DESK", Map.of("deskId", deskId)).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PICKUP_ASSET", Map.of("serial", periphs.serial)).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PLACE_PERIPHERALS_ON_DESK", Map.of("deskId", deskId)).ok());
        assertTrue(state.desks.get(deskId).hasMonitor && state.desks.get(deskId).hasPeripherals);

        // 7. Power on -> NO_BOOT_DEVICE -> Insert USB ISO -> Install OS -> Set IP
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_POWER", Map.of("deviceId", "PC-RH-01")).ok());
        assertEquals("NO_BOOT_DEVICE", pcRh.bios.postStatus);

        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "INSERT_USB", Map.of("deviceId", "PC-RH-01", "iso", "vertice-desktop.iso")).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "INSTALL_OS", Map.of("deviceId", "PC-RH-01", "hostname", "pc-rh-01", "username", "rh", "password", "1234")).ok());
        assertTrue(pcRh.bios.osInstalled && pcRh.bios.osRunning);

        osEngine.executeCommand(state, "PC-RH-01", "ip set 10.0.10.99 10.0.10.1 10.0.100.1");

        // 8. Connect PC-RH-01 directly to SW-CORE spare port or IDF-P1, verify open access -> firewall protection
        assertTrue(networkEngine.connectCable(state, "PC-RH-01", "eth0", "IDF-P1", "p43"));
        networkEngine.tick(state);

        TraceResult openHttp = l2l3Engine.tracePacket(state, "PC-RH-01", "ventas.vertice.local", 80);
        assertTrue(openHttp.success(), "Unprotected server should allow HTTP access: " + openHttp.message());

        osEngine.executeCommand(state, "SRV-04", "ufw deny from 10.0.10.0/24 to any port 80");
        TraceResult blockedHttp = l2l3Engine.tracePacket(state, "PC-RH-01", "ventas.vertice.local", 80);
        assertFalse(blockedHttp.success());
        assertEquals("FIREWALL_BLOCK", blockedHttp.statusCode());

        // 9. Electrical & UPS fault/recovery
        state.playerInventories.get("p1").equippedAccessory = "electrician-kit";
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "SIMULATE_BREAKER_FAULT", Map.of("boxId", "BOX-B1-SRV", "slotId", "b1", "faultType", "BURNED")).ok());
        hardwareEngine.tick(state);
        assertEquals("ON_BATTERY", state.upsUnits.get("UPS-MDF-01").status);
        assertFalse(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_BREAKER", Map.of("boxId", "BOX-B1-SRV", "slotId", "b1")).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PURCHASE_ORDER", Map.of("items", List.of(Map.of("sku", "breaker-20a", "qty", 1)))).ok());
        for (int i = 0; i < 6; i++) {
            state.tickCount++;
            storeInventoryEngine.tick(state);
        }
        String breakerOrderId = state.storeOrders.get(state.storeOrders.size() - 1).orderId;
        String breakerSerial = state.assetTraces.values().stream()
                .filter(t -> breakerOrderId.equals(t.orderId) && "breaker-20a".equals(t.sku))
                .map(t -> t.serial).findFirst().orElseThrow();
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PICKUP_ASSET", Map.of("serial", breakerSerial)).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "REPLACE_BREAKER", Map.of("boxId", "BOX-B1-SRV", "slotId", "b1")).ok());
        assertEquals("ONLINE", state.upsUnits.get("UPS-MDF-01").status);
    }

    @Test
    void idfPowerOutageShutsDownSwitchAndNonRouterGatewayIsRejected() {
        GameRoom room = roomRegistry.createRoom("E2E-02", "edificio-operando", 888L);
        WorldState state = room.getWorldState();

        // 1. Non-router PC used as gateway to cross subnet must be rejected (NO_ROUTE)
        DeviceState pc2 = state.devices.get("PC-VENTAS-02");
        assertNotNull(pc2);
        String pc2Ip = pc2.interfaces.get("eth0").ip; // 10.0.10.12
        osEngine.executeCommand(state, "PC-VENTAS-01", "ip set 10.0.10.11 " + pc2Ip + " 10.0.100.1");
        TraceResult badGw = l2l3Engine.tracePacket(state, "PC-VENTAS-01", "10.0.100.10", 80);
        assertFalse(badGw.success());
        assertEquals("NO_ROUTE", badGw.statusCode());

        // Restore valid router gateway
        osEngine.executeCommand(state, "PC-VENTAS-01", "ip set 10.0.10.11 10.0.10.1 10.0.100.1");
        assertTrue(l2l3Engine.tracePacket(state, "PC-VENTAS-01", "10.0.100.10", 80).success());

        // 2. Cutting BOX-P1-IDF drains UPS-P1-IDF and shuts down IDF-P1 when UPS reaches OFF
        state.playerInventories.computeIfAbsent("p1", k -> new PlayerInventory("p1", "Inge")).equippedAccessory = "electrician-kit";
        assertTrue(state.devices.get("IDF-P1").powered);
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "SIMULATE_BREAKER_FAULT", Map.of("boxId", "BOX-P1-IDF", "slotId", "b1", "faultType", "BURNED")).ok());
        for (int i = 0; i < 20000 && !"OFF".equals(state.upsUnits.get("UPS-P1-IDF").status); i++) {
            state.tickCount++;
            hardwareEngine.tick(state);
        }
        assertEquals("OFF", state.upsUnits.get("UPS-P1-IDF").status);
        assertFalse(state.devices.get("IDF-P1").powered);
    }
}
