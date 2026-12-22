package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * Models physical L1 links, L2 switching, L3 IP routing, DNS resolution,
 * firewall evaluation (ufw / ROUTER-06), and deterministic packet tracing.
 */
@Component
public class NetworkEngine {

    public void tick(WorldState state) {
        recomputeL1Links(state);
    }

    private static boolean isPassive(DeviceState dev) {
        return dev != null && ("passive".equals(dev.osMode) || "patch_panel".equals(dev.type) || "odf".equals(dev.type));
    }

    private static boolean isDeviceOperational(DeviceState dev) {
        return dev != null && !isPassive(dev) && dev.hasPower && dev.powerSwitch && dev.powered;
    }

    /**
     * Recomputes L1 linkUp on both endpoints end-to-end:
     * - Direct active-to-active links (e.g. Switch <-> Switch, Switch <-> Router, Switch <-> Server)
     * - Structured cabling links (PC/Server -> Dept Faceplate -> Rack Faceplate -> Patch Panel -> Switch)
     * - Logical VLAN subinterfaces inheriting trunk eth0 linkUp
     */
    public void recomputeL1Links(WorldState state) {
        if (state == null || state.devices == null) return;

        // 1. Reset all linkUp flags first
        for (DeviceState dev : state.devices.values()) {
            for (NetInterface iface : dev.interfaces.values()) {
                iface.linkUp = false;
            }
        }

        // 2. Direct active-to-active links (exclude passive/patch_panel/odf and logical vlan* interfaces)
        for (DeviceState dev : state.devices.values()) {
            if (!isDeviceOperational(dev)) continue;
            for (NetInterface iface : dev.interfaces.values()) {
                if (iface.portId.startsWith("vlan") || "LOGICAL_VLAN".equals(iface.media)) continue;
                if (iface.connectedDeviceId == null || iface.connectedPortId == null) continue;
                DeviceState remote = state.devices.get(iface.connectedDeviceId);
                if (!isDeviceOperational(remote)) continue;
                NetInterface remotePort = remote.interfaces.get(iface.connectedPortId);
                if (remotePort != null
                        && dev.deviceId.equals(remotePort.connectedDeviceId)
                        && iface.portId.equals(remotePort.connectedPortId)) {
                    boolean fiberOk = !"FIBER_LC".equals(iface.media) || (iface.hasSfpModule && remotePort.hasSfpModule);
                    if (fiberOk) {
                        iface.linkUp = true;
                        remotePort.linkUp = true;
                    }
                }
            }
        }

        // 2b. Optical ODF backbone links: SwitchA:sfp <-> ODF-A:lcN <-> ODF-A:riserN <-> ODF-B:riserM <-> ODF-B:lcM <-> SwitchB:sfp
        for (DeviceState devA : state.devices.values()) {
            if (!isDeviceOperational(devA)) continue;
            for (NetInterface portA : devA.interfaces.values()) {
                if (!"FIBER_LC".equals(portA.media) || !portA.hasSfpModule) continue;
                OdfBackboneLink fiberLink = resolveOdfBackboneLink(state, devA, portA);
                if (fiberLink != null && isDeviceOperational(fiberLink.devB) && fiberLink.portB.hasSfpModule) {
                    portA.linkUp = true;
                    fiberLink.odfPortAFront.linkUp = true;
                    fiberLink.odfPortARear.linkUp = true;
                    fiberLink.odfPortBRear.linkUp = true;
                    fiberLink.odfPortBFront.linkUp = true;
                    fiberLink.portB.linkUp = true;
                }
            }
        }

        // 3. Structured cabling: PC/Server <-> Dept Faceplate <-> Rack Faceplate <-> Patch Panel (or direct Switch) <-> Switch
        if (state.faceplates != null) {
            for (Faceplate fp : state.faceplates.values()) {
                if (!"department".equals(fp.role) || !"INSTALLED".equals(fp.status)) {
                    continue;
                }
                for (FaceplatePort fpPort : fp.ports.values()) {
                    if (fpPort.deviceId == null || fpPort.cableHealth <= 0) {
                        continue;
                    }
                    FaceplateLink link = resolveFaceplateLink(state, fpPort);
                    if (link != null) {
                        boolean up = isDeviceOperational(link.pcDev) && isDeviceOperational(link.swDev);
                        link.pcPort.linkUp = up;
                        if (link.ppRearPort != null) link.ppRearPort.linkUp = up;
                        if (link.ppPort != null) link.ppPort.linkUp = up;
                        link.swPort.linkUp = up;
                    }
                }
            }
        }

        // 4. Logical VLAN subinterfaces (inherit physical trunk eth0)
        for (DeviceState dev : state.devices.values()) {
            boolean devUp = isDeviceOperational(dev);
            NetInterface trunk = dev.interfaces.get("eth0");
            for (NetInterface iface : dev.interfaces.values()) {
                if (iface.portId.startsWith("vlan")) {
                    iface.linkUp = devUp && trunk != null && trunk.linkUp;
                }
            }
        }
    }

