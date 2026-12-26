package com.vertice.sistemas;

import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.bridge.*;
import com.vertice.sistemas.engine.hardware.*;
import com.vertice.sistemas.engine.os.*;
import com.vertice.sistemas.engine.network.*;
import com.vertice.sistemas.engine.economy.*;
import com.vertice.sistemas.model.DeviceModel.TraceResult;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class VerticalSliceIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private NetworkEngine networkEngine;

    @Autowired
    private L2L3Engine l2l3Engine;

    @Autowired
    private OsEngine osEngine;

    @Autowired
    private MonitoringEngine monitoringEngine;

    @Autowired
    private GameBridge gameBridge;

    @Test
    void verticalSliceVentasEndToEndResolution() {
        GameRoom room = roomRegistry.createRoom("TEST-01", "vertical-slice-ventas", 42L);
        WorldState state = room.getWorldState();

        // 1. Initial broken state: NO_LINK on Ventas PCs
        assertEquals("ACTIVO", state.activeTicket.status);
        assertEquals(25000, state.balanceMxn);
        TraceResult initialTrace = l2l3Engine.tracePacket(state, "PC-VENTAS-01", "ventas.vertice.local", 80);
        assertFalse(initialTrace.success());
        assertEquals("NO_LINK", initialTrace.statusCode());

        // 2. Reconnect IDF-P1 uplink to ODF-P1:lc1 via GameBridge
        GameBridge.ActionResult cableRes = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "CONNECT_CABLE", Map.of(
                        "devA", "IDF-P1", "portA", "uplink",
                        "devB", "ODF-P1", "portB", "lc1"
                ));
        assertTrue(cableRes.ok());

        // Now ping succeeds, but HTTP port 80 is blocked by ufw on SRV-04
        TraceResult pingRes = l2l3Engine.tracePacket(state, "PC-VENTAS-01", "10.0.100.10", 0);
        assertTrue(pingRes.success());

        TraceResult httpBlocked = l2l3Engine.tracePacket(state, "PC-VENTAS-01", "ventas.vertice.local", 80);
        assertFalse(httpBlocked.success());
        assertEquals("FIREWALL_BLOCK", httpBlocked.statusCode());
        assertFalse(state.devices.get("SRV-04").logs.get("firewall.log").isEmpty());

        // 3. Fix firewall via OsEngine terminal command on SRV-04
        OsEngine.TerminalResult ufwRes = osEngine.executeCommand(state, "SRV-04", "ufw allow 80/tcp");
        assertTrue(ufwRes.stateChanged());

        monitoringEngine.tick(state);

        // 4. Verify all 42 Ventas stations reach ventas.vertice.local and ticket resolves
        assertEquals("RESUELTO", state.activeTicket.status);
        assertEquals(42, state.activeTicket.ventasReachableCount);
        assertEquals(30000, state.balanceMxn);
    }

    @Test
    void deviceLockPreventsConcurrentMutation() {
        GameRoom room = roomRegistry.createRoom("LOCK-01", "edificio-operando", 99L);
        WorldState state = room.getWorldState();

        GameBridge.ActionResult lock1 = gameBridge.handleAction(
                state, room.getLockManager(), "player-a", "Ana",
                "LOCK_DEVICE", Map.of("deviceId", "SRV-04"));
        assertTrue(lock1.ok());

        GameBridge.ActionResult lock2 = gameBridge.handleAction(
                state, room.getLockManager(), "player-b", "Luis",
                "LOCK_DEVICE", Map.of("deviceId", "SRV-04"));
        assertFalse(lock2.ok());

        GameBridge.ActionResult toggleBlocked = gameBridge.handleAction(
                state, room.getLockManager(), "player-b", "Luis",
                "TOGGLE_POWER", Map.of("deviceId", "SRV-04"));
        assertFalse(toggleBlocked.ok());
        assertTrue(state.devices.get("SRV-04").powered);
    }

    @Test
    void snapshotPersistsAndReloads() {
        GameRoom room = roomRegistry.createRoom("PERSIST-01", "edificio-operando", 123L);
        room.getWorldState().tickCount = 77;
        roomRegistry.persistRoom(room);

        GameRoom reloaded = roomRegistry.getOrLoadRoom("PERSIST-01").orElseThrow();
        assertEquals(77, reloaded.getWorldState().tickCount);
        assertEquals(123L, reloaded.getWorldState().seed);
    }

    @Test
    void osLoginDnsAndSubnetFirewallRulesWork() {
        GameRoom room = roomRegistry.createRoom("OS-01", "edificio-operando", 55L);
        WorldState state = room.getWorldState();

        // OS Login check
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "OS_LOGIN", Map.of("deviceId", "PC-TI-01", "username", "sysadmin", "password", "vertice123")).ok());
        assertFalse(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "OS_LOGIN", Map.of("deviceId", "PC-TI-01", "username", "sysadmin", "password", "wrong")).ok());

        // Custom DNS add + subnet firewall deny/allow
        OsEngine.TerminalResult dnsAdd = osEngine.executeCommand(state, "SRV-04", "dns add portal.vertice.local 10.0.100.10");
        assertTrue(dnsAdd.stateChanged());
        assertTrue(l2l3Engine.tracePacket(state, "PC-VENTAS-01", "portal.vertice.local", 80).success());

        osEngine.executeCommand(state, "SRV-04", "ufw deny from 10.0.10.0/24 to any port 80");
        assertEquals("FIREWALL_BLOCK", l2l3Engine.tracePacket(state, "PC-VENTAS-01", "portal.vertice.local", 80).statusCode());
        // PC-TI-01 (10.0.50.10) is NOT blocked by 10.0.10.0/24 rule
        assertTrue(l2l3Engine.tracePacket(state, "PC-TI-01", "portal.vertice.local", 80).success());
    }
}
