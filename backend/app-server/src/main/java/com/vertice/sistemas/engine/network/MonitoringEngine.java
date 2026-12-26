package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.engine.economy.EconomyEngine;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Collects per-tick metrics, evaluates link/service/firewall alerts,
 * and evaluates real engine state for ticket resolution.
 */
@Component
public class MonitoringEngine {

    private final NetworkEngine networkEngine;
    private final L2L3Engine l2l3Engine;
    private final EconomyEngine economyEngine;

    public MonitoringEngine(NetworkEngine networkEngine, L2L3Engine l2l3Engine, EconomyEngine economyEngine) {
        this.networkEngine = networkEngine;
        this.l2l3Engine = l2l3Engine;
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
                sample.activeClients = l2l3Engine.countReachableVentasStations(state);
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
            int reachable = l2l3Engine.countReachableVentasStations(state);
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

        // Electrical Breaker & UPS early alerts
        if (state.upsUnits != null) {
            for (UpsUnit ups : state.upsUnits.values()) {
                double mins = HardwareEngine.estimateUpsMinutesRemaining(ups);
                if ("ON_BATTERY".equals(ups.status)) {
                    currentAlerts.add(new Alert(
                            "ALT-UPS-BAT-" + ups.upsId,
                            ups.upsId,
                            "WARN",
                            "UPS_ON_BATTERY",
                            String.format("UPS %s en batería (%.0f%% · ~%.1f min restantes · %dW).",
                                    ups.upsId, ups.batteryPct, mins, ups.loadWatts),
                            true,
                            state.tickCount
                    ));
                } else if ("CRITICAL".equals(ups.status)) {
                    currentAlerts.add(new Alert(
                            "ALT-UPS-CRIT-" + ups.upsId,
                            ups.upsId,
                            "CRITICAL",
                            "UPS_CRITICAL",
                            String.format("UPS %s batería crítica (%.0f%% · ~%.1f min restantes).",
                                    ups.upsId, ups.batteryPct, mins),
                            true,
                            state.tickCount
                    ));
                } else if ("OFF".equals(ups.status) || "FAULT".equals(ups.status)) {
                    currentAlerts.add(new Alert(
                            "ALT-UPS-OFF-" + ups.upsId,
                            ups.upsId,
                            "CRITICAL",
                            "UPS_" + ups.status,
                            String.format("UPS %s sin salida (%s · %.0f%%).",
                                    ups.upsId, ups.status, ups.batteryPct),
                            true,
                            state.tickCount
                    ));
                }
            }
        }
        if (state.breakerBoxes != null) {
            for (BreakerBox box : state.breakerBoxes.values()) {
                for (BreakerSlot slot : box.breakers.values()) {
                    if ("TRIPPED".equals(slot.status)) {
                        currentAlerts.add(new Alert(
                                "ALT-BRK-TRIP-" + box.boxId + "-" + slot.slotId,
                                box.boxId,
                                "CRITICAL",
                                "BREAKER_TRIPPED",
                                String.format("Breaker %s [%s - %s] disparado (TRIPPED · máx %dW).",
                                        box.label, slot.slotId.toUpperCase(), slot.label, slot.maxWatts),
                                true,
                                state.tickCount
                        ));
                    } else if ("BURNED".equals(slot.status)) {
                        currentAlerts.add(new Alert(
                                "ALT-BRK-BURN-" + box.boxId + "-" + slot.slotId,
                                box.boxId,
                                "CRITICAL",
                                "BREAKER_BURNED",
                                String.format("Breaker %s [%s - %s] quemado (requiere reemplazo).",
                                        box.label, slot.slotId.toUpperCase(), slot.label),
                                true,
                                state.tickCount
                        ));
                    }
                }
            }
        }

        if (state.faceplates != null) {
            for (Faceplate fp : state.faceplates.values()) {
                if (!"rack".equals(fp.role)) continue;
                for (FaceplatePort fpPort : fp.ports.values()) {
                    if (fpPort.directSwitchWarning && fpPort.connectedTo != null) {
                        currentAlerts.add(new Alert(
                                "ALT-CAB-BYPASS-" + fp.faceplateId + "-" + fpPort.portId,
                                fpPort.deviceId != null ? fpPort.deviceId : fp.faceplateId,
                                "WARN",
                                "STRUCTURED_CABLING_BYPASS",
                                String.format("Conexión directa sin Patch Panel (%s:%s → %s): mala práctica de infraestructura.",
                                        fp.label, fpPort.portId, fpPort.connectedTo),
                                true,
                                state.tickCount
                        ));
                    }
                }
            }
        }

        if (state.l1Links != null) {
            for (L1LinkPath l1 : state.l1Links) {
                if ("DIRECT_PC_SWITCH".equals(l1.practiceWarning)) {
                    currentAlerts.add(new Alert(
                            "ALT-DIRECT-PC-SW-" + l1.fromDeviceId + "-" + l1.toDeviceId,
                            l1.fromDeviceId,
                            "WARN",
                            "DIRECT_PC_SWITCH",
                            String.format("Conexión directa %s:%s ↔ %s:%s sin cableado estructurado: mala práctica de infraestructura.",
                                    l1.fromDeviceId, l1.fromPortId, l1.toDeviceId, l1.toPortId),
                            true,
                            state.tickCount
                    ));
                }
            }
        }

        // L2/L3 conflict detection: duplicate MACs and duplicate IPs
        Map<String, List<String>> macOwners = new java.util.LinkedHashMap<>();
        Map<String, List<String>> ipOwners = new java.util.LinkedHashMap<>();
        for (DeviceState dev : state.devices.values()) {
            if (dev.interfaces == null) continue;
            for (NetInterface iface : dev.interfaces.values()) {
                if (!iface.portId.startsWith("vlan") && !"LOGICAL_VLAN".equals(iface.media)
                        && iface.mac != null && !iface.mac.isBlank()) {
                    macOwners.computeIfAbsent(iface.mac.toUpperCase(), k -> new java.util.ArrayList<>())
                            .add(dev.deviceId + ":" + iface.portId);
                }
                if (iface.ip != null && !iface.ip.isBlank()) {
                    ipOwners.computeIfAbsent(iface.ip, k -> new java.util.ArrayList<>())
                            .add(dev.deviceId + ":" + iface.portId);
                }
            }
        }
        for (Map.Entry<String, List<String>> entry : macOwners.entrySet()) {
            if (entry.getValue().size() > 1) {
                currentAlerts.add(new Alert(
                        "ALT-MAC-CONFLICT-" + entry.getKey(),
                        entry.getValue().get(0).split(":")[0],
                        "WARN",
                        "MAC_CONFLICT",
                        "Conflicto L2: MAC duplicada " + entry.getKey() + " en " + String.join(", ", entry.getValue()),
                        true,
                        state.tickCount
                ));
            }
        }
        for (Map.Entry<String, List<String>> entry : ipOwners.entrySet()) {
            if (entry.getValue().size() > 1) {
                currentAlerts.add(new Alert(
                        "ALT-IP-CONFLICT-" + entry.getKey(),
                        entry.getValue().get(0).split(":")[0],
                        "WARN",
                        "IP_CONFLICT",
                        "Conflicto L3: IP duplicada " + entry.getKey() + " en " + String.join(", ", entry.getValue()),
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
