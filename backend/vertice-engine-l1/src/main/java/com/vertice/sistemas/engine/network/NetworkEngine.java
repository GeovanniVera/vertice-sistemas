package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel;
import com.vertice.sistemas.model.DeviceModel.*;
import com.vertice.sistemas.model.port.DevicePowerQuery;
import com.vertice.sistemas.model.port.DomainEventSink;

import java.util.*;

/**
 * Models physical L1 links, L2 switching, L3 IP routing, DNS resolution,
 * firewall evaluation (ufw / ROUTER-06), and deterministic packet tracing.
 */
public class NetworkEngine {

    private final DevicePowerQuery powerQuery;
    private final DomainEventSink domainEventSink;

    private static final DevicePowerQuery DEFAULT_POWER_QUERY = new DevicePowerQuery() {
        @Override
        public boolean isDevicePowered(WorldState state, String deviceId) {
            DeviceState d = state != null && state.devices != null ? state.devices.get(deviceId) : null;
            return d != null && d.hasPower && d.powerSwitch && d.powered;
        }

        @Override
        public boolean canPowerOn(WorldState state, String deviceId) {
            return isDevicePowered(state, deviceId);
        }
    };

    public NetworkEngine() {
        this(DEFAULT_POWER_QUERY, (state, message) -> {});
    }

    public NetworkEngine(DevicePowerQuery powerQuery, DomainEventSink domainEventSink) {
        this.powerQuery = powerQuery != null ? powerQuery : DEFAULT_POWER_QUERY;
        this.domainEventSink = domainEventSink != null ? domainEventSink : (state, message) -> {};
    }

    public void tick(WorldState state) {
        if (state == null || !state.l1Dirty) return;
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

        state.l1Dirty = false;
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
        state.l1Dirty = true;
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
                            state.l1Dirty = true;
                            recomputeL1Links(state);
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
        state.l1Dirty = true;
        recomputeL1Links(state);
        return true;
    }

    public static void appendLog(DeviceState dev, String logName, String line) {
        List<String> lines = dev.logs.computeIfAbsent(logName, k -> new ArrayList<>());
        lines.add(line);
        if (lines.size() > 100) {
            lines.remove(0);
        }
    }
}
