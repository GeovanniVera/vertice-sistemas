package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.L1LinkPath;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.TraceResult;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.model.port.DevicePowerQuery;
import com.vertice.sistemas.model.port.L1TopologyQuery;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class L2L3EnginePureTest {

    private static DeviceState active(String id, String type) {
        DeviceState d = new DeviceState();
        d.deviceId = id;
        d.type = type;
        d.powered = true;
        d.hasPower = true;
        d.powerSwitch = true;
        return d;
    }

    private static NetInterface accessPort(String portId, String mac, String ip, int vlan) {
        NetInterface ni = new NetInterface(portId, "FRONT", "COPPER_RJ45", false, mac, ip, null, null);
        ni.switchportMode = "ACCESS";
        ni.accessVlan = vlan;
        ni.linkUp = true;
        return ni;
    }

    private static NetInterface trunkPort(String portId, String mac, String allowedVlans) {
        NetInterface ni = new NetInterface(portId, "FRONT", "COPPER_RJ45", false, mac, null, null, null);
        ni.switchportMode = "TRUNK";
        ni.allowedVlans = allowedVlans;
        ni.linkUp = true;
        return ni;
    }

    private static L2L3Engine createEngine(List<String> events) {
        L1TopologyQuery l1Query = new L1TopologyQuery() {
            @Override
            public List<L1LinkPath> getActiveLinks(WorldState state) {
                return state.l1Links;
            }

            @Override
            public boolean isInterfaceLinkUp(WorldState state, String deviceId, String portId) {
                DeviceState d = state.devices.get(deviceId);
                NetInterface p = d != null ? d.interfaces.get(portId) : null;
                return p != null && p.linkUp;
            }
        };
        DevicePowerQuery powerQuery = new DevicePowerQuery() {
            @Override
            public boolean isDevicePowered(WorldState state, String deviceId) {
                DeviceState d = state.devices.get(deviceId);
                return d != null && d.powered;
            }

            @Override
            public boolean canPowerOn(WorldState state, String deviceId) {
                return isDevicePowered(state, deviceId);
            }
        };
        return new L2L3Engine(l1Query, powerQuery, (dev, f, l) -> {}, (state, msg) -> events.add(msg));
    }

    @Test
    void vlan10AndVlan50AreIsolatedWithoutRouter() {
        L2L3Engine engine = createEngine(new ArrayList<>());
        WorldState state = new WorldState();

        DeviceState pc10 = active("PC-10", "pc");
        pc10.interfaces.put("eth0", accessPort("eth0", "02:00:00:00:00:10", "10.0.10.10", 10));

        DeviceState pc50 = active("PC-50", "pc");
        pc50.interfaces.put("eth0", accessPort("eth0", "02:00:00:00:00:50", "10.0.10.50", 50));

        DeviceState sw = active("SW-01", "switch");
        sw.interfaces.put("p1", accessPort("p1", "02:00:00:00:01:01", null, 10));
        sw.interfaces.put("p2", accessPort("p2", "02:00:00:00:01:02", null, 50));

        state.devices.put(pc10.deviceId, pc10);
        state.devices.put(pc50.deviceId, pc50);
        state.devices.put(sw.deviceId, sw);
        state.l1Links.add(new L1LinkPath("l1", "PC-10", "eth0", "SW-01", "p1", "COPPER_RJ45", "LINK_UP", List.of("PC-10:eth0", "SW-01:p1"), null, ""));
        state.l1Links.add(new L1LinkPath("l2", "PC-50", "eth0", "SW-01", "p2", "COPPER_RJ45", "LINK_UP", List.of("PC-50:eth0", "SW-01:p2"), null, ""));

        TraceResult res = engine.tracePacket(state, "PC-10", "10.0.10.50", 0);
        assertFalse(res.success());
        assertEquals("NO_LINK", res.statusCode());
    }

    @Test
    void trunkPortAllowsMatchingVlanAndBlocksDisallowedVlan() {
        L2L3Engine engine = createEngine(new ArrayList<>());
        WorldState state = new WorldState();

        DeviceState pcA = active("PC-A", "pc");
        pcA.interfaces.put("eth0", accessPort("eth0", "02:00:00:00:00:11", "10.0.10.11", 10));
        DeviceState pcB = active("PC-B", "pc");
        pcB.interfaces.put("eth0", accessPort("eth0", "02:00:00:00:00:12", "10.0.10.12", 10));

        DeviceState sw1 = active("SW-01", "switch");
        sw1.interfaces.put("p1", accessPort("p1", "02:00:00:00:01:01", null, 10));
        sw1.interfaces.put("uplink", trunkPort("uplink", "02:00:00:00:01:02", "50")); // VLAN 10 NOT allowed initially

        DeviceState sw2 = active("SW-02", "switch");
        sw2.interfaces.put("uplink", trunkPort("uplink", "02:00:00:00:02:01", "10,50"));
        sw2.interfaces.put("p1", accessPort("p1", "02:00:00:00:02:02", null, 10));

        state.devices.put(pcA.deviceId, pcA);
        state.devices.put(pcB.deviceId, pcB);
        state.devices.put(sw1.deviceId, sw1);
        state.devices.put(sw2.deviceId, sw2);
        state.l1Links.add(new L1LinkPath("l1", "PC-A", "eth0", "SW-01", "p1", "COPPER_RJ45", "LINK_UP", List.of("PC-A:eth0", "SW-01:p1"), null, ""));
        state.l1Links.add(new L1LinkPath("l2", "SW-01", "uplink", "SW-02", "uplink", "COPPER_RJ45", "LINK_UP", List.of("SW-01:uplink", "SW-02:uplink"), null, ""));
        state.l1Links.add(new L1LinkPath("l3", "SW-02", "p1", "PC-B", "eth0", "COPPER_RJ45", "LINK_UP", List.of("SW-02:p1", "PC-B:eth0"), null, ""));

        assertFalse(engine.tracePacket(state, "PC-A", "10.0.10.12", 0).success());

        sw1.interfaces.get("uplink").allowedVlans = "10,50";
        assertTrue(engine.tracePacket(state, "PC-A", "10.0.10.12", 0).success());
    }

    @Test
    void macTableLearnsOnTransitAndPrunesWhenPortDrops() {
        L2L3Engine engine = createEngine(new ArrayList<>());
        WorldState state = new WorldState();

        DeviceState pcA = active("PC-A", "pc");
        pcA.interfaces.put("eth0", accessPort("eth0", "02:00:00:00:00:AA", "10.0.10.11", 10));
        DeviceState pcB = active("PC-B", "pc");
        pcB.interfaces.put("eth0", accessPort("eth0", "02:00:00:00:00:BB", "10.0.10.12", 10));

        DeviceState sw = active("SW-01", "switch");
        sw.interfaces.put("p1", accessPort("p1", "02:00:00:00:01:01", null, 10));
        sw.interfaces.put("p2", accessPort("p2", "02:00:00:00:01:02", null, 10));

        state.devices.put(pcA.deviceId, pcA);
        state.devices.put(pcB.deviceId, pcB);
        state.devices.put(sw.deviceId, sw);
        state.l1Links.add(new L1LinkPath("l1", "PC-A", "eth0", "SW-01", "p1", "COPPER_RJ45", "LINK_UP", List.of("PC-A:eth0", "SW-01:p1"), null, ""));
        state.l1Links.add(new L1LinkPath("l2", "SW-01", "p2", "PC-B", "eth0", "COPPER_RJ45", "LINK_UP", List.of("SW-01:p2", "PC-B:eth0"), null, ""));

        assertTrue(engine.tracePacket(state, "PC-A", "10.0.10.12", 0).success());
        assertTrue(sw.macTable.containsKey("10:02:00:00:00:00:AA"));
        assertEquals("p1", sw.macTable.get("10:02:00:00:00:00:AA").portId);

        // Drop p1 linkDown -> next trace prunes stale MAC entry
        sw.interfaces.get("p1").linkUp = false;
        pcB.interfaces.get("eth0").linkUp = true;
        engine.tracePacket(state, "PC-B", "10.0.10.11", 0);
        assertFalse(sw.macTable.containsKey("10:02:00:00:00:00:AA"));
    }

    @Test
    void stpDetectsSwitchLoopAndBlocksRedundantPortWithoutBreakingConnectivity() {
        List<String> events = new ArrayList<>();
        L2L3Engine engine = createEngine(events);
        WorldState state = new WorldState();

        DeviceState pcA = active("PC-A", "pc");
        pcA.interfaces.put("eth0", accessPort("eth0", "02:00:00:00:00:AA", "10.0.10.11", 1));
        DeviceState pcB = active("PC-B", "pc");
        pcB.interfaces.put("eth0", accessPort("eth0", "02:00:00:00:00:BB", "10.0.10.12", 1));

        DeviceState sw1 = active("SW-01", "switch");
        sw1.interfaces.put("p1", accessPort("p1", "02:00:00:00:01:01", null, 1));
        sw1.interfaces.put("g1", trunkPort("g1", "02:00:00:00:01:02", "1"));
        sw1.interfaces.put("g2", trunkPort("g2", "02:00:00:00:01:03", "1"));

        DeviceState sw2 = active("SW-02", "switch");
        sw2.interfaces.put("p1", accessPort("p1", "02:00:00:00:02:01", null, 1));
        sw2.interfaces.put("g1", trunkPort("g1", "02:00:00:00:02:02", "1"));
        sw2.interfaces.put("g2", trunkPort("g2", "02:00:00:00:02:03", "1"));

        state.devices.put(pcA.deviceId, pcA);
        state.devices.put(pcB.deviceId, pcB);
        state.devices.put(sw1.deviceId, sw1);
        state.devices.put(sw2.deviceId, sw2);

        state.l1Links.add(new L1LinkPath("l1", "PC-A", "eth0", "SW-01", "p1", "COPPER_RJ45", "LINK_UP", List.of("PC-A:eth0", "SW-01:p1"), null, ""));
        state.l1Links.add(new L1LinkPath("l2", "SW-01", "g1", "SW-02", "g1", "COPPER_RJ45", "LINK_UP", List.of("SW-01:g1", "SW-02:g1"), null, ""));
        state.l1Links.add(new L1LinkPath("l3", "SW-01", "g2", "SW-02", "g2", "COPPER_RJ45", "LINK_UP", List.of("SW-01:g2", "SW-02:g2"), null, ""));
        state.l1Links.add(new L1LinkPath("l4", "SW-02", "p1", "PC-B", "eth0", "COPPER_RJ45", "LINK_UP", List.of("SW-02:p1", "PC-B:eth0"), null, ""));

        TraceResult res = engine.tracePacket(state, "PC-A", "10.0.10.12", 0);
        assertTrue(res.success());
        assertEquals("BLOCKING", sw2.interfaces.get("g2").stpState);
        assertTrue(events.stream().anyMatch(e -> e.contains("STP: Bucle L2 detectado")));
    }

    @Test
    void hostWithDefaultVlan1UsesConnectedSwitchAccessVlan10() {
        L2L3Engine engine = createEngine(new ArrayList<>());
        WorldState state = new WorldState();

        // Both PCs keep default NIC accessVlan=1, while switch ports are configured to VLAN 10
        DeviceState pcA = active("PC-A", "pc");
        pcA.interfaces.put("eth0", accessPort("eth0", "02:00:00:00:00:A1", "10.0.10.11", 1));
        DeviceState pcB = active("PC-B", "pc");
        pcB.interfaces.put("eth0", accessPort("eth0", "02:00:00:00:00:B1", "10.0.10.12", 1));

        DeviceState sw = active("IDF-P1", "switch");
        sw.interfaces.put("p1", accessPort("p1", "02:00:00:00:01:01", null, 10));
        sw.interfaces.put("p2", accessPort("p2", "02:00:00:00:01:02", null, 10));

        state.devices.put(pcA.deviceId, pcA);
        state.devices.put(pcB.deviceId, pcB);
        state.devices.put(sw.deviceId, sw);
        state.l1Links.add(new L1LinkPath("l1", "PC-A", "eth0", "IDF-P1", "p1", "COPPER_RJ45", "LINK_UP", List.of("PC-A:eth0", "IDF-P1:p1"), null, ""));
        state.l1Links.add(new L1LinkPath("l2", "IDF-P1", "p2", "PC-B", "eth0", "COPPER_RJ45", "LINK_UP", List.of("IDF-P1:p2", "PC-B:eth0"), null, ""));

        TraceResult res = engine.tracePacket(state, "PC-A", "10.0.10.12", 0);
        assertTrue(res.success(), "Host untagged should inherit switch ACCESS VLAN 10");
        assertTrue(sw.macTable.containsKey("10:02:00:00:00:00:A1"));
    }

    @Test
    void slash27SubnetsRouteViaRouter06PopulateArpAndPruneOnLinkDown() {
        L2L3Engine engine = createEngine(new ArrayList<>());
        WorldState state = new WorldState();
        state.tickCount = 42;

        // PC-A: 10.0.10.2/27 gw 10.0.10.1 (VLAN 10)
        DeviceState pcA = active("PC-A", "pc");
        NetInterface ethA = accessPort("eth0", "02:00:00:00:00:10", "10.0.10.2", 1);
        ethA.subnetMask = "255.255.255.224";
        ethA.gateway = "10.0.10.1";
        pcA.interfaces.put("eth0", ethA);

        // PC-B: 10.0.10.34/27 gw 10.0.10.33 (VLAN 20)
        DeviceState pcB = active("PC-B", "pc");
        NetInterface ethB = accessPort("eth0", "02:00:00:00:00:20", "10.0.10.34", 1);
        ethB.subnetMask = "255.255.255.224";
        ethB.gateway = "10.0.10.33";
        pcB.interfaces.put("eth0", ethB);

        DeviceState sw = active("SW-CORE", "switch");
        sw.interfaces.put("p1", accessPort("p1", "02:1A:00:00:00:01", null, 10));
        sw.interfaces.put("p2", accessPort("p2", "02:1A:00:00:00:02", null, 20));
        sw.interfaces.put("p1-gw", trunkPort("p1-gw", "02:1A:00:00:00:03", "10,20"));

        DeviceState router = active("ROUTER-06", "router");
        router.interfaces.put("eth0", trunkPort("eth0", "02:00:00:00:06:00", "10,20"));
        NetInterface vlan10 = new NetInterface("vlan10", "FRONT", "LOGICAL_VLAN", false, "02:00:00:00:06:10", "10.0.10.1", null, null);
        vlan10.subnetMask = "255.255.255.224";
        vlan10.vlanId = 10;
        vlan10.linkUp = true;
        NetInterface vlan20 = new NetInterface("vlan20", "FRONT", "LOGICAL_VLAN", false, "02:00:00:00:06:20", "10.0.10.33", null, null);
        vlan20.subnetMask = "255.255.255.224";
        vlan20.vlanId = 20;
        vlan20.linkUp = true;
        router.interfaces.put("vlan10", vlan10);
        router.interfaces.put("vlan20", vlan20);

        state.devices.put(pcA.deviceId, pcA);
        state.devices.put(pcB.deviceId, pcB);
        state.devices.put(sw.deviceId, sw);
        state.devices.put(router.deviceId, router);

        state.l1Links.add(new L1LinkPath("l1", "PC-A", "eth0", "SW-CORE", "p1", "COPPER_RJ45", "LINK_UP", List.of("PC-A:eth0", "SW-CORE:p1"), null, ""));
        state.l1Links.add(new L1LinkPath("l2", "PC-B", "eth0", "SW-CORE", "p2", "COPPER_RJ45", "LINK_UP", List.of("PC-B:eth0", "SW-CORE:p2"), null, ""));
        state.l1Links.add(new L1LinkPath("l3", "SW-CORE", "p1-gw", "ROUTER-06", "eth0", "COPPER_RJ45", "LINK_UP", List.of("SW-CORE:p1-gw", "ROUTER-06:eth0"), null, ""));

        TraceResult res = engine.tracePacket(state, "PC-A", "10.0.10.34", 0);
        assertTrue(res.success(), "Cross-/27 routing via ROUTER-06 should succeed: " + res.message());

        // ARP populated dynamically on source, router, and destination
        assertEquals("02:00:00:00:06:10", pcA.arpTable.get("10.0.10.1").mac);
        assertEquals(42L, pcA.arpTable.get("10.0.10.1").lastSeenTick);
        assertEquals("02:00:00:00:00:10", router.arpTable.get("10.0.10.2").mac);
        assertEquals("02:00:00:00:00:20", router.arpTable.get("10.0.10.34").mac);
        assertEquals("02:00:00:00:06:20", pcB.arpTable.get("10.0.10.33").mac);

        // Drop PC-A link -> recomputeStp prunes stale ARP entry on PC-A
        ethA.linkUp = false;
        engine.recomputeStp(state);
        assertTrue(pcA.arpTable.isEmpty());
    }

    @Test
    void findSubnetInterfacePrefersLongestPrefixMatch27Over24() {
        L2L3Engine engine = createEngine(new ArrayList<>());
        DeviceState router = active("ROUTER-06", "router");

        NetInterface broad24 = new NetInterface("vlan10", "FRONT", "LOGICAL_VLAN", false, "02:00:00:00:06:10", "10.0.10.1", null, null);
        broad24.subnetMask = "255.255.255.0";
        broad24.vlanId = 10;

        NetInterface specific27 = new NetInterface("vlan20", "FRONT", "LOGICAL_VLAN", false, "02:00:00:00:06:20", "10.0.10.33", null, null);
        specific27.subnetMask = "255.255.255.224";
        specific27.vlanId = 20;

        router.interfaces.put("vlan10", broad24);
        router.interfaces.put("vlan20", specific27);

        NetInterface chosen = engine.findSubnetInterface(router, "10.0.10.34", "255.255.255.0");
        assertNotNull(chosen);
        assertEquals("vlan20", chosen.portId);
    }
}
