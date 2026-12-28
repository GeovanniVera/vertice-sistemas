package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.L1LinkPath;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.model.port.DevicePowerQuery;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class SwitchingEnginePureTest {

    @Test
    void stpBlocksRedundantSwitchLinkAndAllowsVlanPath() {
        WorldState state = new WorldState();
        DeviceState sw1 = new DeviceState();
        sw1.deviceId = "SW-1";
        sw1.type = "switch";
        sw1.powered = true;
        sw1.interfaces.put("p1", new NetInterface("p1", "FRONT", "COPPER_RJ45", false, "02:00:00:00:01:01", null, null, null));
        sw1.interfaces.put("p2", new NetInterface("p2", "FRONT", "COPPER_RJ45", false, "02:00:00:00:01:02", null, null, null));
        sw1.interfaces.get("p1").switchportMode = "TRUNK";
        sw1.interfaces.get("p1").allowedVlans = "1,10";
        sw1.interfaces.get("p1").linkUp = true;
        sw1.interfaces.get("p2").switchportMode = "TRUNK";
        sw1.interfaces.get("p2").allowedVlans = "1,10";
        sw1.interfaces.get("p2").linkUp = true;

        DeviceState sw2 = new DeviceState();
        sw2.deviceId = "SW-2";
        sw2.type = "switch";
        sw2.powered = true;
        sw2.interfaces.put("p1", new NetInterface("p1", "FRONT", "COPPER_RJ45", false, "02:00:00:00:02:01", null, null, null));
        sw2.interfaces.put("p2", new NetInterface("p2", "FRONT", "COPPER_RJ45", false, "02:00:00:00:02:02", null, null, null));
        sw2.interfaces.get("p1").switchportMode = "TRUNK";
        sw2.interfaces.get("p1").allowedVlans = "1,10";
        sw2.interfaces.get("p1").linkUp = true;
        sw2.interfaces.get("p2").switchportMode = "TRUNK";
        sw2.interfaces.get("p2").allowedVlans = "1,10";
        sw2.interfaces.get("p2").linkUp = true;

        state.devices.put("SW-1", sw1);
        state.devices.put("SW-2", sw2);

        List<L1LinkPath> links = List.of(
                new L1LinkPath("l1", "SW-1", "p1", "SW-2", "p1", "COPPER_RJ45", "LINK_UP", List.of(), null, ""),
                new L1LinkPath("l2", "SW-1", "p2", "SW-2", "p2", "COPPER_RJ45", "LINK_UP", List.of(), null, "")
        );

        DevicePowerQuery powerQuery = new DevicePowerQuery() {
            @Override
            public boolean isDevicePowered(WorldState s, String id) {
                return s.devices.containsKey(id) && s.devices.get(id).powered;
            }
            @Override
            public boolean canPowerOn(WorldState s, String id) {
                return isDevicePowered(s, id);
            }
        };
        SwitchingEngine engine = new SwitchingEngine(powerQuery, (s, msg) -> {});
        engine.recomputeStp(state, links);

        boolean anyBlocked = "BLOCKING".equals(sw1.interfaces.get("p2").stpState)
                || "BLOCKING".equals(sw2.interfaces.get("p2").stpState);
        assertTrue(anyBlocked);
        assertFalse(engine.findL2Path(state, links, "SW-1", "SW-2", 10, null).isEmpty());
    }
}
