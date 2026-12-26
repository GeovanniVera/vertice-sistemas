package com.vertice.sistemas;

import com.vertice.sistemas.bridge.GameBridge;
import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.BreakerSlot;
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
class BreakerLoadAndUpsProportionalTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private GameBridge gameBridge;

    @Autowired
    private HardwareEngine hardwareEngine;

    @Autowired
    private NetworkEngine networkEngine;

    @Autowired
    private MonitoringEngine monitoringEngine;

    @Test
    void p6RealBreakerLoadWattsScalesWithDevicesAndTripsOnOverload() {
        GameRoom room = roomRegistry.createRoom("BLK3-01", "edificio-operando", 301L);
        WorldState state = room.getWorldState();
        BreakerSlot b1 = state.breakerBoxes.get("BOX-P1-VEN").breakers.get("b1");

        // 7 PCs in row 1 (per-component watts)
        assertEquals(1308, b1.loadWatts);
        assertEquals("ON", b1.status);

        // Turn off all 7 PCs in row 1 -> loadWatts drops to 0W
        for (int i = 1; i <= 7; i++) {
            gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                    "TOGGLE_POWER", Map.of("deviceId", String.format("PC-VENTAS-%02d", i)));
        }
        assertEquals(0, b1.loadWatts);

        // Turn on 1 PC -> positive proportional watts (> 100W)
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_POWER", Map.of("deviceId", "PC-VENTAS-01"));
        assertTrue(b1.loadWatts > 100 && b1.loadWatts < 300, "Expected 1 PC loadWatts, got " + b1.loadWatts);

        // Lower maxWatts to 200W and tick -> overload trips b1, cuts power and emits BREAKER_TRIPPED alert
        b1.maxWatts = 200;
        hardwareEngine.tick(state);
        networkEngine.tick(state);
        monitoringEngine.tick(state);

        assertEquals("TRIPPED", b1.status);
        assertEquals(0, b1.loadWatts);
        assertFalse(state.devices.get("PC-VENTAS-01").hasPower);
        assertTrue(state.alerts.stream().anyMatch(a -> "BREAKER_TRIPPED".equals(a.code)));
    }

    @Test
    void p7UpsProportionalDrainEarlyAlertsAndAcRecovery() {
        GameRoom room = roomRegistry.createRoom("BLK3-02", "edificio-operando", 302L);
        WorldState state = room.getWorldState();
        UpsUnit mdfUps = state.upsUnits.get("UPS-MDF-01");
        DeviceState srv04 = state.devices.get("SRV-04");
        DeviceState srvBackup = state.devices.get("SRV-BACKUP");
        DeviceState swCore = state.devices.get("SW-CORE");
        srv04.bios.acPowerRecovery = "on";

        // Full MDF load (per-component watts)
        assertEquals(596, mdfUps.loadWatts);

        // Cut main switch on BOX-B1-SRV -> immediate ON_BATTERY + alert
        state.playerInventories.computeIfAbsent("p1", k -> new com.vertice.sistemas.model.DeviceModel.PlayerInventory("p1", "Inge")).equippedAccessory = "electrician-kit";
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_MAIN_SWITCH", Map.of("boxId", "BOX-B1-SRV"));
        assertEquals("ON_BATTERY", mdfUps.status);
        assertTrue(state.alerts.stream().anyMatch(a -> "UPS_ON_BATTERY".equals(a.code)));

        double beforeFullLoadTick = mdfUps.batteryPct;
        hardwareEngine.tick(state);
        double fullLoadDrop = beforeFullLoadTick - mdfUps.batteryPct;

        // Turn off SRV-BACKUP -> loadWatts drops to 530W and drain per tick decreases proportionally
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_POWER", Map.of("deviceId", "SRV-BACKUP"));
        assertEquals(383, mdfUps.loadWatts);
        double beforeReducedLoadTick = mdfUps.batteryPct;
        hardwareEngine.tick(state);
        double reducedLoadDrop = beforeReducedLoadTick - mdfUps.batteryPct;
        assertTrue(reducedLoadDrop < fullLoadDrop, "UPS drain must scale down when loadWatts decreases");

        // Drain to CRITICAL and then OFF
        boolean sawCriticalAlert = false;
        for (int i = 0; i < 6000 && !"OFF".equals(mdfUps.status); i++) {
            state.tickCount++;
            hardwareEngine.tick(state);
            monitoringEngine.tick(state);
            if ("CRITICAL".equals(mdfUps.status) && state.alerts.stream().anyMatch(a -> "UPS_CRITICAL".equals(a.code))) {
                sawCriticalAlert = true;
            }
        }
        assertTrue(sawCriticalAlert);
        assertEquals("OFF", mdfUps.status);
        assertFalse(srv04.powered);
        assertFalse(swCore.powered);
        assertTrue(state.alerts.stream().anyMatch(a -> "UPS_OFF".equals(a.code)));

        // Restore main switch -> UPS ONLINE, SW-CORE and SRV-04(acPowerRecovery=on) auto-boot
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_MAIN_SWITCH", Map.of("boxId", "BOX-B1-SRV"));
        assertEquals("ONLINE", mdfUps.status);
        assertTrue(swCore.powered);
        assertTrue(srv04.powered);
    }
}
