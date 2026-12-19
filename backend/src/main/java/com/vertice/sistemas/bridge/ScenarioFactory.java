package com.vertice.sistemas.bridge;

import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Creates deterministic initial worlds for Vertical Slice and healthy baseline scenarios.
 */
@Component
public class ScenarioFactory {

    private final NetworkEngine networkEngine;
    private final MonitoringEngine monitoringEngine;

    public ScenarioFactory(NetworkEngine networkEngine, MonitoringEngine monitoringEngine) {
        this.networkEngine = networkEngine;
        this.monitoringEngine = monitoringEngine;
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
        state.dnsRecords.add(new DnsRecord("siem.vertice.local", "10.0.100.10"));
        state.dnsRecords.add(new DnsRecord("srv-backup.vertice.local", "10.0.100.20"));
        state.dnsRecords.add(new DnsRecord("nas.vertice.local", "10.0.100.20"));
        state.dnsRecords.add(new DnsRecord("router-06.vertice.local", "10.0.100.1"));
        state.dnsRecords.add(new DnsRecord("compras.vertice.com", "10.0.100.1"));

        // MDF (B1)
        DeviceState router06 = makeDevice("ROUTER-06", "ROUTER-06 (Gateway)", "router", "B1", "MDF", "firmware", "router-06", 2048);
        router06.interfaces.put("eth0", new NetInterface("eth0", "02:00:00:00:06:00", "10.0.100.1", null, null));
        router06.interfaces.put("vlan10", new NetInterface("vlan10", "02:00:00:00:06:10", "10.0.10.1", null, null));
        router06.interfaces.put("vlan50", new NetInterface("vlan50", "02:00:00:00:06:50", "10.0.50.1", null, null));
        state.devices.put(router06.deviceId, router06);

        DeviceState swCore = makeDevice("SW-CORE", "SW-CORE (MDF 12U)", "switch", "B1", "MDF", "firmware", "sw-core", 1024);
        swCore.interfaces.put("p1-gw", new NetInterface("p1-gw", "02:00:00:00:05:01", null, null, null));
        swCore.interfaces.put("p2-srv", new NetInterface("p2-srv", "02:00:00:00:05:02", null, null, null));
        swCore.interfaces.put("p3-riser-p1", new NetInterface("p3-riser-p1", "02:00:00:00:05:03", null, null, null));
        swCore.interfaces.put("p4-riser-p2", new NetInterface("p4-riser-p2", "02:00:00:00:05:04", null, null, null));
        swCore.interfaces.put("p5-nas", new NetInterface("p5-nas", "02:00:00:00:05:05", null, null, null));
        state.devices.put(swCore.deviceId, swCore);

        DeviceState srv04 = makeDevice("SRV-04", "SRV-04 (App Server)", "server", "B1", "MDF", "server", "srv-04", 8192);
        srv04.interfaces.put("eth0", new NetInterface("eth0", "02:00:00:00:04:01", "10.0.100.10", "10.0.100.1", "10.0.100.1"));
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
        state.devices.put(srv04.deviceId, srv04);

        DeviceState srvBackup = makeDevice("SRV-BACKUP", "SRV-BACKUP (NAS)", "server", "B1", "MDF", "server", "srv-backup", 4096);
        srvBackup.diskTotalGb = 200;
        srvBackup.diskUsedGb = 10;
        srvBackup.interfaces.put("eth0", new NetInterface("eth0", "02:00:00:00:07:01", "10.0.100.20", "10.0.100.1", "10.0.100.1"));
        srvBackup.services.put("backup-daemon", new ServiceState("backup-daemon", 873, "tcp", true, 64));
        srvBackup.services.put("openssh-server", new ServiceState("openssh-server", 22, "tcp", true, 32));
        srvBackup.services.put("ufw", new ServiceState("ufw", 0, "ANY", true, 16));
        srvBackup.services.put("siem-agent", new ServiceState("siem-agent", 0, "ANY", true, 24));
        srvBackup.firewallRules.add(new FirewallRule("R-1", "ALLOW", "ANY", 873, "tcp"));
        srvBackup.firewallRules.add(new FirewallRule("R-2", "ALLOW", "ANY", 22, "tcp"));
        srvBackup.logs.put("syslog", new java.util.ArrayList<>(List.of("[tick=0] backup-daemon: NAS storage pool mounted (200 GB).")));
        state.devices.put(srvBackup.deviceId, srvBackup);

        state.backupJobs.add(new BackupJob("JOB-SQL-VENTAS", "SRV-04", "SRV-BACKUP", "sql", "*/30 * * * *", 3, 15));
        state.backupJobs.add(new BackupJob("JOB-SYS-SRV04", "SRV-04", "SRV-BACKUP", "system", "0 * * * *", 2, 10));

        // P1: IDF-P1 + 4 Ventas PCs
        DeviceState idfP1 = makeDevice("IDF-P1", "IDF-P1 (Switch Piso 1)", "switch", "P1", "Ventas", "firmware", "idf-p1", 512);
        idfP1.interfaces.put("uplink", new NetInterface("uplink", "02:00:00:01:00:00", null, null, null));
        for (int i = 1; i <= 48; i++) {
            idfP1.interfaces.put("p" + i, new NetInterface("p" + i, String.format("02:00:00:01:00:%02x", i), null, null, null));
        }
        state.devices.put(idfP1.deviceId, idfP1);

        // Passive Rack Patch Panel 48P (links structured wall Faceplates to IDF switches)
        DeviceState patchPanel = makeDevice("PATCH-PANEL-01", "Patch Panel 48P (Rack)", "patch_panel", "B1", "TI", "passive", "patch-panel-01", 0);
        patchPanel.pduConnected = false;
        patchPanel.vgaConnected = false;
        for (int i = 1; i <= 48; i++) {
            patchPanel.interfaces.put("pp" + i, new NetInterface("pp" + i, String.format("02:00:00:99:00:%02x", i), null, null, null));
        }
        state.devices.put(patchPanel.deviceId, patchPanel);

        // 42 Ventas workstations on fixed grid (6 rows x 7 cols: y=10,12,14,18,20,22; x=2,4,6,8,10,12,14)
        int[] ventasRows = {10, 12, 14, 18, 20, 22};
        int[] ventasCols = {2, 4, 6, 8, 10, 12, 14};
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

        // P2: IDF-P2 + PC-TI-01 (SysAdmin OS)
        DeviceState idfP2 = makeDevice("IDF-P2", "IDF-P2 (Switch Piso 2)", "switch", "P2", "TI", "firmware", "idf-p2", 512);
        idfP2.interfaces.put("uplink", new NetInterface("uplink", "02:00:00:02:00:00", null, null, null));
        idfP2.interfaces.put("p1", new NetInterface("p1", "02:00:00:02:00:01", null, null, null));
        state.devices.put(idfP2.deviceId, idfP2);

        DeviceState pcTi = makeDevice("PC-TI-01", "PC-TI-01 (SysAdmin OS)", "pc", "P2", "TI", "desktop", "sysadmin-ti-01", 8192);
        pcTi.tx = 18;
        pcTi.ty = 10;
        pcTi.interfaces.put("eth0", new NetInterface("eth0", "02:00:00:50:00:10", "10.0.50.10", "10.0.50.1", "10.0.100.1"));
        pcTi.services.put("openssh-server", new ServiceState("openssh-server", 22, "tcp", true, 32));
        pcTi.vfsFiles.put("/etc/hostname", "sysadmin-ti-01");
        pcTi.vfsFiles.put("/home/sysadmin/notas.txt", "SRV-04 IP: 10.0.100.10 | Dominio Ventas: ventas.vertice.local | Usuario SSH: sysadmin");
        pcTi.logs.put("syslog", new java.util.ArrayList<>(List.of("[tick=0] SysAdmin OS desktop session ready.")));
        state.devices.put(pcTi.deviceId, pcTi);

        // Wire physical cables
        networkEngine.connectCable(state, "ROUTER-06", "eth0", "SW-CORE", "p1-gw");
        networkEngine.connectCable(state, "SRV-04", "eth0", "SW-CORE", "p2-srv");
        networkEngine.connectCable(state, "SRV-BACKUP", "eth0", "SW-CORE", "p5-nas");
        networkEngine.connectCable(state, "IDF-P2", "uplink", "SW-CORE", "p4-riser-p2");

        // Patch Panel -> IDF switches (leave pp44..pp48 free for expansion)
        for (int i = 1; i <= 42; i++) {
            networkEngine.connectCable(state, "PATCH-PANEL-01", "pp" + i, "IDF-P1", "p" + i);
        }
        networkEngine.connectCable(state, "PATCH-PANEL-01", "pp43", "IDF-P2", "p1");

        // 7 Ventas 6-port Faceplates (42 ports, y=8 top wall of Ventas) + 7 IDF-P1 output Faceplates (y=0 top wall of IDF-P1) + B1 Rack Faceplates
        int[] leftWallX = {2, 4, 6, 8, 10, 12, 14};
        int[] rightWallX = {18, 20, 22, 24, 26, 28, 30};
        for (int k = 0; k < 7; k++) {
            int fpNum = k + 1;
            String venFpId = String.format("FP-VEN-%02d", fpNum);
            String idfOutId = String.format("FP-IDF-P1-L%d", fpNum);
            String rackFpId = String.format("FP-RACK-%02d", fpNum);
            Faceplate fpVen = new Faceplate(venFpId, "FP-V" + fpNum, "department", "P1", leftWallX[k], 8, "INSTALLED", "FP-INIT-V" + fpNum);
            Faceplate fpIdfOut = new Faceplate(idfOutId, "IDF-L" + fpNum, "rack", "P1", leftWallX[k], 0, "INSTALLED", "FP-INIT-IDF1-L" + fpNum);
            Faceplate fpRack = new Faceplate(rackFpId, "FP-RK" + fpNum, "rack", "B1", rightWallX[k], 26, "INSTALLED", "FP-INIT-R" + fpNum);
            for (int p = 1; p <= 6; p++) {
                int pcNum = k * 6 + p;
                String pid = "p" + p;
                String pcId = String.format("PC-VENTAS-%02d", pcNum);
                String ppId = "pp" + pcNum;
                fpVen.ports.put(pid, new FaceplatePort(pid, pcId, pcId + ":eth0", 100, idfOutId, pid));
                fpIdfOut.ports.put(pid, new FaceplatePort(pid, "PATCH-PANEL-01", "PATCH-PANEL-01:" + ppId, 100, rackFpId, pid));
                fpRack.ports.put(pid, new FaceplatePort(pid, "PATCH-PANEL-01", "PATCH-PANEL-01:" + ppId, 100, null, null));
            }
            state.faceplates.put(fpVen.faceplateId, fpVen);
            state.faceplates.put(fpIdfOut.faceplateId, fpIdfOut);
            state.faceplates.put(fpRack.faceplateId, fpRack);
        }

        // P2 TI-01 Faceplate (x=18, y=8) -> IDF-P2-R1 (x=18, y=0) -> FP-RACK-08 (B1)
        Faceplate fpTi1 = new Faceplate("FP-TI-01", "FP-T1", "department", "P2", 18, 8, "INSTALLED", "FP-INIT-TI");
        fpTi1.ports.put("p1", new FaceplatePort("p1", "PC-TI-01", "PC-TI-01:eth0", 100, "FP-IDF-P2-R1", "p1"));
        state.faceplates.put(fpTi1.faceplateId, fpTi1);

        Faceplate fpIdfP2R1 = new Faceplate("FP-IDF-P2-R1", "IDF-R1", "rack", "P2", 18, 0, "INSTALLED", "FP-INIT-IDF2-R1");
        fpIdfP2R1.ports.put("p1", new FaceplatePort("p1", "PATCH-PANEL-01", "PATCH-PANEL-01:pp43", 100, "FP-RACK-08", "p1"));
        state.faceplates.put(fpIdfP2R1.faceplateId, fpIdfP2R1);

        // Fixed EMPTY_WALL Faceplate locations across P1 (RH), P2 (Contab & TI), P3 (Oper & Dir) at y=8
        // plus 14 IDF output slots at y=0 and 1 Fiber Trunk slot at (16, 0) per floor
        for (int k = 0; k < 7; k++) {
            int n = k + 1;
            state.faceplates.put("FP-RH-0" + n, new Faceplate("FP-RH-0" + n, "FP-RH" + n, "department", "P1", rightWallX[k], 8, "EMPTY_WALL", null));
            state.faceplates.put("FP-IDF-P1-R" + n, new Faceplate("FP-IDF-P1-R" + n, "IDF-R" + n, "rack", "P1", rightWallX[k], 0, "EMPTY_WALL", null));

            state.faceplates.put("FP-CON-0" + n, new Faceplate("FP-CON-0" + n, "FP-C" + n, "department", "P2", leftWallX[k], 8, "EMPTY_WALL", null));
            state.faceplates.put("FP-IDF-P2-L" + n, new Faceplate("FP-IDF-P2-L" + n, "IDF-L" + n, "rack", "P2", leftWallX[k], 0, "EMPTY_WALL", null));
            if (rightWallX[k] != 18) {
                state.faceplates.put("FP-TI-0" + n, new Faceplate("FP-TI-0" + n, "FP-T" + n, "department", "P2", rightWallX[k], 8, "EMPTY_WALL", null));
                state.faceplates.put("FP-IDF-P2-R" + n, new Faceplate("FP-IDF-P2-R" + n, "IDF-R" + n, "rack", "P2", rightWallX[k], 0, "EMPTY_WALL", null));
            }

            state.faceplates.put("FP-OP-0" + n, new Faceplate("FP-OP-0" + n, "FP-OP" + n, "department", "P3", leftWallX[k], 8, "EMPTY_WALL", null));
            state.faceplates.put("FP-DIR-0" + n, new Faceplate("FP-DIR-0" + n, "FP-D" + n, "department", "P3", rightWallX[k], 8, "EMPTY_WALL", null));
            state.faceplates.put("FP-IDF-P3-L" + n, new Faceplate("FP-IDF-P3-L" + n, "IDF-L" + n, "rack", "P3", leftWallX[k], 0, "EMPTY_WALL", null));
            state.faceplates.put("FP-IDF-P3-R" + n, new Faceplate("FP-IDF-P3-R" + n, "IDF-R" + n, "rack", "P3", rightWallX[k], 0, "EMPTY_WALL", null));
        }

        Faceplate fpRack8 = new Faceplate("FP-RACK-08", "FP-RK8", "rack", "B1", 31, 26, "INSTALLED", "FP-INIT-R8");
        fpRack8.ports.put("p1", new FaceplatePort("p1", "PATCH-PANEL-01", "PATCH-PANEL-01:pp43", 100, null, null));
        state.faceplates.put(fpRack8.faceplateId, fpRack8);

        // Electrical Breaker Boxes (1 per dept at right wall row 1 y=10, plus IDF rooms & B1 MDF)
        state.breakerBoxes.put("BOX-P1-VEN", makeDeptBreakerBox("BOX-P1-VEN", "CC-VENTAS", "P1", "VENTAS", 16, 10, 10));
        BreakerBox rhBox = makeDeptBreakerBox("BOX-P1-RH", "CC-RH", "P1", "RH", 32, 10, 10);
        rhBox.breakers.get("b2").status = "BURNED";
        state.breakerBoxes.put("BOX-P1-RH", rhBox);
        state.breakerBoxes.put("BOX-P2-CON", makeDeptBreakerBox("BOX-P2-CON", "CC-CONTAB", "P2", "CONTABILIDAD", 16, 10, 10));
        state.breakerBoxes.put("BOX-P2-TI", makeDeptBreakerBox("BOX-P2-TI", "CC-TI", "P2", "TI", 32, 10, 10));
        state.breakerBoxes.put("BOX-P3-OP", makeDeptBreakerBox("BOX-P3-OP", "CC-OPER", "P3", "OPERACIONES", 16, 10, 10));
        state.breakerBoxes.put("BOX-P3-DIR", makeDeptBreakerBox("BOX-P3-DIR", "CC-DIR", "P3", "DIRECCION", 32, 10, 10));
        state.breakerBoxes.put("BOX-B1-ALM", makeDeptBreakerBox("BOX-B1-ALM", "CC-ALMACEN", "B1", "ALMACEN", 16, 2, 2));
        BreakerBox srvBox = new BreakerBox("BOX-B1-SRV", "CC-SERVIDORES", "B1", "SERVIDORES", 32, 18);
        srvBox.breakers.put("b1", new BreakerSlot("b1", "UPS / Rack Principal", 21, "ON", 1150, 2400));
        srvBox.breakers.put("b2", new BreakerSlot("b2", "Clima / Enfriamiento", 23, "ON", 820, 2400));
        srvBox.breakers.put("b3", new BreakerSlot("b3", "Iluminación MDF", 25, "ON", 210, 1800));
        state.breakerBoxes.put("BOX-B1-SRV", srvBox);

        state.upsUnits.put("UPS-MDF-01", new UpsUnit("UPS-MDF-01", "UPS 5kVA (Rack)", "B1", "SERVIDORES", 26, 21, "BOX-B1-SRV", "b1"));

        // Top IDF Rooms across P1, P2, P3 (full width x=0..32, y=0..8): Fiber Trunk (16,0), BreakerBox (32,2), UPS (16,4)
        for (String fl : List.of("P1", "P2", "P3")) {
            state.faceplates.put("FP-FIBRA-" + fl, new Faceplate("FP-FIBRA-" + fl, "FIB-" + fl, "rack", fl, 16, 0, "INSTALLED", "FP-FIB-" + fl));
            BreakerBox idfBox = new BreakerBox("BOX-" + fl + "-IDF", "CC-IDF-" + fl, fl, "IDF-" + fl, 32, 2);
            idfBox.breakers.put("b1", new BreakerSlot("b1", "Switches IDF / UPS", 4, "ON", 650, 2400));
            state.breakerBoxes.put(idfBox.boxId, idfBox);
            state.upsUnits.put("UPS-" + fl + "-IDF", new UpsUnit("UPS-" + fl + "-IDF", "UPS IDF " + fl, fl, "IDF-" + fl, 16, 4, idfBox.boxId, "b1"));
        }

        if ("vertical-slice-ventas".equals(state.scenarioId)) {
            // Fault 1: IDF-P1 uplink to SW-CORE is disconnected!
            // Fault 2: SRV-04 ufw blocks port 80 from Ventas (10.0.10.0/24)
            srv04.firewallRules.add(0, new FirewallRule("R-2", "DENY", "10.0.10.0/24", 80, "tcp"));

            TicketState ticket = new TicketState();
            ticket.ticketId = "INC-001";
            ticket.title = "Ventas no alcanza su aplicación";
            ticket.description = "El departamento de Ventas reporta que ventas.vertice.local no responde. Revisa el monitoreo, inspecciona el cableado entre IDF-P1 y SW-CORE, y verifica el firewall/servicios en SRV-04.";
            ticket.department = "Ventas";
            ticket.status = "ACTIVO";
            ticket.rewardMxn = 5000;
            ticket.ventasTotalCount = 42;
            ticket.ventasReachableCount = 0;
            state.activeTicket = ticket;

            MonitoringEngine.appendEvent(state, "[tick=0] Ticket INC-001 abierto: Ventas no alcanza ventas.vertice.local.");
        } else {
            // Healthy baseline
            networkEngine.connectCable(state, "IDF-P1", "uplink", "SW-CORE", "p3-riser-p1");
            srv04.firewallRules.add(new FirewallRule("R-2", "ALLOW", "ANY", 80, "tcp"));
            MonitoringEngine.appendEvent(state, "[tick=0] Escenario saludable iniciado: toda la infraestructura operando.");
        }

        networkEngine.tick(state);
        monitoringEngine.tick(state);
        return state;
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
            dev.components.put("psu", new HardwareComponent("psu", "SN-PSU-" + tag, "PSU 500W Redundant", 100, 500));
            dev.components.put("coolingFan", new HardwareComponent("coolingFan", "SN-FAN-" + tag, "PWM Fan 120mm", 100, 1));
            dev.components.put("nic", new HardwareComponent("nic", "SN-NIC-" + tag, "NIC 1GbE PCIe", 100, 1));
            dev.components.put("cmosBattery", new HardwareComponent("cmosBattery", "SN-CMOS-" + tag, "CR2032 3V", 100, 1));
        }

        if (!"firmware".equals(osMode) && !isPassive) {
            dev.users.add(new OsUser("root", "hash:vertice123", true, true));
            dev.users.add(new OsUser("sysadmin", "hash:vertice123", false, true));
        }
        return dev;
    }

    private BreakerBox makeDeptBreakerBox(String boxId, String label, String floor, String room, int tx, int ty, int firstRowY) {
        BreakerBox box = new BreakerBox(boxId, label, floor, room, tx, ty);
        int[] rows = firstRowY == 10
                ? new int[]{10, 12, 14, 18, 20, 22}
                : new int[]{2, 4, 6, 10, 12, 14};
        for (int i = 0; i < rows.length; i++) {
            String sid = "b" + (i + 1);
            box.breakers.put(sid, new BreakerSlot(sid, "Circuito Fila " + (i + 1), rows[i], "ON", 420, 1800));
        }
        return box;
    }
}
