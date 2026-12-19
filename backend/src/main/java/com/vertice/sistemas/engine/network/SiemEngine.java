package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Centralizes logs from /var/log/ via siem-agent (requiring active network path to siem.vertice.local)
 * and evaluates correlation rules (firewall bursts, backup failures, CMOS clock skew).
 */
@Component
public class SiemEngine {

    private final NetworkEngine networkEngine;

    public SiemEngine(NetworkEngine networkEngine) {
        this.networkEngine = networkEngine;
    }

    public void tick(WorldState state) {
        List<SiemLogEntry> collected = new ArrayList<>();

        for (DeviceState dev : state.devices.values()) {
            if (!dev.powered || !dev.bios.osRunning) continue;
            ServiceState agent = dev.services.get("siem-agent");
            if (agent == null || !agent.active) continue;

            // Validate network reachability to siem.vertice.local (or local if device IS siem.vertice.local)
            boolean isSiemHost = "SRV-04".equals(dev.deviceId);
            if (!isSiemHost) {
                TraceResult route = networkEngine.tracePacket(state, dev.deviceId, "siem.vertice.local", 80);
                if (!route.success() && !"FIREWALL_BLOCK".equals(route.statusCode())) {
                    continue;
                }
            }

            for (Map.Entry<String, List<String>> logFile : dev.logs.entrySet()) {
                for (String line : logFile.getValue()) {
                    collected.add(new SiemLogEntry(dev.deviceId, logFile.getKey(), dev.bios.systemDate, line));
                }
            }
        }

        // Keep last 80 entries
        if (collected.size() > 80) {
            collected = new ArrayList<>(collected.subList(collected.size() - 80, collected.size()));
        }
        state.siemLogs = collected;

        // Evaluate correlation rules
        List<SiemIncident> incidents = new ArrayList<>();

        long blockCount = collected.stream()
                .filter(l -> "firewall.log".equals(l.logFile) && l.message.contains("[BLOCK]"))
                .count();
        if (blockCount >= 3) {
            incidents.add(new SiemIncident(
                    "SIEM-FW-BURST",
                    "FIREWALL_BLOCK_BURST",
                    "HIGH",
                    "SRV-04",
                    "Correlación: " + blockCount + " bloqueos [BLOCK] detectados en firewall.log.",
                    state.tickCount
            ));
        }

        long backupFails = collected.stream()
                .filter(l -> "backup.log".equals(l.logFile) && (l.message.contains("FAILED_NET") || l.message.contains("FAILED_DISK_FULL")))
                .count();
        if (backupFails >= 1) {
            incidents.add(new SiemIncident(
                    "SIEM-BKP-FAIL",
                    "BACKUP_FAILURE_CORRELATED",
                    "HIGH",
                    "SRV-04",
                    "Correlación: fallos de respaldo detectados en backup.log (" + backupFails + " eventos).",
                    state.tickCount
            ));
        }

        long clockSkew = collected.stream()
                .filter(l -> l.timestamp != null && l.timestamp.startsWith("1998-"))
                .count();
        if (clockSkew >= 1) {
            incidents.add(new SiemIncident(
                    "SIEM-CMOS-SKEW",
                    "CLOCK_SKEW_1998",
                    "MEDIUM",
                    "SRV-04",
                    "Correlación: logs llegando con fecha desfasada (1998-01-01) por fallo CMOS.",
                    state.tickCount
            ));
        }

        state.siemIncidents = incidents;
    }
}
