package com.vertice.sistemas;

import com.vertice.sistemas.bridge.GameBridge;
import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.UpsUnit;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class PowerAndAcRecoveryIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private GameBridge gameBridge;

    @Autowired
    private HardwareEngine hardwareEngine;

    @Autowired
    private NetworkEngine networkEngine;

    @Test
    void p2AndP3BreakerCutRemovesHasPowerLinkAndBlocksPowerOn() {
        GameRoom room = roomRegistry.createRoom("PWR-01", "edificio-operando", 101L);
        WorldState state = room.getWorldState();
        state.playerInventories.computeIfAbsent("p1", k -> new com.vertice.sistemas.model.DeviceModel.PlayerInventory("p1", "Inge")).equippedAccessory = "electrician-kit";
        DeviceState pc1 = state.devices.get("PC-VENTAS-01");

        assertTrue(pc1.hasPower);
        assertTrue(pc1.powered);
        assertTrue(pc1.interfaces.get("eth0").linkUp);

        // P2: Trip BOX-P1-VEN:b1
        GameBridge.ActionResult tripRes = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_BREAKER", Map.of("boxId", "BOX-P1-VEN", "slotId", "b1"));
        assertTrue(tripRes.ok());
        assertFalse(pc1.hasPower);
        assertFalse(pc1.powered);
        assertFalse(pc1.interfaces.get("eth0").linkUp);

        // P3: Attempting to power on without electricity fails with NO_POWER
        GameBridge.ActionResult powerRes = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_POWER", Map.of("deviceId", "PC-VENTAS-01"));
        assertFalse(powerRes.ok());
        assertEquals("NO_POWER", powerRes.reason());
        assertFalse(pc1.powered);
    }

    @Test
    void p4aBreakerRestoreWithAcRecoveryOffRequiresManualPowerOn() {
        GameRoom room = roomRegistry.createRoom("PWR-02", "edificio-operando", 102L);
        WorldState state = room.getWorldState();
        state.playerInventories.computeIfAbsent("p1", k -> new com.vertice.sistemas.model.DeviceModel.PlayerInventory("p1", "Inge")).equippedAccessory = "electrician-kit";
        DeviceState pc1 = state.devices.get("PC-VENTAS-01");
        pc1.bios.acPowerRecovery = "off";

        // Cut b1
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_BREAKER", Map.of("boxId", "BOX-P1-VEN", "slotId", "b1"));
        assertFalse(pc1.hasPower);
        assertFalse(pc1.powered);

        // Restore b1 -> hasPower returns, PC remains off
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_BREAKER", Map.of("boxId", "BOX-P1-VEN", "slotId", "b1"));
        assertTrue(pc1.hasPower);
        assertFalse(pc1.powered);
        assertFalse(pc1.powerSwitch);
        assertFalse(pc1.interfaces.get("eth0").linkUp);

        // Manual power on succeeds
        GameBridge.ActionResult onRes = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_POWER", Map.of("deviceId", "PC-VENTAS-01"));
        assertTrue(onRes.ok());
        assertTrue(pc1.powered);
        assertTrue(pc1.interfaces.get("eth0").linkUp);
    }

    @Test
    void p4bBreakerRestoreWithAcRecoveryOnAutoBootsPcAndLink() {
        GameRoom room = roomRegistry.createRoom("PWR-03", "edificio-operando", 103L);
        WorldState state = room.getWorldState();
        state.playerInventories.computeIfAbsent("p1", k -> new com.vertice.sistemas.model.DeviceModel.PlayerInventory("p1", "Inge")).equippedAccessory = "electrician-kit";
        DeviceState pc1 = state.devices.get("PC-VENTAS-01");
        pc1.bios.acPowerRecovery = "on";

        // Cut b1
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_BREAKER", Map.of("boxId", "BOX-P1-VEN", "slotId", "b1"));
        assertFalse(pc1.hasPower);
        assertFalse(pc1.powered);
        assertFalse(pc1.interfaces.get("eth0").linkUp);

        // Restore b1 -> auto-boots PC and restores eth0.linkUp
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_BREAKER", Map.of("boxId", "BOX-P1-VEN", "slotId", "b1"));
        assertTrue(pc1.hasPower);
        assertTrue(pc1.powerSwitch);
        assertTrue(pc1.powered);
        assertTrue(pc1.interfaces.get("eth0").linkUp);
    }

    @Test
    void p4cMdfUpsExhaustionAndRestoreAutoBootsCoreSwitchAndRouter() {
        GameRoom room = roomRegistry.createRoom("PWR-04", "edificio-operando", 104L);
        WorldState state = room.getWorldState();
        state.playerInventories.computeIfAbsent("p1", k -> new com.vertice.sistemas.model.DeviceModel.PlayerInventory("p1", "Inge")).equippedAccessory = "electrician-kit";
        DeviceState swCore = state.devices.get("SW-CORE");
        DeviceState router06 = state.devices.get("ROUTER-06");
        UpsUnit mdfUps = state.upsUnits.get("UPS-MDF-01");

        // Cut BOX-B1-SRV:b1 and drain UPS-MDF-01 to 0%
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_BREAKER", Map.of("boxId", "BOX-B1-SRV", "slotId", "b1"));
        for (int i = 0; i < 5000 && !"OFF".equals(mdfUps.status); i++) {
            state.tickCount++;
            hardwareEngine.tick(state);
            networkEngine.tick(state);
        }
        assertEquals("OFF", mdfUps.status);
        assertFalse(swCore.hasPower);
        assertFalse(swCore.powered);
        assertFalse(router06.powered);

        // Restore BOX-B1-SRV:b1 -> UPS goes ONLINE and SW-CORE + ROUTER-06 auto-boot
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_BREAKER", Map.of("boxId", "BOX-B1-SRV", "slotId", "b1"));
        assertEquals("ONLINE", mdfUps.status);
        assertTrue(swCore.hasPower);
        assertTrue(swCore.powered);
        assertTrue(router06.hasPower);
        assertTrue(router06.powered);
    }

    @Test
    void p11MainPanelHierarchyPropagatesOutageAndAggregatesWatts() {
        GameRoom room = roomRegistry.createRoom("PWR-TREE-01", "edificio-operando", 301L);
        WorldState state = room.getWorldState();
        state.playerInventories.computeIfAbsent("p1", k -> new com.vertice.sistemas.model.DeviceModel.PlayerInventory("p1", "Inge")).equippedAccessory = "electrician-kit";
        hardwareEngine.tick(state);

        var mainBox = state.breakerBoxes.get("BOX-MAIN");
        assertNotNull(mainBox);
        assertTrue(mainBox.breakers.get("b-B1").loadWatts > 0);
        assertTrue(mainBox.breakers.get("b-P1").loadWatts > 0);
        assertTrue(state.powerLinks.stream().anyMatch(p -> "BOX-MAIN".equals(p.fromId)));
        assertTrue(state.powerLinks.stream().anyMatch(p -> "PDU-B1-01".equals(p.fromId)));

        DeviceState pcVentas = state.devices.get("PC-VENTAS-01");
        DeviceState pcTi = state.devices.get("PC-TI-01");
        UpsUnit mdfUps = state.upsUnits.get("UPS-MDF-01");
        UpsUnit p1Ups = state.upsUnits.get("UPS-P1-IDF");

        assertTrue(pcVentas.hasPower && pcVentas.powered);
        assertTrue(pcTi.hasPower && pcTi.powered);
        assertEquals("ONLINE", mdfUps.status);

        // 1. Cut only P1 feeder on BOX-MAIN: P1 PCs drop, P1 UPS goes ON_BATTERY, P2 PC-TI-01 stays UP
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_BREAKER", Map.of("boxId", "BOX-MAIN", "slotId", "b-P1"));
        assertFalse(pcVentas.hasPower);
        assertFalse(pcVentas.powered);
        assertEquals("ON_BATTERY", p1Ups.status);
        assertTrue(pcTi.hasPower && pcTi.powered);
        assertEquals("ONLINE", mdfUps.status);

        // Restore P1 feeder
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_BREAKER", Map.of("boxId", "BOX-MAIN", "slotId", "b-P1"));
        assertTrue(pcVentas.hasPower);
        assertEquals("ONLINE", p1Ups.status);

        // 2. Cut BOX-MAIN main switch -> ALL floors lose AC (PCs drop, all UPS go ON_BATTERY)
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_MAIN_SWITCH", Map.of("boxId", "BOX-MAIN")).ok());
        assertFalse(pcVentas.hasPower);
        assertFalse(pcTi.hasPower);
        assertEquals("ON_BATTERY", mdfUps.status);
        assertEquals("ON_BATTERY", p1Ups.status);
    }
}
