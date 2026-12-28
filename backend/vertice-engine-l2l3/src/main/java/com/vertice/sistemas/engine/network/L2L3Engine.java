package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.DhcpPool;
import com.vertice.sistemas.model.DeviceModel.L1LinkPath;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.ServiceState;
import com.vertice.sistemas.model.DeviceModel.TraceResult;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.model.port.DeviceLogSink;
import com.vertice.sistemas.model.port.DevicePowerQuery;
import com.vertice.sistemas.model.port.DomainEventSink;
import com.vertice.sistemas.model.port.L1TopologyQuery;

import java.util.ArrayList;
import java.util.List;

/**
 * Unified L2-L7 network facade coordinating L2 switching, L3 routing/ARP,
 * L4 firewall/NAT/DHCP, and L5-L7 sessions/TLS/DNS.
 */
public class L2L3Engine {

    private final L1TopologyQuery l1TopologyQuery;
    private final DevicePowerQuery powerQuery;
    private final DeviceLogSink deviceLogSink;
    private final SwitchingEngine switchingEngine;
    private final L3RoutingEngine l3RoutingEngine;
    private final FirewallNatEvaluator firewallNatEvaluator;
    private final SessionAndTlsEvaluator sessionAndTlsEvaluator;

    public L2L3Engine(L1TopologyQuery l1TopologyQuery,
                      DevicePowerQuery powerQuery,
                      DeviceLogSink deviceLogSink,
                      DomainEventSink domainEventSink) {
        this.l1TopologyQuery = l1TopologyQuery;
        this.powerQuery = powerQuery != null ? powerQuery : defaultPowerQuery();
        this.deviceLogSink = deviceLogSink != null ? deviceLogSink : (dev, logFile, line) -> {};
        this.switchingEngine = new SwitchingEngine(this.powerQuery, domainEventSink);
        this.l3RoutingEngine = new L3RoutingEngine(this.powerQuery, this.switchingEngine);
        this.firewallNatEvaluator = new FirewallNatEvaluator(this.deviceLogSink);
        this.sessionAndTlsEvaluator = new SessionAndTlsEvaluator(this.powerQuery);
    }

    private static DevicePowerQuery defaultPowerQuery() {
        return new DevicePowerQuery() {
            @Override
            public boolean isDevicePowered(WorldState state, String deviceId) {
                DeviceState d = state != null && state.devices != null ? state.devices.get(deviceId) : null;
                return d != null && d.powered;
            }

            @Override
            public boolean canPowerOn(WorldState state, String deviceId) {
                return isDevicePowered(state, deviceId);
            }
        };
    }

    public void recomputeStp(WorldState state) {
        if (state == null || l1TopologyQuery == null) return;
        List<L1LinkPath> activeLinks = l1TopologyQuery.getActiveLinks(state);
        switchingEngine.recomputeStp(state, activeLinks);
        switchingEngine.pruneStaleMacEntries(state);
        l3RoutingEngine.pruneStaleArpEntries(state);
        sessionAndTlsEvaluator.pruneStaleSessions(state);
    }

