package com.vertice.sistemas.engine.hardware;

import com.vertice.sistemas.model.DeviceModel;
import com.vertice.sistemas.model.DeviceModel.*;
import com.vertice.sistemas.model.port.DeviceBootPort;
import com.vertice.sistemas.model.port.DeviceLogSink;
import com.vertice.sistemas.model.port.DomainEventSink;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Models physical hardware health, PDU/VGA connections, thermals, throttling,
 * disk/RAM limits, and component replacement locks.
 */
public class HardwareEngine {

    private final DeviceBootPort bootPort;
    private final DeviceLogSink deviceLogSink;
    private final DomainEventSink domainEventSink;

    public HardwareEngine(DeviceBootPort bootPort) {
        this(bootPort, (dev, logFile, line) -> {}, (state, message) -> {});
    }

    public HardwareEngine(DeviceBootPort bootPort, DeviceLogSink deviceLogSink, DomainEventSink domainEventSink) {
        this.bootPort = bootPort != null ? bootPort : (state, dev) -> {};
        this.deviceLogSink = deviceLogSink != null ? deviceLogSink : (dev, logFile, line) -> {};
        this.domainEventSink = domainEventSink != null ? domainEventSink : (state, message) -> {};
    }

    private static boolean isPassive(DeviceState dev) {
        return dev != null && ("passive".equals(dev.osMode) || "patch_panel".equals(dev.type) || "odf".equals(dev.type));
    }

