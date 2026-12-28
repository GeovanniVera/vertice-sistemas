package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.ServiceState;
import com.vertice.sistemas.model.DeviceModel.SessionEntry;
import com.vertice.sistemas.model.DeviceModel.TraceResult;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.model.port.DevicePowerQuery;

import java.util.ArrayList;
import java.util.List;

/**
 * Pure Layer-5/6 evaluator for TLS handshakes/certificates and active conntrack/socket sessions.
 */
public final class SessionAndTlsEvaluator {

    private final DevicePowerQuery powerQuery;

    public SessionAndTlsEvaluator(DevicePowerQuery powerQuery) {
        this.powerQuery = powerQuery;
    }

    public TraceResult validateTlsIfHttps(DeviceState dst, ServiceState listeningSvc,
                                          String targetIp, List<String> hops, int port) {
        if (port != 443) return null;
        if (!listeningSvc.tlsEnabled) {
            return new TraceResult(false, "TLS_HANDSHAKE_FAIL",
                    "Error TLS/Capa 6 en " + dst.deviceId + ": el servicio '" + listeningSvc.name + "' en puerto 443 no tiene TLS habilitado.",
                    targetIp, hops, hops.size() * 2);
        }
        if (!listeningSvc.certValid) {
            return new TraceResult(false, "CERT_INVALID",
                    "Error TLS/Capa 6 en " + dst.deviceId + ": certificado inválido o no confiable en '" + listeningSvc.name + "'.",
                    targetIp, hops, hops.size() * 2);
        }
        return null;
    }

    public void pruneStaleSessions(WorldState state) {
        if (state == null || state.devices == null) return;
        for (DeviceState dev : state.devices.values()) {
            if (dev.activeSessions == null || dev.activeSessions.isEmpty()) continue;
            if (!powerQuery.isDevicePowered(state, dev.deviceId)) {
                dev.activeSessions.clear();
                continue;
            }
            boolean hasAnyActiveLink = dev.interfaces != null && dev.interfaces.values().stream()
                    .anyMatch(ni -> !"LOGICAL_VLAN".equals(ni.media) && ni.linkUp && ni.adminUp);
            if (!hasAnyActiveLink) {
                dev.activeSessions.clear();
            }
        }
    }

    public void recordActiveSessions(WorldState state, String srcIp, String dstIp, int port,
                                     DeviceState dst, List<String> hops) {
        String proto = switch (port) {
            case 22 -> "SSH";
            case 53 -> "DNS";
            case 80 -> "HTTP";
            case 443 -> "HTTPS";
            default -> "TCP";
        };
        int srcPort = 49152 + Math.abs((srcIp + ":" + dstIp + ":" + port).hashCode() % 16383);
        upsertSession(dst, proto, srcIp, srcPort, dstIp, port, state.tickCount);
        for (String hopId : hops) {
            DeviceState hopDev = state.devices.get(hopId);
            if (hopDev != null && "firewall".equalsIgnoreCase(hopDev.type)) {
                upsertSession(hopDev, proto, srcIp, srcPort, dstIp, port, state.tickCount);
            }
        }
    }

    private void upsertSession(DeviceState dev, String proto, String srcIp, int srcPort,
                               String dstIp, int dstPort, long tick) {
        if (dev == null) return;
        if (dev.activeSessions == null) dev.activeSessions = new ArrayList<>();
        for (SessionEntry s : dev.activeSessions) {
            if (proto.equals(s.protocol) && srcIp.equals(s.srcIp) && dstIp.equals(s.dstIp) && dstPort == s.dstPort) {
                s.state = "ESTABLISHED";
                s.startedTick = tick;
                return;
            }
        }
        String sid = "SES-" + (dev.activeSessions.size() + 1);
        dev.activeSessions.add(new SessionEntry(sid, proto, srcIp, srcPort, dstIp, dstPort, "ESTABLISHED", tick));
    }
}