    public TraceResult tracePacket(WorldState state, String sourceDeviceId, String targetHostOrIp, int port) {
        DeviceState src = state.devices.get(sourceDeviceId);
        if (src == null || !powerQuery.isDevicePowered(state, sourceDeviceId)) {
            return new TraceResult(false, "NO_POWER", "El equipo origen está apagado o no existe.", null, List.of(), 0);
        }

        NetInterface srcIface = l3RoutingEngine.primaryIpInterface(src);
        if (srcIface == null || srcIface.ip == null || srcIface.ip.isBlank()) {
            return new TraceResult(false, "NO_IP", "Sin dirección IP configurada en " + sourceDeviceId, null, List.of(), 0);
        }
        if (!srcIface.linkUp) {
            return new TraceResult(false, "NO_LINK", "La interfaz física de " + sourceDeviceId + " no tiene enlace (LINK DOWN).", null, List.of(sourceDeviceId), 0);
        }

        List<L1LinkPath> activeLinks = l1TopologyQuery != null ? l1TopologyQuery.getActiveLinks(state) : List.of();
        switchingEngine.recomputeStp(state, activeLinks);
        switchingEngine.pruneStaleMacEntries(state);
        l3RoutingEngine.pruneStaleArpEntries(state);
        sessionAndTlsEvaluator.pruneStaleSessions(state);

        if (l3RoutingEngine.hasDuplicateMac(state, srcIface.mac)) {
            return new TraceResult(false, "MAC_CONFLICT",
                    "Conflicto L2: dirección MAC duplicada (" + srcIface.mac + ") en " + sourceDeviceId + ".",
                    null, List.of(sourceDeviceId), 0);
        }
        if (l3RoutingEngine.hasDuplicateIp(state, srcIface.ip)) {
            return new TraceResult(false, "IP_CONFLICT",
                    "Conflicto L3: dirección IP duplicada (" + srcIface.ip + ") en " + sourceDeviceId + ".",
                    srcIface.ip, List.of(sourceDeviceId), 0);
        }

        int srcVlan = resolveEffectiveVlan(state, activeLinks, sourceDeviceId, srcIface);
        String targetIp = targetHostOrIp;
        if (!IpCidrUtils.isIpv4(targetHostOrIp)) {
            if (srcIface.dnsServer == null || srcIface.dnsServer.isBlank()) {
                return new TraceResult(false, "DNS_FAIL", "No hay servidor DNS configurado en " + sourceDeviceId, null, List.of(sourceDeviceId), 0);
            }
            DeviceState dnsDev = l3RoutingEngine.findDeviceByIp(state, srcIface.dnsServer);
            if (dnsDev == null || !powerQuery.isDevicePowered(state, dnsDev.deviceId)) {
                return new TraceResult(false, "DNS_FAIL",
                        "Servidor DNS " + srcIface.dnsServer + " inalcanzable o apagado desde " + sourceDeviceId,
                        null, List.of(sourceDeviceId), 0);
            }
            NetInterface dnsIface = l3RoutingEngine.findInterfaceByIp(dnsDev, srcIface.dnsServer);
            int dnsVlan = resolveEffectiveVlan(state, activeLinks, dnsDev.deviceId, dnsIface);
            if (!dnsDev.deviceId.equals(sourceDeviceId)
                    && l3RoutingEngine.resolveL2L3Hops(state, activeLinks, src, srcIface, srcVlan, dnsDev, dnsIface, dnsVlan).isEmpty()) {
                return new TraceResult(false, "NO_LINK",
                        "Enlace físico interrumpido hacia el servidor DNS " + srcIface.dnsServer + " desde " + sourceDeviceId,
                        null, List.of(sourceDeviceId), 0);
            }
            if (!DnsResolver.isDnsServiceAvailable(dnsDev)) {
                return new TraceResult(false, "DNS_FAIL",
                        "Servicio DNS (53/udp) detenido en " + dnsDev.deviceId,
                        null, List.of(sourceDeviceId), 0);
            }
            String resolved = DnsResolver.resolveDns(state, targetHostOrIp);
            if (resolved == null) {
                return new TraceResult(false, "DNS_FAIL", "No se pudo resolver el dominio: " + targetHostOrIp, null, List.of(sourceDeviceId), 0);
            }
            targetIp = resolved;
        }

        if (l3RoutingEngine.hasDuplicateIp(state, targetIp)) {
            return new TraceResult(false, "IP_CONFLICT",
                    "Conflicto L3: dirección IP duplicada (" + targetIp + ") en la red.",
                    targetIp, List.of(sourceDeviceId), 0);
        }
        DeviceState dst = l3RoutingEngine.findDeviceByIp(state, targetIp);
        if (dst == null) {
            return new TraceResult(false, "NO_ROUTE", "Host inalcanzable: " + targetIp, targetIp, List.of(sourceDeviceId), 0);
        }
        if (!powerQuery.isDevicePowered(state, dst.deviceId)) {
            return new TraceResult(false, "NO_POWER", "El equipo destino (" + dst.deviceId + ") está apagado.", targetIp, List.of(sourceDeviceId), 0);
        }
        NetInterface dstIface = l3RoutingEngine.findInterfaceByIp(dst, targetIp);
        if (dstIface != null && l3RoutingEngine.hasDuplicateMac(state, dstIface.mac)) {
            return new TraceResult(false, "MAC_CONFLICT",
                    "Conflicto L2: dirección MAC duplicada (" + dstIface.mac + ") en " + dst.deviceId + ".",
                    targetIp, List.of(sourceDeviceId), 0);
        }

        if (IpCidrUtils.sameSubnet(srcIface.ip, targetIp, srcIface.subnetMask)) {
            List<String> hops = switchingEngine.findL2Path(state, activeLinks, sourceDeviceId, dst.deviceId, srcVlan, srcIface.mac);
            if (hops.isEmpty()) {
                return new TraceResult(false, "NO_LINK", "Enlace L1/L2 interrumpido o VLAN incompatible entre " + sourceDeviceId + " y " + dst.deviceId + ".", targetIp, List.of(sourceDeviceId), 0);
            }
            if (dstIface != null) {
                l3RoutingEngine.learnArp(src, targetIp, dstIface.mac, srcIface.portId, state.tickCount);
                l3RoutingEngine.learnArp(dst, srcIface.ip, srcIface.mac, dstIface.portId, state.tickCount);
            }
            return evaluateDestination(state, srcIface.ip, targetIp, dst, hops, port);
        }

        if (srcIface.gateway == null || srcIface.gateway.isBlank()) {
            return new TraceResult(false, "NO_ROUTE", "Falta gateway en " + sourceDeviceId + " para alcanzar " + targetIp, targetIp, List.of(sourceDeviceId), 0);
        }
        DeviceState gw = l3RoutingEngine.findDeviceByIp(state, srcIface.gateway);
        NetInterface gwInIface = l3RoutingEngine.findInterfaceByIp(gw, srcIface.gateway);
        if (gw == null || gwInIface == null || !"router".equalsIgnoreCase(gw.type)
                || !powerQuery.isDevicePowered(state, gw.deviceId)
                || !IpCidrUtils.sameSubnet(srcIface.ip, srcIface.gateway, srcIface.subnetMask)) {
            return new TraceResult(false, "NO_ROUTE", "Gateway " + srcIface.gateway + " inválido o inalcanzable desde " + sourceDeviceId, targetIp, List.of(sourceDeviceId), 0);
        }
        if ("LOGICAL_VLAN".equals(gwInIface.media) && gwInIface.vlanId > 0 && gwInIface.vlanId != srcVlan) {
            return new TraceResult(false, "NO_ROUTE", "Subinterfaz " + gwInIface.portId + " del router en VLAN " + gwInIface.vlanId + " no coincide con VLAN " + srcVlan + ".", targetIp, List.of(sourceDeviceId), 0);
        }
        List<String> toGw = switchingEngine.findL2Path(state, activeLinks, sourceDeviceId, gw.deviceId, srcVlan, srcIface.mac);
        if (toGw.isEmpty()) {
            return new TraceResult(false, "NO_ROUTE", "Gateway " + srcIface.gateway + " inválido o inalcanzable desde " + sourceDeviceId, targetIp, List.of(sourceDeviceId), 0);
        }
        int dstVlan = resolveEffectiveVlan(state, activeLinks, dst.deviceId, dstIface);
        NetInterface gwOutIface = l3RoutingEngine.findSubnetInterface(gw, targetIp, dstIface != null ? dstIface.subnetMask : null);
        if (gwOutIface != null && "LOGICAL_VLAN".equals(gwOutIface.media) && gwOutIface.vlanId > 0 && gwOutIface.vlanId != dstVlan) {
            return new TraceResult(false, "NO_ROUTE", "Subinterfaz " + gwOutIface.portId + " del router en VLAN " + gwOutIface.vlanId + " no coincide con VLAN " + dstVlan + ".", targetIp, toGw, 0);
        }
        List<String> fromGw = switchingEngine.findL2Path(state, activeLinks, gw.deviceId, dst.deviceId, dstVlan, null);
        if (fromGw.isEmpty()) {
            fromGw = l3RoutingEngine.resolveViaNextHopRoute(state, activeLinks, gw, targetIp, dst.deviceId, dstVlan);
        }
        if (fromGw.isEmpty()) {
            return new TraceResult(false, "NO_LINK", "Enlace físico interrumpido entre " + sourceDeviceId + " y " + dst.deviceId + ".", targetIp, toGw, 0);
        }

        l3RoutingEngine.learnArp(src, srcIface.gateway, gwInIface.mac, srcIface.portId, state.tickCount);
        l3RoutingEngine.learnArp(gw, srcIface.ip, srcIface.mac, gwInIface.portId, state.tickCount);
        if (dstIface != null) {
            NetInterface outIf = gwOutIface != null ? gwOutIface : gwInIface;
            l3RoutingEngine.learnArp(gw, targetIp, dstIface.mac, outIf.portId, state.tickCount);
            l3RoutingEngine.learnArp(dst, outIf.ip != null ? outIf.ip : srcIface.gateway, outIf.mac, dstIface.portId, state.tickCount);
        }

        List<String> combinedHops = new ArrayList<>(toGw);
        for (int i = 1; i < fromGw.size(); i++) {
            combinedHops.add(fromGw.get(i));
        }

        FirewallNatEvaluator.TransitOutcome transit = firewallNatEvaluator.evaluateTransitFirewalls(state, combinedHops, srcIface.ip, targetIp, port);
        if (transit.blocked() != null) {
            return transit.blocked();
        }
        return evaluateDestination(state, transit.effectiveSrcIp(), targetIp, dst, combinedHops, port);
    }

