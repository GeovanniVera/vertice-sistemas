package com.vertice.sistemas;

import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.bridge.GameBridge;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class WorldMapRackIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private GameBridge gameBridge;

    @Autowired
    private StoreInventoryEngine storeInventoryEngine;

    @Test
    void fullRackUnmountWorkbenchRepairAndRemountLoop() {
        GameRoom room = roomRegistry.createRoom("MAP-01", "edificio-operando", 111L);
        WorldState state = room.getWorldState();

        // Buy & deliver a replacement disk first
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PURCHASE_ORDER", Map.of("items", List.of(Map.of("sku", "disk-500", "qty", 1))));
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
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PICKUP_ASSET", Map.of("serial", serial));
        assertTrue(state.playerInventories.get("p1").bagSerials.contains(serial));

        // 1. Unmount SRV-04 fails while powered / PDU / Ethernet connected
        GameBridge.ActionResult failUnmount = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "UNMOUNT_DEVICE", Map.of("deviceId", "SRV-04"));
        assertFalse(failUnmount.ok());

        // Power off, disconnect PDU & eth0
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_POWER", Map.of("deviceId", "SRV-04"));
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_PDU", Map.of("deviceId", "SRV-04"));
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "DISCONNECT_CABLE", Map.of("deviceId", "SRV-04", "portId", "eth0"));

        // 2. Now unmount succeeds -> SRV-04 goes to hands
        GameBridge.ActionResult okUnmount = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "UNMOUNT_DEVICE", Map.of("deviceId", "SRV-04"));
        assertTrue(okUnmount.ok());
        assertEquals("SRV-04", state.playerInventories.get("p1").handsDeviceId);
        assertEquals("IN_HANDS", state.devices.get("SRV-04").mountingState);

        // 3. Place on Workbench + stage part
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PLACE_ON_WORKBENCH", Map.of("deviceId", "SRV-04")).ok());
        assertNull(state.playerInventories.get("p1").handsDeviceId);
        assertEquals("SRV-04", state.workbench.assemblySlotDeviceId);
        assertTrue(state.devices.get("SRV-04").vgaConnected);

        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "STAGE_PART_BENCH", Map.of("serial", serial)).ok());
        assertTrue(state.workbench.partsTraySerials.contains(serial));

        // 4. Replace component, pick up from workbench, mount back in Rack 12U
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "REPLACE_COMPONENT", Map.of("deviceId", "SRV-04", "slot", "disk", "serial", serial, "capacityValue", 500)).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "PICKUP_FROM_WORKBENCH", Map.of("deviceId", "SRV-04")).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "MOUNT_DEVICE", Map.of("deviceId", "SRV-04")).ok());
        assertEquals("INSTALLED", state.devices.get("SRV-04").mountingState);
    }

    @Test
    void playerMovementUpdatesFloorAndCoordinates() {
        GameRoom room = roomRegistry.createRoom("MAP-02", "edificio-operando", 222L);
        WorldState state = room.getWorldState();

        GameBridge.ActionResult moveRes = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "MOVE_PLAYER", Map.of("floor", "B1", "x", 72, "y", 40));
        assertTrue(moveRes.ok());
        assertEquals("B1", state.playerInventories.get("p1").floor);
        assertEquals(72.0, state.playerInventories.get("p1").x);
    }
}
