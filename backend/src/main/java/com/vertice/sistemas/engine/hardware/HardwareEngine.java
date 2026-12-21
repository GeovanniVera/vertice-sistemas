package com.vertice.sistemas.engine.hardware;

import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Models physical hardware health, PDU/VGA connections, thermals, throttling,
 * disk/RAM limits, and component replacement locks.
 */
@Component
public class HardwareEngine {

    private final BiosBootEngine biosBootEngine;

    public HardwareEngine(@Lazy BiosBootEngine biosBootEngine) {
        this.biosBootEngine = biosBootEngine;
    }

    private static boolean isPassive(DeviceState dev) {
        return dev != null && ("passive".equals(dev.osMode) || "patch_panel".equals(dev.type) || "odf".equals(dev.type));
    }

    public void tick(WorldState state) {
        updatePowerAndUps(state);

        for (DeviceState dev : state.devices.values()) {
            if (isPassive(dev)) {
                dev.cpuTempC = 24.0;
                dev.throttling = false;
                continue;
            }
            // 1. Power validation: sync powered with hasPower && powerSwitch
            if (!dev.hasPower || !dev.powerSwitch) {
                dev.powered = false;
                if (dev.bios != null) {
                    dev.bios.osRunning = false;
                }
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
        return computeHasPower(null, dev);
    }

    public boolean canPowerOn(WorldState state, DeviceState dev) {
        return computeHasPower(state, dev);
    }

    /**
     * Computes real electrical supply from BreakerBox -> UPS -> PDU -> PSU.
     */
    public boolean computeHasPower(WorldState state, DeviceState dev) {
        if (dev == null || isPassive(dev)) return false;
        if (!dev.pduConnected || !dev.psuSwitch) return false;
        HardwareComponent psu = dev.components.get("psu");
        if (psu == null || psu.health <= 0) return false;
        if (state == null || state.breakerBoxes == null || state.breakerBoxes.isEmpty()) {
            return true;
        }

        if ("switch".equals(dev.type) && dev.deviceId != null && dev.deviceId.startsWith("IDF-")) {
            String floor = dev.floor != null ? dev.floor : dev.deviceId.substring("IDF-".length());
            UpsUnit idfUps = state.upsUnits != null ? state.upsUnits.get("UPS-" + floor + "-IDF") : null;
            if (idfUps != null) {
                return !"OFF".equals(idfUps.status) && !"FAULT".equals(idfUps.status);
            }
            BreakerBox idfBox = state.breakerBoxes.get("BOX-" + floor + "-IDF");
            if (idfBox != null) {
                BreakerSlot b1 = idfBox.breakers.get("b1");
                return idfBox.mainSwitchOn && (b1 == null || "ON".equals(b1.status));
            }
            return true;
        }

        if (("server".equals(dev.osMode) || "server".equals(dev.type) || "switch".equals(dev.type) || "router".equals(dev.type))
                && ("B1".equals(dev.floor) || "SRV-04".equals(dev.deviceId) || "SRV-BACKUP".equals(dev.deviceId)
                        || "SW-CORE".equals(dev.deviceId) || "ROUTER-06".equals(dev.deviceId))) {
            UpsUnit rackUps = state.upsUnits != null ? state.upsUnits.get("UPS-MDF-01") : null;
            if (rackUps != null) {
                return !"OFF".equals(rackUps.status) && !"FAULT".equals(rackUps.status);
            }
            BreakerBox srvBox = state.breakerBoxes.get("BOX-B1-SRV");
            if (srvBox != null) {
                BreakerSlot b1 = srvBox.breakers.get("b1");
                return srvBox.mainSwitchOn && (b1 == null || "ON".equals(b1.status));
            }
            return true;
        }

        if ("pc".equals(dev.type) && dev.floor != null) {
            BreakerBox pcBox = findDeptBoxForPc(state, dev);
            if (pcBox == null) return true;
            if (!pcBox.mainSwitchOn) return false;
            BreakerSlot slot = findBreakerSlotForPc(pcBox, dev);
            return slot == null || "ON".equals(slot.status);
        }

        return true;
    }

    /**
     * Unified AC Power Recovery routine executed when a device transitions from hasPower=false -> true.
     */
    public void applyAcPowerRecovery(WorldState state, DeviceState dev) {
        if (dev == null || isPassive(dev) || !dev.hasPower) return;

        // Switches and routers always auto-boot when electrical supply returns
        if ("switch".equals(dev.type) || "router".equals(dev.type) || "firmware".equals(dev.osMode)) {
            dev.powerSwitch = true;
            dev.powered = true;
            if (dev.bios != null) {
                dev.bios.postStatus = "OK";
                dev.bios.osRunning = true;
            }
            return;
        }

        String mode = (dev.bios != null && dev.bios.acPowerRecovery != null)
                ? dev.bios.acPowerRecovery.toLowerCase()
                : "off";
        if ("on".equals(mode)) {
            dev.powerSwitch = true;
            dev.powered = true;
            biosBootEngine.runPostAndBoot(state, dev);
        } else if ("last".equals(mode)) {
            if (dev.powerSwitch) {
                dev.powered = true;
                biosBootEngine.runPostAndBoot(state, dev);
            } else {
                dev.powered = false;
                if (dev.bios != null) dev.bios.osRunning = false;
            }
        } else {
            // "off": remains powered off until user presses power button
            dev.powerSwitch = false;
            dev.powered = false;
            if (dev.bios != null) dev.bios.osRunning = false;
        }
    }

    public static int getDeviceWatts(DeviceState dev) {
        if (dev == null || isPassive(dev) || !dev.hasPower || !dev.powered) {
            return 0;
        }
        return switch (dev.type != null ? dev.type : "") {
            case "pc" -> 240;
            case "server" -> 380;
            case "switch" -> 90;
            case "router" -> 60;
            default -> 100;
        };
    }

    public static double estimateUpsMinutesRemaining(UpsUnit ups) {
        if (ups == null || ups.batteryPct <= 0.0) return 0.0;
        int capWh = ups.capacityWh > 0 ? ups.capacityWh : 100;
        int effectiveWatts = Math.max(15, ups.loadWatts);
        return (ups.batteryPct / 100.0) * capWh / effectiveWatts * 60.0;
    }

    private boolean isIdfSwitch(DeviceState dev) {
        return dev != null && "switch".equals(dev.type) && dev.deviceId != null && dev.deviceId.startsWith("IDF-");
    }

    private boolean isMdfDevice(DeviceState dev) {
        return dev != null && !isIdfSwitch(dev)
                && ("server".equals(dev.osMode) || "server".equals(dev.type) || "switch".equals(dev.type) || "router".equals(dev.type))
                && ("B1".equals(dev.floor) || "SRV-04".equals(dev.deviceId) || "SRV-BACKUP".equals(dev.deviceId)
                        || "SW-CORE".equals(dev.deviceId) || "ROUTER-06".equals(dev.deviceId));
    }

    private int computeUpsLoadWatts(WorldState state, UpsUnit ups) {
        if (state == null || state.devices == null || ups == null) return 0;
        if ("OFF".equals(ups.status) || "FAULT".equals(ups.status)) return 0;
        int total = 0;
        if ("UPS-MDF-01".equals(ups.upsId)) {
            for (DeviceState dev : state.devices.values()) {
                if (isMdfDevice(dev)) {
                    total += getDeviceWatts(dev);
                }
            }
        } else if (ups.upsId != null && ups.upsId.startsWith("UPS-") && ups.upsId.endsWith("-IDF")) {
            String floor = ups.floor;
            for (DeviceState dev : state.devices.values()) {
                if (isIdfSwitch(dev)) {
                    String devFloor = dev.floor != null ? dev.floor : dev.deviceId.substring("IDF-".length());
                    if (devFloor.equals(floor)) {
                        total += getDeviceWatts(dev);
                    }
                }
            }
        }
        return total;
    }

    public void updatePowerAndUps(WorldState state) {
        if (state.upsUnits != null) {
            for (UpsUnit ups : state.upsUnits.values()) {
                ups.loadWatts = computeUpsLoadWatts(state, ups);
                String prevStatus = ups.status != null ? ups.status : "ONLINE";

                BreakerBox box = state.breakerBoxes != null ? state.breakerBoxes.get(ups.connectedBoxId) : null;
                BreakerSlot slot = box != null ? box.breakers.get(ups.connectedBreakerId) : null;
                boolean acOk = box == null || (box.mainSwitchOn && (slot == null || "ON".equals(slot.status)));
                int capWh = ups.capacityWh > 0 ? ups.capacityWh : 100;
                int effectiveLoad = Math.max(15, ups.loadWatts);

                if (acOk) {
                    if (!"FAULT".equals(ups.status)) {
                        ups.status = "ONLINE";
                        ups.batteryPct = Math.min(100.0, ups.batteryPct + 0.5);
                    }
                } else {
                    // Proportional discharge: 7200 ticks/hour at 2Hz (500ms/tick)
                    double drainPct = (effectiveLoad / (capWh * 7200.0)) * 100.0;
                    ups.batteryPct = Math.max(0.0, ups.batteryPct - drainPct);
                    if (ups.batteryPct <= 0.0) {
                        ups.status = "OFF";
                    } else if (ups.batteryPct <= 25.0) {
                        ups.status = "CRITICAL";
                    } else {
                        ups.status = "ON_BATTERY";
                    }
                }

                if (!prevStatus.equals(ups.status)) {
                    double mins = estimateUpsMinutesRemaining(ups);
                    if ("ON_BATTERY".equals(ups.status)) {
                        MonitoringEngine.appendEvent(state, String.format(
                                "[tick=%d] ALERTA UPS %s: en batería (%.0f%% · ~%.1f min · %dW).",
                                state.tickCount, ups.upsId, ups.batteryPct, mins, ups.loadWatts));
                    } else if ("CRITICAL".equals(ups.status)) {
                        MonitoringEngine.appendEvent(state, String.format(
                                "[tick=%d] ALERTA CRÍTICA UPS %s: batería baja (%.0f%% · ~%.1f min).",
                                state.tickCount, ups.upsId, ups.batteryPct, mins));
                    } else if ("OFF".equals(ups.status)) {
                        MonitoringEngine.appendEvent(state, String.format(
                                "[tick=%d] UPS %s AGOTADO (0%%): salidas apagadas.",
                                state.tickCount, ups.upsId));
                    } else if ("ONLINE".equals(ups.status)) {
                        MonitoringEngine.appendEvent(state, String.format(
                                "[tick=%d] UPS %s restaurado (ONLINE · %.0f%%).",
                                state.tickCount, ups.upsId, ups.batteryPct));
                    }
                }
            }
        }

        applyDevicePowerStates(state);
        recomputeBreakerLoadsAndOverloads(state);
    }

    private void applyDevicePowerStates(WorldState state) {
        for (DeviceState dev : state.devices.values()) {
            if (isPassive(dev)) continue;
            boolean prevHasPower = dev.hasPower;
            boolean newHasPower = computeHasPower(state, dev);
            dev.hasPower = newHasPower;

            if (!newHasPower) {
                dev.powered = false;
                if (dev.bios != null) {
                    dev.bios.osRunning = false;
                }
            } else {
                if (!prevHasPower) {
                    applyAcPowerRecovery(state, dev);
                }
                dev.powered = dev.hasPower && dev.powerSwitch;
                if (!dev.powered && dev.bios != null) {
                    dev.bios.osRunning = false;
                }
            }
        }
    }

    private void recomputeBreakerLoadsAndOverloads(WorldState state) {
        if (state.breakerBoxes == null || state.breakerBoxes.isEmpty()) return;

        // First refresh UPS loadWatts after device power updates
        if (state.upsUnits != null) {
            for (UpsUnit ups : state.upsUnits.values()) {
                ups.loadWatts = computeUpsLoadWatts(state, ups);
            }
        }

        boolean trippedAny = false;
        for (BreakerBox box : state.breakerBoxes.values()) {
            for (BreakerSlot slot : box.breakers.values()) {
                boolean isNonItFacility = "BOX-B1-SRV".equals(box.boxId)
                        && ("b2".equals(slot.slotId) || "b3".equals(slot.slotId));
                if (isNonItFacility) {
                    continue;
                }
                if (!box.mainSwitchOn || !"ON".equals(slot.status)) {
                    slot.loadWatts = 0;
                    continue;
                }

                int watts = 0;
                // Add operational PCs assigned to this (box, slot)
                for (DeviceState dev : state.devices.values()) {
                    if ("pc".equals(dev.type) && dev.floor != null) {
                        BreakerBox pcBox = findDeptBoxForPc(state, dev);
                        if (pcBox == box) {
                            BreakerSlot pcSlot = findBreakerSlotForPc(box, dev);
                            if (pcSlot == slot) {
                                watts += getDeviceWatts(dev);
                            }
                        }
                    }
                }
                // Add operational UPS load plugged into this (box, slot)
                if (state.upsUnits != null) {
                    for (UpsUnit ups : state.upsUnits.values()) {
                        if (box.boxId.equals(ups.connectedBoxId) && slot.slotId.equals(ups.connectedBreakerId)) {
                            watts += ups.loadWatts;
                        }
                    }
                }

                slot.loadWatts = watts;
                if (slot.loadWatts > slot.maxWatts) {
                    slot.status = "TRIPPED";
                    slot.loadWatts = 0;
                    trippedAny = true;
                    MonitoringEngine.appendEvent(state, String.format(
                            "[tick=%d] SOBRECARGA: %s (%s) disparado (TRIPPED) — carga %dW > %dW.",
                            state.tickCount, box.label, slot.label, watts, slot.maxWatts));
                }
            }
        }

        if (trippedAny) {
            // Propagate immediate power cut to downstream UPS and devices
            if (state.upsUnits != null) {
                for (UpsUnit ups : state.upsUnits.values()) {
                    BreakerBox box = state.breakerBoxes.get(ups.connectedBoxId);
                    BreakerSlot slot = box != null ? box.breakers.get(ups.connectedBreakerId) : null;
                    boolean acOk = box == null || (box.mainSwitchOn && (slot == null || "ON".equals(slot.status)));
                    if (!acOk && !"OFF".equals(ups.status) && !"FAULT".equals(ups.status)) {
                        ups.status = ups.batteryPct <= 25.0 ? "CRITICAL" : "ON_BATTERY";
                    }
                }
            }
            applyDevicePowerStates(state);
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
