package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.ArpEntry;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.DhcpPool;
import com.vertice.sistemas.model.DeviceModel.DnsRecord;
import com.vertice.sistemas.model.DeviceModel.FirewallRule;
import com.vertice.sistemas.model.DeviceModel.L1LinkPath;
import com.vertice.sistemas.model.DeviceModel.NatRule;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.RouteEntry;
import com.vertice.sistemas.model.DeviceModel.ServiceState;
import com.vertice.sistemas.model.DeviceModel.SessionEntry;
import com.vertice.sistemas.model.DeviceModel.TraceResult;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.model.port.DeviceLogSink;
import com.vertice.sistemas.model.port.DevicePowerQuery;
import com.vertice.sistemas.model.port.DomainEventSink;
import com.vertice.sistemas.model.port.L1TopologyQuery;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;

/**
 * Pure L2/L3/DNS/Firewall engine: delegates L1 physical link queries to L1TopologyQuery,
 * performs L2 switching (STP, 802.1Q VLANs, dynamic MAC learning), L3 subnet/gateway
 * checks, DNS resolution, and ufw firewall rule evaluation.
 */
public class L2L3Engine {

    private final L1TopologyQuery l1TopologyQuery;
    private final DevicePowerQuery powerQuery;
    private final DeviceLogSink deviceLogSink;
    private final SwitchingEngine switchingEngine;

