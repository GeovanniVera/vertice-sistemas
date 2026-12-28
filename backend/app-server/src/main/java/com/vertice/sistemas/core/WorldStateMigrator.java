package com.vertice.sistemas.core;

import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.*;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;

/**
 * Pure WorldState schema migration for legacy saved rooms (no persistence or WebSocket logic).
 */
public final class WorldStateMigrator {

    private WorldStateMigrator() {}

    public static void migrateWorldIfNeeded(WorldState state, NetworkEngine networkEngine) {
        if (state == null) return;
        migrateLegacyRacksIfNeeded(state);
        migrateLegacyUpsAndPduIfNeeded(state);

        // Migrate missing GPU component on existing PCs
        if (state.devices != null) {
            for (DeviceState dev : state.devices.values()) {
                if ("pc".equals(dev.type)
                        && dev.components != null
                        && dev.components.containsKey("motherboard")
                        && !dev.components.containsKey("gpu")) {
                    String tag = dev.deviceId.replaceAll("[^A-Z0-9]", "");
                    dev.components.put("gpu", new HardwareComponent("gpu", "SN-GPU-" + tag, "GPU PCIe 2GB", 100, 2));
                }
            }
        }

        // Migrate cableAttached flag on occupied faceplate ports
        if (state.faceplates != null) {
            for (Faceplate fp : state.faceplates.values()) {
                if (fp.ports == null) continue;
                for (FaceplatePort pt : fp.ports.values()) {
                    if (pt.deviceId != null && !pt.cableAttached) {
                        pt.cableAttached = true;
                    }
                }
            }
        }

        // Ensure existing players in saved rooms receive the starter USB ISO if never granted
        if (state.playerInventories != null && state.assetTraces != null) {
            for (PlayerInventory inv : state.playerInventories.values()) {
                if (inv.bagSerials == null) inv.bagSerials = new ArrayList<>();
                String starterUsbSerial = "SN-USB-INIT-" + inv.playerId;
                if (!state.assetTraces.containsKey(starterUsbSerial)) {
                    String pName = inv.playerName != null ? inv.playerName : inv.playerId;
                    AssetTrace trace = new AssetTrace(starterUsbSerial, "usb-iso", "USB Vértice OS ISO", "usb", 1, "INIT");
                    trace.status = "EN_MOCHILA";
                    trace.currentLocation = "Mochila (" + pName + ")";
                    trace.history.add(new AssetEvent(state.tickCount, "INIT", pName, "Mochila", "USB inicial de servicio"));
                    state.assetTraces.put(starterUsbSerial, trace);
                    inv.bagSerials.add(starterUsbSerial);
                }
            }
        }
        normalizeNetworkAndSecurityDefaults(state);
        state.l1Dirty = true;
    }

    private static void normalizeNetworkAndSecurityDefaults(WorldState state) {
        if (state.dnsRecords == null) {
            state.dnsRecords = new ArrayList<>();
        }
        for (DnsRecord rec : state.dnsRecords) {
            if (rec == null) continue;
            if (rec.type == null) rec.type = "A";
            if (rec.ttl <= 0) rec.ttl = 60;
        }
        if (state.devices == null) return;
        for (DeviceState dev : state.devices.values()) {
            if (dev == null) continue;
            if (dev.arpTable == null) dev.arpTable = new LinkedHashMap<>();
            if (dev.routingTable == null) dev.routingTable = new ArrayList<>();
            if (dev.natRules == null) dev.natRules = new ArrayList<>();
            if (dev.dhcpPools == null) dev.dhcpPools = new ArrayList<>();
            if (dev.activeSessions == null) dev.activeSessions = new ArrayList<>();
            if (dev.firewallRules == null) dev.firewallRules = new ArrayList<>();
            for (FirewallRule rule : dev.firewallRules) {
                if (rule == null) continue;
                if (rule.dstCidr == null) rule.dstCidr = "ANY";
                if (rule.direction == null) rule.direction = "IN";
                if (rule.zone == null) rule.zone = "ANY";
            }
        }
    }

