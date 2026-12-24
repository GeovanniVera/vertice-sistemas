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
     * Recomputes L1 linkUp across a unified physical graph:
     * - Direct active-to-active links (including direct PC <-> Switch)
     * - Optical ODF backbone links (Switch <-> ODF <-> ODF <-> Switch)
     * - Structured cabling links (PC/Server -> Dept Faceplate -> Rack Faceplate -> Patch Panel / Switch)
     * - Logical VLAN subinterfaces inheriting trunk eth0 linkUp
     */
    public void recomputeL1Links(WorldState state) {
        if (state == null || state.devices == null) return;

        // 1. Reset all linkUp flags and l1Links list
        for (DeviceState dev : state.devices.values()) {
            for (NetInterface iface : dev.interfaces.values()) {
                iface.linkUp = false;
            }
        }
        if (state.l1Links == null) {
            state.l1Links = new ArrayList<>();
        } else {
            state.l1Links.clear();
        }
        if (state.faceplates != null) {
            for (Faceplate fp : state.faceplates.values()) {
                if ("rack".equals(fp.role) && fp.ports != null) {
                    for (FaceplatePort fpPort : fp.ports.values()) {
                        fpPort.directSwitchWarning = false;
                    }
                }
            }
        }

        // 2. Build unified physical adjacency across NetInterfaces, passive pass-throughs, and Faceplates
        Map<String, List<String>> adj = buildPhysicalAdjacency(state);

        // 3. Walk from every active device physical port to resolve end-to-end L1 chains
        for (DeviceState devA : state.devices.values()) {
            if (isPassive(devA) || devA.interfaces == null) continue;
            for (NetInterface portA : devA.interfaces.values()) {
                if (portA.portId.startsWith("vlan") || "LOGICAL_VLAN".equals(portA.media)) continue;
                String startKey = devA.deviceId + ":" + portA.portId;
                List<String> hops = walkPassiveChainToActive(state, adj, startKey, devA.deviceId);
                if (hops == null || hops.size() < 2) continue;

                String endKey = hops.get(hops.size() - 1);
                if (startKey.compareTo(endKey) >= 0) continue; // Canonical order to avoid duplicates

                String[] endParts = endKey.split(":", 2);
                if (endParts.length != 2) continue;
                DeviceState devB = state.devices.get(endParts[0]);
                NetInterface portB = devB != null ? devB.interfaces.get(endParts[1]) : null;
                if (devB == null || portB == null) continue;

                boolean fiberA = "FIBER_LC".equals(portA.media);
                boolean fiberB = "FIBER_LC".equals(portB.media);
                if (fiberA != fiberB) continue;

                boolean missingSfp = fiberA && (!portA.hasSfpModule || !portB.hasSfpModule);
                boolean bothOperational = isDeviceOperational(devA) && isDeviceOperational(devB);
                boolean up = !missingSfp && bothOperational;

                if (up) {
                    portA.linkUp = true;
                    portB.linkUp = true;
                    for (int i = 1; i < hops.size() - 1; i++) {
                        String[] hopParts = hops.get(i).split(":", 2);
                        if (hopParts.length == 2) {
                            DeviceState passiveDev = state.devices.get(hopParts[0]);
                            if (passiveDev != null && isPassive(passiveDev)) {
                                NetInterface passivePort = passiveDev.interfaces.get(hopParts[1]);
                                if (passivePort != null) passivePort.linkUp = true;
                            }
                        }
                    }
                }

                String practiceWarning = classifyPracticeWarning(state, devA, devB, hops, missingSfp);
                String status = missingSfp ? "DISCONNECTED" : (up ? "LINK_UP" : "LINK_DOWN");
                String media = fiberA ? "FIBER_LC" : "COPPER_RJ45";
                String note = buildChainNote(state, hops, practiceWarning);
                state.l1Links.add(new L1LinkPath(
                        "l1-" + startKey + "|" + endKey,
                        devA.deviceId, portA.portId,
                        devB.deviceId, portB.portId,
                        media, status, hops, practiceWarning, note
                ));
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

    private void addBidirectionalEdge(Map<String, List<String>> adj, String a, String b) {
        adj.computeIfAbsent(a, k -> new ArrayList<>());
        if (!adj.get(a).contains(b)) adj.get(a).add(b);
        adj.computeIfAbsent(b, k -> new ArrayList<>());
        if (!adj.get(b).contains(a)) adj.get(b).add(a);
    }

    private Map<String, List<String>> buildPhysicalAdjacency(WorldState state) {
        Map<String, List<String>> adj = new LinkedHashMap<>();

        // A. Direct NetInterface connections (active<->active, active<->passive, passive<->passive)
        for (DeviceState dev : state.devices.values()) {
            if (dev.interfaces == null) continue;
            for (NetInterface iface : dev.interfaces.values()) {
                if (iface.portId.startsWith("vlan") || "LOGICAL_VLAN".equals(iface.media)) continue;
                if (iface.connectedDeviceId == null || iface.connectedPortId == null) continue;
                DeviceState remote = state.devices.get(iface.connectedDeviceId);
                NetInterface remotePort = remote != null ? remote.interfaces.get(iface.connectedPortId) : null;
                if (remotePort != null
                        && dev.deviceId.equals(remotePort.connectedDeviceId)
                        && iface.portId.equals(remotePort.connectedPortId)) {
                    addBidirectionalEdge(adj, dev.deviceId + ":" + iface.portId, remote.deviceId + ":" + remotePort.portId);
                }
            }

            // B. Passive internal pass-throughs (Patch Panel idcX<->ppX, ODF lcX<->riserX)
            if ("patch_panel".equals(dev.type)) {
                for (String portId : dev.interfaces.keySet()) {
                    if (portId.startsWith("idc")) {
                        String frontId = "pp" + portId.substring(3);
                        if (dev.interfaces.containsKey(frontId)) {
                            addBidirectionalEdge(adj, dev.deviceId + ":" + portId, dev.deviceId + ":" + frontId);
                        }
                    }
                }
            } else if ("odf".equals(dev.type)) {
                for (String portId : dev.interfaces.keySet()) {
                    if (portId.startsWith("lc")) {
                        String rearId = "riser" + portId.substring(2);
                        if (dev.interfaces.containsKey(rearId)) {
                            addBidirectionalEdge(adj, dev.deviceId + ":" + portId, dev.deviceId + ":" + rearId);
                        }
                    }
                }
            }
        }

        // C. Structured cabling Faceplates (Dept Faceplate <-> Rack Faceplate <-> Patch Panel idcX / Switch)
        if (state.faceplates != null) {
            for (Faceplate fp : state.faceplates.values()) {
                if (!"department".equals(fp.role) || !"INSTALLED".equals(fp.status) || fp.ports == null) continue;
                for (FaceplatePort fpPort : fp.ports.values()) {
                    if (fpPort.deviceId == null || fpPort.cableHealth <= 0) continue;
                    DeviceState pcDev = state.devices.get(fpPort.deviceId);
                    if (pcDev == null || !pcDev.interfaces.containsKey("eth0")) continue;

                    String deptNode = fp.faceplateId + ":" + fpPort.portId;
                    addBidirectionalEdge(adj, pcDev.deviceId + ":eth0", deptNode);

                    String rackFpId = fpPort.trunkFaceplateId != null ? fpPort.trunkFaceplateId : "FP-RACK-01";
                    Faceplate rackFp = state.faceplates.get(rackFpId);
                    FaceplatePort rackPort = (rackFp != null && "INSTALLED".equals(rackFp.status) && fpPort.trunkPortId != null)
                            ? rackFp.ports.get(fpPort.trunkPortId) : null;
                    if (rackPort == null || rackPort.cableHealth <= 0) continue;
                    if (fp.wiringStandard != null && rackFp.wiringStandard != null
                            && !fp.wiringStandard.equalsIgnoreCase(rackFp.wiringStandard)) {
                        continue;
                    }

                    String rackNode = rackFp.faceplateId + ":" + rackPort.portId;
                    addBidirectionalEdge(adj, deptNode, rackNode);

                    if (rackPort.connectedTo == null || !rackPort.connectedTo.contains(":")) continue;
                    String[] targetParts = rackPort.connectedTo.split(":", 2);
                    DeviceState targetDev = state.devices.get(targetParts[0]);
                    if (targetDev == null) continue;
                    String targetPortId = targetParts[1];
                    if ("patch_panel".equals(targetDev.type) && !targetPortId.startsWith("idc")) {
                        continue; // Front ppX has no rear IDC punch-down
                    }
                    NetInterface targetPort = targetDev.interfaces.get(targetPortId);
                    if (targetPort == null) continue;
                    if ("switch".equals(targetDev.type) && !"COPPER_RJ45".equals(targetPort.media)) continue;

                    addBidirectionalEdge(adj, rackNode, targetDev.deviceId + ":" + targetPortId);
                }
            }
        }

        return adj;
    }

    private List<String> walkPassiveChainToActive(WorldState state, Map<String, List<String>> adj,
                                                  String startKey, String startDevId) {
        List<String> initialNeighbors = adj.get(startKey);
        if (initialNeighbors == null || initialNeighbors.isEmpty()) return null;

        Queue<List<String>> queue = new ArrayDeque<>();
        Set<String> visited = new HashSet<>();
        visited.add(startKey);
        for (String n : initialNeighbors) {
            List<String> path = new ArrayList<>();
            path.add(startKey);
            path.add(n);
            queue.add(path);
            visited.add(n);
        }

        while (!queue.isEmpty()) {
            List<String> path = queue.poll();
            String curr = path.get(path.size() - 1);
            String currDevId = curr.split(":", 2)[0];
            DeviceState currDev = state.devices.get(currDevId);
            boolean isActiveDevice = currDev != null && !isPassive(currDev);
            if (isActiveDevice) {
                if (!currDevId.equals(startDevId)) {
                    return path;
                }
                continue;
            }
            for (String next : adj.getOrDefault(curr, List.of())) {
                if (!visited.contains(next)) {
                    visited.add(next);
                    List<String> nextPath = new ArrayList<>(path);
                    nextPath.add(next);
                    queue.add(nextPath);
                }
            }
        }
        return null;
    }

    private String classifyPracticeWarning(WorldState state, DeviceState devA, DeviceState devB,
                                           List<String> hops, boolean missingSfp) {
        if (missingSfp) return "MISSING_SFP";
        boolean pcToSwitch = ("pc".equals(devA.type) && "switch".equals(devB.type))
                || ("switch".equals(devA.type) && "pc".equals(devB.type));
        if (!pcToSwitch) return null;

        if (hops.size() == 2) {
            return "DIRECT_PC_SWITCH";
        }
        boolean hasPatchPanel = false;
        Faceplate rackFpFound = null;
        String rackPortIdFound = null;
        for (int i = 1; i < hops.size() - 1; i++) {
            String[] parts = hops.get(i).split(":", 2);
            DeviceState hopDev = state.devices.get(parts[0]);
            if (hopDev != null && "patch_panel".equals(hopDev.type)) {
                hasPatchPanel = true;
            }
            if (state.faceplates != null && state.faceplates.containsKey(parts[0])) {
                Faceplate fp = state.faceplates.get(parts[0]);
                if ("rack".equals(fp.role) && parts.length == 2) {
                    rackFpFound = fp;
                    rackPortIdFound = parts[1];
                }
            }
        }
        if (!hasPatchPanel && rackFpFound != null) {
            FaceplatePort rp = rackFpFound.ports.get(rackPortIdFound);
            if (rp != null) rp.directSwitchWarning = true;
            return "BYPASS_PATCH_PANEL";
        }
        return null;
    }

    private String buildChainNote(WorldState state, List<String> hops, String practiceWarning) {
        if ("MISSING_SFP".equals(practiceWarning)) return "Módulo SFP+ faltante";
        if ("DIRECT_PC_SWITCH".equals(practiceWarning)) return "Conexión directa PC → Switch (sin cableado estructurado)";
        if (hops.size() > 2) {
            List<String> labels = new ArrayList<>();
            for (int i = 1; i < hops.size() - 1; i++) {
                String[] p = hops.get(i).split(":", 2);
                if (state.faceplates != null && state.faceplates.containsKey(p[0])) {
                    Faceplate fp = state.faceplates.get(p[0]);
                    labels.add(fp.label + ":" + (p.length > 1 ? p[1] : ""));
                }
            }
            if (!labels.isEmpty()) return String.join(" → ", labels);
        }
        return null;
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

        // L2/L3 uniqueness checks on source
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

        if (hasDuplicateIp(state, targetIp)) {
            return new TraceResult(false, "IP_CONFLICT",
                    "Conflicto L3: dirección IP duplicada (" + targetIp + ") en la red.",
                    targetIp, List.of(sourceDeviceId), 0);
        }
        DeviceState dst = findDeviceByIp(state, targetIp);
        if (dst == null) {
            return new TraceResult(false, "NO_ROUTE", "Host inalcanzable: " + targetIp, targetIp, List.of(sourceDeviceId), 0);
        }
        if (!dst.powered) {
            return new TraceResult(false, "NO_POWER", "El equipo destino (" + dst.deviceId + ") está apagado.", targetIp, List.of(sourceDeviceId), 0);
        }
        NetInterface dstIface = findInterfaceByIp(dst, targetIp);
        if (dstIface != null && hasDuplicateMac(state, dstIface.mac)) {
            return new TraceResult(false, "MAC_CONFLICT",
                    "Conflicto L2: dirección MAC duplicada (" + dstIface.mac + ") en " + dst.deviceId + ".",
                    targetIp, List.of(sourceDeviceId), 0);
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
        if (state.l1Links == null || state.l1Links.isEmpty()) {
            recomputeL1Links(state);
        }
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

            for (L1LinkPath link : state.l1Links) {
                if (!"LINK_UP".equals(link.status)) continue;
                String nextId = null;
                boolean forward = true;
                if (currentId.equals(link.fromDeviceId)) {
                    nextId = link.toDeviceId;
                } else if (currentId.equals(link.toDeviceId)) {
                    nextId = link.fromDeviceId;
                    forward = false;
                }
                if (nextId == null || visited.contains(nextId)) continue;
                DeviceState nextDev = state.devices.get(nextId);
                if (nextDev == null || !nextDev.powered) continue;

                visited.add(nextId);
                List<String> nextPath = new ArrayList<>(path);
                if (link.hops != null && link.hops.size() > 2) {
                    if (forward) {
                        for (int i = 1; i < link.hops.size() - 1; i++) {
                            nextPath.add(link.hops.get(i));
                        }
                    } else {
                        for (int i = link.hops.size() - 2; i >= 1; i--) {
                            nextPath.add(link.hops.get(i));
                        }
                    }
                }
                nextPath.add(nextId);
                queue.add(nextPath);
            }
        }
        return List.of();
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

    public TraceResult navigateUrl(WorldState state, String sourceDeviceId, String url) {
        String rawUrl = (url == null ? "" : url).replaceFirst("^https?://", "").split("/")[0].trim().toLowerCase();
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
            int p = explicitPort > 0 ? explicitPort : ("compras.vertice.com".equals(targetHost) ? 0 : 80);
            return tracePacket(state, sourceDeviceId, targetHost, p);
        }
        if ("nas.vertice.local".equals(targetHost) || "srv-backup.vertice.local".equals(targetHost)) {
            int p = explicitPort > 0 ? explicitPort : 873;
            return tracePacket(state, sourceDeviceId, targetHost, p);
        }
        int p = explicitPort > 0 ? explicitPort : 80;
        return tracePacket(state, sourceDeviceId, targetHost, p);
    }

    public static void appendLog(DeviceState dev, String logName, String line) {
        List<String> lines = dev.logs.computeIfAbsent(logName, k -> new ArrayList<>());
        lines.add(line);
        if (lines.size() > 100) {
            lines.remove(0);
        }
    }
}
