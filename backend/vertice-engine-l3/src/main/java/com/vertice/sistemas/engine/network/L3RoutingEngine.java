package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.ArpEntry;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.L1LinkPath;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.RouteEntry;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.model.port.DevicePowerQuery;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;

/**
 * Pure Layer-3 routing, Longest-Prefix Match (LPM), and dynamic ARP engine.
 */
public final class L3RoutingEngine {

    private final DevicePowerQuery powerQuery;
    private final SwitchingEngine switchingEngine;

    public L3RoutingEngine(DevicePowerQuery powerQuery, SwitchingEngine switchingEngine) {
        this.powerQuery = powerQuery;
        this.switchingEngine = switchingEngine;
    }

    public void pruneStaleArpEntries(WorldState state) {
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

    public void learnArp(DeviceState dev, String ip, String mac, String ifaceId, long tick) {
        if (dev == null || ip == null || ip.isBlank() || mac == null || mac.isBlank() || ifaceId == null) return;
        if (dev.arpTable == null) {
            dev.arpTable = new LinkedHashMap<>();
        }
        dev.arpTable.put(ip, new ArpEntry(ip, mac, ifaceId, tick));
    }

    public NetInterface findSubnetInterface(DeviceState dev, String ip, String fallbackMask) {
        if (dev == null || dev.interfaces == null || ip == null) return null;
        NetInterface best = null;
        int bestPrefix = -1;
        for (NetInterface iface : dev.interfaces.values()) {
            if (iface.ip == null || iface.ip.isBlank()) continue;
            String mask = IpCidrUtils.isIpv4(iface.subnetMask) ? iface.subnetMask : fallbackMask;
            if (IpCidrUtils.sameSubnet(iface.ip, ip, mask)) {
                int prefix = IpCidrUtils.isIpv4(mask) ? Long.bitCount(IpCidrUtils.ipv4ToLong(mask)) : 24;
                if (prefix > bestPrefix) {
                    bestPrefix = prefix;
                    best = iface;
                }
            }
        }
        return best;
    }

    public List<String> resolveL2L3Hops(WorldState state, List<L1LinkPath> activeLinks,
                                        DeviceState src, NetInterface srcIface, int srcVlan,
                                        DeviceState dst, NetInterface dstIface,
                                        int dstVlan) {
        String targetIp = dstIface != null ? dstIface.ip : null;
        if (targetIp == null || IpCidrUtils.sameSubnet(srcIface.ip, targetIp, srcIface.subnetMask)) {
            return switchingEngine.findL2Path(state, activeLinks, src.deviceId, dst.deviceId, srcVlan, srcIface.mac);
        }
        if (srcIface.gateway == null || srcIface.gateway.isBlank()) return List.of();
        DeviceState gw = findDeviceByIp(state, srcIface.gateway);
        if (gw == null || !"router".equalsIgnoreCase(gw.type) || !powerQuery.isDevicePowered(state, gw.deviceId)) {
            return List.of();
        }
        List<String> toGw = switchingEngine.findL2Path(state, activeLinks, src.deviceId, gw.deviceId, srcVlan, srcIface.mac);
        if (toGw.isEmpty()) return List.of();
        List<String> fromGw = switchingEngine.findL2Path(state, activeLinks, gw.deviceId, dst.deviceId, dstVlan, null);
        if (fromGw.isEmpty()) return List.of();
        List<String> combined = new ArrayList<>(toGw);
        for (int i = 1; i < fromGw.size(); i++) combined.add(fromGw.get(i));
        return combined;
    }

    public List<String> resolveViaNextHopRoute(WorldState state, List<L1LinkPath> activeLinks,
                                               DeviceState gw, String targetIp, String dstId, int dstVlan) {
        if (gw.routingTable == null || gw.routingTable.isEmpty()) return List.of();
        for (RouteEntry route : gw.routingTable) {
            if (!IpCidrUtils.matchesCidr(targetIp, route.networkCidr)) continue;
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

    public boolean hasDuplicateMac(WorldState state, String mac) {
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

    public boolean hasDuplicateIp(WorldState state, String ip) {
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

    public NetInterface findInterfaceByIp(DeviceState dev, String ip) {
        if (dev == null || dev.interfaces == null || ip == null) return null;
        return dev.interfaces.values().stream()
                .filter(i -> ip.equals(i.ip))
                .findFirst()
                .orElse(null);
    }

    public NetInterface primaryIpInterface(DeviceState dev) {
        return dev.interfaces.values().stream()
                .filter(i -> i.ip != null && !i.ip.isBlank())
                .findFirst()
                .orElse(null);
    }

    public DeviceState findDeviceByIp(WorldState state, String ip) {
        for (DeviceState dev : state.devices.values()) {
            for (NetInterface iface : dev.interfaces.values()) {
                if (ip.equals(iface.ip)) return dev;
            }
        }
        return null;
    }
}
