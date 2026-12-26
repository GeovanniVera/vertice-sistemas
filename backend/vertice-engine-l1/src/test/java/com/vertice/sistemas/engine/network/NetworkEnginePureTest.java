package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.Faceplate;
import com.vertice.sistemas.model.DeviceModel.FaceplatePort;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class NetworkEnginePureTest {

    private static DeviceState activeDevice(String id, String type) {
        DeviceState dev = new DeviceState();
        dev.deviceId = id;
        dev.type = type;
        dev.hasPower = true;
        dev.powerSwitch = true;
        dev.powered = true;
        return dev;
    }

    private static NetInterface iface(String portId, String media) {
        return new NetInterface(portId, "FRONT", media, false, "02:00:00:00:00:01", null, null, null);
    }

    @Test
    void copperFaceplateAndPatchPanelChainLinksUpAndDropsOnCut() {
        NetworkEngine engine = new NetworkEngine();
        WorldState state = new WorldState();

        DeviceState pc = activeDevice("PC-01", "pc");
        pc.interfaces.put("eth0", new NetInterface("eth0", "02:00:00:00:00:10", "10.0.10.2", "255.255.255.0", "COPPER_RJ45"));

        DeviceState sw = activeDevice("IDF-P1", "switch");
        sw.interfaces.put("p1", iface("p1", "COPPER_RJ45"));

        DeviceState pp = new DeviceState();
        pp.deviceId = "PP-P1";
        pp.type = "patch_panel";
        pp.osMode = "passive";
        pp.interfaces.put("pp1", iface("pp1", "COPPER_RJ45"));
        pp.interfaces.put("idc1", iface("idc1", "COPPER_RJ45"));

        Faceplate deptFp = new Faceplate("FP-DEPT", "Roseta RH", "department", "P1", 10, 10, "INSTALLED", "SN-FP-D");
        deptFp.wiringStandard = "T568B";
        deptFp.ports.put("p1", new FaceplatePort("p1", "PC-01", "PC-01:eth0", 100, "FP-RACK", "p1"));

        Faceplate rackFp = new Faceplate("FP-RACK", "Salida IDF", "rack", "P1", 12, 10, "INSTALLED", "SN-FP-R");
        rackFp.wiringStandard = "T568B";
        rackFp.ports.put("p1", new FaceplatePort("p1", "PP-P1", "PP-P1:idc1", 100, "FP-DEPT", "p1"));

        state.devices.put(pc.deviceId, pc);
        state.devices.put(sw.deviceId, sw);
        state.devices.put(pp.deviceId, pp);
        state.faceplates.put(deptFp.faceplateId, deptFp);
        state.faceplates.put(rackFp.faceplateId, rackFp);

        assertTrue(engine.connectCable(state, "PP-P1", "pp1", "IDF-P1", "p1"));
        engine.recomputeL1Links(state);

        assertTrue(pc.interfaces.get("eth0").linkUp);
        assertTrue(sw.interfaces.get("p1").linkUp);

        // Cut front faceplate link -> both endpoints drop
        deptFp.ports.get("p1").deviceId = null;
        deptFp.ports.get("p1").connectedTo = null;
        deptFp.ports.get("p1").cableAttached = false;
        state.l1Dirty = true;
        engine.tick(state);

        assertFalse(pc.interfaces.get("eth0").linkUp);
        assertFalse(sw.interfaces.get("p1").linkUp);
    }

    @Test
    void fiberOdfBackboneRequiresSfpOnBothEnds() {
        NetworkEngine engine = new NetworkEngine();
        WorldState state = new WorldState();

        DeviceState core = activeDevice("SW-CORE", "switch");
        NetInterface sfpCore = iface("sfp1", "FIBER_LC");
        sfpCore.hasSfpModule = true;
        core.interfaces.put("sfp1", sfpCore);

        DeviceState idf = activeDevice("IDF-P1", "switch");
        NetInterface sfpIdf = iface("uplink", "FIBER_LC");
        sfpIdf.hasSfpModule = false;
        idf.interfaces.put("uplink", sfpIdf);

        DeviceState odfB1 = new DeviceState();
        odfB1.deviceId = "ODF-B1";
        odfB1.type = "odf";
        odfB1.osMode = "passive";
        odfB1.interfaces.put("lc1", iface("lc1", "FIBER_LC"));
        odfB1.interfaces.put("riser1", iface("riser1", "FIBER_LC"));

        state.devices.put(core.deviceId, core);
        state.devices.put(idf.deviceId, idf);
        state.devices.put(odfB1.deviceId, odfB1);

        assertTrue(engine.connectCable(state, "SW-CORE", "sfp1", "ODF-B1", "lc1"));
        assertTrue(engine.connectCable(state, "ODF-B1", "riser1", "IDF-P1", "uplink"));
        engine.recomputeL1Links(state);

        // Missing SFP+ on IDF-P1 -> both remain linkDown
        assertFalse(core.interfaces.get("sfp1").linkUp);
        assertFalse(idf.interfaces.get("uplink").linkUp);

        // Install SFP+ on IDF-P1 -> both come up
        sfpIdf.hasSfpModule = true;
        state.l1Dirty = true;
        engine.tick(state);

        assertTrue(core.interfaces.get("sfp1").linkUp);
        assertTrue(idf.interfaces.get("uplink").linkUp);
    }

    @Test
    void l1DirtySkipsIdleTickAndRecomputesWhenDirty() {
        NetworkEngine engine = new NetworkEngine();
        WorldState state = new WorldState();

        DeviceState pc = activeDevice("PC-01", "pc");
        pc.interfaces.put("eth0", new NetInterface("eth0", "02:00:00:00:00:10", "10.0.10.2", "255.255.255.0", "COPPER_RJ45"));
        DeviceState sw = activeDevice("SW-01", "switch");
        sw.interfaces.put("p1", iface("p1", "COPPER_RJ45"));
        state.devices.put(pc.deviceId, pc);
        state.devices.put(sw.deviceId, sw);

        assertTrue(engine.connectCable(state, "PC-01", "eth0", "SW-01", "p1"));
        assertFalse(state.l1Dirty);
        assertTrue(pc.interfaces.get("eth0").linkUp);

        // Mutate powered off without setting l1Dirty -> idle tick skips recompute
        sw.powered = false;
        engine.tick(state);
        assertTrue(pc.interfaces.get("eth0").linkUp);

        // Mark l1Dirty = true -> tick recomputes and drops link
        state.l1Dirty = true;
        engine.tick(state);
        assertFalse(state.l1Dirty);
        assertFalse(pc.interfaces.get("eth0").linkUp);
    }
}
