package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.engine.economy.EconomyEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Collects per-tick metrics, evaluates link/service/firewall alerts,
 * and evaluates real engine state for ticket resolution.
 */
@Component
public class MonitoringEngine {

    private final NetworkEngine networkEngine;
    private final EconomyEngine economyEngine;

    public MonitoringEngine(NetworkEngine networkEngine, EconomyEngine economyEngine) {
        this.networkEngine = networkEngine;
        this.economyEngine = economyEngine;
    }

    public void tick(WorldState state) {
        List<Alert> currentAlerts = new ArrayList<>();

        for (DeviceState dev : state.devices.values()) {
            MetricSample sample = new MetricSample();
            sample.deviceId = dev.deviceId;
            sample.tick = state.tickCount;
            sample.cpuLoadPct = dev.cpuLoadPct;
            sample.ramUsedMb = dev.ramUsedMb;
            sample.cpuTempC = dev.cpuTempC;
            sample.linkHealthy = dev.powered && dev.interfaces.values().stream().anyMatch(i -> i.linkUp);

            if (!dev.powered) {
                currentAlerts.add(new Alert(
                        "ALT-PWR-" + dev.deviceId,
                        dev.deviceId,
                        "CRITICAL",
                        "DEVICE_DOWN",
                        dev.deviceId + " está apagado.",
                        true,
                        state.tickCount
                ));
            } else if (!sample.linkHealthy) {
                currentAlerts.add(new Alert(
                        "ALT-LINK-" + dev.deviceId,
                        dev.deviceId,
                        "CRITICAL",
                        "NO_LINK",
                        dev.deviceId + " sin enlace físico activo (cable desconectado o switch caído).",
                        true,
                        state.tickCount
                ));
            }

            if ("SRV-04".equals(dev.deviceId) && dev.powered && dev.bios.osRunning) {
                ServiceState nginx = dev.services.get("nginx");
                if (nginx != null && !nginx.active) {
                    currentAlerts.add(new Alert(
                            "ALT-SVC-" + dev.deviceId,
                            dev.deviceId,
                            "CRITICAL",
                            "SERVICE_DOWN",
                            "Servicio nginx detenido en SRV-04 (puerto 80).",
                            true,
                            state.tickCount
                    ));
                }
                boolean hasDeny80 = dev.firewallRules.stream()
                        .anyMatch(r -> r.port == 80 && "DENY".equalsIgnoreCase(r.action));
                if (hasDeny80) {
                    currentAlerts.add(new Alert(
                            "ALT-FW-" + dev.deviceId,
                            dev.deviceId,
                            "WARN",
                            "FIREWALL_BLOCK",
                            "Regla ufw en SRV-04 está bloqueando tráfico en puerto 80/tcp.",
                            true,
                            state.tickCount
                    ));
                }
                sample.activeClients = networkEngine.countReachableVentasStations(state);
            }

            // Hardware & BIOS alerts
            if (dev.throttling) {
                currentAlerts.add(new Alert(
                        "ALT-TEMP-" + dev.deviceId,
                        dev.deviceId,
                        "CRITICAL",
                        "HIGH_TEMP",
                        String.format("%s sobrecalentado (%.1f°C) — throttling activo.", dev.deviceId, dev.cpuTempC),
                        true,
                        state.tickCount
                ));
            }
            if (dev.powered && !"OK".equals(dev.bios.postStatus)) {
                currentAlerts.add(new Alert(
                        "ALT-BIOS-" + dev.deviceId,
                        dev.deviceId,
                        "CMOS_ERROR".equals(dev.bios.postStatus) ? "WARN" : "CRITICAL",
                        dev.bios.postStatus,
                        dev.deviceId + " reporta estado POST/BIOS: " + dev.bios.postStatus,
                        true,
                        state.tickCount
                ));
            }
            for (HardwareComponent comp : dev.components.values()) {
                if (comp.health <= 0) {
                    currentAlerts.add(new Alert(
                            "ALT-HW-FAIL-" + dev.deviceId + "-" + comp.slot,
                            dev.deviceId,
                            "CRITICAL",
                            "FAILED",
                            String.format("Fallo físico en %s: %s (%s) salud 0%%.", dev.deviceId, comp.slot, comp.serial),
                            true,
                            state.tickCount
                    ));
                } else if (comp.health <= 30) {
                    currentAlerts.add(new Alert(
                            "ALT-HW-WARN-" + dev.deviceId + "-" + comp.slot,
                            dev.deviceId,
                            "WARN",
                            "DEGRADED_WARN",
                            String.format("Componente degradado en %s: %s (%d%%).", dev.deviceId, comp.slot, comp.health),
                            true,
                            state.tickCount
                    ));
                }
            }

            state.metrics.put(dev.deviceId, sample);
        }

        // Ticket evaluation: "Ventas no alcanza su aplicación"
        if (state.activeTicket != null && "ACTIVO".equals(state.activeTicket.status)) {
            int reachable = networkEngine.countReachableVentasStations(state);
            state.activeTicket.ventasReachableCount = reachable;
            if (reachable < state.activeTicket.ventasTotalCount) {
                currentAlerts.add(new Alert(
                        "ALT-VENTAS-APP",
                        "PC-VENTAS-01",
                        "CRITICAL",
                        "APP_UNREACHABLE",
                        String.format("Ventas no alcanza ventas.vertice.local (%d/%d estaciones conectadas).",
                                reachable, state.activeTicket.ventasTotalCount),
                        true,
                        state.tickCount
                ));
            } else {
                state.activeTicket.status = "RESUELTO";
                economyEngine.credit(state, state.activeTicket.rewardMxn, "TICKET_REWARD",
                        state.activeTicket.ticketId, "Resolución ticket: " + state.activeTicket.title);
                appendEvent(state, String.format(
                        "[tick=%d] TICKET RESUELTO (%s): Ventas alcanza ventas.vertice.local (%d/%d). +%d MXN acreditados.",
                        state.tickCount, state.activeTicket.ticketId, reachable, state.activeTicket.ventasTotalCount, state.activeTicket.rewardMxn));
            }
        }

        // Backup & NAS alerts
        DeviceState nas = state.devices.get("SRV-BACKUP");
        if (nas != null && nas.diskTotalGb > 0 && (nas.diskUsedGb * 100 / nas.diskTotalGb) >= 90) {
            currentAlerts.add(new Alert(
                    "ALT-NAS-DISK",
                    "SRV-BACKUP",
                    "CRITICAL",
                    "FAILED_DISK_FULL",
                    String.format("NAS SRV-BACKUP casi lleno (%d/%d GB).", nas.diskUsedGb, nas.diskTotalGb),
                    true,
                    state.tickCount
            ));
        }
        for (BackupJob job : state.backupJobs) {
            if ("FAILED_NET".equals(job.lastStatus) || "FAILED_DISK_FULL".equals(job.lastStatus)) {
                currentAlerts.add(new Alert(
                        "ALT-BKP-" + job.jobId,
                        job.sourceDeviceId,
                        "CRITICAL",
                        job.lastStatus,
                        "Respaldo " + job.jobId + " falló con " + job.lastStatus,
                        true,
                        state.tickCount
                ));
            }
        }

        state.alerts = currentAlerts;
    }

    public static void appendEvent(WorldState state, String msg) {
        state.eventLog.add(msg);
        if (state.eventLog.size() > 60) {
            state.eventLog.remove(0);
        }
    }
}
