package com.vertice.sistemas;

import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.bridge.*;
import com.vertice.sistemas.engine.hardware.*;
import com.vertice.sistemas.engine.os.*;
import com.vertice.sistemas.engine.network.*;
import com.vertice.sistemas.engine.economy.*;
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
class HardwareBiosIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private HardwareEngine hardwareEngine;

    @Autowired
    private OsEngine osEngine;

    @Autowired
    private MonitoringEngine monitoringEngine;

    @Autowired
    private GameBridge gameBridge;

    @Test
    void hardwareReplacementRequiresPowerOffAndWipeDeviceResetsNetwork() {
        GameRoom room = roomRegistry.createRoom("HW-01", "edificio-operando", 77L);
        WorldState state = room.getWorldState();
        DeviceState srv04 = state.devices.get("SRV-04");

        // Kill disk via fault injection
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "INJECT_FAULT", Map.of("faultType", "KILL_DISK_SRV04"));
        assertEquals("NO_DISK", srv04.bios.postStatus);
        assertFalse(srv04.bios.osRunning);

        // Cannot replace while powered ON
        GameBridge.ActionResult failReplace = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "REPLACE_COMPONENT", Map.of("deviceId", "SRV-04", "slot", "disk"));
        assertFalse(failReplace.ok());

        // Power off, stage SRV-04 & spare disk on workbench, replace disk, insert USB ISO, set boot order usb, power on
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_POWER", Map.of("deviceId", "SRV-04"));
        com.vertice.sistemas.model.DeviceModel.AssetTrace spareDisk = new com.vertice.sistemas.model.DeviceModel.AssetTrace("SN-TEST-DISK-SPARE", "disk-500", "SSD NVMe 500GB", "disk", 500, "TEST");
        spareDisk.status = "STAGED_WORKBENCH";
        state.assetTraces.put(spareDisk.serial, spareDisk);
        state.workbench.partsTraySerials.add(spareDisk.serial);
        state.workbench.assemblySlotDeviceId = "SRV-04";
        GameBridge.ActionResult okReplace = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "REPLACE_COMPONENT", Map.of("deviceId", "SRV-04", "slot", "disk", "serial", spareDisk.serial));
        state.workbench.assemblySlotDeviceId = null;
        assertTrue(okReplace.ok());
        assertEquals(100, srv04.components.get("disk").health);

        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "INSERT_USB", Map.of("deviceId", "SRV-04", "iso", "vertice-os-server-iso"));
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "SET_BOOT_ORDER", Map.of("deviceId", "SRV-04", "firstBoot", "usb"));
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "TOGGLE_POWER", Map.of("deviceId", "SRV-04"));
        assertEquals("INSTALLER_READY", srv04.bios.postStatus);

        // Install OS (wipeDevice)
        GameBridge.ActionResult installRes = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "INSTALL_OS", Map.of(
                        "deviceId", "SRV-04",
                        "hostname", "srv-04-new",
                        "username", "admin",
                        "password", "secret",
                        "isSudoer", true
                ));
        assertTrue(installRes.ok());
        assertTrue(srv04.bios.osRunning);
        assertEquals("srv-04-new", srv04.hostname);
        // Physical cable stays connected, L3 IP was wiped
        assertNotNull(srv04.interfaces.get("eth0").connectedDeviceId);
        assertNull(srv04.interfaces.get("eth0").ip);
    }

    @Test
    void cmosFailureResetsClockAndFanFailureCausesThrottling() {
        GameRoom room = roomRegistry.createRoom("HW-02", "edificio-operando", 88L);
        WorldState state = room.getWorldState();
        DeviceState srv04 = state.devices.get("SRV-04");

        // Kill CMOS
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "INJECT_FAULT", Map.of("faultType", "KILL_CMOS_SRV04"));
        assertFalse(srv04.bios.cmosBatteryOk);
        assertTrue(srv04.bios.systemDate.startsWith("1998-"));

        // Kill coolingFan and tick until throttling
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "INJECT_FAULT", Map.of("faultType", "DEGRADE_FAN_SRV04"));
        for (int i = 0; i < 15; i++) {
            osEngine.tick(state);
            hardwareEngine.tick(state);
        }
        monitoringEngine.tick(state);

        assertTrue(srv04.throttling);
        assertTrue(srv04.cpuTempC >= srv04.thermalThresholdC);
        assertTrue(state.alerts.stream().anyMatch(a -> "HIGH_TEMP".equals(a.code)));
    }

    @Test
    void rackUnmountValidationRequiresAllDisconnectedAndPoweredOff() {
        GameRoom room = roomRegistry.createRoom("HW-03", "edificio-operando", 99L);
        WorldState state = room.getWorldState();
        DeviceState srv04 = state.devices.get("SRV-04");

        assertFalse(hardwareEngine.canUnmountFromRack(srv04));
        srv04.powered = false;
        srv04.pduConnected = false;
        srv04.vgaConnected = false;
        assertFalse(hardwareEngine.canUnmountFromRack(srv04)); // eth0 still connected

        srv04.interfaces.get("eth0").connectedDeviceId = null;
        srv04.interfaces.get("eth0").connectedPortId = null;
        assertTrue(hardwareEngine.canUnmountFromRack(srv04));
    }
}