    private record OdfBackboneLink(
            DeviceState odfA,
            NetInterface odfPortAFront,
            NetInterface odfPortARear,
            DeviceState odfB,
            NetInterface odfPortBRear,
            NetInterface odfPortBFront,
            DeviceState devB,
            NetInterface portB
    ) {}

    private OdfBackboneLink resolveOdfBackboneLink(WorldState state, DeviceState devA, NetInterface portA) {
        if (portA.connectedDeviceId == null || portA.connectedPortId == null) return null;
        DeviceState odfA = state.devices.get(portA.connectedDeviceId);
        if (odfA == null || !"odf".equals(odfA.type)) return null;
        NetInterface odfAFront = odfA.interfaces.get(portA.connectedPortId);
        if (odfAFront == null || !devA.deviceId.equals(odfAFront.connectedDeviceId)) return null;

        String rearPortIdA = odfAFront.portId.replaceFirst("^lc", "riser");
        NetInterface odfARear = odfA.interfaces.get(rearPortIdA);
        if (odfARear == null || odfARear.connectedDeviceId == null || odfARear.connectedPortId == null) return null;

        DeviceState odfB = state.devices.get(odfARear.connectedDeviceId);
        if (odfB == null || !"odf".equals(odfB.type)) return null;
        NetInterface odfBRear = odfB.interfaces.get(odfARear.connectedPortId);
        if (odfBRear == null || !odfA.deviceId.equals(odfBRear.connectedDeviceId)) return null;

        String frontPortIdB = odfBRear.portId.replaceFirst("^riser", "lc");
        NetInterface odfBFront = odfB.interfaces.get(frontPortIdB);
        if (odfBFront == null || odfBFront.connectedDeviceId == null || odfBFront.connectedPortId == null) return null;

        DeviceState devB = state.devices.get(odfBFront.connectedDeviceId);
        if (devB == null || isPassive(devB)) return null;
        NetInterface portB = devB.interfaces.get(odfBFront.connectedPortId);
        if (portB == null || !"FIBER_LC".equals(portB.media) || !odfB.deviceId.equals(portB.connectedDeviceId)) return null;

        return new OdfBackboneLink(odfA, odfAFront, odfARear, odfB, odfBRear, odfBFront, devB, portB);
    }

    private record FaceplateLink(
            DeviceState pcDev,
            NetInterface pcPort,
            Faceplate rackFp,
            FaceplatePort rackPort,
            NetInterface ppRearPort,
            NetInterface ppPort,
            DeviceState swDev,
            NetInterface swPort
    ) {}