    NetInterface findSubnetInterface(DeviceState dev, String ip, String fallbackMask) {
        return l3RoutingEngine.findSubnetInterface(dev, ip, fallbackMask);
    }

    private int resolveEffectiveVlan(WorldState state, List<L1LinkPath> activeLinks, String deviceId, NetInterface iface) {
        if (iface == null) return 1;
        DeviceState dev = state.devices.get(deviceId);
        if (dev != null && "switch".equalsIgnoreCase(dev.type)) {
            return iface.accessVlan > 0 ? iface.accessVlan : 1;
        }
        for (L1LinkPath link : activeLinks) {
            if (!"LINK_UP".equals(link.status)) continue;
            String peerId = null;
            String peerPort = null;
            if (deviceId.equals(link.fromDeviceId) && iface.portId.equals(link.fromPortId)) {
                peerId = link.toDeviceId;
                peerPort = link.toPortId;
            } else if (deviceId.equals(link.toDeviceId) && iface.portId.equals(link.toPortId)) {
                peerId = link.fromDeviceId;
                peerPort = link.fromPortId;
            }
            if (peerId != null) {
                DeviceState peerDev = state.devices.get(peerId);
                NetInterface peerIf = peerDev != null && peerDev.interfaces != null ? peerDev.interfaces.get(peerPort) : null;
                if (peerDev != null && "switch".equalsIgnoreCase(peerDev.type) && peerIf != null
                        && !"TRUNK".equalsIgnoreCase(peerIf.switchportMode)) {
                    return peerIf.accessVlan > 0 ? peerIf.accessVlan : 1;
                }
            }
        }
        return iface.accessVlan > 0 ? iface.accessVlan : 1;
    }

