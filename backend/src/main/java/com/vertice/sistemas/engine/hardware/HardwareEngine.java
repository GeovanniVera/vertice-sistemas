package com.vertice.sistemas.engine.hardware;

import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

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
    private UpsUnit findOutletOwnerUps(WorldState state, String deviceId) {
        if (state == null || state.upsUnits == null || deviceId == null) return null;
        for (UpsUnit ups : state.upsUnits.values()) {
            if (ups.outlets == null) continue;
            for (UpsOutlet o : ups.outlets) {
                if (deviceId.equals(o.connectedDeviceId)) return ups;
            }
        }
        return null;
    }

    private boolean upsHasExplicitOutlets(UpsUnit ups) {
        return ups != null && ups.outlets != null && !ups.outlets.isEmpty();
    }

    public static String baseDeviceId(String ref) {
        if (ref == null) return null;
        int idx = ref.indexOf(':');
        return idx > 0 ? ref.substring(0, idx) : ref;
    }

    public static boolean isOutletRefForDevice(String ref, String deviceId) {
        if (ref == null || deviceId == null) return false;
        return deviceId.equals(ref) || (deviceId + ":psuA").equals(ref) || (deviceId + ":psuB").equals(ref);
    }

    private PduUnit findPduOwner(WorldState state, String deviceId) {
        if (state == null || state.pduUnits == null || deviceId == null) return null;
        for (PduUnit pdu : state.pduUnits.values()) {
            if (pdu.rackId == null || pdu.startU <= 0 || pdu.outlets == null) continue;
            for (PduOutlet o : pdu.outlets) {
                if (isOutletRefForDevice(o.connectedDeviceId, deviceId)) return pdu;
            }
        }
        return null;
    }

    /** Single-responsibility check: is a breaker box main switch ON and target slot ON? */
    public boolean isBreakerLineEnergized(WorldState state, String boxId, String breakerId) {
        if (state == null || state.breakerBoxes == null || boxId == null) return true;
        BreakerBox box = state.breakerBoxes.get(boxId);
        if (box == null) return true;
        if (!box.mainSwitchOn) return false;
        if (breakerId == null || breakerId.isBlank()) return true;
        BreakerSlot slot = box.breakers != null ? box.breakers.get(breakerId) : null;
        return slot == null || "ON".equals(slot.status);
    }

    /** Single-responsibility check: is an UPS delivering AC/battery power? */
    public boolean isUpsSupplyActive(UpsUnit ups) {
        return ups != null && !"OFF".equals(ups.status) && !"FAULT".equals(ups.status) && !ups.manualOff;
    }

    public boolean isPduEnergized(WorldState state, PduUnit pdu) {
        if (pdu == null || pdu.rackId == null || pdu.startU <= 0) return false;
        if (!pdu.powerOn || pdu.tripped || "NONE".equals(pdu.sourceType)) return false;
        if ("UPS".equals(pdu.sourceType)) {
            String upsId = pdu.sourceRef != null && pdu.sourceRef.contains(":")
                    ? pdu.sourceRef.split(":", 2)[0]
                    : pdu.sourceRef;
            UpsUnit ups = (state.upsUnits != null && upsId != null) ? state.upsUnits.get(upsId) : null;
            return isUpsSupplyActive(ups);
        }
        if ("BREAKER".equals(pdu.sourceType)) {
            if (pdu.sourceRef == null || !pdu.sourceRef.contains(":")) return false;
            String[] parts = pdu.sourceRef.split(":", 2);
            return isBreakerLineEnergized(state, parts[0], parts[1]);
        }
        return false;
    }

    /** Single-responsibility check: device has healthy PSU, physical I/O switch ON, and AC cord plugged. */
    private boolean isDeviceInputReady(DeviceState dev) {
        if (dev == null || !dev.pduConnected || !dev.psuSwitch) return false;
        HardwareComponent psu = dev.components.get("psu");
        return psu != null && psu.health > 0;
    }

    /** Resolves rack power supply via modular PDU/UPS outlets (supporting 1 or 2 redundant PSUs). */
    private boolean resolveRackLineEnergized(WorldState state, DeviceState dev) {
        boolean hasRackOutlets = dev.rackId != null && state != null
                && ((state.pduUnits != null && !state.pduUnits.isEmpty())
                    || (state.upsUnits != null && !state.upsUnits.isEmpty()));

        if (hasRackOutlets) {
            boolean psuAPlugged = false;
            boolean psuBPlugged = false;
            boolean psuAEnergized = false;
            boolean psuBEnergized = false;

            if (state.pduUnits != null) {
                for (PduUnit pdu : state.pduUnits.values()) {
                    if (pdu.rackId == null || pdu.startU <= 0 || pdu.outlets == null) continue;
                    boolean pduUp = isPduEnergized(state, pdu);
                    for (PduOutlet o : pdu.outlets) {
                        if (!isOutletRefForDevice(o.connectedDeviceId, dev.deviceId)) continue;
                        if ((dev.deviceId + ":psuB").equals(o.connectedDeviceId)) {
                            psuBPlugged = true;
                            if (pduUp) psuBEnergized = true;
                        } else {
                            psuAPlugged = true;
                            if (pduUp) psuAEnergized = true;
                        }
                    }
                }
            }
            if (state.upsUnits != null) {
                for (UpsUnit ups : state.upsUnits.values()) {
                    if (ups.outlets == null) continue;
                    boolean upsUp = isUpsSupplyActive(ups);
                    for (UpsOutlet o : ups.outlets) {
                        if (!isOutletRefForDevice(o.connectedDeviceId, dev.deviceId)) continue;
                        if ((dev.deviceId + ":psuB").equals(o.connectedDeviceId)) {
                            psuBPlugged = true;
                            if (upsUp) psuBEnergized = true;
                        } else {
                            psuAPlugged = true;
                            if (upsUp) psuAEnergized = true;
                        }
                    }
                }
            }

            if (psuAPlugged || psuBPlugged) {
                dev.pduConnected = true;
                dev.psuAOn = psuAPlugged;
                dev.psuBOn = psuBPlugged;
                return psuAEnergized || psuBEnergized;
            }
            if (state.pduUnits != null && !state.pduUnits.isEmpty()) {
                dev.pduConnected = false;
                dev.psuAOn = false;
                dev.psuBOn = false;
                return false;
            }
        }

        // Legacy fallback when no explicit PDU outlets exist in scenario
        String upsId = isIdfSwitch(dev)
                ? "UPS-" + (dev.floor != null ? dev.floor : dev.deviceId.substring("IDF-".length())) + "-IDF"
                : "UPS-MDF-01";
        UpsUnit rackUps = state != null && state.upsUnits != null ? state.upsUnits.get(upsId) : null;
        if (rackUps != null) {
            return !upsHasExplicitOutlets(rackUps) && isUpsSupplyActive(rackUps);
        }
        String boxId = isIdfSwitch(dev)
                ? "BOX-" + (dev.floor != null ? dev.floor : dev.deviceId.substring("IDF-".length())) + "-IDF"
                : "BOX-B1-SRV";
        return isBreakerLineEnergized(state, boxId, "b1");
    }

    /** Resolves PC workstation line supply directly from its floor breaker slot. */
    private boolean resolvePcLineEnergized(WorldState state, DeviceState dev) {
        if (state == null || state.breakerBoxes == null || state.breakerBoxes.isEmpty()) return true;
        BreakerBox pcBox = findDeptBoxForPc(state, dev);
        if (pcBox == null) return true;
        if (!pcBox.mainSwitchOn) return false;
        BreakerSlot slot = findBreakerSlotForPc(pcBox, dev);
        return slot == null || "ON".equals(slot.status);
    }

    /** Unified dispatcher: routes to Rack (UPS -> PDU) or PC (Breaker) line resolution. */
    private boolean isDeviceLineEnergized(WorldState state, DeviceState dev) {
        if (dev == null || isPassive(dev)) return false;
        if ("pc".equals(dev.type)) {
            return resolvePcLineEnergized(state, dev);
        }
        if (dev.rackId != null || isIdfSwitch(dev) || isMdfDevice(dev) || "firewall".equals(dev.type)) {
            return resolveRackLineEnergized(state, dev);
        }
        return true;
    }

    public boolean computeHasPower(WorldState state, DeviceState dev) {
        if (dev == null || isPassive(dev)) return false;
        boolean lineEnergized = isDeviceLineEnergized(state, dev);
        return lineEnergized && isDeviceInputReady(dev);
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
            case "firewall" -> 40;
            default -> 100;
        };
    }

    public static double estimateUpsMinutesRemaining(UpsUnit ups) {
        if (ups == null) return 0.0;
        int capWh = ups.capacityWh > 0 ? ups.capacityWh : 100;
        int effectiveWatts = Math.max(15, ups.loadWatts);
        if (ups.batteries != null && !ups.batteries.isEmpty()) {
            int totalSlots = ups.batteries.size();
            double connectedSum = 0.0;
            for (UpsBatterySlot b : ups.batteries) {
                if ("CONNECTED".equals(b.status) && b.health > 0.0) {
                    connectedSum += b.health;
                }
            }
            if (connectedSum <= 0.0) return 0.0;
            double totalPctOfPack = connectedSum / (totalSlots * 100.0);
            return totalPctOfPack * capWh / effectiveWatts * 60.0;
        }
        if (ups.batteryPct <= 0.0) return 0.0;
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
        if (upsHasExplicitOutlets(ups)) {
            int total = 0;
            java.util.Set<String> counted = new java.util.HashSet<>();
            for (UpsOutlet o : ups.outlets) {
                if (o.connectedDeviceId == null) continue;
                PduUnit pdu = state.pduUnits != null ? state.pduUnits.get(o.connectedDeviceId) : null;
                if (pdu != null) {
                    if (isPduEnergized(state, pdu)) {
                        for (PduOutlet po : pdu.outlets) {
                            String baseId = baseDeviceId(po.connectedDeviceId);
                            if (baseId != null && counted.add(baseId)) {
                                total += getDeviceWatts(state.devices.get(baseId));
                            }
                        }
                    }
                } else {
                    String baseId = baseDeviceId(o.connectedDeviceId);
                    if (baseId != null && counted.add(baseId)) {
                        total += getDeviceWatts(state.devices.get(baseId));
                    }
                }
            }
            return total;
        }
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

                String boxId = ups.connectedBoxId;
                String breakerId = ups.connectedBreakerId;
                if ((boxId == null || breakerId == null) && ups.inputBreakerId != null && ups.inputBreakerId.contains(":")) {
                    String[] parts = ups.inputBreakerId.split(":", 2);
                    boxId = parts[0];
                    breakerId = parts[1];
                }
                BreakerBox box = (state.breakerBoxes != null && boxId != null) ? state.breakerBoxes.get(boxId) : null;
                BreakerSlot slot = (box != null && breakerId != null) ? box.breakers.get(breakerId) : null;
                boolean hasInputConn = boxId != null && !boxId.isBlank() && breakerId != null && !breakerId.isBlank();
                boolean acOk = !ups.internalBreakerTripped && (hasInputConn
                        ? (box == null || (box.mainSwitchOn && (slot == null || "ON".equals(slot.status))))
                        : (ups.inputBreakerId == null || ups.inputBreakerId.isBlank() ? false : true));
                if (ups.inputBreakerId == null && boxId == null) {
                    acOk = false;
                }

                int capWh = ups.capacityWh > 0 ? ups.capacityWh : 100;
                int effectiveLoad = Math.max(15, ups.loadWatts);

                boolean hasBatterySlots = ups.batteries != null && !ups.batteries.isEmpty();
                List<UpsBatterySlot> connectedBats = new ArrayList<>();
                if (hasBatterySlots) {
                    for (UpsBatterySlot b : ups.batteries) {
                        if ("CONNECTED".equals(b.status) && b.health > 0.0) {
                            connectedBats.add(b);
                        }
                    }
                }

                if (ups.manualOff) {
                    ups.status = "OFF";
                    if (acOk) {
                        if (hasBatterySlots) {
                            for (UpsBatterySlot b : connectedBats) {
                                b.health = Math.min(100.0, b.health + 0.5);
                            }
                        } else {
                            ups.batteryPct = Math.min(100.0, ups.batteryPct + 0.5);
                        }
                    }
                } else if (acOk) {
                    if (!"FAULT".equals(ups.status)) {
                        ups.status = "ONLINE";
                        if (hasBatterySlots) {
                            for (UpsBatterySlot b : ups.batteries) {
                                if ("CONNECTED".equals(b.status)) {
                                    b.health = Math.min(100.0, b.health + 0.5);
                                }
                            }
                        } else {
                            ups.batteryPct = Math.min(100.0, ups.batteryPct + 0.5);
                        }
                    }
                } else if (hasBatterySlots && connectedBats.isEmpty()) {
                    // Without connected batteries, UPS only acts as an extension strip: no AC = immediate OFF
                    ups.status = "OFF";
                } else {
                    // Proportional discharge: 7200 ticks/hour at 2Hz (500ms/tick)
                    double drainPct = (effectiveLoad / (capWh * 7200.0)) * 100.0;
                    if (hasBatterySlots) {
                        double perBatDrain = drainPct / connectedBats.size();
                        for (UpsBatterySlot b : connectedBats) {
                            b.health = Math.max(0.0, b.health - perBatDrain);
                        }
                    } else {
                        ups.batteryPct = Math.max(0.0, ups.batteryPct - drainPct);
                    }
                    double effectivePct = hasBatterySlots
                            ? connectedBats.stream().mapToDouble(b -> b.health).average().orElse(0.0)
                            : ups.batteryPct;
                    if (effectivePct <= 0.0) {
                        ups.status = "OFF";
                    } else if (effectivePct <= 25.0) {
                        ups.status = "CRITICAL";
                    } else {
                        ups.status = "ON_BATTERY";
                    }
                }

                if (hasBatterySlots) {
                    double totalConnected = 0.0;
                    for (UpsBatterySlot b : ups.batteries) {
                        if ("CONNECTED".equals(b.status)) {
                            totalConnected += b.health;
                        }
                    }
                    ups.batteryPct = totalConnected / ups.batteries.size();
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
        if (state.pduUnits != null) {
            for (PduUnit pdu : state.pduUnits.values()) {
                int raw = 0;
                if (pdu.outlets != null) {
                    java.util.Set<String> counted = new java.util.HashSet<>();
                    for (PduOutlet o : pdu.outlets) {
                        String baseId = baseDeviceId(o.connectedDeviceId);
                        if (baseId != null && counted.add(baseId)) {
                            raw += getDeviceWatts(state.devices.get(baseId));
                        }
                    }
                }
                if (raw > pdu.maxWatts && !pdu.tripped) {
                    pdu.tripped = true;
                    MonitoringEngine.appendEvent(state, String.format(
                            "[tick=%d] SOBRECARGA PDU %s (%dW > %dW): breaker disparado.",
                            state.tickCount, pdu.pduId, raw, pdu.maxWatts));
                }
                pdu.loadWatts = isPduEnergized(state, pdu) ? raw : 0;
            }
            applyDevicePowerStates(state);
        }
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
