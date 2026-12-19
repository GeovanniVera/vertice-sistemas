package com.vertice.sistemas;

import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.bridge.*;
import com.vertice.sistemas.engine.hardware.*;
import com.vertice.sistemas.engine.os.*;
import com.vertice.sistemas.engine.network.*;
import com.vertice.sistemas.engine.economy.*;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class BackupSiemIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private GameBridge gameBridge;

    @Test
    void sqlBackupAndRestoreDemonstratesRealRpo() {
        GameRoom room = roomRegistry.createRoom("BKP-01", "edificio-operando", 55L);
        WorldState state = room.getWorldState();

        int initialNasUsed = state.devices.get("SRV-BACKUP").diskUsedGb;
        state.appRecordCount = 200;

        GameBridge.ActionResult res = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "RUN_BACKUP", Map.of("jobId", "JOB-SQL-VENTAS"));
        assertTrue(res.ok());
        assertEquals(initialNasUsed + 15, state.devices.get("SRV-BACKUP").diskUsedGb);
        String snapId = state.snapshots.get(0).snapshotId;

        // Simulate new records after backup, then restore RPO
        state.appRecordCount = 350;
        GameBridge.ActionResult restoreRes = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "RESTORE_SNAPSHOT", Map.of("snapshotId", snapId));
        assertTrue(restoreRes.ok());
        assertEquals(200, state.appRecordCount);
    }

    @Test
    void systemBackupRestoresConfigAfterWipeDevice() {
        GameRoom room = roomRegistry.createRoom("BKP-02", "edificio-operando", 66L);
        WorldState state = room.getWorldState();

        GameBridge.ActionResult res = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "RUN_BACKUP", Map.of("jobId", "JOB-SYS-SRV04"));
        assertTrue(res.ok());
        String snapId = state.snapshots.get(0).snapshotId;

        // Wipe SRV-04 OS (resets IP to null)
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "INSERT_USB", Map.of("deviceId", "SRV-04", "iso", "vertice-os-server-iso"));
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "INSTALL_OS", Map.of("deviceId", "SRV-04", "hostname", "srv-04", "username", "admin", "password", "123"));
        assertNull(state.devices.get("SRV-04").interfaces.get("eth0").ip);

        // Restore system snapshot -> IP restored!
        GameBridge.ActionResult restoreRes = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "RESTORE_SNAPSHOT", Map.of("snapshotId", snapId));
        assertTrue(restoreRes.ok());
        assertEquals("10.0.100.10", state.devices.get("SRV-04").interfaces.get("eth0").ip);
    }

    @Test
    void backupFailuresTriggerSiemCorrelationAndAlerts() {
        GameRoom room = roomRegistry.createRoom("BKP-03", "edificio-operando", 77L);
        WorldState state = room.getWorldState();

        // Fill NAS disk -> FAILED_DISK_FULL + SIEM incident
        gameBridge.handleAction(state, room.getLockManager(), "p1", "Inge",
                "INJECT_FAULT", Map.of("faultType", "FILL_NAS_DISK"));
        GameBridge.ActionResult failRes = gameBridge.handleAction(
                state, room.getLockManager(), "p1", "Inge",
                "RUN_BACKUP", Map.of("jobId", "JOB-SQL-VENTAS"));
        assertFalse(failRes.ok());
        assertTrue(failRes.message().contains("FAILED_DISK_FULL"));
        assertTrue(state.siemIncidents.stream().anyMatch(i -> "BACKUP_FAILURE_CORRELATED".equals(i.ruleCode)));
        assertTrue(state.alerts.stream().anyMatch(a -> "FAILED_DISK_FULL".equals(a.code)));
    }
}