    private TraceResult evaluateDestination(WorldState state, String effectiveSrcIp, String targetIp,
                                            DeviceState dst, List<String> hops, int port) {
        if (port > 0) {
            ServiceState ufw = dst.services.get("ufw");
            if (ufw != null && ufw.active) {
                String verdict = firewallNatEvaluator.evaluateFirewall(dst.firewallRules, effectiveSrcIp, targetIp, port, "tcp");
                if ("DENY".equals(verdict)) {
                    deviceLogSink.appendLog(dst, "firewall.log", String.format(
                            "[tick=%d] [BLOCK] IN=eth0 SRC=%s DST=%s PROTO=TCP DPT=%d (ufw)",
                            state.tickCount, effectiveSrcIp, targetIp, port));
                    return new TraceResult(false, "FIREWALL_BLOCK",
                            "Conexión bloqueada por firewall (ufw) en " + dst.deviceId + " puerto " + port + "/tcp.",
                            targetIp, hops, hops.size() * 2);
                } else {
                    deviceLogSink.appendLog(dst, "firewall.log", String.format(
                            "[tick=%d] [ALLOW] IN=eth0 SRC=%s DST=%s PROTO=TCP DPT=%d",
                            state.tickCount, effectiveSrcIp, targetIp, port));
                }
            }

            ServiceState listeningSvc = dst.services.values().stream()
                    .filter(s -> s.active && s.port == port)
                    .findFirst()
                    .orElse(null);
            if (listeningSvc == null) {
                return new TraceResult(false, "PORT_CLOSED",
                        "Puerto " + port + "/tcp cerrado en " + dst.deviceId + " (servicio detenido).",
                        targetIp, hops, hops.size() * 2);
            }
            TraceResult tlsErr = sessionAndTlsEvaluator.validateTlsIfHttps(dst, listeningSvc, targetIp, hops, port);
            if (tlsErr != null) {
                return tlsErr;
            }
            sessionAndTlsEvaluator.recordActiveSessions(state, effectiveSrcIp, targetIp, port, dst, hops);
        }
        return new TraceResult(true, "OK", "Conectividad verificada hacia " + targetIp + (port > 0 ? ":" + port : ""), targetIp, hops, hops.size() * 2);
    }