    private static void migrateLegacyUpsAndPduIfNeeded(WorldState state) {
        if (state.upsUnits != null) {
            for (UpsUnit ups : state.upsUnits.values()) {
                if (ups.rackId == null || ups.startU <= 0) {
                    if ("UPS-MDF-01".equals(ups.upsId)) {
                        ups.rackId = "RACK-B1";
                        ups.startU = 23;
                    } else if (ups.floor != null) {
                        ups.rackId = "RACK-" + ups.floor;
                        ups.startU = 11;
                    }
                    ups.tx = -1;
                    ups.ty = -1;
                }
                if (ups.inputBreakerId == null && ups.connectedBoxId != null && ups.connectedBreakerId != null) {
                    ups.inputBreakerId = ups.connectedBoxId + ":" + ups.connectedBreakerId;
                }
                if (ups.outlets == null || ups.outlets.isEmpty()) {
                    ups.outlets = new ArrayList<>();
                    ups.outlets.add(new UpsOutlet("out1", "Group 1", null));
                    ups.outlets.add(new UpsOutlet("out2", "Group 1", null));
                    ups.outlets.add(new UpsOutlet("out3", "Group 2", null));
                    ups.outlets.add(new UpsOutlet("out4", "Group 2", null));
                }
                if (ups.batteries == null || ups.batteries.isEmpty()) {
                    ups.batteries = new ArrayList<>();
                    ups.batteries.add(new UpsBatterySlot(0, "BAT-" + ups.upsId + "-1", "CONNECTED", ups.batteryPct));
                    ups.batteries.add(new UpsBatterySlot(1, "BAT-" + ups.upsId + "-2", "CONNECTED", ups.batteryPct));
                }
            }
        }

        if (state.pduUnits == null) {
            state.pduUnits = new LinkedHashMap<>();
        }
        if (state.pduUnits.isEmpty()) {
            PduUnit b1Pdu = new PduUnit("PDU-B1-01", "PDU-B1-01 (1U)", "B1", "RACK-B1", 22, "UPS", "UPS-MDF-01:out1");
            b1Pdu.connectOutlet("c1", "SW-CORE");
            b1Pdu.connectOutlet("c2", "ROUTER-06");
            b1Pdu.connectOutlet("c3", "SRV-04");
            b1Pdu.connectOutlet("c4", "SRV-BACKUP");
            state.pduUnits.put("PDU-B1-01", b1Pdu);
            if (state.upsUnits != null && state.upsUnits.get("UPS-MDF-01") != null) {
                state.upsUnits.get("UPS-MDF-01").connectOutlet("out1", "PDU-B1-01");
            }

            for (String fl : List.of("P1", "P2", "P3")) {
                String upsId = "UPS-" + fl + "-IDF";
                PduUnit idfPdu = new PduUnit("PDU-" + fl + "-01", "PDU-" + fl + "-01 (1U)", fl, "RACK-" + fl, 10, "UPS", upsId + ":out1");
                idfPdu.connectOutlet("c1", "IDF-" + fl);
                state.pduUnits.put(idfPdu.pduId, idfPdu);
                if (state.upsUnits != null && state.upsUnits.get(upsId) != null) {
                    state.upsUnits.get(upsId).connectOutlet("out1", idfPdu.pduId);
                }
            }
        }

        // Ensure SW-CORE has full 24 copper + 8 SFP+ ports on existing saved rooms
        DeviceState swCore = state.devices != null ? state.devices.get("SW-CORE") : null;
        if (swCore != null && swCore.interfaces != null) {
            for (int i = 1; i <= 24; i++) {
                String pid = switch (i) {
                    case 1 -> "p1-gw";
                    case 2 -> "p2-srv";
                    case 5 -> "p5-nas";
                    default -> "p" + i;
                };
                if (!swCore.interfaces.containsKey(pid)) {
                    swCore.interfaces.put(pid, new NetInterface(
                            pid, "FRONT", "COPPER_RJ45", false,
                            String.format("02:1A:00:00:00:%02x", i), null, null, null));
                }
            }
            for (int i = 1; i <= 8; i++) {
                String sid = "sfp" + i;
                if (!swCore.interfaces.containsKey(sid)) {
                    swCore.interfaces.put(sid, new NetInterface(
                            sid, "FRONT", "FIBER_LC", i <= 3,
                            String.format("02:1A:00:00:01:%02x", i), null, null, null));
                }
            }
        }

        // Ensure ROUTER-06 has eth0..eth3 ports on existing saved rooms
        DeviceState router06 = state.devices != null ? state.devices.get("ROUTER-06") : null;
        if (router06 != null && router06.interfaces != null) {
            for (int i = 1; i <= 3; i++) {
                String eid = "eth" + i;
                if (!router06.interfaces.containsKey(eid)) {
                    router06.interfaces.put(eid, new NetInterface(
                            eid, "FRONT", "COPPER_RJ45", false,
                            String.format("02:00:00:00:06:%02x", i), null, null, null));
                }
            }
        }

        // Ensure FW-01 exists in RACK-B1 U9 on existing saved rooms
        if (state.devices != null && !state.devices.containsKey("FW-01")) {
            DeviceState fw01 = new DeviceState();
            fw01.deviceId = "FW-01";
            fw01.name = "FW-01 (Firewall Perimetral)";
            fw01.type = "firewall";
            fw01.floor = "B1";
            fw01.department = "MDF";
            fw01.osMode = "firmware";
            fw01.hostname = "fw-01";
            fw01.ramTotalMb = 2048;
            fw01.rackId = "RACK-B1";
            fw01.rackUnits = 1;
            fw01.mountingState = "INSTALLED";
            fw01.components.put("psu", new HardwareComponent("psu", "SN-PSU-FW01", "Fuente Interna 120W", 100, 120));
            fw01.interfaces.put("wan0", new NetInterface("wan0", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:00", null, null, null));
            fw01.interfaces.put("lan0", new NetInterface("lan0", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:01", null, null, null));
            fw01.interfaces.put("opt1", new NetInterface("opt1", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:02", null, null, null));
            fw01.interfaces.put("opt2", new NetInterface("opt2", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:03", null, null, null));
            state.devices.put("FW-01", fw01);

            RackModel rackB1 = state.racks != null ? state.racks.get("RACK-B1") : null;
            if (rackB1 != null && rackB1.slots != null) {
                rackB1.slots.stream().filter(s -> s.uPosition == 9 && s.deviceId == null).findFirst().ifPresent(s -> s.deviceId = "FW-01");
            }
            if (state.pduUnits != null && state.pduUnits.get("PDU-B1-01") != null) {
                state.pduUnits.get("PDU-B1-01").connectOutlet("c5", "FW-01");
            }
            NetInterface fwLan0 = fw01.interfaces.get("lan0");
            DeviceState r06 = state.devices.get("ROUTER-06");
            NetInterface r06Eth1 = r06 != null && r06.interfaces != null ? r06.interfaces.get("eth1") : null;
            if (fwLan0 != null && r06Eth1 != null && fwLan0.connectedDeviceId == null && r06Eth1.connectedDeviceId == null) {
                fwLan0.connectedDeviceId = "ROUTER-06";
                fwLan0.connectedPortId = "eth1";
                r06Eth1.connectedDeviceId = "FW-01";
                r06Eth1.connectedPortId = "lan0";
            }
        }
    }

    private static void migrateLegacyRacksIfNeeded(WorldState state) {
        if (state.racks != null && !state.racks.isEmpty()) return;
        if (state.racks == null) state.racks = new LinkedHashMap<>();

        RackModel rackB1 = new RackModel("RACK-B1", "MDF Principal (24U)", "B1", 24);
        RackModel rackP1 = new RackModel("RACK-P1", "IDF Piso 1 (12U)", "P1", 12);
        RackModel rackP2 = new RackModel("RACK-P2", "IDF Piso 2 (12U)", "P2", 12);
        RackModel rackP3 = new RackModel("RACK-P3", "IDF Piso 3 (12U)", "P3", 12);
        state.racks.put("RACK-B1", rackB1);
        state.racks.put("RACK-P1", rackP1);
        state.racks.put("RACK-P2", rackP2);
        state.racks.put("RACK-P3", rackP3);

        for (DeviceState dev : state.devices.values()) {
            if ("pc".equals(dev.type) || !"INSTALLED".equals(dev.mountingState)) continue;
            String fl = dev.floor != null ? dev.floor : "B1";
            RackModel r = state.racks.getOrDefault("RACK-" + fl, rackB1);
            int units = Math.max(1, dev.rackUnits);
            for (int u = 1; u <= r.totalUnits - units + 1; u++) {
                boolean fits = true;
                for (int k = 0; k < units; k++) {
                    final int fu = u + k;
                    if (r.slots.stream().noneMatch(s -> s.uPosition == fu && s.deviceId == null)) {
                        fits = false;
                        break;
                    }
                }
                if (fits) {
                    for (int k = 0; k < units; k++) {
                        final int fu = u + k;
                        r.slots.stream().filter(s -> s.uPosition == fu).findFirst().ifPresent(s -> s.deviceId = dev.deviceId);
                    }
                    dev.rackId = r.rackId;
                    break;
                }
            }
        }
    }
}
