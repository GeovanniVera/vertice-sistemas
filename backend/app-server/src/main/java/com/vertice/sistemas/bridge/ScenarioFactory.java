package com.vertice.sistemas.bridge;

import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;

/**
 * Creates deterministic initial worlds for Vertical Slice and healthy baseline scenarios.
 */
@Component
public class ScenarioFactory {

    private final NetworkEngine networkEngine;
    private final MonitoringEngine monitoringEngine;
    private final HardwareEngine hardwareEngine;

    public ScenarioFactory(NetworkEngine networkEngine, MonitoringEngine monitoringEngine, HardwareEngine hardwareEngine) {
        this.networkEngine = networkEngine;
        this.monitoringEngine = monitoringEngine;
        this.hardwareEngine = hardwareEngine;
    }

    public WorldState createWorld(String roomCode, String scenarioId, long seed) {
        WorldState state = new WorldState();
        state.roomCode = roomCode;
        state.scenarioId = scenarioId != null ? scenarioId : "vertical-slice-ventas";
        state.seed = seed;
        state.tickCount = 0;
        state.balanceMxn = 25000;

        // DNS Records
        state.dnsRecords.add(new DnsRecord("ventas.vertice.local", "10.0.100.10"));
        state.dnsRecords.add(new DnsRecord("srv-04.vertice.local", "10.0.100.10"));
        state.dnsRecords.add(new DnsRecord("monitoring.vertice.local", "10.0.100.10"));
        state.dnsRecords.add(new DnsRecord("topologia.vertice.local", "10.0.100.10"));
        state.dnsRecords.add(new DnsRecord("almacen.vertice.local", "10.0.100.10"));
        state.dnsRecords.add(new DnsRecord("vertice.almacen.local", "10.0.100.10"));
        state.dnsRecords.add(new DnsRecord("siem.vertice.local", "10.0.100.10"));
        state.dnsRecords.add(new DnsRecord("srv-backup.vertice.local", "10.0.100.20"));
        state.dnsRecords.add(new DnsRecord("nas.vertice.local", "10.0.100.20"));
        state.dnsRecords.add(new DnsRecord("router-06.vertice.local", "10.0.100.1"));
        state.dnsRecords.add(new DnsRecord("compras.vertice.com", "10.0.100.1"));

        // Racks per floor
        RackModel rackB1 = new RackModel("RACK-B1", "MDF Principal (24U)", "B1", 24);
        RackModel rackP1 = new RackModel("RACK-P1", "IDF Piso 1 (12U)", "P1", 12);
        RackModel rackP2 = new RackModel("RACK-P2", "IDF Piso 2 (12U)", "P2", 12);
        RackModel rackP3 = new RackModel("RACK-P3", "IDF Piso 3 (12U)", "P3", 12);
        state.racks.put(rackB1.rackId, rackB1);
        state.racks.put(rackP1.rackId, rackP1);
        state.racks.put(rackP2.rackId, rackP2);
        state.racks.put(rackP3.rackId, rackP3);

        // MDF (B1)
        DeviceState odfB1 = makeOdf("ODF-B1", "ODF-B1 (Bandeja Fibra MDF)", "B1", "MDF", 12);
        mountInRack(rackB1, odfB1, 1);
        state.devices.put(odfB1.deviceId, odfB1);

        DeviceState ppB1 = makePatchPanel("PP-B1-01", "PP-B1-01 (Patch Panel MDF 24P)", "B1", "MDF", 24);
        mountInRack(rackB1, ppB1, 2);
        state.devices.put(ppB1.deviceId, ppB1);

        DeviceState router06 = makeDevice("ROUTER-06", "ROUTER-06 (Gateway)", "router", "B1", "MDF", "firmware", "router-06", 2048);
        router06.interfaces.put("eth0", new NetInterface("eth0", "FRONT", "COPPER_RJ45", false, "02:00:00:00:06:00", "10.0.100.1", null, null));
        NetInterface r06Eth1 = new NetInterface("eth1", "FRONT", "COPPER_RJ45", false, "02:00:00:00:06:01", "172.16.0.1", null, null);
        r06Eth1.subnetMask = "255.255.255.252";
        router06.interfaces.put("eth1", r06Eth1);
        router06.interfaces.put("eth2", new NetInterface("eth2", "FRONT", "COPPER_RJ45", false, "02:00:00:00:06:02", null, null, null));
        router06.interfaces.put("eth3", new NetInterface("eth3", "FRONT", "COPPER_RJ45", false, "02:00:00:00:06:03", null, null, null));
        router06.interfaces.put("vlan10", new NetInterface("vlan10", "FRONT", "LOGICAL_VLAN", false, "02:00:00:00:06:10", "10.0.10.1", null, null));
        router06.interfaces.put("vlan50", new NetInterface("vlan50", "FRONT", "LOGICAL_VLAN", false, "02:00:00:00:06:50", "10.0.50.1", null, null));
        router06.services.put("store-gateway", new ServiceState("store-gateway", 80, "tcp", true, 32));
        router06.services.put("dns", new ServiceState("dns", 53, "udp", true, 16));
        router06.services.put("ufw", new ServiceState("ufw", 0, "ANY", true, 16));
        router06.firewallRules.add(new FirewallRule("R-TI-80", "ALLOW", "10.0.50.0/24", 80, "tcp"));
        router06.firewallRules.add(new FirewallRule("R-SRV-80", "ALLOW", "10.0.100.0/24", 80, "tcp"));
        router06.firewallRules.add(new FirewallRule("R-DENY-80", "DENY", "ANY", 80, "tcp"));
        mountInRack(rackB1, router06, 4);
        state.devices.put(router06.deviceId, router06);

        DeviceState swCore = makeDevice("SW-CORE", "SW-CORE (MDF Core)", "switch", "B1", "MDF", "firmware", "sw-core", 1024);
        for (int i = 1; i <= 24; i++) {
            String pid = switch (i) {
                case 1 -> "p1-gw";
                case 2 -> "p2-srv";
                case 5 -> "p5-nas";
                default -> "p" + i;
            };
            swCore.interfaces.put(pid, new NetInterface(pid, "FRONT", "COPPER_RJ45", false,
                    String.format("02:1A:00:00:00:%02x", i), null, null, null));
        }
        for (int i = 1; i <= 8; i++) {
            swCore.interfaces.put("sfp" + i, new NetInterface("sfp" + i, "FRONT", "FIBER_LC", i <= 3,
                    String.format("02:1A:00:00:01:%02x", i), null, null, null));
        }
        mountInRack(rackB1, swCore, 3);
        state.devices.put(swCore.deviceId, swCore);

        DeviceState srv04 = makeDevice("SRV-04", "SRV-04 (App Server)", "server", "B1", "MDF", "server", "srv-04", 8192);
        srv04.rackUnits = 2;
        srv04.interfaces.put("eth0", new NetInterface("eth0", "FRONT", "COPPER_RJ45", false, "02:00:00:00:04:01", "10.0.100.10", "10.0.100.1", "10.0.100.1"));
        srv04.services.put("nginx", new ServiceState("nginx", 80, "tcp", true, 128));
        srv04.services.put("openssh-server", new ServiceState("openssh-server", 22, "tcp", true, 32));
        srv04.services.put("ufw", new ServiceState("ufw", 0, "ANY", true, 16));
        srv04.services.put("siem-agent", new ServiceState("siem-agent", 0, "ANY", true, 24));
        srv04.firewallRules.add(new FirewallRule("R-1", "ALLOW", "ANY", 22, "tcp"));
        srv04.vfsFiles.put("/etc/hostname", "srv-04");
        srv04.vfsFiles.put("/etc/nginx/sites-enabled/ventas.conf", "server { listen 80; server_name ventas.vertice.local; root /var/www/ventas; }");
        srv04.logs.put("syslog", new java.util.ArrayList<>(List.of("[tick=0] systemd[1]: Reached target Multi-User System.")));
        srv04.logs.put("firewall.log", new java.util.ArrayList<>());
        srv04.logs.put("auth.log", new java.util.ArrayList<>());
        srv04.logs.put("backup.log", new java.util.ArrayList<>());
        srv04.cronJobs.add("0 2 * * * /usr/local/bin/backup-ventas.sh");
        initServerStorageBays(state, srv04, 8, 3, "SSD 1 TB", 1000, -1);
        mountInRack(rackB1, srv04, 5);
        state.devices.put(srv04.deviceId, srv04);

        DeviceState srvBackup = makeDevice("SRV-BACKUP", "SRV-BACKUP (NAS)", "server", "B1", "MDF", "server", "srv-backup", 4096);
        srvBackup.rackUnits = 2;
        srvBackup.diskTotalGb = 200;
        srvBackup.diskUsedGb = 10;
        srvBackup.interfaces.put("eth0", new NetInterface("eth0", "FRONT", "COPPER_RJ45", false, "02:00:00:00:07:01", "10.0.100.20", "10.0.100.1", "10.0.100.1"));
        srvBackup.services.put("backup-daemon", new ServiceState("backup-daemon", 873, "tcp", true, 64));
        srvBackup.services.put("openssh-server", new ServiceState("openssh-server", 22, "tcp", true, 32));
        srvBackup.services.put("ufw", new ServiceState("ufw", 0, "ANY", true, 16));
        srvBackup.services.put("siem-agent", new ServiceState("siem-agent", 0, "ANY", true, 24));
        srvBackup.firewallRules.add(new FirewallRule("R-1", "ALLOW", "ANY", 873, "tcp"));
        srvBackup.firewallRules.add(new FirewallRule("R-2", "ALLOW", "ANY", 22, "tcp"));
        srvBackup.logs.put("syslog", new java.util.ArrayList<>(List.of("[tick=0] backup-daemon: NAS storage pool mounted (200 GB).")));
        initServerStorageBays(state, srvBackup, 12, 5, "HDD 8 TB", 8000, 2);
        mountInRack(rackB1, srvBackup, 7);
        state.devices.put(srvBackup.deviceId, srvBackup);

        DeviceState fw01 = makeDevice("FW-01", "FW-01 (Firewall Perimetral)", "firewall", "B1", "MDF", "firmware", "fw-01", 2048);
        NetInterface fwWan0 = new NetInterface("wan0", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:00", "203.0.113.2", null, null);
        fwWan0.subnetMask = "255.255.255.252";
        NetInterface fwLan0 = new NetInterface("lan0", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:01", "172.16.0.2", "172.16.0.1", null);
        fwLan0.subnetMask = "255.255.255.252";
        fw01.interfaces.put("wan0", fwWan0);
        fw01.interfaces.put("lan0", fwLan0);
        fw01.interfaces.put("opt1", new NetInterface("opt1", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:02", null, null, null));
        fw01.interfaces.put("opt2", new NetInterface("opt2", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:03", null, null, null));
        fw01.firewallRules.add(new FirewallRule("FW-TI-ALLOW", "ALLOW", "10.0.50.0/24", 0, "ANY"));
        fw01.firewallRules.add(new FirewallRule("FW-MDF-ALLOW", "ALLOW", "10.0.100.0/24", 0, "ANY"));
        mountInRack(rackB1, fw01, 9);
        state.devices.put(fw01.deviceId, fw01);

        state.backupJobs.add(new BackupJob("JOB-SQL-VENTAS", "SRV-04", "SRV-BACKUP", "sql", "*/30 * * * *", 3, 15));
        state.backupJobs.add(new BackupJob("JOB-SYS-SRV04", "SRV-04", "SRV-BACKUP", "system", "0 * * * *", 2, 10));

        // P1: ODF-P1 + PP-P1-01 + IDF-P1
        DeviceState odfP1 = makeOdf("ODF-P1", "ODF-P1 (Bandeja Fibra P1)", "P1", "Ventas", 6);
        mountInRack(rackP1, odfP1, 1);
        state.devices.put(odfP1.deviceId, odfP1);

        DeviceState ppP1 = makePatchPanel("PP-P1-01", "PP-P1-01 (Patch Panel P1 48P)", "P1", "Ventas", 48);
        mountInRack(rackP1, ppP1, 2);
        state.devices.put(ppP1.deviceId, ppP1);

        DeviceState idfP1 = makeDevice("IDF-P1", "IDF-P1 (Switch Piso 1)", "switch", "P1", "Ventas", "firmware", "idf-p1", 512);
        idfP1.interfaces.put("uplink", new NetInterface("uplink", "FRONT", "FIBER_LC", true, "02:00:00:01:00:00", null, null, null));
        for (int i = 1; i <= 48; i++) {
            idfP1.interfaces.put("p" + i, new NetInterface("p" + i, "FRONT", "COPPER_RJ45", false, String.format("02:00:00:01:00:%02x", i), null, null, null));
        }
        mountInRack(rackP1, idfP1, 3);
        state.devices.put(idfP1.deviceId, idfP1);

        // 42 Ventas workstations on 39x34 left-side grid (6 rows x 7 cols: y=13,15,17,24,26,28; x=5,7,9,11,13,15,17)
        int[] ventasRows = {13, 15, 17, 24, 26, 28};
        int[] ventasCols = {5, 7, 9, 11, 13, 15, 17};
        int vIdx = 1;
        for (int r : ventasRows) {
            for (int c : ventasCols) {
                String id = String.format("PC-VENTAS-%02d", vIdx);
                String host = "pc-ventas-" + String.format("%02d", vIdx);
                DeviceState pc = makeDevice(id, id + " (Ventas)", "pc", "P1", "Ventas", "desktop", host, 4096);
                pc.tx = c;
                pc.ty = r;
                pc.interfaces.put("eth0", new NetInterface("eth0",
                        String.format("02:00:00:10:00:%02x", vIdx),
                        "10.0.10." + (10 + vIdx), "10.0.10.1", "10.0.100.1"));
                pc.services.put("openssh-server", new ServiceState("openssh-server", 22, "tcp", false, 32));
                pc.vfsFiles.put("/etc/hostname", host);
                pc.logs.put("syslog", new java.util.ArrayList<>(List.of("[tick=0] NetworkManager: interface eth0 initialized.")));
                state.devices.put(pc.deviceId, pc);
                vIdx++;
            }
        }

        // P2: ODF-P2 + PP-P2-01 + IDF-P2 + PC-TI-01 (SysAdmin OS)
        DeviceState odfP2 = makeOdf("ODF-P2", "ODF-P2 (Bandeja Fibra P2)", "P2", "TI", 6);
        mountInRack(rackP2, odfP2, 1);
        state.devices.put(odfP2.deviceId, odfP2);

        DeviceState ppP2 = makePatchPanel("PP-P2-01", "PP-P2-01 (Patch Panel P2 24P)", "P2", "TI", 24);
        mountInRack(rackP2, ppP2, 2);
        state.devices.put(ppP2.deviceId, ppP2);

        DeviceState idfP2 = makeDevice("IDF-P2", "IDF-P2 (Switch Piso 2)", "switch", "P2", "TI", "firmware", "idf-p2", 512);
        idfP2.interfaces.put("uplink", new NetInterface("uplink", "FRONT", "FIBER_LC", true, "02:00:00:02:00:00", null, null, null));
        for (int i = 1; i <= 24; i++) {
            idfP2.interfaces.put("p" + i, new NetInterface("p" + i, "FRONT", "COPPER_RJ45", false, String.format("02:00:00:02:00:%02x", i), null, null, null));
        }
        mountInRack(rackP2, idfP2, 3);
        state.devices.put(idfP2.deviceId, idfP2);

        // P3: ODF-P3 + PP-P3-01 + IDF-P3
        DeviceState odfP3 = makeOdf("ODF-P3", "ODF-P3 (Bandeja Fibra P3)", "P3", "Operaciones", 6);
        mountInRack(rackP3, odfP3, 1);
        state.devices.put(odfP3.deviceId, odfP3);

        DeviceState ppP3 = makePatchPanel("PP-P3-01", "PP-P3-01 (Patch Panel P3 24P)", "P3", "Operaciones", 24);
        mountInRack(rackP3, ppP3, 2);
        state.devices.put(ppP3.deviceId, ppP3);

        DeviceState idfP3 = makeDevice("IDF-P3", "IDF-P3 (Switch Piso 3)", "switch", "P3", "Operaciones", "firmware", "idf-p3", 512);
        idfP3.interfaces.put("uplink", new NetInterface("uplink", "FRONT", "FIBER_LC", true, "02:00:00:03:00:00", null, null, null));
        for (int i = 1; i <= 24; i++) {
            idfP3.interfaces.put("p" + i, new NetInterface("p" + i, "FRONT", "COPPER_RJ45", false, String.format("02:00:00:03:00:%02x", i), null, null, null));
        }
        mountInRack(rackP3, idfP3, 3);
        state.devices.put(idfP3.deviceId, idfP3);

        DeviceState pcTi = makeDevice("PC-TI-01", "PC-TI-01 (SysAdmin OS)", "pc", "P2", "TI", "desktop", "sysadmin-ti-01", 8192);
        pcTi.tx = 21;
        pcTi.ty = 13;
        pcTi.interfaces.put("eth0", new NetInterface("eth0", "02:00:00:50:00:10", "10.0.50.10", "10.0.50.1", "10.0.100.1"));
        pcTi.services.put("openssh-server", new ServiceState("openssh-server", 22, "tcp", true, 32));
        pcTi.vfsFiles.put("/etc/hostname", "sysadmin-ti-01");
        pcTi.vfsFiles.put("/home/sysadmin/notas.txt", "SRV-04 IP: 10.0.100.10 | Dominio Ventas: ventas.vertice.local | Usuario SSH: sysadmin");
        pcTi.logs.put("syslog", new java.util.ArrayList<>(List.of("[tick=0] SysAdmin OS desktop session ready.")));
        state.devices.put(pcTi.deviceId, pcTi);

        // Wire MDF copper cables
        networkEngine.connectCable(state, "FW-01", "lan0", "ROUTER-06", "eth1");
        networkEngine.connectCable(state, "ROUTER-06", "eth0", "SW-CORE", "p1-gw");
        networkEngine.connectCable(state, "SRV-04", "eth0", "SW-CORE", "p2-srv");
        networkEngine.connectCable(state, "SRV-BACKUP", "eth0", "SW-CORE", "p5-nas");

        // Wire Fiber Backbone: SW-CORE <-> ODF-B1 <-> ODF-Px <-> IDF-Px
        networkEngine.connectCable(state, "SW-CORE", "sfp1", "ODF-B1", "lc1");
        networkEngine.connectCable(state, "SW-CORE", "sfp2", "ODF-B1", "lc2");
        networkEngine.connectCable(state, "SW-CORE", "sfp3", "ODF-B1", "lc3");
        networkEngine.connectCable(state, "ODF-B1", "riser1", "ODF-P1", "riser1");
        networkEngine.connectCable(state, "ODF-B1", "riser2", "ODF-P2", "riser1");
        networkEngine.connectCable(state, "ODF-B1", "riser3", "ODF-P3", "riser1");
        networkEngine.connectCable(state, "ODF-P2", "lc1", "IDF-P2", "uplink");
        networkEngine.connectCable(state, "ODF-P3", "lc1", "IDF-P3", "uplink");

        // Per-floor Patch Panels -> IDF switches (leave pp43..pp48 free on P1, pp2..pp24 free on P2)
        for (int i = 1; i <= 42; i++) {
            networkEngine.connectCable(state, "PP-P1-01", "pp" + i, "IDF-P1", "p" + i);
        }
        networkEngine.connectCable(state, "PP-P2-01", "pp1", "IDF-P2", "p1");

        // 7 Ventas 6-port Faceplates (42 ports) + 7 IDF-P1 output Faceplates (y=0 in 39x34)
        int[] ventasFpX = {5, 7, 9, 11, 5, 7, 9};
        int[] ventasFpY = {11, 11, 11, 11, 22, 22, 22};
        int[] idfOutX = {3, 5, 7, 9, 11, 13, 15};
        for (int k = 0; k < 7; k++) {
            int fpNum = k + 1;
            String venFpId = String.format("FP-VEN-%02d", fpNum);
            String idfOutId = String.format("FP-IDF-P1-L%d", fpNum);
            Faceplate fpVen = new Faceplate(venFpId, "FP-V" + fpNum, "department", "P1", ventasFpX[k], ventasFpY[k], "INSTALLED", "FP-INIT-V" + fpNum);
            Faceplate fpIdfOut = new Faceplate(idfOutId, "IDF-L" + fpNum, "rack", "P1", idfOutX[k], 0, "INSTALLED", "FP-INIT-IDF1-L" + fpNum);
            for (int p = 1; p <= 6; p++) {
                int pcNum = k * 6 + p;
                String pid = "p" + p;
                String pcId = String.format("PC-VENTAS-%02d", pcNum);
                String idcId = "idc" + pcNum;
                fpVen.ports.put(pid, new FaceplatePort(pid, pcId, pcId + ":eth0", 100, idfOutId, pid));
                fpIdfOut.ports.put(pid, new FaceplatePort(pid, "PP-P1-01", "PP-P1-01:" + idcId, 100, null, null));
            }
            state.faceplates.put(fpVen.faceplateId, fpVen);
            state.faceplates.put(fpIdfOut.faceplateId, fpIdfOut);
        }

        // P2 TI-01 Faceplate (x=21, y=11) -> IDF-P2-R1 (x=19, y=0)
        Faceplate fpTi1 = new Faceplate("FP-TI-01", "FP-T1", "department", "P2", 21, 11, "INSTALLED", "FP-INIT-TI");
        fpTi1.ports.put("p1", new FaceplatePort("p1", "PC-TI-01", "PC-TI-01:eth0", 100, "FP-IDF-P2-R1", "p1"));
        state.faceplates.put(fpTi1.faceplateId, fpTi1);

        Faceplate fpIdfP2R1 = new Faceplate("FP-IDF-P2-R1", "IDF-R1", "rack", "P2", 19, 0, "INSTALLED", "FP-INIT-IDF2-R1");
        fpIdfP2R1.ports.put("p1", new FaceplatePort("p1", "PP-P2-01", "PP-P2-01:idc1", 100, null, null));
        state.faceplates.put(fpIdfP2R1.faceplateId, fpIdfP2R1);

        // Fixed EMPTY_WALL Faceplate locations on 39x34 (16 G dept + 16 P rack per floor P1-P3; 2 G + 16 P on B1)
        int[] leftDeptX = {5, 7, 9, 11};
        int[] rightDeptX = {21, 23, 25, 27};
        int[] idfLeftOutX = {3, 5, 7, 9, 11, 13, 15, 17};
        int[] idfRightOutX = {19, 21, 23, 25, 27, 29, 31, 33};

        // P1 remaining slots: 8th left slot (11,22) + 8th IDF-L8 (17,0), 4 RH (y=11), 4 Cap (y=22), 8 IDF-R
        state.faceplates.put("FP-VEN-08", new Faceplate("FP-VEN-08", "FP-V8", "department", "P1", 11, 22, "EMPTY_WALL", null));
        state.faceplates.put("FP-IDF-P1-L8", new Faceplate("FP-IDF-P1-L8", "IDF-L8", "rack", "P1", 17, 0, "EMPTY_WALL", null));
        for (int k = 0; k < 4; k++) {
            int n = k + 1;
            state.faceplates.put("FP-RH-0" + n, new Faceplate("FP-RH-0" + n, "FP-RH" + n, "department", "P1", rightDeptX[k], 11, "EMPTY_WALL", null));
            state.faceplates.put("FP-CAP-0" + n, new Faceplate("FP-CAP-0" + n, "FP-CP" + n, "department", "P1", rightDeptX[k], 22, "EMPTY_WALL", null));
        }
        for (int k = 0; k < 8; k++) {
            int n = k + 1;
            state.faceplates.put("FP-IDF-P1-R" + n, new Faceplate("FP-IDF-P1-R" + n, "IDF-R" + n, "rack", "P1", idfRightOutX[k], 0, "EMPTY_WALL", null));
        }

        // P2: 4 Contab (y=11), 4 Auditoría (y=22), 3 TI (y=11, #1 installed), 4 NOC (y=22), 8 IDF-L, 7 IDF-R (#1 installed)
        for (int k = 0; k < 4; k++) {
            int n = k + 1;
            state.faceplates.put("FP-CON-0" + n, new Faceplate("FP-CON-0" + n, "FP-C" + n, "department", "P2", leftDeptX[k], 11, "EMPTY_WALL", null));
            state.faceplates.put("FP-AUD-0" + n, new Faceplate("FP-AUD-0" + n, "FP-A" + n, "department", "P2", leftDeptX[k], 22, "EMPTY_WALL", null));
            if (n > 1) {
                state.faceplates.put("FP-TI-0" + n, new Faceplate("FP-TI-0" + n, "FP-T" + n, "department", "P2", rightDeptX[k], 11, "EMPTY_WALL", null));
            }
            state.faceplates.put("FP-NOC-0" + n, new Faceplate("FP-NOC-0" + n, "FP-N" + n, "department", "P2", rightDeptX[k], 22, "EMPTY_WALL", null));
        }
        for (int k = 0; k < 8; k++) {
            int n = k + 1;
            state.faceplates.put("FP-IDF-P2-L" + n, new Faceplate("FP-IDF-P2-L" + n, "IDF-L" + n, "rack", "P2", idfLeftOutX[k], 0, "EMPTY_WALL", null));
            if (n > 1) {
                state.faceplates.put("FP-IDF-P2-R" + n, new Faceplate("FP-IDF-P2-R" + n, "IDF-R" + n, "rack", "P2", idfRightOutX[k], 0, "EMPTY_WALL", null));
            }
        }

        // P3: 4 Oper (y=11), 4 Logística (y=22), 4 Dir (y=11), 4 Legal (y=22), 8 IDF-L, 8 IDF-R
        for (int k = 0; k < 4; k++) {
            int n = k + 1;
            state.faceplates.put("FP-OP-0" + n, new Faceplate("FP-OP-0" + n, "FP-OP" + n, "department", "P3", leftDeptX[k], 11, "EMPTY_WALL", null));
            state.faceplates.put("FP-LOG-0" + n, new Faceplate("FP-LOG-0" + n, "FP-LG" + n, "department", "P3", leftDeptX[k], 22, "EMPTY_WALL", null));
            state.faceplates.put("FP-DIR-0" + n, new Faceplate("FP-DIR-0" + n, "FP-D" + n, "department", "P3", rightDeptX[k], 11, "EMPTY_WALL", null));
            state.faceplates.put("FP-LEG-0" + n, new Faceplate("FP-LEG-0" + n, "FP-LE" + n, "department", "P3", rightDeptX[k], 22, "EMPTY_WALL", null));
        }
        for (int k = 0; k < 8; k++) {
            int n = k + 1;
            state.faceplates.put("FP-IDF-P3-L" + n, new Faceplate("FP-IDF-P3-L" + n, "IDF-L" + n, "rack", "P3", idfLeftOutX[k], 0, "EMPTY_WALL", null));
            state.faceplates.put("FP-IDF-P3-R" + n, new Faceplate("FP-IDF-P3-R" + n, "IDF-R" + n, "rack", "P3", idfRightOutX[k], 0, "EMPTY_WALL", null));
        }

        // B1: 2 G dept faceplates (17,11), (21,11) + 16 P MDF output faceplates (y=0)
        state.faceplates.put("FP-B1-01", new Faceplate("FP-B1-01", "FP-B1", "department", "B1", 17, 11, "EMPTY_WALL", null));
        state.faceplates.put("FP-B1-02", new Faceplate("FP-B1-02", "FP-B2", "department", "B1", 21, 11, "EMPTY_WALL", null));
        for (int k = 0; k < 8; k++) {
            state.faceplates.put(String.format("FP-MDF-%02d", k + 1), new Faceplate(String.format("FP-MDF-%02d", k + 1), "MDF-L" + (k + 1), "rack", "B1", idfLeftOutX[k], 0, "EMPTY_WALL", null));
            state.faceplates.put(String.format("FP-MDF-%02d", k + 9), new Faceplate(String.format("FP-MDF-%02d", k + 9), "MDF-R" + (k + 1), "rack", "B1", idfRightOutX[k], 0, "EMPTY_WALL", null));
        }

        // Root Main Electrical Panel (127/220V building feeder on wall at B1 18,22)
        BreakerBox mainBox = new BreakerBox("BOX-MAIN", "Tablero Principal (127/220V)", "B1", "SUBESTACION", 18, 22);
        mainBox.breakers.put("b-B1", new BreakerSlot("b-B1", "Alimentador Piso B1", 0, "ON", 0, 20000));
        mainBox.breakers.put("b-P1", new BreakerSlot("b-P1", "Alimentador Piso P1", 0, "ON", 0, 20000));
        mainBox.breakers.put("b-P2", new BreakerSlot("b-P2", "Alimentador Piso P2", 0, "ON", 0, 20000));
        mainBox.breakers.put("b-P3", new BreakerSlot("b-P3", "Alimentador Piso P3", 0, "ON", 0, 20000));
        state.breakerBoxes.put("BOX-MAIN", mainBox);

        // Electrical Breaker Boxes aligned to 39x34 CAD ('A' at x=19/35, y=1/12)
        state.breakerBoxes.put("BOX-P1-VEN", makeDeptBreakerBox("BOX-P1-VEN", "CC-VENTAS", "P1", "VENTAS", 19, 12, 13));
        state.breakerBoxes.put("BOX-P1-RH", makeDeptBreakerBox("BOX-P1-RH", "CC-RH", "P1", "RH", 35, 12, 13));
        state.breakerBoxes.put("BOX-P2-CON", makeDeptBreakerBox("BOX-P2-CON", "CC-CONTAB", "P2", "CONTABILIDAD", 19, 12, 13));
        state.breakerBoxes.put("BOX-P2-TI", makeDeptBreakerBox("BOX-P2-TI", "CC-TI", "P2", "TI", 35, 12, 13));
        state.breakerBoxes.put("BOX-P3-OP", makeDeptBreakerBox("BOX-P3-OP", "CC-OPER", "P3", "OPERACIONES", 19, 12, 13));
        state.breakerBoxes.put("BOX-P3-DIR", makeDeptBreakerBox("BOX-P3-DIR", "CC-DIR", "P3", "DIRECCION", 35, 12, 13));
        state.breakerBoxes.put("BOX-B1-ALM", makeDeptBreakerBox("BOX-B1-ALM", "CC-ALMACEN", "B1", "ALMACEN", 19, 12, 13));
        BreakerBox srvBox = new BreakerBox("BOX-B1-SRV", "CC-SERVIDORES", "B1", "SERVIDORES", 35, 1);
        srvBox.parentBoxId = "BOX-MAIN";
        srvBox.parentBreakerId = "b-B1";
        srvBox.breakers.put("b1", new BreakerSlot("b1", "UPS / Rack Principal", 21, "ON", 0, 2400));
        srvBox.breakers.put("b2", new BreakerSlot("b2", "Clima / Enfriamiento", 23, "ON", 820, 2400));
        srvBox.breakers.put("b3", new BreakerSlot("b3", "Iluminación MDF", 25, "ON", 210, 1800));
        state.breakerBoxes.put("BOX-B1-SRV", srvBox);

        UpsUnit mdfUps = new UpsUnit("UPS-MDF-01", "UPS 5kVA (Rack)", "B1", "SERVIDORES", -1, -1, "BOX-B1-SRV", "b1");
        mdfUps.rackId = "RACK-B1";
        mdfUps.startU = 23;
        mdfUps.connectOutlet("out1", "PDU-B1-01");
        state.upsUnits.put("UPS-MDF-01", mdfUps);

        PduUnit b1Pdu = new PduUnit("PDU-B1-01", "PDU-B1-01 (1U)", "B1", "RACK-B1", 22, "UPS", "UPS-MDF-01:out1");
        b1Pdu.connectOutlet("c1", "SW-CORE");
        b1Pdu.connectOutlet("c2", "ROUTER-06");
        b1Pdu.connectOutlet("c3", "SRV-04");
        b1Pdu.connectOutlet("c4", "SRV-BACKUP");
        b1Pdu.connectOutlet("c5", "FW-01");
        state.pduUnits.put("PDU-B1-01", b1Pdu);

        // Top IDF Rooms across P1, P2, P3: BreakerBox (35,1), PDU (U10, 1U) + UPS (U11-U12, 2U) inside Rack
        for (String fl : List.of("P1", "P2", "P3")) {
            BreakerBox idfBox = new BreakerBox("BOX-" + fl + "-IDF", "CC-IDF-" + fl, fl, "IDF-" + fl, 35, 1);
            idfBox.parentBoxId = "BOX-MAIN";
            idfBox.parentBreakerId = "b-" + fl;
            idfBox.breakers.put("b1", new BreakerSlot("b1", "Switches IDF / UPS", 4, "ON", 0, 2400));
            state.breakerBoxes.put(idfBox.boxId, idfBox);
            UpsUnit idfUps = new UpsUnit("UPS-" + fl + "-IDF", "UPS IDF " + fl, fl, "IDF-" + fl, -1, -1, idfBox.boxId, "b1");
            idfUps.rackId = "RACK-" + fl;
            idfUps.startU = 11;
            idfUps.connectOutlet("out1", "PDU-" + fl + "-01");
            state.upsUnits.put(idfUps.upsId, idfUps);

            PduUnit idfPdu = new PduUnit("PDU-" + fl + "-01", "PDU-" + fl + "-01 (1U)", fl, "RACK-" + fl, 10, "UPS", idfUps.upsId + ":out1");
            idfPdu.connectOutlet("c1", "IDF-" + fl);
            state.pduUnits.put(idfPdu.pduId, idfPdu);
        }

        // Bind explicit electrical circuit (powerBoxId, powerBreakerId) and WorkstationDesk for every workstation PC
        for (DeviceState dev : state.devices.values()) {
            if (!"pc".equals(dev.type) || dev.floor == null) continue;
            if (dev.tx >= 0 && dev.ty >= 0) {
                String deskId = "DESK-" + dev.deviceId;
                if (!state.desks.containsKey(deskId)) {
                    WorkstationDesk dk = new WorkstationDesk(deskId, dev.floor, dev.department, dev.tx, dev.ty, dev.deviceId);
                    dk.hasMonitor = true;
                    dk.hasPeripherals = true;
                    dk.monitorAcConnected = true;
                    if (dev.bios.usbPorts == null) dev.bios.usbPorts = new LinkedHashMap<>();
                    if (!dev.bios.usbPorts.containsKey("rear1")) {
                        dev.bios.usbPorts.put("rear1", new UsbMount("USB-KB-" + dev.deviceId, "Teclado USB", "usb-keyboard"));
                        dk.keyboardUsbPort = "rear1";
                    }
                    if (!dev.bios.usbPorts.containsKey("rear2")) {
                        dev.bios.usbPorts.put("rear2", new UsbMount("USB-MS-" + dev.deviceId, "Ratón USB", "usb-mouse"));
                        dk.mouseUsbPort = "rear2";
                    }
                    state.desks.put(deskId, dk);
                }
            }
            for (BreakerBox box : state.breakerBoxes.values()) {
                if (!dev.floor.equals(box.floor) || box.room == null || box.room.startsWith("IDF") || "BOX-MAIN".equals(box.boxId)) continue;
                boolean sameSide = (dev.tx >= 16) == (box.tx >= 20);
                boolean sameHalf = !"B1".equals(dev.floor) || (dev.ty >= 16) == (box.ty >= 16);
                if (!sameSide || !sameHalf) continue;
                dev.powerBoxId = box.boxId;
                for (BreakerSlot slot : box.breakers.values()) {
                    if (slot.rowY == dev.ty) {
                        dev.powerBreakerId = slot.slotId;
                        break;
                    }
                }
                if (dev.powerBreakerId == null && dev.deviceId != null && dev.deviceId.startsWith("PC-VENTAS-")) {
                    try {
                        int n = Integer.parseInt(dev.deviceId.substring("PC-VENTAS-".length()));
                        int rowIdx = ((n - 1) / 7) + 1;
                        String sid = "b" + Math.min(6, Math.max(1, rowIdx));
                        if (box.breakers.containsKey(sid)) dev.powerBreakerId = sid;
                    } catch (NumberFormatException ignored) {}
                }
                if (dev.powerBreakerId == null && !box.breakers.isEmpty()) {
                    dev.powerBreakerId = box.breakers.keySet().iterator().next();
                }
                break;
            }
        }

        if ("vertical-slice-ventas".equals(state.scenarioId)) {
            // Fault 1: IDF-P1 fiber patch cord to ODF-P1 is disconnected!
            // Fault 2: SRV-04 ufw blocks port 80 from Ventas (10.0.10.0/24)
            srv04.firewallRules.add(0, new FirewallRule("R-2", "DENY", "10.0.10.0/24", 80, "tcp"));

            TicketState ticket = new TicketState();
            ticket.ticketId = "INC-001";
            ticket.title = "Ventas no alcanza su aplicación";
            ticket.description = "El departamento de Ventas reporta que ventas.vertice.local no responde. Revisa el monitoreo, inspecciona el enlace óptico entre IDF-P1, ODF-P1 y SW-CORE, y verifica el firewall/servicios en SRV-04.";
            ticket.department = "Ventas";
            ticket.status = "ACTIVO";
            ticket.rewardMxn = 5000;
            ticket.ventasTotalCount = 42;
            ticket.ventasReachableCount = 0;
            state.activeTicket = ticket;

            MonitoringEngine.appendEvent(state, "[tick=0] Ticket INC-001 abierto: Ventas no alcanza ventas.vertice.local.");
        } else {
            // Healthy baseline
            networkEngine.connectCable(state, "IDF-P1", "uplink", "ODF-P1", "lc1");
            srv04.firewallRules.add(new FirewallRule("R-2", "ALLOW", "ANY", 80, "tcp"));
            MonitoringEngine.appendEvent(state, "[tick=0] Escenario saludable iniciado: toda la infraestructura operando.");
        }

        hardwareEngine.updatePowerAndUps(state);
        networkEngine.tick(state);
        monitoringEngine.tick(state);
        state.workbenches.put("BENCH-A1-01", new WorkbenchSlot("BENCH-A1-01", "B1", "A1", 17, 15));
        seedWarehousePcKit(state);

        return state;
    }

    private void seedWarehousePcKit(WorldState state) {
        record KitItem(String serial, String sku, String name, String slot, int cap, String shelf, int level, int box) {}
        List<KitItem> kit = List.of(
                new KitItem("SN-KIT-CHASSIS-01", "pc-chassis", "Gabinete PC Base (Sin piezas)", "pc", 1, "A2_G1", 1, 1),
                new KitItem("SN-KIT-MOBO-01", "mobo-atx", "Placa Base ATX", "motherboard", 1, "A2_G1", 1, 2),
                new KitItem("SN-KIT-PSU-01", "psu-500", "Fuente PSU 500W", "psu", 500, "A2_G1", 1, 3),
                new KitItem("SN-KIT-DISK-01", "disk-500", "SSD SATA 500GB", "disk", 500, "A2_G1", 2, 1),
                new KitItem("SN-KIT-HDD-01", "disk-hdd", "HDD SATA 1TB", "disk", 1000, "A2_G2", 1, 3),
                new KitItem("SN-KIT-CPU-01", "cpu-i5", "Procesador Core i5", "cpu", 1, "A2_G1", 2, 2),
                new KitItem("SN-KIT-RAM-01", "ram-8g", "RAM 8GB DDR4", "ram", 8192, "A2_G1", 2, 3),
                new KitItem("SN-KIT-RAM-02", "ram-8g", "RAM 8GB DDR4", "ram", 8192, "A2_G1", 3, 1),
                new KitItem("SN-KIT-NVME-01", "ssd-nvme", "SSD M.2 NVMe 1TB", "ssd_nvme", 1000, "A2_G1", 3, 2),
                new KitItem("SN-KIT-CMOS-01", "cmos-cr2032", "Batería CMOS CR2032", "cmosBattery", 1, "A2_G1", 3, 3),
                new KitItem("SN-KIT-NIC-01", "nic-1g", "Tarjeta de Red NIC 1GbE", "nic", 1, "A2_G1", 4, 1),
                new KitItem("SN-KIT-WIFI-01", "wifi-pcie", "Tarjeta Wi-Fi PCIe AX", "wifi", 1, "A2_G1", 4, 2),
                new KitItem("SN-KIT-GPU-01", "gpu-basic", "Tarjeta de Video PCIe 2GB", "gpu", 2, "A2_G1", 4, 3),
                new KitItem("SN-KIT-FAN-01", "fan-120", "Ventilador PWM 120mm", "coolingFan", 1, "A2_G2", 1, 1),
                new KitItem("SN-KIT-SATA-01", "sata-cable", "Cable de Datos SATA III", "sataCable", 1, "A2_G2", 1, 2),
                new KitItem("SN-KIT-SATA-02", "sata-cable", "Cable de Datos SATA III", "sataCable", 1, "A2_G2", 2, 1)
        );
        for (KitItem k : kit) {
            AssetTrace t = new AssetTrace(k.serial(), k.sku(), k.name(), k.slot(), k.cap(), "INIT-KIT");
            t.status = "EN_ALMACEN";
            t.shelfCode = k.shelf();
            t.shelfLevel = k.level();
            t.shelfSlot = k.box();
            t.currentLocation = "Almacén B1 · " + k.shelf() + " (R" + k.level() + "·C" + k.box() + ")";
            t.history.add(new AssetEvent(0, "STORED_WAREHOUSE", "SYSTEM", t.currentLocation, "Kit inicial de ensamblaje PC"));
            state.assetTraces.put(k.serial(), t);
        }
    }

    private DeviceState makePatchPanel(String id, String name, String floor, String dept, int portCount) {
        DeviceState pp = makeDevice(id, name, "patch_panel", floor, dept, "passive", id.toLowerCase(), 0);
        pp.pduConnected = false;
        pp.vgaConnected = false;
        pp.powerSwitch = false;
        pp.hasPower = false;
        for (int i = 1; i <= portCount; i++) {
            pp.interfaces.put("pp" + i, new NetInterface("pp" + i, "FRONT", "COPPER_RJ45", false,
                    String.format("02:00:00:98:%02x:%02x", Math.abs(floor.hashCode()) % 99, i), null, null, null));
            pp.interfaces.put("idc" + i, new NetInterface("idc" + i, "REAR", "COPPER_IDC110", false,
                    null, null, null, null));
        }
        return pp;
    }

    private DeviceState makeOdf(String id, String name, String floor, String dept, int portCount) {
        DeviceState odf = makeDevice(id, name, "odf", floor, dept, "passive", id.toLowerCase(), 0);
        odf.pduConnected = false;
        odf.vgaConnected = false;
        odf.powerSwitch = false;
        odf.hasPower = false;
        for (int i = 1; i <= portCount; i++) {
            odf.interfaces.put("lc" + i, new NetInterface("lc" + i, "FRONT", "FIBER_LC", false, null, null, null, null));
            odf.interfaces.put("riser" + i, new NetInterface("riser" + i, "REAR", "FIBER_LC", false, null, null, null, null));
        }
        return odf;
    }

    public static void ensureServerStorageBays(WorldState state, DeviceState server) {
        if (server == null) return;
        if (server.storageBays != null && !server.storageBays.isEmpty()) return;
        boolean isBackup = "SRV-BACKUP".equals(server.deviceId)
                || (server.name != null && server.name.toUpperCase().contains("BACKUP"));
        if (isBackup) {
            initServerStorageBays(state, server, 12, 5, "HDD 8 TB", 8000, 2);
        } else {
            initServerStorageBays(state, server, 8, 3, "SSD 1 TB", 1000, -1);
        }
    }

    public static void initServerStorageBays(
            WorldState state,
            DeviceState server,
            int totalBays,
            int occupiedCount,
            String diskModel,
            int capacityGb,
            int degradedBayIndex) {
        if (server.storageBays == null) {
            server.storageBays = new java.util.ArrayList<>();
        } else {
            server.storageBays.clear();
        }
        for (int i = 0; i < totalBays; i++) {
            if (i < occupiedCount) {
                String serial = String.format("SN-%s-BAY%02d", server.deviceId, i + 1);
                int health = (i == degradedBayIndex) ? 31 : 100;
                server.storageBays.add(new StorageBay(i, "OCCUPIED", "LOCKED", serial, diskModel, health, capacityGb));
                AssetTrace trace = new AssetTrace(serial, "disk-500", diskModel, "disk", capacityGb, "INIT");
                trace.status = health < 50 ? "DANADO" : "INSTALADO";
                trace.currentLocation = server.deviceId + " Bahía " + String.format("%02d", i + 1);
                trace.health = health;
                state.assetTraces.putIfAbsent(serial, trace);
            } else {
                server.storageBays.add(new StorageBay(i, "BLANK", "LOCKED", null, null, 0, 0));
            }
        }
    }

    private void mountInRack(RackModel rack, DeviceState dev, int startU) {
        dev.rackId = rack.rackId;
        dev.mountingState = "INSTALLED";
        for (int u = startU; u < startU + dev.rackUnits; u++) {
            final int targetU = u;
            rack.slots.stream()
                    .filter(s -> s.uPosition == targetU)
                    .findFirst()
                    .ifPresent(s -> s.deviceId = dev.deviceId);
        }
    }

    private DeviceState makeDevice(String id, String name, String type, String floor, String dept, String osMode, String hostname, int ramTotalMb) {
        DeviceState dev = new DeviceState();
        dev.deviceId = id;
        dev.name = name;
        dev.type = type;
        dev.floor = floor;
        dev.department = dept;
        dev.osMode = osMode;
        dev.hostname = hostname;
        boolean isPassive = "passive".equals(osMode) || "patch_panel".equals(type);
        dev.ramTotalMb = isPassive ? 0 : ramTotalMb;
        dev.diskTotalGb = isPassive ? 0 : ("server".equals(type) ? 500 : 250);
        dev.diskUsedGb = isPassive ? 0 : ("server".equals(type) ? 24 : 18);
        dev.cpuLoadPct = isPassive ? 0 : dev.cpuLoadPct;
        dev.cpuTempC = isPassive ? 24.0 : dev.cpuTempC;
        dev.vgaConnected = "pc".equals(type);

        if (!isPassive) {
            String tag = id.replace("-", "");
            dev.components.put("motherboard", new HardwareComponent("motherboard", "SN-MOBO-" + tag, "ATX Corporate Board", 100, 1));
            dev.components.put("cpu", new HardwareComponent("cpu", "SN-CPU-" + tag, "Xeon/Core vPro", 100, 1));
            dev.components.put("ram", new HardwareComponent("ram", "SN-RAM-" + tag, ramTotalMb + "MB DDR4", 100, ramTotalMb));
            dev.components.put("disk", new HardwareComponent("disk", "SN-DSK-" + tag, dev.diskTotalGb + "GB NVMe", 100, dev.diskTotalGb));
            dev.components.put("psu", new HardwareComponent("psu", "SN-PSU-" + tag, "PSU 500W", 100, 500));
            if ("server".equals(type) || "nas".equals(type)) {
                dev.components.put("psuA", new HardwareComponent("psuA", "SN-PSUA-" + tag, "PSU-A Hot-Swap 500W", 100, 500));
                dev.components.put("psuB", new HardwareComponent("psuB", "SN-PSUB-" + tag, "PSU-B Hot-Swap 500W", 100, 500));
            }
            dev.components.put("coolingFan", new HardwareComponent("coolingFan", "SN-FAN-" + tag, "PWM Fan 120mm", 100, 1));
            dev.components.put("nic", new HardwareComponent("nic", "SN-NIC-" + tag, "NIC 1GbE PCIe", 100, 1));
            if ("pc".equals(type)) {
                dev.components.put("gpu", new HardwareComponent("gpu", "SN-GPU-" + tag, "GPU PCIe 2GB", 100, 2));
            }
            dev.components.put("cmosBattery", new HardwareComponent("cmosBattery", "SN-CMOS-" + tag, "CR2032 3V", 100, 1));
            dev.internalCables.addAll(List.of("atx24", "sata", "pwrDisk"));
        }

        if (!"firmware".equals(osMode) && !isPassive) {
            dev.users.add(new OsUser("root", "hash:vertice123", true, true));
            dev.users.add(new OsUser("sysadmin", "hash:vertice123", false, true));
        }
        return dev;
    }

    private BreakerBox makeDeptBreakerBox(String boxId, String label, String floor, String room, int tx, int ty, int firstRowY) {
        BreakerBox box = new BreakerBox(boxId, label, floor, room, tx, ty);
        box.parentBoxId = "BOX-MAIN";
        box.parentBreakerId = "b-" + floor;
        int[] rows = firstRowY == 13
                ? new int[]{13, 15, 17, 24, 26, 28}
                : new int[]{10, 12, 14, 18, 20, 22};
        for (int i = 0; i < rows.length; i++) {
            String sid = "b" + (i + 1);
            box.breakers.put(sid, new BreakerSlot(sid, "Circuito Fila " + (i + 1), rows[i], "ON", 0, 1800));
        }
        return box;
    }
}