    private FaceplateLink resolveFaceplateLink(WorldState state, FaceplatePort deptPort) {
        if (deptPort.deviceId == null || deptPort.cableHealth <= 0) return null;
        DeviceState pcDev = state.devices.get(deptPort.deviceId);
        NetInterface pcPort = pcDev != null ? pcDev.interfaces.get("eth0") : null;
        if (pcDev == null || pcPort == null) return null;

        String rackFpId = deptPort.trunkFaceplateId != null ? deptPort.trunkFaceplateId : "FP-RACK-01";
        Faceplate rackFp = state.faceplates != null ? state.faceplates.get(rackFpId) : null;
        if (rackFp == null || !"INSTALLED".equals(rackFp.status) || deptPort.trunkPortId == null) return null;

        FaceplatePort rackPort = rackFp.ports.get(deptPort.trunkPortId);
        if (rackPort == null || rackPort.cableHealth <= 0 || rackPort.connectedTo == null) return null;

        String[] targetParts = rackPort.connectedTo.split(":");
        if (targetParts.length != 2) return null;
        DeviceState targetDev = state.devices.get(targetParts[0]);
        if (targetDev == null) return null;

        // Option B (allowed bad practice): direct connection to switch RJ45 port bypassing Patch Panel
        if ("switch".equals(targetDev.type)) {
            NetInterface swPort = targetDev.interfaces.get(targetParts[1]);
            if (swPort == null || !"COPPER_RJ45".equals(swPort.media)) return null;
            rackPort.directSwitchWarning = true;
            return new FaceplateLink(pcDev, pcPort, rackFp, rackPort, null, null, targetDev, swPort);
        }

        // Option A (recommended): Patch Panel rear IDC110 (idcX) -> front (ppX) -> Switch
        // Front (ppX) plugged directly with wall cable fits physically, but has no rear IDC punch-down so no link.
        rackPort.directSwitchWarning = false;
        String rawPort = targetParts[1];
        if (!rawPort.startsWith("idc")) return null;
        NetInterface ppRearPort = targetDev.interfaces.get(rawPort);
        String frontPortId = "pp" + rawPort.substring(3);
        NetInterface ppFrontPort = targetDev.interfaces.get(frontPortId);
        if (ppFrontPort == null || ppFrontPort.connectedDeviceId == null || ppFrontPort.connectedPortId == null) return null;

        DeviceState swDev = state.devices.get(ppFrontPort.connectedDeviceId);
        NetInterface swPort = swDev != null ? swDev.interfaces.get(ppFrontPort.connectedPortId) : null;
        if (swDev == null || swPort == null) return null;
        if (!targetDev.deviceId.equals(swPort.connectedDeviceId) || !ppFrontPort.portId.equals(swPort.connectedPortId)) {
            return null;
        }

        return new FaceplateLink(pcDev, pcPort, rackFp, rackPort, ppRearPort, ppFrontPort, swDev, swPort);
    }

    public boolean connectCable(WorldState state, String devAId, String portAId, String devBId, String portBId) {
        DeviceState devA = state.devices.get(devAId);
        DeviceState devB = state.devices.get(devBId);
        if (devA == null || devB == null || devAId.equals(devBId)) {
            return false;
        }
        NetInterface portA = devA.interfaces.get(portAId);
        NetInterface portB = devB.interfaces.get(portBId);
        if (portA == null || portB == null) {
            return false;
        }
        if ("LOGICAL_VLAN".equals(portA.media) || "LOGICAL_VLAN".equals(portB.media)) {
            return false;
        }
        if ("FIBER_LC".equals(portA.media) != "FIBER_LC".equals(portB.media)) {
            return false;
        }
        if (portA.connectedDeviceId != null || portB.connectedDeviceId != null) {
            return false;
        }
        portA.connectedDeviceId = devBId;
        portA.connectedPortId = portBId;
        portB.connectedDeviceId = devAId;
        portB.connectedPortId = portAId;
        tick(state);
        return true;
    }

