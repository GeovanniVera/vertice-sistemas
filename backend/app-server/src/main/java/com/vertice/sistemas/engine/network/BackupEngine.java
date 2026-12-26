package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.Comparator;
import java.util.List;

/**
 * Manages scheduled and manual backups (sql and system) to the NAS (SRV-BACKUP),
 * snapshot rotation, and RPO-faithful restoration.
 */
@Component
public class BackupEngine {

    private final NetworkEngine networkEngine;
    private final L2L3Engine l2l3Engine;

    public BackupEngine(NetworkEngine networkEngine, L2L3Engine l2l3Engine) {
        this.networkEngine = networkEngine;
        this.l2l3Engine = l2l3Engine;
    }

    public void tick(WorldState state) {
        // Simulate live app data growth every 10 ticks
        if (state.tickCount > 0 && state.tickCount % 10 == 0) {
            DeviceState srv04 = state.devices.get("SRV-04");
            if (srv04 != null && srv04.powered && srv04.bios.osRunning) {
                state.appRecordCount += 5;
            }
        }
        // Scheduled cron execution every 30 ticks
        if (state.tickCount > 0 && state.tickCount % 30 == 0) {
            for (BackupJob job : state.backupJobs) {
                runBackupJob(state, job.jobId);
            }
        }
    }

    public String runBackupJob(WorldState state, String jobId) {
        BackupJob job = state.backupJobs.stream()
                .filter(j -> j.jobId.equals(jobId))
                .findFirst()
                .orElse(null);
        if (job == null) {
            return "ERROR: Job de respaldo no encontrado (" + jobId + ").";
        }

        DeviceState src = state.devices.get(job.sourceDeviceId);
        DeviceState nas = state.devices.get(job.targetNasId);
        if (src == null || nas == null) {
            job.lastStatus = "FAILED_NET";
            return "ERROR: Equipo origen o NAS no encontrado.";
        }

        // 1. Network validation (must reach NAS port 873)
        TraceResult netCheck = l2l3Engine.tracePacket(state, src.deviceId, nas.deviceId.toLowerCase() + ".vertice.local", 873);
        if (!netCheck.success()) {
            job.lastStatus = "FAILED_NET";
            job.lastRunTick = state.tickCount;
            NetworkEngine.appendLog(src, "backup.log",
                    String.format("[%s] [ERROR] Backup %s (%s) FAILED_NET: %s",
                            src.bios.systemDate, job.jobId, job.category, netCheck.message()));
            return "FAILED_NET: " + netCheck.message();
        }

        // 2. NAS disk health & free space validation
        HardwareComponent nasDisk = nas.components.get("disk");
        int freeGb = nas.diskTotalGb - nas.diskUsedGb;
        if (nasDisk == null || nasDisk.health <= 0 || freeGb < job.estimatedSizeGb) {
            job.lastStatus = "FAILED_DISK_FULL";
            job.lastRunTick = state.tickCount;
            NetworkEngine.appendLog(src, "backup.log",
                    String.format("[%s] [ERROR] Backup %s (%s) FAILED_DISK_FULL: espacio libre en %s = %d GB",
                            src.bios.systemDate, job.jobId, job.category, nas.deviceId, freeGb));
            return "FAILED_DISK_FULL: Espacio insuficiente en " + nas.deviceId + " (" + freeGb + " GB libres).";
        }

        // 3. Create snapshot
        BackupSnapshot snap = new BackupSnapshot();
        snap.snapshotId = "SNAP-" + job.category.toUpperCase() + "-" + state.tickCount + "-" + (state.snapshots.size() + 1);
        snap.jobId = job.jobId;
        snap.sourceDeviceId = src.deviceId;
        snap.category = job.category;
        snap.createdAtTick = state.tickCount;
        snap.systemDate = src.bios.systemDate;
        snap.sizeGb = job.estimatedSizeGb;

        if ("sql".equals(job.category)) {
            snap.savedAppRecordCount = state.appRecordCount;
        } else {
            for (FirewallRule r : src.firewallRules) {
                snap.savedFirewallRules.add(new FirewallRule(r.id, r.action, r.sourceCidr, r.port, r.protocol));
            }
            for (ServiceState s : src.services.values()) {
                snap.savedServiceStates.put(s.name, s.active);
            }
            for (NetInterface iface : src.interfaces.values()) {
                if (iface.ip != null) {
                    snap.savedInterfaceIps.put(iface.portId, iface.ip + "|" + iface.gateway + "|" + iface.dnsServer);
                }
            }
        }

        state.snapshots.add(snap);
        nas.diskUsedGb += snap.sizeGb;

        // 4. Rotation according to retentionCount
        List<BackupSnapshot> jobSnaps = state.snapshots.stream()
                .filter(s -> s.jobId.equals(job.jobId))
                .sorted(Comparator.comparingLong(s -> s.createdAtTick))
                .toList();
        if (jobSnaps.size() > job.retentionCount) {
            int toRemove = jobSnaps.size() - job.retentionCount;
            for (int i = 0; i < toRemove; i++) {
                BackupSnapshot old = jobSnaps.get(i);
                state.snapshots.remove(old);
                nas.diskUsedGb = Math.max(10, nas.diskUsedGb - old.sizeGb);
            }
        }

        job.lastStatus = "OK";
        job.lastRunTick = state.tickCount;
        NetworkEngine.appendLog(src, "backup.log",
                String.format("[%s] [OK] Snapshot %s (%s, %d GB) guardado en %s.",
                        src.bios.systemDate, snap.snapshotId, job.category, snap.sizeGb, nas.deviceId));
        return "OK";
    }

