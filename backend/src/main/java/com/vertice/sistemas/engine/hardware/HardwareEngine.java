package com.vertice.sistemas.engine.hardware;

import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

/**
 * Models physical hardware health, PDU/VGA connections, thermals, throttling,
 * disk/RAM limits, and component replacement locks.
 */
@Component
public class HardwareEngine {

    private static boolean isPassive(DeviceState dev) {
        return dev != null && ("passive".equals(dev.osMode) || "patch_panel".equals(dev.type));
    }

    public void tick(WorldState state) {
        updatePowerAndUps(state);

        for (DeviceState dev : state.devices.values()) {
            if (isPassive(dev)) {
                dev.cpuTempC = 24.0;
                dev.throttling = false;
                continue;
            }
            // 1. Power validation: if PDU disconnected or PSU dead, force powered = false
            HardwareComponent psu = dev.components.get("psu");
            if (!dev.pduConnected || (psu != null && psu.health <= 0)) {
                dev.powered = false;
                dev.bios.osRunning = false;
            }

            if (!dev.powered) {
                dev.cpuTempC = Math.max(24.0, dev.cpuTempC - 1.2);
                dev.throttling = false;
                continue;
            }

            // 2. Thermal calculation based on load & coolingFan health
            HardwareComponent fan = dev.components.get("coolingFan");
            int fanHealth = fan != null ? fan.health : 100;
            double coolingFactor = fanHealth <= 0 ? 0.15 : (0.4 + 0.6 * (fanHealth / 100.0));
            double targetTemp = 32.0 + (dev.cpuLoadPct * 0.55) / coolingFactor;
            dev.cpuTempC = Math.round((dev.cpuTempC + (targetTemp - dev.cpuTempC) * 0.25) * 10.0) / 10.0;

            boolean wasThrottling = dev.throttling;
            dev.throttling = dev.cpuTempC >= dev.thermalThresholdC;
            if (dev.throttling && !wasThrottling) {
                NetworkEngine.appendLog(dev, "syslog",
                        String.format("[%s] kernel: [WARN] CPU temperature %.1fC exceeded threshold %.1fC (thermal throttling active)",
                                dev.bios.systemDate, dev.cpuTempC, dev.thermalThresholdC));
            }

            // 3. Gradual deterministic wear every 50 ticks on high load
            if (state.tickCount > 0 && state.tickCount % 50 == 0 && dev.cpuLoadPct > 40) {
                for (HardwareComponent comp : dev.components.values()) {
                    if (comp.health > 1) {
                        comp.health = Math.max(1, comp.health - 1);
                    }
                }
            }
        }
    }

    public boolean canPowerOn(DeviceState dev) {
        if (isPassive(dev)) return false;
        if (!dev.pduConnected) return false;
        HardwareComponent psu = dev.components.get("psu");
        return psu == null || psu.health > 0;
    }