    public boolean disconnectCable(WorldState state, String devId, String portId) {
        DeviceState dev = state.devices.get(devId);
        if (dev == null) {
            return false;
        }
        NetInterface port = dev.interfaces.get(portId);
        if (port == null) {
            return false;
        }
        if (port.connectedDeviceId == null) {
            if (state.faceplates != null) {
                for (Faceplate fp : state.faceplates.values()) {
                    if (!"department".equals(fp.role)) continue;
                    for (FaceplatePort fpPort : fp.ports.values()) {
                        if (devId.equals(fpPort.deviceId)) {
                            fpPort.deviceId = null;
                            fpPort.connectedTo = null;
                            port.linkUp = false;
                            return true;
                        }
                    }
                }
            }
            return false;
        }
        DeviceState remote = state.devices.get(port.connectedDeviceId);
        if (remote != null && port.connectedPortId != null) {
            NetInterface remotePort = remote.interfaces.get(port.connectedPortId);
            if (remotePort != null) {
                remotePort.connectedDeviceId = null;
                remotePort.connectedPortId = null;
                remotePort.linkUp = false;
            }
        }
        port.connectedDeviceId = null;
        port.connectedPortId = null;
        port.linkUp = false;
        recomputeL1Links(state);
        return true;
    }

    /**
     * Evaluates end-to-end connectivity from sourceDeviceId to targetHostOrIp on port (0 = ICMP ping).
     */
    public TraceResult tracePacket(WorldState state, String sourceDeviceId, String targetHostOrIp, int port) {
        DeviceState src = state.devices.get(sourceDeviceId);
        if (src == null || !src.powered) {
            return new TraceResult(false, "NO_POWER", "El equipo origen está apagado o no existe.", null, List.of(), 0);
        }

        NetInterface srcIface = primaryIpInterface(src);
        if (srcIface == null || !srcIface.linkUp) {
            return new TraceResult(false, "NO_LINK", "Sin enlace físico en " + sourceDeviceId + " (cable desconectado o switch sin energía).", null, List.of(sourceDeviceId), 0);
        }

        String targetIp = targetHostOrIp;
        if (!isIpv4(targetHostOrIp)) {
            if (srcIface.dnsServer == null || srcIface.dnsServer.isBlank()) {
                return new TraceResult(false, "DNS_FAIL", "No hay servidor DNS configurado en " + sourceDeviceId, null, List.of(sourceDeviceId), 0);
            }
            DeviceState dnsDev = findDeviceByIp(state, srcIface.dnsServer);
            if (dnsDev == null || !dnsDev.powered) {
                return new TraceResult(false, "DNS_FAIL",
                        "Servidor DNS " + srcIface.dnsServer + " inalcanzable o apagado desde " + sourceDeviceId,
                        null, List.of(sourceDeviceId), 0);
            }
            if (!dnsDev.deviceId.equals(sourceDeviceId) && findPhysicalPath(state, sourceDeviceId, dnsDev.deviceId).isEmpty()) {
                return new TraceResult(false, "NO_LINK",
                        "Enlace físico interrumpido hacia el servidor DNS " + srcIface.dnsServer + " desde " + sourceDeviceId,
                        null, List.of(sourceDeviceId), 0);
            }
            String resolved = resolveDns(state, targetHostOrIp);
            if (resolved == null) {
                return new TraceResult(false, "DNS_FAIL", "No se pudo resolver el dominio: " + targetHostOrIp, null, List.of(sourceDeviceId), 0);
            }
            targetIp = resolved;
        }

        DeviceState dst = findDeviceByIp(state, targetIp);
        if (dst == null) {
            return new TraceResult(false, "NO_ROUTE", "Host inalcanzable: " + targetIp, targetIp, List.of(sourceDeviceId), 0);
        }
        if (!dst.powered) {
            return new TraceResult(false, "NO_POWER", "El equipo destino (" + dst.deviceId + ") está apagado.", targetIp, List.of(sourceDeviceId), 0);
        }

        // Physical L1/L2/L3 path check via BFS across linkUp interfaces
        List<String> hops = findPhysicalPath(state, sourceDeviceId, dst.deviceId);
        if (hops.isEmpty()) {
            return new TraceResult(false, "NO_LINK", "Enlace físico interrumpido entre " + sourceDeviceId + " y " + dst.deviceId + ".", targetIp, List.of(sourceDeviceId), 0);
        }

        // Subnet & Gateway check (uses real subnetMask, requires router role on local subnet)
        if (!sameSubnet(srcIface.ip, targetIp, srcIface.subnetMask)) {
            if (srcIface.gateway == null || srcIface.gateway.isBlank()) {
                return new TraceResult(false, "NO_ROUTE", "Falta gateway en " + sourceDeviceId + " para alcanzar " + targetIp, targetIp, hops, 0);
            }
            DeviceState gw = findDeviceByIp(state, srcIface.gateway);
            if (gw == null || !"router".equalsIgnoreCase(gw.type) || !gw.powered
                    || !sameSubnet(srcIface.ip, srcIface.gateway, srcIface.subnetMask)
                    || findPhysicalPath(state, sourceDeviceId, gw.deviceId).isEmpty()) {
                return new TraceResult(false, "NO_ROUTE", "Gateway " + srcIface.gateway + " inválido o inalcanzable desde " + sourceDeviceId, targetIp, hops, 0);
            }
        }

        // Firewall evaluation on destination (for TCP/UDP ports; ICMP allowed unless explicitly blocked)
        if (port > 0) {
            ServiceState ufw = dst.services.get("ufw");
            if (ufw != null && ufw.active) {
                String verdict = evaluateFirewall(dst.firewallRules, srcIface.ip, port, "tcp");
                if ("DENY".equals(verdict)) {
                    appendLog(dst, "firewall.log", String.format(
                            "[tick=%d] [BLOCK] IN=eth0 SRC=%s DST=%s PROTO=TCP DPT=%d (ufw)",
                            state.tickCount, srcIface.ip, targetIp, port));
                    return new TraceResult(false, "FIREWALL_BLOCK",
                            "Conexión bloqueada por firewall (ufw) en " + dst.deviceId + " puerto " + port + "/tcp.",
                            targetIp, hops, hops.size() * 2);
                } else {
                    appendLog(dst, "firewall.log", String.format(
                            "[tick=%d] [ALLOW] IN=eth0 SRC=%s DST=%s PROTO=TCP DPT=%d",
                            state.tickCount, srcIface.ip, targetIp, port));
                }
            }

            // Check listening service on port
            boolean portListening = dst.services.values().stream()
                    .anyMatch(s -> s.active && s.port == port);
            if (!portListening) {
                return new TraceResult(false, "PORT_CLOSED",
                        "Puerto " + port + "/tcp cerrado en " + dst.deviceId + " (servicio detenido).",
                        targetIp, hops, hops.size() * 2);
            }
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

    private String evaluateFirewall(List<FirewallRule> rules, String srcIp, int port, String proto) {
        // Explicit DENY rules take precedence if matched before ALLOW, or first-match wins (ufw order)
        for (FirewallRule rule : rules) {
            boolean portMatch = rule.port == 0 || rule.port == port;
            boolean protoMatch = "ANY".equalsIgnoreCase(rule.protocol) || rule.protocol.equalsIgnoreCase(proto);
            boolean srcMatch = matchesCidr(srcIp, rule.sourceCidr);
            if (portMatch && protoMatch && srcMatch) {
                return rule.action;
            }
        }
        return "ALLOW";
    }

    private boolean matchesCidr(String ip, String cidr) {
        if (cidr == null || "ANY".equalsIgnoreCase(cidr) || "0.0.0.0/0".equals(cidr)) {
            return true;
        }
        if (cidr.endsWith("/24")) {
            String prefix = cidr.substring(0, cidr.lastIndexOf('.'));
            return ip != null && ip.startsWith(prefix + ".");
        }
        return cidr.equals(ip);
    }

    private List<String> findPhysicalPath(WorldState state, String startId, String targetId) {
        Queue<List<String>> queue = new ArrayDeque<>();
        Set<String> visited = new HashSet<>();
        queue.add(List.of(startId));
        visited.add(startId);

        while (!queue.isEmpty()) {
            List<String> path = queue.poll();
            String currentId = path.get(path.size() - 1);
            if (currentId.equals(targetId)) {
                return path;
            }
            DeviceState current = state.devices.get(currentId);
            if (current == null || !current.powered) {
                continue;
            }
            if (!isPassive(current)) {
                for (NetInterface iface : current.interfaces.values()) {
                    if (!iface.linkUp || iface.connectedDeviceId == null) continue;
                    DeviceState directNext = state.devices.get(iface.connectedDeviceId);
                    if (directNext != null && !isPassive(directNext) && !visited.contains(directNext.deviceId)) {
                        visited.add(directNext.deviceId);
                        List<String> nextPath = new ArrayList<>(path);
                        nextPath.add(directNext.deviceId);
                        queue.add(nextPath);
                    } else if (directNext != null && "odf".equals(directNext.type)) {
                        OdfBackboneLink fiberLink = resolveOdfBackboneLink(state, current, iface);
                        if (fiberLink != null && isDeviceOperational(fiberLink.devB) && fiberLink.portB.hasSfpModule
                                && !visited.contains(fiberLink.devB.deviceId)) {
                            visited.add(fiberLink.devB.deviceId);
                            List<String> nextPath = new ArrayList<>(path);
                            nextPath.add(fiberLink.odfA.deviceId + ":" + fiberLink.odfPortAFront.portId);
                            nextPath.add(fiberLink.odfB.deviceId + ":" + fiberLink.odfPortBFront.portId);
                            nextPath.add(fiberLink.devB.deviceId);
                            queue.add(nextPath);
                        }
                    }
                }
            }

            // Traverse installed Faceplate (dept) <-> Rack Faceplate <-> Patch Panel (or direct Switch) <-> Switch links
            if (state.faceplates != null) {
                for (Faceplate fp : state.faceplates.values()) {
                    if (!"department".equals(fp.role) || !"INSTALLED".equals(fp.status)) continue;
                    for (FaceplatePort fpPort : fp.ports.values()) {
                        FaceplateLink link = resolveFaceplateLink(state, fpPort);
                        if (link == null || !link.swPort.linkUp) continue;
                        String swId = link.swDev.deviceId;
                        String rackFpLabel = link.rackFp.faceplateId;
                        String panelLabel = link.rackPort.connectedTo != null && link.rackPort.connectedTo.contains(":")
                                ? link.rackPort.connectedTo.split(":")[0]
                                : "PATCH-PANEL";
                        if (currentId.equals(link.pcDev.deviceId) && !visited.contains(swId)) {
                            visited.add(swId);
                            List<String> nextPath = new ArrayList<>(path);
                            nextPath.add(fp.faceplateId + ":" + fpPort.portId);
                            nextPath.add(rackFpLabel);
                            nextPath.add(panelLabel);
                            nextPath.add(swId);
                            queue.add(nextPath);
                        } else if (currentId.equals(swId) && !visited.contains(link.pcDev.deviceId)) {
                            visited.add(link.pcDev.deviceId);
                            List<String> nextPath = new ArrayList<>(path);
                            nextPath.add(panelLabel);
                            nextPath.add(rackFpLabel);
                            nextPath.add(fp.faceplateId + ":" + fpPort.portId);
                            nextPath.add(link.pcDev.deviceId);
                            queue.add(nextPath);
                        }
                    }
                }
            }
        }
        return List.of();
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
                if (ip.equals(iface.ip)) {
                    return dev;
                }
            }
        }
        return null;
    }

    private String resolveDns(WorldState state, String domain) {
        return state.dnsRecords.stream()
                .filter(r -> r.domain.equalsIgnoreCase(domain))
                .map(r -> r.ip)
                .findFirst()
                .orElse(null);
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

    public static void appendLog(DeviceState dev, String logName, String line) {
        List<String> lines = dev.logs.computeIfAbsent(logName, k -> new ArrayList<>());
        lines.add(line);
        if (lines.size() > 100) {
            lines.remove(0);
        }
    }
}
