package com.vertice.sistemas.engine.hardware;

import com.vertice.sistemas.model.DeviceModel.BreakerBox;
import com.vertice.sistemas.model.DeviceModel.BreakerSlot;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.HardwareComponent;
import com.vertice.sistemas.model.DeviceModel.UpsUnit;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;

import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class HardwareEnginePureTest {

    private static DeviceState createPc(String id, String boxId, String breakerId) {
        DeviceState pc = new DeviceState();
        pc.deviceId = id;
        pc.type = "pc";
        pc.floor = "P1";
        pc.powerBoxId = boxId;
        pc.powerBreakerId = breakerId;
        pc.pduConnected = true;
        pc.psuSwitch = true;
        pc.powerSwitch = true;
        pc.powered = true;
        pc.hasPower = true;
        pc.requireInternalCables = false;
        pc.components.put("psu", new HardwareComponent("psu", "PSU-" + id, "PSU 750W", 100, 750));
        pc.components.put("motherboard", new HardwareComponent("motherboard", "MB-" + id, "ATX", 100, 1));
        pc.components.put("cpu", new HardwareComponent("cpu", "CPU-" + id, "i5", 100, 1));
        return pc;
    }

    @Test
    void breakerLoadScalesWithPoweredDevicesAndTripsAtOverload1800W() {
        HardwareEngine engine = new HardwareEngine((state, dev) -> dev.bios.osRunning = true);
        WorldState state = new WorldState();

        BreakerBox box = new BreakerBox("BOX-P1", "Tablero P1", "P1", "VENTAS", 16, 2);
        box.mainSwitchOn = true;
        box.breakers.put("b1", new BreakerSlot("b1", "Dept P1", 2, "ON", 0, 1800));
        state.breakerBoxes.put(box.boxId, box);

        // 16 PCs exceed 1800W -> breaker trips
        for (int i = 1; i <= 16; i++) {
            DeviceState pc = createPc("PC-" + i, "BOX-P1", "b1");
            state.devices.put(pc.deviceId, pc);
        }

        engine.tick(state);

        assertEquals("TRIPPED", box.breakers.get("b1").status);
        assertEquals(0, box.breakers.get("b1").loadWatts);
        assertFalse(state.devices.get("PC-1").hasPower);
        assertFalse(state.devices.get("PC-1").powered);
    }

    @Test
    void upsDrainsProportionallyTransitionsToOffAndRechargesOnAcRestore() {
        HardwareEngine engine = new HardwareEngine((state, dev) -> dev.bios.osRunning = true);
        WorldState state = new WorldState();

        BreakerBox box = new BreakerBox("BOX-B1", "Tablero B1", "B1", "SERVIDORES", 16, 2);
        box.mainSwitchOn = true;
        BreakerSlot slot = new BreakerSlot("b1", "Rack B1", 21, "ON", 0, 2400);
        box.breakers.put("b1", slot);
        state.breakerBoxes.put(box.boxId, box);

        UpsUnit ups = new UpsUnit("UPS-01", "UPS MDF", "B1", "SERVIDORES", 17, 4, "BOX-B1", "b1");
        ups.capacityWh = 10;
        ups.connectOutlet("out1", "SW-CORE");
        state.upsUnits.put(ups.upsId, ups);

        DeviceState sw = new DeviceState();
        sw.deviceId = "SW-CORE";
        sw.type = "switch";
        sw.floor = "B1";
        sw.rackId = "RACK-B1";
        sw.pduConnected = true;
        sw.psuSwitch = true;
        sw.powerSwitch = true;
        sw.powered = true;
        sw.hasPower = true;
        sw.components.put("psu", new HardwareComponent("psu", "PSU-SW", "PSU 300W", 100, 300));
        state.devices.put(sw.deviceId, sw);

        engine.tick(state);
        assertEquals("ONLINE", ups.status);
        assertTrue(sw.hasPower);

        // Cut upstream AC
        slot.status = "OFF";
        for (int i = 0; i < 8000 && !"OFF".equals(ups.status); i++) {
            state.tickCount++;
            engine.tick(state);
        }

        assertEquals("OFF", ups.status);
        assertEquals(0.0, ups.batteryPct, 0.01);
        assertFalse(sw.hasPower);
        assertFalse(sw.powered);

        // Restore AC -> UPS returns ONLINE and recharges
        slot.status = "ON";
        engine.tick(state);
        assertEquals("ONLINE", ups.status);
        assertTrue(ups.batteryPct > 0.0);
        assertTrue(sw.hasPower);
    }

    @Test
    void acPowerRecoveryOffRequiresManualStartWhileOnAutoBoots() {
        AtomicInteger bootCalls = new AtomicInteger();
        HardwareEngine engine = new HardwareEngine((state, dev) -> {
            bootCalls.incrementAndGet();
            dev.bios.osRunning = true;
        });
        WorldState state = new WorldState();

        BreakerBox box = new BreakerBox("BOX-P1", "Tablero P1", "P1", "VENTAS", 16, 2);
        BreakerSlot slot = new BreakerSlot("b1", "Dept", 2, "OFF", 0, 1800);
        box.breakers.put("b1", slot);
        state.breakerBoxes.put(box.boxId, box);

        DeviceState pcOff = createPc("PC-OFF", "BOX-P1", "b1");
        pcOff.bios.acPowerRecovery = "off";
        pcOff.hasPower = false;
        pcOff.powered = false;

        DeviceState pcOn = createPc("PC-ON", "BOX-P1", "b1");
        pcOn.bios.acPowerRecovery = "on";
        pcOn.hasPower = false;
        pcOn.powered = false;
        pcOn.powerSwitch = false;

        state.devices.put(pcOff.deviceId, pcOff);
        state.devices.put(pcOn.deviceId, pcOn);

        slot.status = "ON";
        engine.tick(state);

        assertTrue(pcOff.hasPower);
        assertFalse(pcOff.powered);
        assertTrue(pcOn.hasPower);
        assertTrue(pcOn.powered);
        assertEquals(1, bootCalls.get());
    }
}