    public void updatePowerAndUps(WorldState state) {
        if (state.upsUnits != null) {
            for (UpsUnit ups : state.upsUnits.values()) {
                BreakerBox box = state.breakerBoxes != null ? state.breakerBoxes.get(ups.connectedBoxId) : null;
                BreakerSlot slot = box != null ? box.breakers.get(ups.connectedBreakerId) : null;
                boolean acOk = box == null || (box.mainSwitchOn && (slot == null || "ON".equals(slot.status)));
                if (acOk) {
                    if (!"FAULT".equals(ups.status)) {
                        ups.status = "ONLINE";
                        ups.batteryPct = Math.min(100.0, ups.batteryPct + 1.5);
                    }
                } else {
                    ups.batteryPct = Math.max(0.0, ups.batteryPct - 2.0);
                    if (ups.batteryPct <= 0.0) {
                        ups.status = "OFF";
                    } else if (ups.batteryPct <= 25.0) {
                        ups.status = "CRITICAL";
                    } else {
                        ups.status = "ON_BATTERY";
                    }
                }
            }
        }

        if (state.breakerBoxes == null || state.breakerBoxes.isEmpty()) return;

        UpsUnit rackUps = state.upsUnits != null ? state.upsUnits.get("UPS-MDF-01") : null;
        boolean rackPowerOk = rackUps == null || (!"OFF".equals(rackUps.status) && !"FAULT".equals(rackUps.status));

        for (DeviceState dev : state.devices.values()) {
            if ("switch".equals(dev.type) && dev.deviceId != null && dev.deviceId.startsWith("IDF-")) {
                String floor = dev.floor != null ? dev.floor : dev.deviceId.substring("IDF-".length());
                UpsUnit idfUps = state.upsUnits != null ? state.upsUnits.get("UPS-" + floor + "-IDF") : null;
                if (idfUps != null && ("OFF".equals(idfUps.status) || "FAULT".equals(idfUps.status))) {
                    dev.powered = false;
                    dev.bios.osRunning = false;
                }
            } else if (!rackPowerOk && ("server".equals(dev.osMode) || "switch".equals(dev.type) || "router".equals(dev.type))
                    && ("B1".equals(dev.floor) || "SRV-04".equals(dev.deviceId) || "SW-CORE".equals(dev.deviceId) || "ROUTER-06".equals(dev.deviceId))) {
                dev.powered = false;
                dev.bios.osRunning = false;
            } else if ("pc".equals(dev.type) && dev.floor != null) {
                BreakerBox pcBox = findDeptBoxForPc(state, dev);
                if (pcBox == null) continue;
                if (!pcBox.mainSwitchOn) {
                    dev.powered = false;
                    dev.bios.osRunning = false;
                    continue;
                }
                BreakerSlot slot = findBreakerSlotForPc(pcBox, dev);
                if (slot != null && !"ON".equals(slot.status)) {
                    dev.powered = false;
                    dev.bios.osRunning = false;
                }
            }
        }
    }

    private BreakerBox findDeptBoxForPc(WorldState state, DeviceState dev) {
        for (BreakerBox box : state.breakerBoxes.values()) {
            if (!dev.floor.equals(box.floor) || box.room == null || box.room.startsWith("IDF")) continue;
            boolean sameSide = (dev.tx >= 16) == (box.tx >= 20);
            boolean sameHalf = !"B1".equals(dev.floor) || (dev.ty >= 16) == (box.ty >= 16);
            if (sameSide && sameHalf) return box;
        }
        return null;
    }

    private BreakerSlot findBreakerSlotForPc(BreakerBox box, DeviceState dev) {
        for (BreakerSlot slot : box.breakers.values()) {
            if (slot.rowY == dev.ty) return slot;
        }
        if (dev.deviceId != null && dev.deviceId.startsWith("PC-VENTAS-")) {
            try {
                int num = Integer.parseInt(dev.deviceId.substring("PC-VENTAS-".length()));
                int row = (num - 1) / 7 + 1;
                return box.breakers.get("b" + row);
            } catch (NumberFormatException ignored) {}
        }
        return null;
    }

    public boolean canUnmountFromRack(DeviceState dev) {
        if (dev.powered || dev.pduConnected || dev.vgaConnected) {
            return false;
        }
        return dev.interfaces.values().stream().noneMatch(i -> i.connectedDeviceId != null);
    }

    public String replaceComponent(DeviceState dev, String slot, String newSerial, String modelName, int capacityValue) {
        if (isPassive(dev)) {
            return "ERROR: El equipo " + dev.deviceId + " es pasivo y no tiene componentes internos.";
        }
        if (dev.powered) {
            return "ERROR: Debes apagar el equipo antes de reemplazar componentes internos.";
        }
        HardwareComponent comp = dev.components.get(slot);
        if (comp == null) {
            return "ERROR: Ranura de componente desconocida: " + slot;
        }
        comp.serial = newSerial;
        comp.modelName = modelName;
        comp.health = 100;
        if (capacityValue > 0) {
            comp.capacityValue = capacityValue;
            if ("ram".equals(slot)) dev.ramTotalMb = capacityValue;
            if ("disk".equals(slot)) dev.diskTotalGb = capacityValue;
        }
        if ("cmosBattery".equals(slot)) {
            dev.bios.cmosBatteryOk = true;
            dev.bios.systemDate = "2026-12-18 15:00:00";
            if ("CMOS_ERROR".equals(dev.bios.postStatus)) {
                dev.bios.postStatus = "OK";
            }
        }
        return "OK";
    }
}
