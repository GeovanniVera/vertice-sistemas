package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class L3RoutingEnginePureTest {

    @Test
    void ipCidrUtilsAndLpmSelectMostSpecificSubnet() {
        assertTrue(IpCidrUtils.matchesCidr("10.0.10.2", "10.0.10.0/27"));
        assertFalse(IpCidrUtils.matchesCidr("10.0.10.34", "10.0.10.0/27"));
        assertEquals("255.255.255.224", IpCidrUtils.cidrToMask(27));

        DeviceState r = new DeviceState();
        r.deviceId = "ROUTER-06";
        NetInterface broad = new NetInterface("eth0", "02:00:00:00:06:00", "10.0.10.1", null, null);
        broad.subnetMask = "255.255.255.0";
        NetInterface narrow = new NetInterface("vlan10", "02:00:00:00:06:10", "10.0.10.1", null, null);
        narrow.subnetMask = "255.255.255.224";
        r.interfaces.put("eth0", broad);
        r.interfaces.put("vlan10", narrow);

        L3RoutingEngine l3 = new L3RoutingEngine(null, null);
        NetInterface chosen = l3.findSubnetInterface(r, "10.0.10.20", "255.255.255.0");
        assertNotNull(chosen);
        assertEquals("vlan10", chosen.portId);
    }
}