    public void tick(WorldState state) {
        Map<String, Boolean> prevPowerState = new java.util.HashMap<>();
        if (state.devices != null) {
            for (DeviceState d : state.devices.values()) {
                prevPowerState.put(d.deviceId, d.hasPower && d.powerSwitch && d.powered);
            }
        }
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
            boolean nowOperational = dev.hasPower && dev.powerSwitch && dev.powered;
            Boolean prevOp = prevPowerState.get(dev.deviceId);
            if (prevOp == null || prevOp != nowOperational) {
                state.l1Dirty = true;
            }

            if (!dev.powered) {
                dev.cpuTempC = Math.max(24.0, dev.cpuTempC - 1.2);
                dev.throttling = false;
                continue;
            }

            // 2. Thermal calculation based on load & coolingFan health
            HardwareComponent fan = dev.components.get("coolingFan");
            int fanHealth = fan != null ? fan.health : (dev.requireInternalCables ? 0 : 100);
            double coolingFactor = fanHealth <= 0 ? 0.15 : (0.4 + 0.6 * (fanHealth / 100.0));
            double targetTemp = 32.0 + (dev.cpuLoadPct * 0.55) / coolingFactor;
            dev.cpuTempC = Math.round((dev.cpuTempC + (targetTemp - dev.cpuTempC) * 0.25) * 10.0) / 10.0;

            boolean wasThrottling = dev.throttling;
            dev.throttling = dev.cpuTempC >= dev.thermalThresholdC;
            if (dev.throttling && !wasThrottling) {
                deviceLogSink.appendLog(dev, "syslog",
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

    /** Recursive check: is a breaker box (and all upstream parent feeders) ON and target slot ON? */
    public boolean isBreakerLineEnergized(WorldState state, String boxId, String breakerId) {
        return isBreakerLineEnergized(state, boxId, breakerId, new HashSet<>());
    }

    private boolean isBreakerLineEnergized(WorldState state, String boxId, String breakerId, Set<String> visited) {
        if (state == null || state.breakerBoxes == null || boxId == null) return true;
        if (!visited.add(boxId)) return false; // cycle guard
        BreakerBox box = state.breakerBoxes.get(boxId);
        if (box == null) return true;
        if (!box.mainSwitchOn) return false;
        if (breakerId != null && !breakerId.isBlank()) {
            BreakerSlot slot = box.breakers != null ? box.breakers.get(breakerId) : null;
            if (slot != null && !"ON".equals(slot.status)) return false;
        }
        if (box.parentBoxId != null && !box.parentBoxId.isBlank()) {
            return isBreakerLineEnergized(state, box.parentBoxId, box.parentBreakerId, visited);
        }
        return true;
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

    /** Single-responsibility check: device has healthy PSU within wattage capacity, physical I/O switch ON, and AC cord plugged. */
    public boolean isDeviceInputReady(DeviceState dev) {
        if (dev == null || !dev.pduConnected || !dev.psuSwitch) return false;
        int requiredWatts = computeComponentWatts(dev);
        HardwareComponent psuA = dev.components.get("psuA");
        HardwareComponent psuB = dev.components.get("psuB");
        if (psuA != null || psuB != null) {
            boolean aReady = dev.psuAOn && psuA != null && psuA.health > 0 && (psuA.capacityValue <= 0 || requiredWatts <= psuA.capacityValue);
            boolean bReady = dev.psuBOn && psuB != null && psuB.health > 0 && (psuB.capacityValue <= 0 || requiredWatts <= psuB.capacityValue);
            if (aReady || bReady) return true;
            // Fallback for non-modular racks where psuAOn/psuBOn weren't split yet
            if (!dev.psuAOn && !dev.psuBOn) {
                boolean aOk = psuA != null && psuA.health > 0 && (psuA.capacityValue <= 0 || requiredWatts <= psuA.capacityValue);
                boolean bOk = psuB != null && psuB.health > 0 && (psuB.capacityValue <= 0 || requiredWatts <= psuB.capacityValue);
                return aOk || bOk;
            }
            return false;
        }
        HardwareComponent psu = dev.components.get("psu");
        if (psu == null || psu.health <= 0 || (psu.capacityValue > 0 && requiredWatts > psu.capacityValue)) {
            return false;
        }
        if (dev.requireInternalCables && (dev.internalCables == null || !dev.internalCables.contains("atx24"))) {
            return false;
        }
        return true;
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

    /** Resolves PC workstation line supply directly from its explicit or inferred floor breaker slot. */
    private boolean resolvePcLineEnergized(WorldState state, DeviceState dev) {
        if (state == null || state.breakerBoxes == null || state.breakerBoxes.isEmpty()) return true;
        if (dev.powerBoxId != null && !dev.powerBoxId.isBlank()) {
            return isBreakerLineEnergized(state, dev.powerBoxId, dev.powerBreakerId);
        }
        BreakerBox pcBox = findDeptBoxForPc(state, dev);
        if (pcBox == null) return true;
        BreakerSlot slot = findBreakerSlotForPc(pcBox, dev);
        return isBreakerLineEnergized(state, pcBox.boxId, slot != null ? slot.slotId : null);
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
            bootPort.runPostAndBoot(state, dev);
        } else if ("last".equals(mode)) {
            if (dev.powerSwitch) {
                dev.powered = true;
                bootPort.runPostAndBoot(state, dev);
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

    public static int computeComponentWatts(DeviceState dev) {
        if (dev == null || isPassive(dev)) return 0;
        int base = switch (dev.type != null ? dev.type : "") {
            case "pc" -> 15;
            case "server" -> 35;
            case "nas" -> 25;
            case "switch" -> 90;
            case "router" -> 60;
            case "firewall" -> 40;
            default -> 80;
        };
        if ("switch".equals(dev.type) || "router".equals(dev.type) || "firewall".equals(dev.type)) {
            return base;
        }
        int sum = base;
        if (dev.components != null) {
            for (HardwareComponent c : dev.components.values()) {
                if (c != null && c.health > 0) {
                    sum += c.watts > 0 ? c.watts : HardwareComponent.defaultWattsForSlot(c.slot);
                }
            }
        }
        if (dev.storageBays != null) {
            for (StorageBay bay : dev.storageBays) {
                if ("OCCUPIED".equals(bay.slotState)) {
                    sum += 10;
                }
            }
        }
        return sum;
    }

    public static int getDeviceWatts(DeviceState dev) {
        if (dev == null || isPassive(dev) || !dev.hasPower || !dev.powered) {
            return 0;
        }
        return computeComponentWatts(dev);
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
                boolean hasInputConn = boxId != null && !boxId.isBlank() && breakerId != null && !breakerId.isBlank();
                boolean acOk = !ups.internalBreakerTripped && (hasInputConn
                        ? isBreakerLineEnergized(state, boxId, breakerId)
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
                        domainEventSink.appendEvent(state, String.format(
                                "[tick=%d] ALERTA UPS %s: en batería (%.0f%% · ~%.1f min · %dW).",
                                state.tickCount, ups.upsId, ups.batteryPct, mins, ups.loadWatts));
                    } else if ("CRITICAL".equals(ups.status)) {
                        domainEventSink.appendEvent(state, String.format(
                                "[tick=%d] ALERTA CRÍTICA UPS %s: batería baja (%.0f%% · ~%.1f min).",
                                state.tickCount, ups.upsId, ups.batteryPct, mins));
                    } else if ("OFF".equals(ups.status)) {
                        domainEventSink.appendEvent(state, String.format(
                                "[tick=%d] UPS %s AGOTADO (0%%): salidas apagadas.",
                                state.tickCount, ups.upsId));
                    } else if ("ONLINE".equals(ups.status)) {
                        domainEventSink.appendEvent(state, String.format(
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
                    domainEventSink.appendEvent(state, String.format(
                            "[tick=%d] SOBRECARGA PDU %s (%dW > %dW): breaker disparado.",
                            state.tickCount, pdu.pduId, raw, pdu.maxWatts));
                }
                pdu.loadWatts = isPduEnergized(state, pdu) ? raw : 0;
            }
            applyDevicePowerStates(state);
        }
        recomputeBreakerLoadsAndOverloads(state);
        recomputePowerLinks(state);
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
        // Pass 1: compute loads for leaf BreakerBoxes (skip root boxes that aggregate child boxes)
        Set<String> parentBoxIds = new HashSet<>();
        for (BreakerBox b : state.breakerBoxes.values()) {
            if (b.parentBoxId != null && !b.parentBoxId.isBlank()) {
                parentBoxIds.add(b.parentBoxId);
            }
        }

        for (BreakerBox box : state.breakerBoxes.values()) {
            if (parentBoxIds.contains(box.boxId)) continue;
            for (BreakerSlot slot : box.breakers.values()) {
                boolean isNonItFacility = "BOX-B1-SRV".equals(box.boxId)
                        && ("b2".equals(slot.slotId) || "b3".equals(slot.slotId));
                if (isNonItFacility) {
                    if (!isBreakerLineEnergized(state, box.boxId, slot.slotId)) {
                        slot.loadWatts = 0;
                    }
                    continue;
                }
                if (!isBreakerLineEnergized(state, box.boxId, slot.slotId)) {
                    slot.loadWatts = 0;
                    continue;
                }

                int watts = 0;
                // Add operational PCs assigned to this (box, slot)
                for (DeviceState dev : state.devices.values()) {
                    if ("pc".equals(dev.type) && dev.floor != null) {
                        BreakerBox pcBox = (dev.powerBoxId != null && state.breakerBoxes.containsKey(dev.powerBoxId))
                                ? state.breakerBoxes.get(dev.powerBoxId)
                                : findDeptBoxForPc(state, dev);
                        if (pcBox == box) {
                            BreakerSlot pcSlot = (dev.powerBreakerId != null && box.breakers.containsKey(dev.powerBreakerId))
                                    ? box.breakers.get(dev.powerBreakerId)
                                    : findBreakerSlotForPc(box, dev);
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
                    domainEventSink.appendEvent(state, String.format(
                            "[tick=%d] SOBRECARGA: %s (%s) disparado (TRIPPED) — carga %dW > %dW.",
                            state.tickCount, box.label, slot.label, watts, slot.maxWatts));
                }
            }
        }

        // Pass 2: aggregate child BreakerBox loads into parent boxes (e.g. BOX-MAIN)
        for (String parentId : parentBoxIds) {
            BreakerBox parent = state.breakerBoxes.get(parentId);
            if (parent == null) continue;
            for (BreakerSlot slot : parent.breakers.values()) {
                if (!isBreakerLineEnergized(state, parent.boxId, slot.slotId)) {
                    slot.loadWatts = 0;
                    continue;
                }
                int watts = 0;
                for (BreakerBox child : state.breakerBoxes.values()) {
                    if (parent.boxId.equals(child.parentBoxId) && slot.slotId.equals(child.parentBreakerId)) {
                        for (BreakerSlot childSlot : child.breakers.values()) {
                            watts += childSlot.loadWatts;
                        }
                    }
                }
                slot.loadWatts = watts;
                if (slot.loadWatts > slot.maxWatts) {
                    slot.status = "TRIPPED";
                    slot.loadWatts = 0;
                    trippedAny = true;
                    domainEventSink.appendEvent(state, String.format(
                            "[tick=%d] SOBRECARGA: %s (%s) disparado (TRIPPED) — carga %dW > %dW.",
                            state.tickCount, parent.label, slot.label, watts, slot.maxWatts));
                }
            }
        }

        if (trippedAny) {
            // Propagate immediate power cut to downstream UPS and devices
            if (state.upsUnits != null) {
                for (UpsUnit ups : state.upsUnits.values()) {
                    boolean acOk = isBreakerLineEnergized(state, ups.connectedBoxId, ups.connectedBreakerId);
                    if (!acOk && !"OFF".equals(ups.status) && !"FAULT".equals(ups.status)) {
                        ups.status = ups.batteryPct <= 25.0 ? "CRITICAL" : "ON_BATTERY";
                    }
                }
            }
            applyDevicePowerStates(state);
        }
    }

    public void recomputePowerLinks(WorldState state) {
        if (state == null) return;
        if (state.powerLinks == null) {
            state.powerLinks = new ArrayList<>();
        } else {
            state.powerLinks.clear();
        }

        // 1. Parent BreakerBox -> Child BreakerBox (e.g. BOX-MAIN:b-P1 -> BOX-P1-VEN:AC-IN)
        if (state.breakerBoxes != null) {
            for (BreakerBox box : state.breakerBoxes.values()) {
                if (box.parentBoxId == null || box.parentBoxId.isBlank()) continue;
                boolean up = isBreakerLineEnergized(state, box.parentBoxId, box.parentBreakerId);
                String fromPort = box.parentBreakerId != null ? box.parentBreakerId : "main";
                state.powerLinks.add(new PowerLinkEdge(
                        "pwr-" + box.parentBoxId + "-" + box.boxId,
                        box.parentBoxId, fromPort, box.boxId, "AC-IN", up,
                        box.parentBoxId + ":" + fromPort + " → " + box.label));
            }
        }

        // 2. BreakerBox -> UPS, and direct UPS -> Device (excluding PDUs handled in step 3)
        if (state.upsUnits != null) {
            for (UpsUnit ups : state.upsUnits.values()) {
                if (ups.connectedBoxId != null && !ups.connectedBoxId.isBlank()) {
                    boolean acOk = isBreakerLineEnergized(state, ups.connectedBoxId, ups.connectedBreakerId);
                    String fromPort = ups.connectedBreakerId != null ? ups.connectedBreakerId : "main";
                    state.powerLinks.add(new PowerLinkEdge(
                            "pwr-" + ups.connectedBoxId + "-" + ups.upsId,
                            ups.connectedBoxId, fromPort, ups.upsId, "AC-IN", acOk,
                            ups.connectedBoxId + ":" + fromPort + " → " + ups.upsId));
                }
                if (ups.outlets != null) {
                    boolean upsUp = isUpsSupplyActive(ups);
                    for (UpsOutlet o : ups.outlets) {
                        if (o.connectedDeviceId == null || o.connectedDeviceId.isBlank()) continue;
                        if (state.pduUnits != null && state.pduUnits.containsKey(o.connectedDeviceId)) continue;
                        String baseId = baseDeviceId(o.connectedDeviceId);
                        DeviceState dev = state.devices != null ? state.devices.get(baseId) : null;
                        if (dev == null) continue;
                        String toPort = o.connectedDeviceId.contains(":") ? o.connectedDeviceId.split(":", 2)[1] : "psuA";
                        state.powerLinks.add(new PowerLinkEdge(
                                "pwr-" + ups.upsId + "-" + o.outletId + "-" + baseId,
                                ups.upsId, o.outletId, baseId, toPort, upsUp && dev.hasPower,
                                ups.upsId + ":" + o.outletId + " → " + o.connectedDeviceId));
                    }
                }
            }
        }

        // 3. UPS/Breaker -> PDU -> Device
        if (state.pduUnits != null) {
            for (PduUnit pdu : state.pduUnits.values()) {
                if (pdu.sourceRef != null && pdu.sourceRef.contains(":")) {
                    String[] parts = pdu.sourceRef.split(":", 2);
                    boolean srcUp = "UPS".equals(pdu.sourceType)
                            ? (state.upsUnits != null && isUpsSupplyActive(state.upsUnits.get(parts[0])))
                            : isBreakerLineEnergized(state, parts[0], parts[1]);
                    state.powerLinks.add(new PowerLinkEdge(
                            "pwr-" + parts[0] + "-" + pdu.pduId,
                            parts[0], parts[1], pdu.pduId, "AC-IN", srcUp,
                            pdu.sourceRef + " → " + pdu.pduId));
                }
                if (pdu.outlets != null) {
                    boolean pduUp = isPduEnergized(state, pdu);
                    for (PduOutlet o : pdu.outlets) {
                        if (o.connectedDeviceId == null || o.connectedDeviceId.isBlank()) continue;
                        String baseId = baseDeviceId(o.connectedDeviceId);
                        DeviceState dev = state.devices != null ? state.devices.get(baseId) : null;
                        if (dev == null) continue;
                        String toPort = o.connectedDeviceId.contains(":") ? o.connectedDeviceId.split(":", 2)[1] : "psuA";
                        state.powerLinks.add(new PowerLinkEdge(
                                "pwr-" + pdu.pduId + "-" + o.outletId + "-" + baseId,
                                pdu.pduId, o.outletId, baseId, toPort, pduUp && dev.hasPower,
                                pdu.pduId + ":" + o.outletId + " → " + o.connectedDeviceId));
                    }
                }
            }
        }

        // 4. BreakerBox -> PC
        if (state.devices != null && state.breakerBoxes != null) {
            for (DeviceState dev : state.devices.values()) {
                if (!"pc".equals(dev.type)) continue;
                BreakerBox box = (dev.powerBoxId != null && state.breakerBoxes.containsKey(dev.powerBoxId))
                        ? state.breakerBoxes.get(dev.powerBoxId)
                        : findDeptBoxForPc(state, dev);
                if (box == null) continue;
                BreakerSlot slot = (dev.powerBreakerId != null && box.breakers.containsKey(dev.powerBreakerId))
                        ? box.breakers.get(dev.powerBreakerId)
                        : findBreakerSlotForPc(box, dev);
                String slotId = slot != null ? slot.slotId : "main";
                boolean up = isBreakerLineEnergized(state, box.boxId, slot != null ? slot.slotId : null) && dev.hasPower;
                state.powerLinks.add(new PowerLinkEdge(
                        "pwr-" + box.boxId + "-" + dev.deviceId,
                        box.boxId, slotId, dev.deviceId, "AC", up,
                        box.label + ":" + slotId + " → " + dev.deviceId));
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
        return canUnmountFromRack(null, dev);
    }

    public boolean canUnmountFromRack(WorldState state, DeviceState dev) {
        if (dev.powered || dev.pduConnected || dev.vgaConnected) {
            return false;
        }
        if (dev.interfaces.values().stream().anyMatch(i -> i.connectedDeviceId != null)) {
            return false;
        }
        if (state != null && state.faceplates != null) {
            for (Faceplate fp : state.faceplates.values()) {
                if (fp.ports == null) continue;
                for (FaceplatePort port : fp.ports.values()) {
                    if (dev.deviceId.equals(port.deviceId)
                            || (port.connectedTo != null
                                && (dev.deviceId.equals(port.connectedTo) || port.connectedTo.startsWith(dev.deviceId + ":")))) {
                        return false;
                    }
                }
            }
        }
        return true;
    }

    public static boolean isSlotCompatible(String partSlot, String targetSlot) {
        if (partSlot == null || targetSlot == null) return false;
        if (partSlot.equals(targetSlot)) return true;
        if ("ram".equals(partSlot) && targetSlot.startsWith("ram")) return true;
        if (("disk".equals(partSlot) || "ssd_nvme".equals(partSlot))
                && ("disk".equals(targetSlot) || "disk2".equals(targetSlot) || "ssd_nvme".equals(targetSlot))) {
            return true;
        }
        if ("psu".equals(partSlot) && ("psu".equals(targetSlot) || "psuA".equals(targetSlot) || "psuB".equals(targetSlot))) {
            return true;
        }
        if ("coolingFan".equals(partSlot) && ("coolingFan".equals(targetSlot) || "fan".equals(targetSlot))) {
            return true;
        }
        return false;
    }

    public String canInstallComponent(DeviceState dev, String targetSlot) {
        if (dev == null || isPassive(dev)) {
            return "ERROR: Equipo inválido para ensamblaje interno.";
        }
        if (dev.components.containsKey(targetSlot)) {
            return "ERROR: La ranura " + targetSlot + " ya tiene una pieza instalada. Retírala primero.";
        }
        String parent = HardwareComponent.defaultParentForSlot(targetSlot);
        if (parent != null) {
            HardwareComponent parentComp = dev.components.get(parent);
            if (parentComp == null || parentComp.health <= 0) {
                String parentLabel = "motherboard".equals(parent) ? "Placa Base (motherboard)" : "Procesador (cpu)";
                return "ERROR: Requiere instalar primero " + parentLabel + " antes de instalar " + targetSlot + ".";
            }
        }
        return "OK";
    }

    public String canRemoveComponent(DeviceState dev, String slot) {
        if (dev == null || isPassive(dev)) return "ERROR: Equipo inválido.";
        if (dev.powered) return "ERROR: Apaga el equipo antes de desmontar componentes.";
        if (!dev.components.containsKey(slot)) return "ERROR: No hay pieza instalada en " + slot + ".";
        for (HardwareComponent c : dev.components.values()) {
            if (c == null || slot.equals(c.slot)) continue;
            if ("motherboard".equals(slot) && !isMoboChildSlot(c.slot)) continue;
            String parent = c.parentSlot != null ? c.parentSlot : HardwareComponent.defaultParentForSlot(c.slot);
            if (slot.equals(parent)) {
                return "ERROR: Desmonta primero '" + c.slot + "' antes de retirar '" + slot + "'.";
            }
        }
        return "OK";
    }

    private static boolean isMoboChildSlot(String s) {
        if (s == null) return false;
        return switch (s) {
            case "cpu", "coolingFan", "ram", "ram1", "ram2", "ram3", "ram4",
                 "gpu", "nic", "wifi", "ssd_nvme", "cmosBattery" -> true;
            default -> false;
        };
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
