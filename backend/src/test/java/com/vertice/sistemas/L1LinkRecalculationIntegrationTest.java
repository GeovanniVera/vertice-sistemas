package com.vertice.sistemas;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.vertice.sistemas.bridge.GameBridge;
import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class L1LinkRecalculationIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private GameBridge gameBridge;

    @Autowired
    private NetworkEngine networkEngine;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void p5aDisconnectingPatchToSwitchDropsBothEndpointsAndReconnectRestores() {
        GameRoom room = roomRegistry.createRoom("L1-01", "edificio-operando", 201L);
        WorldState state = room.getWorldState();
        DeviceState pc1 = state.devices.get("PC-VENTAS-01");
        DeviceState idfP1 = state.devices.get("IDF-P1");

        assertTrue(pc1.interfaces.get("eth0").linkUp);
        assertTrue(idfP1.interfaces.get("p1").linkUp);

        // Cut pp1 <-> IDF-P1:p1
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "DISCONNECT_CABLE", Map.of("deviceId", "IDF-P1", "portId", "p1")).ok());
        assertFalse(pc1.interfaces.get("eth0").linkUp);
        assertFalse(idfP1.interfaces.get("p1").linkUp);

        // Reconnect pp1 <-> IDF-P1:p1
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "CONNECT_CABLE", Map.of("devA", "PP-P1-01", "portA", "pp1", "devB", "IDF-P1", "portB", "p1")).ok());
        assertTrue(pc1.interfaces.get("eth0").linkUp);
        assertTrue(idfP1.interfaces.get("p1").linkUp);
    }

    @Test
    void p5bDisconnectingPcFromFaceplateDropsSwitchPortLinkUpToo() {
        GameRoom room = roomRegistry.createRoom("L1-02", "edificio-operando", 202L);
        WorldState state = room.getWorldState();
        DeviceState pc1 = state.devices.get("PC-VENTAS-01");
        DeviceState idfP1 = state.devices.get("IDF-P1");

        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "DISCONNECT_DEVICE_FACEPLATE", Map.of("faceplateId", "FP-VEN-01", "portId", "p1")).ok());

        // Both PC eth0 AND IDF-P1:p1 must be linkUp=false even though pp1<->p1 is still connected
        assertFalse(pc1.interfaces.get("eth0").linkUp);
        assertFalse(idfP1.interfaces.get("p1").linkUp);

        // Reconnect PC -> FP-VEN-01:p1
        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "CONNECT_DEVICE_FACEPLATE", Map.of("faceplateId", "FP-VEN-01", "portId", "p1", "deviceId", "PC-VENTAS-01")).ok());
        assertTrue(pc1.interfaces.get("eth0").linkUp);
        assertTrue(idfP1.interfaces.get("p1").linkUp);
    }

    @Test
    void p5cDisconnectingRearFaceplatePatchDropsBothEndpointsAndReconnectRestores() {
        GameRoom room = roomRegistry.createRoom("L1-03", "edificio-operando", 203L);
        WorldState state = room.getWorldState();
        DeviceState pc1 = state.devices.get("PC-VENTAS-01");
        DeviceState idfP1 = state.devices.get("IDF-P1");

        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "DISCONNECT_RACK_FACEPLATE_PATCH", Map.of("rackFaceplateId", "FP-IDF-P1-L1", "rackPortId", "p1")).ok());
        assertFalse(pc1.interfaces.get("eth0").linkUp);
        assertFalse(idfP1.interfaces.get("p1").linkUp);

        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "CONNECT_RACK_FACEPLATE_PATCH", Map.of("rackFaceplateId", "FP-IDF-P1-L1", "rackPortId", "p1", "targetDeviceId", "PP-P1-01", "patchPortId", "idc1")).ok());
        assertTrue(pc1.interfaces.get("eth0").linkUp);
        assertTrue(idfP1.interfaces.get("p1").linkUp);
    }

    @Test
    void p8SaveAndReloadPreservesCutAndRecomputesLinkDownOnBothEnds() throws Exception {
        GameRoom room = roomRegistry.createRoom("L1-04", "edificio-operando", 204L);
        WorldState state = room.getWorldState();

        assertTrue(gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "DISCONNECT_DEVICE_FACEPLATE", Map.of("faceplateId", "FP-VEN-01", "portId", "p1")).ok());
        roomRegistry.persistRoom(room);

        String json = objectMapper.writeValueAsString(state);
        WorldState reloaded = objectMapper.readValue(json, WorldState.class);
        networkEngine.recomputeL1Links(reloaded);

        assertFalse(reloaded.devices.get("PC-VENTAS-01").interfaces.get("eth0").linkUp);
        assertFalse(reloaded.devices.get("IDF-P1").interfaces.get("p1").linkUp);
    }
}