    public int countReachableVentasStations(WorldState state) {
        return countReachableStations(state, "Ventas", "ventas.vertice.local", 80);
    }

    public int countReachableStations(WorldState state, String department, String targetHost, int port) {
        if (state == null || state.devices == null || department == null || targetHost == null) return 0;
        int count = 0;
        for (DeviceState dev : state.devices.values()) {
            if (department.equalsIgnoreCase(dev.department) && "pc".equalsIgnoreCase(dev.type)) {
                TraceResult res = tracePacket(state, dev.deviceId, targetHost, port);
                if (res.success()) {
                    count++;
                }
            }
        }
        return count;
    }

    public TraceResult navigateUrl(WorldState state, String sourceDeviceId, String url) {
        String trimmedUrl = url == null ? "" : url.trim();
        boolean isHttps = trimmedUrl.toLowerCase().startsWith("https://");
        String rawUrl = trimmedUrl.replaceFirst("^(?i)https?://", "").split("/")[0].trim().toLowerCase();
        String targetHost = rawUrl;
        int explicitPort = -1;
        int colonIdx = rawUrl.lastIndexOf(':');
        if (colonIdx > 0 && colonIdx < rawUrl.length() - 1) {
            try {
                int parsed = Integer.parseInt(rawUrl.substring(colonIdx + 1));
                if (parsed > 0 && parsed <= 65535) {
                    explicitPort = parsed;
                    targetHost = rawUrl.substring(0, colonIdx);
                }
            } catch (NumberFormatException ignored) {
            }
        }

        int defaultPort = isHttps ? 443 : 80;
        if (explicitPort <= 0 && !isHttps) {
            String targetIp = IpCidrUtils.isIpv4(targetHost) ? targetHost : DnsResolver.resolveDns(state, targetHost);
            DeviceState dst = targetIp != null ? l3RoutingEngine.findDeviceByIp(state, targetIp) : null;
            if (dst != null && dst.services != null) {
                boolean hasWeb = dst.services.values().stream().anyMatch(s -> s.active && (s.port == 80 || s.port == 443));
                boolean hasBackup = dst.services.values().stream().anyMatch(s -> s.active && s.port == 873);
                if (!hasWeb && hasBackup) {
                    defaultPort = 873;
                }
            }
        }
        int p = explicitPort > 0 ? explicitPort : defaultPort;
        return tracePacket(state, sourceDeviceId, targetHost, p);
    }

    public String assignDhcpLease(DhcpPool pool, String mac) {
        return firewallNatEvaluator.assignDhcpLease(pool, mac);
    }

    boolean matchesCidr(String ip, String cidr) {
        return IpCidrUtils.matchesCidr(ip, cidr);
    }
}