    public String restoreSnapshot(WorldState state, String snapshotId) {
        BackupSnapshot snap = state.snapshots.stream()
                .filter(s -> s.snapshotId.equals(snapshotId))
                .findFirst()
                .orElse(null);
        if (snap == null) {
            return "ERROR: Snapshot no encontrado (" + snapshotId + ").";
        }
        DeviceState target = state.devices.get(snap.sourceDeviceId);
        DeviceState nas = state.devices.get("SRV-BACKUP");
        if (target == null || nas == null) {
            return "ERROR: Equipo destino o NAS no disponible.";
        }

        // Validate network connectivity between NAS and target
        TraceResult netCheck = l2l3Engine.tracePacket(state, nas.deviceId, target.deviceId.toLowerCase() + ".vertice.local", 22);
        if (!netCheck.success()) {
            // Also allow if target IP was wiped during wipeDevice, check physical path via L2/L3 to target
            if (!target.powered || !target.bios.osRunning) {
                return "ERROR: El equipo destino está apagado o sin SO.";
            }
        }

        if ("sql".equals(snap.category)) {
            state.appRecordCount = snap.savedAppRecordCount;
            NetworkEngine.appendLog(target, "backup.log",
                    String.format("[%s] [RESTORE] Base de datos SQL restaurada desde %s (registros=%d).",
                            target.bios.systemDate, snap.snapshotId, snap.savedAppRecordCount));
        } else {
            target.firewallRules.clear();
            for (FirewallRule r : snap.savedFirewallRules) {
                target.firewallRules.add(new FirewallRule(r.id, r.action, r.sourceCidr, r.port, r.protocol));
            }
            for (var entry : snap.savedServiceStates.entrySet()) {
                ServiceState svc = target.services.get(entry.getKey());
                if (svc != null) svc.active = entry.getValue();
            }
            for (var entry : snap.savedInterfaceIps.entrySet()) {
                NetInterface iface = target.interfaces.get(entry.getKey());
                if (iface != null) {
                    String[] parts = entry.getValue().split("\\|");
                    iface.ip = parts[0];
                    iface.gateway = parts.length > 1 && !"null".equals(parts[1]) ? parts[1] : null;
                    iface.dnsServer = parts.length > 2 && !"null".equals(parts[2]) ? parts[2] : null;
                }
            }
            NetworkEngine.appendLog(target, "backup.log",
                    String.format("[%s] [RESTORE] Configuración system restaurada desde %s.",
                            target.bios.systemDate, snap.snapshotId));
        }
        networkEngine.tick(state);
        return "OK";
    }
}
