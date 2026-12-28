package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.L1LinkPath;
import com.vertice.sistemas.model.DeviceModel.MacEntry;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.model.port.DevicePowerQuery;
import com.vertice.sistemas.model.port.DomainEventSink;

import java.util.*;

/**
 * Layer-2 switching engine: basic STP loop detection/blocking, 802.1Q Access/Trunk
 * VLAN filtering, and dynamic CAM (MAC address) table learning and pruning.
 */
public class SwitchingEngine {

    private final DevicePowerQuery powerQuery;
    private final DomainEventSink domainEventSink;

    public SwitchingEngine(DevicePowerQuery powerQuery, DomainEventSink domainEventSink) {
        this.powerQuery = powerQuery;
        this.domainEventSink = domainEventSink != null ? domainEventSink : (state, msg) -> {};
    }

    /**
     * Detects cycles across operational switch-to-switch L1 links using Union-Find
     * and sets redundant ports to stpState = "BLOCKING".
     */
    public void recomputeStp(WorldState state, List<L1LinkPath> activeLinks) {
        if (state == null || state.devices == null) return;
        for (DeviceState dev : state.devices.values()) {
            if (!"switch".equalsIgnoreCase(dev.type) || dev.interfaces == null) continue;
            for (NetInterface iface : dev.interfaces.values()) {
                iface.stpState = "FORWARDING";
            }
        }
        if (activeLinks == null || activeLinks.isEmpty()) return;

        List<L1LinkPath> switchLinks = new ArrayList<>();
        for (L1LinkPath link : activeLinks) {
            if (!"LINK_UP".equals(link.status)) continue;
            DeviceState a = state.devices.get(link.fromDeviceId);
            DeviceState b = state.devices.get(link.toDeviceId);
            if (a != null && b != null
                    && "switch".equalsIgnoreCase(a.type)
                    && "switch".equalsIgnoreCase(b.type)
                    && powerQuery.isDevicePowered(state, a.deviceId)
                    && powerQuery.isDevicePowered(state, b.deviceId)) {
                switchLinks.add(link);
            }
        }
        switchLinks.sort(Comparator.comparing(l -> l.fromDeviceId + ":" + l.fromPortId + "|" + l.toDeviceId + ":" + l.toPortId));

        Map<String, String> parent = new HashMap<>();
        for (L1LinkPath link : switchLinks) {
            String rootA = findRoot(parent, link.fromDeviceId);
            String rootB = findRoot(parent, link.toDeviceId);
            if (!rootA.equals(rootB)) {
                parent.put(rootA, rootB);
            } else {
                // Redundant link creates an L2 loop -> block the lexicographically higher endpoint port
                String keyA = link.fromDeviceId + ":" + link.fromPortId;
                String keyB = link.toDeviceId + ":" + link.toPortId;
                boolean blockA = keyA.compareTo(keyB) >= 0;
                String blockDevId = blockA ? link.fromDeviceId : link.toDeviceId;
                String blockPortId = blockA ? link.fromPortId : link.toPortId;
                DeviceState blockDev = state.devices.get(blockDevId);
                NetInterface blockPort = blockDev != null && blockDev.interfaces != null
                        ? blockDev.interfaces.get(blockPortId) : null;
                if (blockPort != null && !"BLOCKING".equals(blockPort.stpState)) {
                    blockPort.stpState = "BLOCKING";
                    domainEventSink.appendEvent(state, String.format(
                            "[tick=%d] STP: Bucle L2 detectado; puerto %s:%s bloqueado (BLOCKING).",
                            state.tickCount, blockDevId, blockPortId));
                }
            }
        }
    }

    /** Removes CAM entries whose port went down, became STP-blocked, or belongs to an unpowered switch. */
    public void pruneStaleMacEntries(WorldState state) {
        if (state == null || state.devices == null) return;
        for (DeviceState dev : state.devices.values()) {
            if (dev.macTable == null || dev.macTable.isEmpty()) continue;
            if (!powerQuery.isDevicePowered(state, dev.deviceId)) {
                dev.macTable.clear();
                continue;
            }
            dev.macTable.entrySet().removeIf(entry -> {
                MacEntry mac = entry.getValue();
                NetInterface port = mac != null && dev.interfaces != null ? dev.interfaces.get(mac.portId) : null;
                return port == null || !port.linkUp || "BLOCKING".equals(port.stpState) || !allowsVlan(port, mac.vlanId);
            });
        }
    }

