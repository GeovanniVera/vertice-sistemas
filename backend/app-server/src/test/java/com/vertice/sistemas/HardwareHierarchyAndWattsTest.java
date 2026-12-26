package com.vertice.sistemas;

import com.vertice.sistemas.engine.hardware.BiosBootEngine;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.HardwareComponent;
import com.vertice.sistemas.model.DeviceModel.StorageBay;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class HardwareHierarchyAndWattsTest {

    @Test
    void enforcesParentChildHierarchyForInstallAndRemove() {
        HardwareEngine engine = new HardwareEngine(new BiosBootEngine(new NetworkEngine())::runPostAndBoot);
        DeviceState pc = new DeviceState();
        pc.deviceId = "PC-TEST";
        pc.type = "pc";
        pc.powered = false;

        // Cannot install CPU or RAM without motherboard
        assertTrue(engine.canInstallComponent(pc, "cpu").startsWith("ERROR"));
        assertTrue(engine.canInstallComponent(pc, "ram1").startsWith("ERROR"));
        // Cannot install coolingFan without CPU
        assertTrue(engine.canInstallComponent(pc, "coolingFan").startsWith("ERROR"));

        // Level 1: motherboard allowed without parent
        assertEquals("OK", engine.canInstallComponent(pc, "motherboard"));
        pc.components.put("motherboard", new HardwareComponent("motherboard", "SN-M1", "ATX", 100, 1));

        // Now CPU is allowed, coolingFan still blocked until CPU is installed
        assertEquals("OK", engine.canInstallComponent(pc, "cpu"));
        assertTrue(engine.canInstallComponent(pc, "coolingFan").startsWith("ERROR"));

        pc.components.put("cpu", new HardwareComponent("cpu", "SN-C1", "i5", 100, 1));
        assertEquals("OK", engine.canInstallComponent(pc, "coolingFan"));
        pc.components.put("coolingFan", new HardwareComponent("coolingFan", "SN-F1", "Fan", 100, 1));

        // Cannot remove CPU while coolingFan is attached, nor motherboard while CPU is attached
        assertTrue(engine.canRemoveComponent(pc, "cpu").startsWith("ERROR"));
        assertTrue(engine.canRemoveComponent(pc, "motherboard").startsWith("ERROR"));

        // Removing leaf first unlocks parent
        assertEquals("OK", engine.canRemoveComponent(pc, "coolingFan"));
        pc.components.remove("coolingFan");
        assertEquals("OK", engine.canRemoveComponent(pc, "cpu"));
    }

    @Test
    void computesRealComponentWattsAndValidatesRedundantPsuCapacity() {
        HardwareEngine engine = new HardwareEngine(new BiosBootEngine(new NetworkEngine())::runPostAndBoot);
        DeviceState srv = new DeviceState();
        srv.deviceId = "SRV-TEST";
        srv.type = "server";
        srv.hasPower = true;
        srv.powered = true;
        srv.pduConnected = true;
        srv.psuSwitch = true;

        srv.components.put("motherboard", new HardwareComponent("motherboard", "M1", "SrvBoard", 100, 1)); // 35W
        srv.components.put("cpu", new HardwareComponent("cpu", "C1", "Xeon", 100, 1)); // 65W
        srv.components.put("gpu", new HardwareComponent("gpu", "G1", "GPU", 100, 2)); // 75W
        srv.storageBays.add(new StorageBay(0, "OCCUPIED", "LOCKED", "D1", "SSD", 100, 1000)); // +10W
        srv.storageBays.add(new StorageBay(1, "OCCUPIED", "LOCKED", "D2", "SSD", 100, 1000)); // +10W
        // Total: 35 base + 35 + 65 + 75 + 20 = 230W
        assertEquals(230, HardwareEngine.getDeviceWatts(srv));

        // Redundant PSU A (200W - overloaded!) and PSU B (300W - sufficient!)
        srv.components.put("psuA", new HardwareComponent("psuA", "PA", "PSU-A 200W", 100, 200));
        srv.components.put("psuB", new HardwareComponent("psuB", "PB", "PSU-B 300W", 100, 300));
        srv.psuAOn = true;
        srv.psuBOn = false;
        // Only PSU A energized (200W < 230W) -> overload, fails!
        assertFalse(engine.isDeviceInputReady(srv));

        // PSU B energized (300W >= 230W) -> sustains server!
        srv.psuBOn = true;
        assertTrue(engine.isDeviceInputReady(srv));
    }
}