    public L2L3Engine(L1TopologyQuery l1TopologyQuery,
                      DevicePowerQuery powerQuery,
                      DeviceLogSink deviceLogSink,
                      DomainEventSink domainEventSink) {
        this.l1TopologyQuery = l1TopologyQuery;
        this.powerQuery = powerQuery != null ? powerQuery : defaultPowerQuery();
        this.deviceLogSink = deviceLogSink != null ? deviceLogSink : (dev, logFile, line) -> {};
        this.switchingEngine = new SwitchingEngine(this.powerQuery, domainEventSink);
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

    /**
     * Recomputes STP blocking states across active switch links and prunes stale MAC entries.
     */
    public void recomputeStp(WorldState state) {
        if (state == null || l1TopologyQuery == null) return;
        List<L1LinkPath> activeLinks = l1TopologyQuery.getActiveLinks(state);
        switchingEngine.recomputeStp(state, activeLinks);
        switchingEngine.pruneStaleMacEntries(state);
        pruneStaleArpEntries(state);
        pruneStaleSessions(state);
    }

    /**
     * Evaluates end-to-end L2/L3 connectivity from sourceDeviceId to targetHostOrIp on port (0 = ICMP ping).
     */
    public TraceResult tracePacket(WorldState state, String sourceDeviceId, String targetHostOrIp, int port) {
        DeviceState src = state.devices.get(sourceDeviceId);
        if (src == null || !powerQuery.isDevicePowered(state, sourceDeviceId)) {
            return new TraceResult(false, "NO_POWER", "El equipo origen está apagado o no existe.", null, List.of(), 0);
        }

        NetInterface srcIface = primaryIpInterface(src);
        if (srcIface == null || !srcIface.linkUp) {
            return new TraceResult(false, "NO_LINK", "Sin enlace físico en " + sourceDeviceId + " (cable desconectado o switch sin energía).", null, List.of(sourceDeviceId), 0);
        }

        List<L1LinkPath> activeLinks = l1TopologyQuery.getActiveLinks(state);
        switchingEngine.recomputeStp(state, activeLinks);
        switchingEngine.pruneStaleMacEntries(state);
        pruneStaleArpEntries(state);

        if (hasDuplicateMac(state, srcIface.mac)) {
            return new TraceResult(false, "MAC_CONFLICT",
                    "Conflicto L2: dirección MAC duplicada (" + srcIface.mac + ") en " + sourceDeviceId + ".",
                    null, List.of(sourceDeviceId), 0);
        }
        if (hasDuplicateIp(state, srcIface.ip)) {
            return new TraceResult(false, "IP_CONFLICT",
                    "Conflicto L3: dirección IP duplicada (" + srcIface.ip + ") en " + sourceDeviceId + ".",
                    srcIface.ip, List.of(sourceDeviceId), 0);
        }

        int srcVlan = resolveEffectiveVlan(state, activeLinks, sourceDeviceId, srcIface);
        String targetIp = targetHostOrIp;
        if (!isIpv4(targetHostOrIp)) {
            if (srcIface.dnsServer == null || srcIface.dnsServer.isBlank()) {
                return new TraceResult(false, "DNS_FAIL", "No hay servidor DNS configurado en " + sourceDeviceId, null, List.of(sourceDeviceId), 0);
            }
            DeviceState dnsDev = findDeviceByIp(state, srcIface.dnsServer);
            if (dnsDev == null || !powerQuery.isDevicePowered(state, dnsDev.deviceId)) {
                return new TraceResult(false, "DNS_FAIL",
                        "Servidor DNS " + srcIface.dnsServer + " inalcanzable o apagado desde " + sourceDeviceId,
                        null, List.of(sourceDeviceId), 0);
            }
            if (!dnsDev.deviceId.equals(sourceDeviceId)
                    && resolveL2L3Hops(state, activeLinks, src, srcIface, srcVlan, dnsDev, findInterfaceByIp(dnsDev, srcIface.dnsServer)).isEmpty()) {
                return new TraceResult(false, "NO_LINK",
                        "Enlace físico interrumpido hacia el servidor DNS " + srcIface.dnsServer + " desde " + sourceDeviceId,
                        null, List.of(sourceDeviceId), 0);
            }
            if (!isDnsServiceAvailable(dnsDev)) {
                return new TraceResult(false, "DNS_FAIL",
                        "Servicio DNS (53/udp) detenido en " + dnsDev.deviceId,
                        null, List.of(sourceDeviceId), 0);
            }
            String resolved = resolveDns(state, targetHostOrIp);
            if (resolved == null) {
                return new TraceResult(false, "DNS_FAIL", "No se pudo resolver el dominio: " + targetHostOrIp, null, List.of(sourceDeviceId), 0);
            }
            targetIp = resolved;
        }

        if (hasDuplicateIp(state, targetIp)) {
            return new TraceResult(false, "IP_CONFLICT",
                    "Conflicto L3: dirección IP duplicada (" + targetIp + ") en la red.",
                    targetIp, List.of(sourceDeviceId), 0);
        }
        DeviceState dst = findDeviceByIp(state, targetIp);
        if (dst == null) {
            return new TraceResult(false, "NO_ROUTE", "Host inalcanzable: " + targetIp, targetIp, List.of(sourceDeviceId), 0);
        }
        if (!powerQuery.isDevicePowered(state, dst.deviceId)) {
            return new TraceResult(false, "NO_POWER", "El equipo destino (" + dst.deviceId + ") está apagado.", targetIp, List.of(sourceDeviceId), 0);
        }
        NetInterface dstIface = findInterfaceByIp(dst, targetIp);
        if (dstIface != null && hasDuplicateMac(state, dstIface.mac)) {
            return new TraceResult(false, "MAC_CONFLICT",
                    "Conflicto L2: dirección MAC duplicada (" + dstIface.mac + ") en " + dst.deviceId + ".",
                    targetIp, List.of(sourceDeviceId), 0);
        }

        if (sameSubnet(srcIface.ip, targetIp, srcIface.subnetMask)) {
            List<String> hops = switchingEngine.findL2Path(state, activeLinks, sourceDeviceId, dst.deviceId, srcVlan, srcIface.mac);
            if (hops.isEmpty()) {
                return new TraceResult(false, "NO_LINK", "Enlace L1/L2 interrumpido o VLAN incompatible entre " + sourceDeviceId + " y " + dst.deviceId + ".", targetIp, List.of(sourceDeviceId), 0);
            }
            if (dstIface != null) {
                learnArp(src, targetIp, dstIface.mac, srcIface.portId, state.tickCount);
                learnArp(dst, srcIface.ip, srcIface.mac, dstIface.portId, state.tickCount);
            }
            return evaluateDestination(state, srcIface.ip, targetIp, dst, hops, port);
        }

        // Cross-subnet routing requires valid router gateway on source subnet
        if (srcIface.gateway == null || srcIface.gateway.isBlank()) {
            return new TraceResult(false, "NO_ROUTE", "Falta gateway en " + sourceDeviceId + " para alcanzar " + targetIp, targetIp, List.of(sourceDeviceId), 0);
        }
        DeviceState gw = findDeviceByIp(state, srcIface.gateway);
        NetInterface gwInIface = findInterfaceByIp(gw, srcIface.gateway);
        if (gw == null || gwInIface == null || !"router".equalsIgnoreCase(gw.type)
                || !powerQuery.isDevicePowered(state, gw.deviceId)
                || !sameSubnet(srcIface.ip, srcIface.gateway, srcIface.subnetMask)) {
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
        NetInterface gwOutIface = findSubnetInterface(gw, targetIp, dstIface != null ? dstIface.subnetMask : null);
        if (gwOutIface != null && "LOGICAL_VLAN".equals(gwOutIface.media) && gwOutIface.vlanId > 0 && gwOutIface.vlanId != dstVlan) {
            return new TraceResult(false, "NO_ROUTE", "Subinterfaz " + gwOutIface.portId + " del router en VLAN " + gwOutIface.vlanId + " no coincide con VLAN " + dstVlan + ".", targetIp, toGw, 0);
        }
        List<String> fromGw = switchingEngine.findL2Path(state, activeLinks, gw.deviceId, dst.deviceId, dstVlan, null);
        if (fromGw.isEmpty()) {
            fromGw = resolveViaNextHopRoute(state, activeLinks, gw, targetIp, dst.deviceId, dstVlan);
        }
        if (fromGw.isEmpty()) {
            return new TraceResult(false, "NO_LINK", "Enlace físico interrumpido entre " + sourceDeviceId + " y " + dst.deviceId + ".", targetIp, toGw, 0);
        }

        // Dynamic ARP population across source -> router -> destination
        learnArp(src, srcIface.gateway, gwInIface.mac, srcIface.portId, state.tickCount);
        learnArp(gw, srcIface.ip, srcIface.mac, gwInIface.portId, state.tickCount);
        if (dstIface != null) {
            NetInterface outIf = gwOutIface != null ? gwOutIface : gwInIface;
            learnArp(gw, targetIp, dstIface.mac, outIf.portId, state.tickCount);
            learnArp(dst, outIf.ip != null ? outIf.ip : srcIface.gateway, outIf.mac, dstIface.portId, state.tickCount);
        }

        List<String> combinedHops = new ArrayList<>(toGw);
        for (int i = 1; i < fromGw.size(); i++) {
            combinedHops.add(fromGw.get(i));
        }

        TransitOutcome transit = evaluateTransitFirewalls(state, combinedHops, srcIface.ip, targetIp, port);
        if (transit.blocked() != null) {
            return transit.blocked();
        }
        return evaluateDestination(state, transit.effectiveSrcIp(), targetIp, dst, combinedHops, port);
    }

    private List<String> resolveL2L3Hops(WorldState state, List<L1LinkPath> activeLinks,
                                         DeviceState src, NetInterface srcIface, int srcVlan,
                                         DeviceState dst, NetInterface dstIface) {
        String targetIp = dstIface != null ? dstIface.ip : null;
        if (targetIp == null || sameSubnet(srcIface.ip, targetIp, srcIface.subnetMask)) {
            return switchingEngine.findL2Path(state, activeLinks, src.deviceId, dst.deviceId, srcVlan, srcIface.mac);
        }
        if (srcIface.gateway == null || srcIface.gateway.isBlank()) return List.of();
        DeviceState gw = findDeviceByIp(state, srcIface.gateway);
        if (gw == null || !"router".equalsIgnoreCase(gw.type) || !powerQuery.isDevicePowered(state, gw.deviceId)) {
            return List.of();
        }
        List<String> toGw = switchingEngine.findL2Path(state, activeLinks, src.deviceId, gw.deviceId, srcVlan, srcIface.mac);
        if (toGw.isEmpty()) return List.of();
        int dstVlan = resolveEffectiveVlan(state, activeLinks, dst.deviceId, dstIface);
        List<String> fromGw = switchingEngine.findL2Path(state, activeLinks, gw.deviceId, dst.deviceId, dstVlan, null);
        if (fromGw.isEmpty()) return List.of();
        List<String> combined = new ArrayList<>(toGw);
        for (int i = 1; i < fromGw.size(); i++) combined.add(fromGw.get(i));
        return combined;
    }

    private void pruneStaleArpEntries(WorldState state) {
        if (state == null || state.devices == null) return;
        for (DeviceState dev : state.devices.values()) {
            if (dev.arpTable == null || dev.arpTable.isEmpty()) continue;
            if (!powerQuery.isDevicePowered(state, dev.deviceId)) {
                dev.arpTable.clear();
                continue;
            }
            dev.arpTable.entrySet().removeIf(entry -> {
                ArpEntry arp = entry.getValue();
                NetInterface iface = arp != null && dev.interfaces != null ? dev.interfaces.get(arp.iface) : null;
                return iface == null || !iface.linkUp || !iface.adminUp;
            });
        }
    }

    private void learnArp(DeviceState dev, String ip, String mac, String ifaceId, long tick) {
        if (dev == null || ip == null || ip.isBlank() || mac == null || mac.isBlank() || ifaceId == null) return;
        if (dev.arpTable == null) {
            dev.arpTable = new LinkedHashMap<>();
        }
        dev.arpTable.put(ip, new ArpEntry(ip, mac, ifaceId, tick));
    }

    NetInterface findSubnetInterface(DeviceState dev, String ip, String fallbackMask) {
        if (dev == null || dev.interfaces == null || ip == null) return null;
        NetInterface best = null;
        int bestPrefix = -1;
        for (NetInterface iface : dev.interfaces.values()) {
            if (iface.ip == null || iface.ip.isBlank()) continue;
            String mask = isIpv4(iface.subnetMask) ? iface.subnetMask : fallbackMask;
            if (sameSubnet(iface.ip, ip, mask)) {
                int prefix = isIpv4(mask) ? Long.bitCount(ipv4ToLong(mask)) : 24;
                if (prefix > bestPrefix) {
                    bestPrefix = prefix;
                    best = iface;
                }
            }
        }
        return best;
    }

    /**
     * Resolves the effective VLAN of an endpoint NIC from the connected switch ACCESS port
     * (since host NICs stay untagged at accessVlan=1 while switch ports carry the VLAN config).
     */
    private int resolveEffectiveVlan(WorldState state, List<L1LinkPath> activeLinks, String deviceId, NetInterface iface) {
        if (iface == null) return 1;
        DeviceState dev = state.devices.get(deviceId);
        if (dev != null && "switch".equalsIgnoreCase(dev.type)) {
            return iface.accessVlan > 0 ? iface.accessVlan : 1;
        }
        if (activeLinks != null) {
            for (L1LinkPath link : activeLinks) {
                if (!"LINK_UP".equals(link.status)) continue;
                String peerDevId = null;
                String peerPortId = null;
                if (deviceId.equals(link.fromDeviceId) && iface.portId.equals(link.fromPortId)) {
                    peerDevId = link.toDeviceId;
                    peerPortId = link.toPortId;
                } else if (deviceId.equals(link.toDeviceId) && iface.portId.equals(link.toPortId)) {
                    peerDevId = link.fromDeviceId;
                    peerPortId = link.fromPortId;
                }
                if (peerDevId != null) {
                    DeviceState peerDev = state.devices.get(peerDevId);
                    NetInterface peerPort = peerDev != null && peerDev.interfaces != null
                            ? peerDev.interfaces.get(peerPortId) : null;
                    if (peerDev != null && "switch".equalsIgnoreCase(peerDev.type) && peerPort != null
                            && !"TRUNK".equalsIgnoreCase(peerPort.switchportMode)) {
                        return peerPort.accessVlan > 0 ? peerPort.accessVlan : 1;
                    }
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
                String verdict = evaluateFirewall(dst.firewallRules, effectiveSrcIp, targetIp, port, "tcp");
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
            if (port == 443) {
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
            }
            recordActiveSessions(state, effectiveSrcIp, targetIp, port, dst, hops);
        }
        return new TraceResult(true, "OK", "Conectividad verificada hacia " + targetIp + (port > 0 ? ":" + port : ""), targetIp, hops, hops.size() * 2);
    }

    public int countReachableVentasStations(WorldState state) {
        int count = 0;
        for (DeviceState dev : state.devices.values()) {
            if ("Ventas".equals(dev.department) && "pc".equals(dev.type)) {
                TraceResult res = tracePacket(state, dev.deviceId, "ventas.vertice.local", 80);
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
                // Keep rawUrl as host if suffix is not a numeric port
            }
        }

        if ("compras.vertice.com".equals(targetHost) || "topologia.vertice.local".equals(targetHost)) {
            DeviceState srcDev = state.devices.get(sourceDeviceId);
            String srcIp = srcDev != null
                    ? srcDev.interfaces.values().stream()
                        .map(i -> i.ip)
                        .filter(ip -> ip != null && !ip.isBlank())
                        .findFirst().orElse(null)
                    : null;
            boolean inTiSubnet = srcIp != null && (srcIp.startsWith("10.0.50.") || srcIp.startsWith("10.0.100."));
            if (!inTiSubnet) {
                return new TraceResult(false, "FIREWALL_BLOCK",
                        "Acceso denegado: solo equipos en la subred de TI (10.0.50.0/24) pueden acceder a " + targetHost + ".",
                        null, List.of(), 0);
            }
            int p = explicitPort > 0 ? explicitPort : (isHttps ? 443 : ("compras.vertice.com".equals(targetHost) ? 0 : 80));
            return tracePacket(state, sourceDeviceId, targetHost, p);
        }
        if ("nas.vertice.local".equals(targetHost) || "srv-backup.vertice.local".equals(targetHost)) {
            int p = explicitPort > 0 ? explicitPort : 873;
            return tracePacket(state, sourceDeviceId, targetHost, p);
        }
        int p = explicitPort > 0 ? explicitPort : (isHttps ? 443 : 80);
        return tracePacket(state, sourceDeviceId, targetHost, p);
    }

    private record TransitOutcome(String effectiveSrcIp, TraceResult blocked) {}

    private List<String> resolveViaNextHopRoute(WorldState state, List<L1LinkPath> activeLinks,
                                                DeviceState gw, String targetIp, String dstId, int dstVlan) {
        if (gw.routingTable == null || gw.routingTable.isEmpty()) return List.of();
        for (RouteEntry route : gw.routingTable) {
            if (!matchesCidr(targetIp, route.networkCidr)) continue;
            DeviceState nextHopDev = findDeviceByIp(state, route.nextHop);
            if (nextHopDev == null || !powerQuery.isDevicePowered(state, nextHopDev.deviceId)) continue;
            List<String> toNext = switchingEngine.findL2Path(state, activeLinks, gw.deviceId, nextHopDev.deviceId, 1, null);
            if (toNext.isEmpty()) continue;
            List<String> nextToDst = switchingEngine.findL2Path(state, activeLinks, nextHopDev.deviceId, dstId, dstVlan, null);
            if (nextToDst.isEmpty()) continue;
            List<String> combined = new ArrayList<>(toNext);
            for (int i = 1; i < nextToDst.size(); i++) combined.add(nextToDst.get(i));
            return combined;
        }
        return List.of();
    }

    private TransitOutcome evaluateTransitFirewalls(WorldState state, List<String> hops,
                                                    String srcIp, String targetIp, int port) {
        String currentSrcIp = srcIp;
        for (int i = 1; i < hops.size() - 1; i++) {
            String hop = hops.get(i);
            String devId = hop.contains(":") ? hop.split(":", 2)[0] : hop;
            DeviceState fw = state.devices.get(devId);
            if (fw == null || !"firewall".equalsIgnoreCase(fw.type)) continue;

            if (fw.firewallRules != null && !fw.firewallRules.isEmpty() && port > 0) {
                String verdict = evaluateFirewall(fw.firewallRules, currentSrcIp, targetIp, port, "tcp");
                if ("DENY".equals(verdict)) {
                    deviceLogSink.appendLog(fw, "firewall.log", String.format(
                            "[tick=%d] [BLOCK] FORWARD SRC=%s DST=%s PROTO=TCP DPT=%d (%s)",
                            state.tickCount, currentSrcIp, targetIp, port, fw.deviceId));
                    return new TransitOutcome(currentSrcIp, new TraceResult(
                            false, "FIREWALL_BLOCK",
                            "Tráfico bloqueado en tránsito por " + fw.deviceId + " puerto " + port + "/tcp.",
                            targetIp, hops, hops.size() * 2));
                }
            }

            if (fw.natRules != null) {
                for (NatRule nat : fw.natRules) {
                    if (("MASQUERADE".equalsIgnoreCase(nat.type) || "SNAT".equalsIgnoreCase(nat.type))
                            && matchesCidr(currentSrcIp, nat.srcCidr)) {
                        String translated = nat.translatedIp;
                        if ((translated == null || translated.isBlank()) && nat.outIface != null) {
                            NetInterface outIf = fw.interfaces.get(nat.outIface);
                            if (outIf != null) translated = outIf.ip;
                        }
                        if (translated != null && !translated.isBlank()) {
                            currentSrcIp = translated;
                            break;
                        }
                    }
                }
            }
        }
        return new TransitOutcome(currentSrcIp, null);
    }

    /** Assigns the next available IPv4 address from a DhcpPool range for the given MAC. */
    public String assignDhcpLease(DhcpPool pool, String mac) {
        if (pool == null || mac == null || mac.isBlank()
                || !isIpv4(pool.rangeStart) || !isIpv4(pool.rangeEnd)) {
            return null;
        }
        if (pool.leases == null) {
            pool.leases = new LinkedHashMap<>();
        }
        if (pool.leases.containsKey(mac)) {
            return pool.leases.get(mac);
        }
        long start = ipv4ToLong(pool.rangeStart);
        long end = ipv4ToLong(pool.rangeEnd);
        for (long candidate = start; candidate <= end; candidate++) {
            String ip = longToIpv4(candidate);
            if (!pool.leases.containsValue(ip)) {
                pool.leases.put(mac, ip);
                return ip;
            }
        }
        return null;
    }

    private String evaluateFirewall(List<FirewallRule> rules, String srcIp, String dstIp, int port, String proto) {
        for (FirewallRule rule : rules) {
            boolean portMatch = rule.port == 0 || rule.port == port;
            boolean protoMatch = "ANY".equalsIgnoreCase(rule.protocol) || rule.protocol.equalsIgnoreCase(proto);
            boolean srcMatch = matchesCidr(srcIp, rule.sourceCidr);
            boolean dstMatch = matchesCidr(dstIp, rule.dstCidr);
            if (portMatch && protoMatch && srcMatch && dstMatch) {
                return rule.action;
            }
        }
        return "ALLOW";
    }

    boolean matchesCidr(String ip, String cidr) {
        if (cidr == null || cidr.isBlank() || "ANY".equalsIgnoreCase(cidr) || "0.0.0.0/0".equals(cidr)) return true;
        if (ip == null || !isIpv4(ip)) return false;
        int slash = cidr.indexOf('/');
        if (slash > 0) {
            String netIp = cidr.substring(0, slash);
            if (!isIpv4(netIp)) return false;
            try {
                int prefix = Integer.parseInt(cidr.substring(slash + 1));
                if (prefix < 0 || prefix > 32) return false;
                long mask = prefix == 0 ? 0L : (~0L << (32 - prefix)) & 0xFFFFFFFFL;
                return (ipv4ToLong(ip) & mask) == (ipv4ToLong(netIp) & mask);
            } catch (NumberFormatException e) {
                return false;
            }
        }
        return cidr.equals(ip);
    }

    private String longToIpv4(long val) {
        return ((val >> 24) & 0xFF) + "." + ((val >> 16) & 0xFF) + "." + ((val >> 8) & 0xFF) + "." + (val & 0xFF);
    }

    private boolean hasDuplicateMac(WorldState state, String mac) {
        if (mac == null || mac.isBlank()) return false;
        int count = 0;
        for (DeviceState dev : state.devices.values()) {
            if (dev.interfaces == null) continue;
            for (NetInterface iface : dev.interfaces.values()) {
                if (iface.portId.startsWith("vlan") || "LOGICAL_VLAN".equals(iface.media)) continue;
                if (mac.equalsIgnoreCase(iface.mac)) {
                    count++;
                    if (count > 1) return true;
                }
            }
        }
        return false;
    }

    private boolean hasDuplicateIp(WorldState state, String ip) {
        if (ip == null || ip.isBlank()) return false;
        int count = 0;
        for (DeviceState dev : state.devices.values()) {
            if (dev.interfaces == null) continue;
            for (NetInterface iface : dev.interfaces.values()) {
                if (ip.equals(iface.ip)) {
                    count++;
                    if (count > 1) return true;
                }
            }
        }
        return false;
    }

    private NetInterface findInterfaceByIp(DeviceState dev, String ip) {
        if (dev == null || dev.interfaces == null || ip == null) return null;
        for (NetInterface iface : dev.interfaces.values()) {
            if (ip.equals(iface.ip)) return iface;
        }
        return null;
    }

    private NetInterface primaryIpInterface(DeviceState dev) {
        return dev.interfaces.values().stream()
                .filter(i -> i.ip != null && !i.ip.isBlank())
                .findFirst()
                .orElse(null);
    }

    private DeviceState findDeviceByIp(WorldState state, String ip) {
        for (DeviceState dev : state.devices.values()) {
            for (NetInterface iface : dev.interfaces.values()) {
                if (ip.equals(iface.ip)) return dev;
            }
        }
        return null;
    }

    private boolean isDnsServiceAvailable(DeviceState dnsDev) {
        if (dnsDev.services == null || dnsDev.services.isEmpty()) return true;
        List<ServiceState> dnsServices = dnsDev.services.values().stream()
                .filter(s -> s.port == 53
                        || "dns".equalsIgnoreCase(s.name)
                        || "named".equalsIgnoreCase(s.name)
                        || "dnsmasq".equalsIgnoreCase(s.name)
                        || "unbound".equalsIgnoreCase(s.name))
                .toList();
        if (dnsServices.isEmpty()) return true;
        return dnsServices.stream().anyMatch(s -> s.active);
    }

    private void pruneStaleSessions(WorldState state) {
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

    private void recordActiveSessions(WorldState state, String srcIp, String dstIp, int port,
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

    private String resolveDns(WorldState state, String domain) {
        String current = domain;
        Set<String> visited = new HashSet<>();
        for (int depth = 0; depth < 5 && current != null; depth++) {
            final String lookup = current;
            if (!visited.add(lookup.toLowerCase())) {
                return null;
            }
            DnsRecord match = state.dnsRecords.stream()
                    .filter(r -> r.domain != null && r.domain.equalsIgnoreCase(lookup))
                    .findFirst()
                    .orElse(null);
            if (match == null) return null;
            if ("CNAME".equalsIgnoreCase(match.type) && match.target != null && !match.target.isBlank()) {
                current = match.target.trim();
                continue;
            }
            return match.ip;
        }
        return null;
    }

    private boolean sameSubnet(String ipA, String ipB, String subnetMask) {
        if (!isIpv4(ipA) || !isIpv4(ipB)) return false;
        String maskStr = isIpv4(subnetMask) ? subnetMask : "255.255.255.0";
        long mask = ipv4ToLong(maskStr);
        return (ipv4ToLong(ipA) & mask) == (ipv4ToLong(ipB) & mask);
    }

    private long ipv4ToLong(String ip) {
        String[] p = ip.split("\\.");
        return ((Long.parseLong(p[0]) & 0xFFL) << 24)
                | ((Long.parseLong(p[1]) & 0xFFL) << 16)
                | ((Long.parseLong(p[2]) & 0xFFL) << 8)
                | (Long.parseLong(p[3]) & 0xFFL);
    }

    private boolean isIpv4(String s) {
        return s != null && s.matches("^\\d{1,3}(\\.\\d{1,3}){3}$");
    }
}