    /**
     * Finds a valid L2 path for the given VLAN across active links, enforcing STP
     * forwarding state and 802.1Q Access/Trunk VLAN rules, and learns source MAC on switches.
     */
    public List<String> findL2Path(WorldState state,
                                   List<L1LinkPath> activeLinks,
                                   String startId,
                                   String targetId,
                                   int vlanId,
                                   String srcMacToLearn) {
        if (startId == null || targetId == null) return List.of();
        if (startId.equals(targetId)) return List.of(startId);
        if (activeLinks == null || activeLinks.isEmpty()) return List.of();

        Queue<List<String>> queue = new ArrayDeque<>();
        Queue<List<IngressHop>> ingressQueue = new ArrayDeque<>();
        Set<String> visited = new HashSet<>();
        queue.add(List.of(startId));
        ingressQueue.add(List.of());
        visited.add(startId);

        while (!queue.isEmpty()) {
            List<String> path = queue.poll();
            List<IngressHop> ingressPath = ingressQueue.poll();
            String currentId = path.get(path.size() - 1);
            if (currentId.equals(targetId)) {
                learnMacAlongPath(state, ingressPath, vlanId, srcMacToLearn);
                return path;
            }

            DeviceState current = state.devices.get(currentId);
            if (current == null || !powerQuery.isDevicePowered(state, currentId)) {
                continue;
            }
            // Routers do not bridge L2 frames across ports as intermediate hops
            if (!currentId.equals(startId) && "router".equalsIgnoreCase(current.type)) {
                continue;
            }

            for (L1LinkPath link : activeLinks) {
                if (!"LINK_UP".equals(link.status)) continue;
                String nextId;
                String outPortId;
                String inPortId;
                boolean forward;
                if (currentId.equals(link.fromDeviceId)) {
                    nextId = link.toDeviceId;
                    outPortId = link.fromPortId;
                    inPortId = link.toPortId;
                    forward = true;
                } else if (currentId.equals(link.toDeviceId)) {
                    nextId = link.fromDeviceId;
                    outPortId = link.toPortId;
                    inPortId = link.fromPortId;
                    forward = false;
                } else {
                    continue;
                }

                if (visited.contains(nextId)) continue;
                DeviceState nextDev = state.devices.get(nextId);
                if (nextDev == null || !powerQuery.isDevicePowered(state, nextId)) continue;

                NetInterface outPort = current.interfaces != null ? current.interfaces.get(outPortId) : null;
                NetInterface inPort = nextDev.interfaces != null ? nextDev.interfaces.get(inPortId) : null;
                if (outPort == null || inPort == null) continue;
                if ("BLOCKING".equals(outPort.stpState) || "BLOCKING".equals(inPort.stpState)) continue;

                if ("switch".equalsIgnoreCase(current.type) && !allowsVlan(outPort, vlanId)) continue;
                if ("switch".equalsIgnoreCase(nextDev.type) && !allowsVlan(inPort, vlanId)) continue;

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

                List<IngressHop> nextIngress = new ArrayList<>(ingressPath);
                if ("switch".equalsIgnoreCase(nextDev.type)) {
                    nextIngress.add(new IngressHop(nextId, inPortId));
                }
                ingressQueue.add(nextIngress);
            }
        }
        return List.of();
    }

    public boolean allowsVlan(NetInterface port, int vlanId) {
        if (port == null) return false;
        if ("TRUNK".equalsIgnoreCase(port.switchportMode)) {
            if (port.allowedVlans == null || port.allowedVlans.isBlank()) return false;
            String target = Integer.toString(vlanId);
            for (String token : port.allowedVlans.split(",")) {
                String trimmed = token.trim();
                if ("ALL".equalsIgnoreCase(trimmed) || "*".equals(trimmed) || target.equals(trimmed)) {
                    return true;
                }
            }
            return false;
        }
        return port.accessVlan == vlanId;
    }

    private void learnMacAlongPath(WorldState state, List<IngressHop> ingressHops, int vlanId, String mac) {
        if (mac == null || mac.isBlank() || ingressHops == null) return;
        for (IngressHop hop : ingressHops) {
            DeviceState sw = state.devices.get(hop.switchId());
            if (sw == null || !"switch".equalsIgnoreCase(sw.type)) continue;
            if (sw.macTable == null) {
                sw.macTable = new LinkedHashMap<>();
            }
            String key = vlanId + ":" + mac.toUpperCase(Locale.ROOT);
            sw.macTable.put(key, new MacEntry(mac, hop.portId(), vlanId, state.tickCount));
        }
    }

    private String findRoot(Map<String, String> parent, String node) {
        parent.putIfAbsent(node, node);
        String p = parent.get(node);
        if (!p.equals(node)) {
            p = findRoot(parent, p);
            parent.put(node, p);
        }
        return p;
    }

    private record IngressHop(String switchId, String portId) {}
}
