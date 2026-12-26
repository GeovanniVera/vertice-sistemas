package com.vertice.sistemas;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.vertice.sistemas.bridge.GameBridge;
import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.engine.os.OsEngine;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.RackModel;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class ModularRackAndFiberOdfIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private GameBridge gameBridge;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private OsEngine osEngine;

    @Test
    void p9IndependentRacksAndPatchPanelsPerFloor() {
        GameRoom room = roomRegistry.createRoom("RK-01", "edificio-operando", 401L);
        WorldState state = room.getWorldState();

        RackModel rackB1 = state.racks.get("RACK-B1");
        RackModel rackP1 = state.racks.get("RACK-P1");
        RackModel rackP2 = state.racks.get("RACK-P2");

        assertNotNull(rackB1);
        assertNotNull(rackP1);
        assertNotNull(rackP2);
        assertEquals(24, rackB1.totalUnits);
        assertEquals(12, rackP1.totalUnits);
        assertEquals(12, rackP2.totalUnits);

        assertTrue(rackP1.slots.stream().anyMatch(s -> "PP-P1-01".equals(s.deviceId)));
        assertTrue(rackP1.slots.stream().anyMatch(s -> "ODF-P1".equals(s.deviceId)));
        assertTrue(rackP1.slots.stream().anyMatch(s -> "IDF-P1".equals(s.deviceId)));

        assertTrue(rackP2.slots.stream().anyMatch(s -> "PP-P2-01".equals(s.deviceId)));
        assertTrue(rackP2.slots.stream().anyMatch(s -> "ODF-P2".equals(s.deviceId)));
        assertTrue(rackP2.slots.stream().anyMatch(s -> "IDF-P2".equals(s.deviceId)));

        assertNull(state.devices.get("PATCH-PANEL-01"));
    }

    @Test
    void p10MountDeviceInSpecificRackSlotAndPersist() throws Exception {
        GameRoom room = roomRegistry.createRoom("RK-02", "edificio-operando", 402L);
        WorldState state = room.getWorldState();

        // Power off, disconnect PDU & eth0 on SRV-BACKUP, unmount and remount into slot 10U
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_POWER", Map.of("deviceId", "SRV-BACKUP")).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_PDU", Map.of("deviceId", "SRV-BACKUP")).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "DISCONNECT_CABLE", Map.of("deviceId", "SRV-BACKUP", "portId", "eth0")).ok());
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "UNMOUNT_DEVICE", Map.of("deviceId", "SRV-BACKUP")).ok());

        RackModel rackB1 = state.racks.get("RACK-B1");
        assertTrue(rackB1.slots.stream().noneMatch(s -> "SRV-BACKUP".equals(s.deviceId)));

        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "MOUNT_DEVICE", Map.of("deviceId", "SRV-BACKUP", "rackId", "RACK-B1", "uPosition", 10)).ok());

        String json = objectMapper.writeValueAsString(state);
        WorldState reloaded = objectMapper.readValue(json, WorldState.class);
        RackModel reloadedB1 = reloaded.racks.get("RACK-B1");
        assertEquals("SRV-BACKUP", reloadedB1.slots.stream().filter(s -> s.uPosition == 10).findFirst().orElseThrow().deviceId);
        assertEquals("SRV-BACKUP", reloadedB1.slots.stream().filter(s -> s.uPosition == 11).findFirst().orElseThrow().deviceId);
    }

    @Test
    void p11DirectSwitchConnectionWorksWithStructuredCablingWarning() {
        GameRoom room = roomRegistry.createRoom("RK-03", "edificio-operando", 403L);
        WorldState state = room.getWorldState();
        state.playerInventories.computeIfAbsent("p1", k -> new com.vertice.sistemas.model.DeviceModel.PlayerInventory("p1", "Inge")).equippedAccessory = "xray-glasses";

        // Disconnect FP-IDF-P2-R1:p1 from PP-P2-01 and connect directly to IDF-P2:p2
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "DISCONNECT_RACK_FACEPLATE_PATCH", Map.of("rackFaceplateId", "FP-IDF-P2-R1", "rackPortId", "p1")).ok());

        GameBridge.ActionResult directRes = gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "CONNECT_RACK_FACEPLATE_PATCH", Map.of(
                        "rackFaceplateId", "FP-IDF-P2-R1",
                        "rackPortId", "p1",
                        "targetDeviceId", "IDF-P2",
                        "patchPortId", "p2"
                ));
        assertTrue(directRes.ok());
        assertTrue(state.faceplates.get("FP-IDF-P2-R1").ports.get("p1").directSwitchWarning);
        assertTrue(state.devices.get("PC-TI-01").interfaces.get("eth0").linkUp);
        assertTrue(state.devices.get("IDF-P2").interfaces.get("p2").linkUp);
        assertTrue(state.alerts.stream().anyMatch(a -> "STRUCTURED_CABLING_BYPASS".equals(a.code)));
    }

    @Test
    void p12FiberBackboneRequiresOdfRiserPatchCordAndSfpModule() {
        GameRoom room = roomRegistry.createRoom("RK-04", "edificio-operando", 404L);
        WorldState state = room.getWorldState();
        state.playerInventories.computeIfAbsent("p1", k -> new com.vertice.sistemas.model.DeviceModel.PlayerInventory("p1", "Inge")).equippedAccessory = "xray-glasses";
        DeviceState idfP1 = state.devices.get("IDF-P1");
        DeviceState swCore = state.devices.get("SW-CORE");

        assertTrue(idfP1.interfaces.get("uplink").linkUp);
        assertTrue(swCore.interfaces.get("sfp1").linkUp);

        // 1. Remove SFP+ module on IDF-P1:uplink -> both endpoints go linkDown
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_SFP_MODULE", Map.of("deviceId", "IDF-P1", "portId", "uplink")).ok());
        assertFalse(idfP1.interfaces.get("uplink").linkUp);
        assertFalse(swCore.interfaces.get("sfp1").linkUp);

        // Reinstall SFP+ -> both return to linkUp
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_SFP_MODULE", Map.of("deviceId", "IDF-P1", "portId", "uplink")).ok());
        assertTrue(idfP1.interfaces.get("uplink").linkUp);
        assertTrue(swCore.interfaces.get("sfp1").linkUp);

        // 2. Cut vertical riser fiber ODF-B1:riser1 -> both endpoints go linkDown
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "DISCONNECT_CABLE", Map.of("deviceId", "ODF-B1", "portId", "riser1")).ok());
        assertFalse(idfP1.interfaces.get("uplink").linkUp);
        assertFalse(swCore.interfaces.get("sfp1").linkUp);
    }

    @Test
    void p13SwitchCliAcceptsL2CommandsAndRejectsLinuxCommands() {
        GameRoom room = roomRegistry.createRoom("RK-05", "edificio-operando", 405L);
        WorldState state = room.getWorldState();

        OsEngine.TerminalResult idfHelp = osEngine.executeCommand(state, "IDF-P1", "help");
        assertTrue(idfHelp.output().contains("Comandos CLI de Switch (IDF-P1)"));
        assertFalse(idfHelp.output().contains("Dispositivo de red administrado"));

        OsEngine.TerminalResult coreMac = osEngine.executeCommand(state, "SW-CORE", "show mac address-table");
        assertTrue(coreMac.output().contains("Mac Address"));

        OsEngine.TerminalResult idfLs = osEngine.executeCommand(state, "IDF-P1", "ls");
        assertTrue(idfLs.output().contains("Comando no disponible en consola de switch"));
    }
}
