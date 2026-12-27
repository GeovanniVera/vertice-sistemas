package com.vertice.sistemas.model;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Serializable domain models for the authoritative simulation state.
 */
public class DeviceModel {

    public static class WorldState {
        public String roomCode;
        public String scenarioId;
        public long seed;
        public long tickCount;
        public boolean paused;
        public long balanceMxn = 25000;
        public Map<String, DeviceState> devices = new LinkedHashMap<>();
        public List<DnsRecord> dnsRecords = new ArrayList<>();
        public List<Alert> alerts = new ArrayList<>();
        public Map<String, MetricSample> metrics = new LinkedHashMap<>();
        public TicketState activeTicket;
        public List<String> eventLog = new ArrayList<>();
        public int appRecordCount = 120;
        public List<BackupJob> backupJobs = new ArrayList<>();
        public List<BackupSnapshot> snapshots = new ArrayList<>();
        public List<SiemLogEntry> siemLogs = new ArrayList<>();
        public List<SiemIncident> siemIncidents = new ArrayList<>();
        public List<LedgerEntry> ledger = new ArrayList<>();
        public List<StoreOrder> storeOrders = new ArrayList<>();
        public Map<String, AssetTrace> assetTraces = new LinkedHashMap<>();
        public Map<String, PlayerInventory> playerInventories = new LinkedHashMap<>();
        public WorkbenchState workbench = new WorkbenchState();
        public Map<String, Faceplate> faceplates = new LinkedHashMap<>();
        public Map<String, BreakerBox> breakerBoxes = new LinkedHashMap<>();
        public Map<String, UpsUnit> upsUnits = new LinkedHashMap<>();
        public Map<String, PduUnit> pduUnits = new LinkedHashMap<>();
        public Map<String, WorkstationDesk> desks = new LinkedHashMap<>();
        public Map<String, WorkbenchSlot> workbenches = new LinkedHashMap<>();
        public Map<String, RackModel> racks = new LinkedHashMap<>();
        public List<L1LinkPath> l1Links = new ArrayList<>();
        public List<PowerLinkEdge> powerLinks = new ArrayList<>();
        public WarehouseWorkerState warehouseWorker = new WarehouseWorkerState();
        public EwasteBinState ewasteBin = new EwasteBinState();
        public EwasteWorkerState ewasteWorker = new EwasteWorkerState();
        public EwasteCollectorState ewasteCollector = new EwasteCollectorState();
        public Map<String, CartUnit> carts = new LinkedHashMap<>();

        public transient boolean l1Dirty = true;
    }

    public static class PowerLinkEdge {
        public String linkId;
        public String fromId;
        public String fromPort;
        public String toId;
        public String toPort;
        public boolean energized;
        public String note;

        public PowerLinkEdge() {}

        public PowerLinkEdge(String linkId, String fromId, String fromPort,
                             String toId, String toPort, boolean energized, String note) {
            this.linkId = linkId;
            this.fromId = fromId;
            this.fromPort = fromPort;
            this.toId = toId;
            this.toPort = toPort;
            this.energized = energized;
            this.note = note;
        }
    }

    public static class L1LinkPath {
        public String linkId;
        public String fromDeviceId;
        public String fromPortId;
        public String toDeviceId;
        public String toPortId;
        public String media;           // COPPER_RJ45 | FIBER_LC
        public String status;          // LINK_UP | LINK_DOWN | DISCONNECTED
        public List<String> hops = new ArrayList<>(); // ordered node:port hops
        public String practiceWarning; // null | DIRECT_PC_SWITCH | BYPASS_PATCH_PANEL | MISSING_SFP
        public String note;

        public L1LinkPath() {}

        public L1LinkPath(String linkId, String fromDeviceId, String fromPortId,
                          String toDeviceId, String toPortId, String media, String status,
                          List<String> hops, String practiceWarning, String note) {
            this.linkId = linkId;
            this.fromDeviceId = fromDeviceId;
            this.fromPortId = fromPortId;
            this.toDeviceId = toDeviceId;
            this.toPortId = toPortId;
            this.media = media;
            this.status = status;
            if (hops != null) this.hops = hops;
            this.practiceWarning = practiceWarning;
            this.note = note;
        }
    }

    public static class RackUnitSlot {
        public int uPosition;
        public String deviceId; // null when empty

        public RackUnitSlot() {}

        public RackUnitSlot(int uPosition, String deviceId) {
            this.uPosition = uPosition;
            this.deviceId = deviceId;
        }
    }

    public static class RackModel {
        public String rackId;       // RACK-B1, RACK-P1, RACK-P2, RACK-P3
        public String label;        // MDF Principal (24U), IDF Piso 1 (12U)
        public String floor;        // B1, P1, P2, P3
        public int totalUnits = 12; // 24 for B1, 12 for P1/P2/P3
        public List<RackUnitSlot> slots = new ArrayList<>();

        public RackModel() {}

        public RackModel(String rackId, String label, String floor, int totalUnits) {
            this.rackId = rackId;
            this.label = label;
            this.floor = floor;
            this.totalUnits = totalUnits;
            for (int u = 1; u <= totalUnits; u++) {
                this.slots.add(new RackUnitSlot(u, null));
            }
        }
    }

    public static class PlayerInventory {
        public String playerId;
        public String playerName;
        public String floor = "P2"; // B1, P1, P2, P3
        public double x = 74.0;
        public double y = 54.0;
        public String handsDeviceId; // max 1 heavy device
        public String pushingCartId; // active CartUnit being pushed by this player
        public List<String> bagSerials = new ArrayList<>(); // multiple small parts
        public List<String> cartSerials = new ArrayList<>(); // secondary Cart inventory: small parts & furniture
        public List<String> cartDeviceIds = new ArrayList<>(); // secondary Cart inventory: assembled heavy devices
        public String equippedAccessory; // max 1 equipped accessory at a time (e.g. xray-glasses)
        public List<String> accessories = new ArrayList<>(List.of("xray-glasses", "builder-kit", "electrician-kit", "workshop-kit"));
        public List<String> activePrivileges = new ArrayList<>();

        public PlayerInventory() {}

        public PlayerInventory(String playerId, String playerName) {
            this.playerId = playerId;
            this.playerName = playerName;
        }
    }

    public static class WorkbenchState {
        public String assemblySlotDeviceId; // max 1 heavy device
        public List<String> partsTraySerials = new ArrayList<>(); // multiple small parts
    }

    public static class LedgerEntry {
        public String entryId;
        public long tick;
        public long amount;
        public String category; // HARDWARE_PURCHASE, TICKET_REWARD, UPTIME_BONUS, REFUND, OPEX_POWER
        public String referenceId;
        public String note;

        public LedgerEntry() {}

        public LedgerEntry(String entryId, long tick, long amount, String category, String referenceId, String note) {
            this.entryId = entryId;
            this.tick = tick;
            this.amount = amount;
            this.category = category;
            this.referenceId = referenceId;
            this.note = note;
        }
    }

    public static class OrderItem {
        public String sku;
        public String name;
        public int qty;
        public long unitPrice;

        public OrderItem() {}

        public OrderItem(String sku, String name, int qty, long unitPrice) {
            this.sku = sku;
            this.name = name;
            this.qty = qty;
            this.unitPrice = unitPrice;
        }
    }

    public static class StoreOrder {
        public String orderId;
        public List<OrderItem> items = new ArrayList<>();
        public long totalMxn;
        public String status; // PAGADO, EN_TRANSITO, ENTREGADO_ANDEN, RECOGIDO_ANDEN, ENTREGADO_ALMACEN
        public int dockSlot = -1; // 0..6 slot in B1 Loading Dock
        public long createdAtTick;
        public long deliverAtTick;
        public String deliveryLocation = "Almacén B1 · Estante A2";
    }

    public static class AssetEvent {
        public long tick;
        public String type; // ORDERED, DELIVERED_WAREHOUSE, PICKED_UP, STAGED_WORKBENCH, INSTALLED, REMOVED, DEGRADED_WARN, FAILED, DISPOSED
        public String actor;
        public String location;
        public String note;

        public AssetEvent() {}

        public AssetEvent(long tick, String type, String actor, String location, String note) {
            this.tick = tick;
            this.type = type;
            this.actor = actor;
            this.location = location;
            this.note = note;
        }
    }

    public static class AssetTrace {
        public String serial;
        public String sku;
        public String name;
        public String slot;
        public int capacityValue;
        public String orderId;
        public String status; // EN_ALMACEN, EN_MANO, EN_MANTENIMIENTO, INSTALADO, DANADO, DESECHADO
        public String currentLocation;
        public String shelfCode; // e.g. A1_G1, A2_G1
        public int shelfLevel;   // 1..4 repisas
        public int shelfSlot;    // 1..3 cajas por repisa
        public int health = 100;
        public boolean markedForDisposal = false;
        public List<AssetEvent> history = new ArrayList<>();

        public AssetTrace() {}

        public AssetTrace(String serial, String sku, String name, String slot, int capacityValue, String orderId) {
            this.serial = serial;
            this.sku = sku;
            this.name = name;
            this.slot = slot;
            this.capacityValue = capacityValue;
            this.orderId = orderId;
        }
    }

    public record CatalogItem(String sku, String name, String slot, long unitPrice, String sizeCategory, int capacityValue) {}

    public static class BackupJob {
        public String jobId;
        public String sourceDeviceId;
        public String targetNasId;
        public String category; // sql, system
        public String scheduleCron;
        public int retentionCount = 3;
        public int estimatedSizeGb = 15;
        public String lastStatus = "PENDING"; // PENDING, OK, FAILED_NET, FAILED_DISK_FULL
        public long lastRunTick = 0;

        public BackupJob() {}

        public BackupJob(String jobId, String sourceDeviceId, String targetNasId, String category, String scheduleCron, int retentionCount, int estimatedSizeGb) {
            this.jobId = jobId;
            this.sourceDeviceId = sourceDeviceId;
            this.targetNasId = targetNasId;
            this.category = category;
            this.scheduleCron = scheduleCron;
            this.retentionCount = retentionCount;
            this.estimatedSizeGb = estimatedSizeGb;
        }
    }

    public static class BackupSnapshot {
        public String snapshotId;
        public String jobId;
        public String sourceDeviceId;
        public String category; // sql, system
        public long createdAtTick;
        public String systemDate;
        public int sizeGb;
        public int savedAppRecordCount;
        public List<FirewallRule> savedFirewallRules = new ArrayList<>();
        public Map<String, Boolean> savedServiceStates = new LinkedHashMap<>();
        public Map<String, String> savedInterfaceIps = new LinkedHashMap<>();
    }

    public static class SiemLogEntry {
        public String sourceDeviceId;
        public String logFile;
        public String timestamp;
        public String message;

        public SiemLogEntry() {}

        public SiemLogEntry(String sourceDeviceId, String logFile, String timestamp, String message) {
            this.sourceDeviceId = sourceDeviceId;
            this.logFile = logFile;
            this.timestamp = timestamp;
            this.message = message;
        }
    }

    public static class SiemIncident {
        public String incidentId;
        public String ruleCode;
        public String severity;
        public String sourceDeviceId;
        public String summary;
        public long tick;

        public SiemIncident() {}

        public SiemIncident(String incidentId, String ruleCode, String severity, String sourceDeviceId, String summary, long tick) {
            this.incidentId = incidentId;
            this.ruleCode = ruleCode;
            this.severity = severity;
            this.sourceDeviceId = sourceDeviceId;
            this.summary = summary;
            this.tick = tick;
        }
    }

    public static class HardwareComponent {
        public String slot; // motherboard, psu, psuA, psuB, disk, cpu, ram1..ram4, ssd_nvme, cmosBattery, nic, wifi, gpu, coolingFan
        public String serial;
        public String modelName;
        public int health = 100; // 100-31 normal, 30-1 degraded, 0 failed
        public int capacityValue; // e.g. MB for RAM, GB for Disk, W for PSU
        public int level = 1; // 1=chassis-mount, 2/3=motherboard-socket, 4=on-cpu
        public String parentSlot; // null (chassis), "motherboard", or "cpu"
        public int watts = 0; // active power draw in Watts

        public HardwareComponent() {}

        public HardwareComponent(String slot, String serial, String modelName, int health, int capacityValue) {
            this.slot = slot;
            this.serial = serial;
            this.modelName = modelName;
            this.health = health;
            this.capacityValue = capacityValue;
            this.level = defaultLevelForSlot(slot);
            this.parentSlot = defaultParentForSlot(slot);
            this.watts = defaultWattsForSlot(slot);
        }

        public static int defaultLevelForSlot(String slot) {
            if (slot == null) return 1;
            return switch (slot) {
                case "motherboard", "psu", "psuA", "psuB", "disk", "disk2" -> 1;
                case "coolingFan" -> 4;
                default -> 3;
            };
        }

        public static String defaultParentForSlot(String slot) {
            if (slot == null) return null;
            return switch (slot) {
                case "motherboard", "psu", "psuA", "psuB", "disk", "disk2", "sataCable" -> null;
                case "coolingFan" -> "cpu";
                default -> "motherboard";
            };
        }

        public static int defaultWattsForSlot(String slot) {
            if (slot == null) return 0;
            return switch (slot) {
                case "motherboard" -> 35;
                case "cpu" -> 65;
                case "ram", "ram1", "ram2", "ram3", "ram4" -> 5;
                case "disk", "disk2" -> 10;
                case "ssd_nvme" -> 8;
                case "nic" -> 8;
                case "wifi" -> 10;
                case "gpu" -> 75;
                case "coolingFan" -> 5;
                case "psu", "psuA", "psuB", "cmosBattery" -> 0;
                default -> 5;
            };
        }
    }

    public static class StorageBay {
        public int bayIndex;
        public String slotState = "BLANK";   // BLANK, EMPTY, OCCUPIED
        public String latchState = "LOCKED"; // LOCKED, OPEN, PULLED
        public String diskSerial;
        public String diskModel;
        public int diskHealth = 100;         // 0..100 (50..100 Saludable, 0..49 Dañado)
        public int capacityGb = 0;

        public StorageBay() {}

        public StorageBay(
                int bayIndex,
                String slotState,
                String latchState,
                String diskSerial,
                String diskModel,
                int diskHealth,
                int capacityGb) {
            this.bayIndex = bayIndex;
            this.slotState = slotState;
            this.latchState = latchState;
            this.diskSerial = diskSerial;
            this.diskModel = diskModel;
            this.diskHealth = diskHealth;
            this.capacityGb = capacityGb;
        }
    }

    public static class UsbMount {
        public String serial;
        public String name;
        public String iso;

        public UsbMount() {}

        public UsbMount(String serial, String name, String iso) {
            this.serial = serial;
            this.name = name;
            this.iso = iso;
        }
    }

    public static class BiosState {
        public List<String> bootOrder = new ArrayList<>(List.of("disk", "usb", "pxe"));
        public String usbInserted; // null, "vertice-os-server-iso", "vertice-os-desktop-iso"
        public String usbSerial;   // active physical serial
        public String usbPort;     // front1, front2, rear1..rear4
        public Map<String, UsbMount> usbPorts = new LinkedHashMap<>();
        public String systemDate = "2026-12-18 15:00:00";
        public boolean cmosBatteryOk = true;
        public String acPowerRecovery = "off"; // off, on, last
        public String postStatus = "OK"; // OK, NO_DISK, CMOS_ERROR, NO_BOOT_DEVICE, INSTALLER_READY
        public boolean osInstalled = true;
        public boolean osRunning = true;
    }

    public static class OsUser {
        public String username;
        public String passwordHash;
        public boolean isRoot;
        public boolean isSudoer;

        public OsUser() {}

        public OsUser(String username, String passwordHash, boolean isRoot, boolean isSudoer) {
            this.username = username;
            this.passwordHash = passwordHash;
            this.isRoot = isRoot;
            this.isSudoer = isSudoer;
        }
    }

    public static class DeviceState {
        public String deviceId;
        public String name;
        public String type; // router, switch, server, pc, patch_panel, odf
        public String floor; // B1, P1, P2, P3
        public String department; // MDF, Ventas, TI, etc.
        public int tx = -1;
        public int ty = -1;
        public String mountingState = "INSTALLED"; // INSTALLED, IN_HANDS, ON_WORKBENCH
        public String rackId; // e.g. RACK-B1, RACK-P1
        public int rackUnits = 1; // 1U or 2U
        public String osMode; // server, desktop, firmware, passive
        public String hostname;
        public boolean powered = true;
        public boolean powerSwitch = true; // User/device power button intention
        public boolean psuSwitch = true;   // Rear PSU physical I/O rocker switch
        public boolean hasPower = true;    // Real electrical supply from BreakerBox -> UPS -> PDU -> PSU
        public boolean pduConnected = true;
        public String powerBoxId;     // Explicit BreakerBox ID for workstation PCs
        public String powerBreakerId; // Explicit BreakerSlot ID for workstation PCs
        public boolean psuAOn = true;      // Dual PSU slot A (used by SW-CORE)
        public boolean psuBOn = true;      // Dual PSU slot B (used by SW-CORE)
        public boolean vgaConnected = false;
        public int cpuLoadPct = 10;
        public int ramUsedMb = 256;
        public int ramTotalMb = 4096;
        public int diskTotalGb = 250;
        public int diskUsedGb = 18;
        public double cpuTempC = 38.0;
        public double thermalThresholdC = 80.0;
        public boolean throttling = false;
        public Map<String, HardwareComponent> components = new LinkedHashMap<>();
        public List<String> internalCables = new ArrayList<>(); // atx24, sata, pwrDisk, sata2, pwrDisk2
        public String sataCableSerial;
        public String sataCable2Serial;
        public boolean requireInternalCables = false;
        public List<StorageBay> storageBays = new ArrayList<>();
        public BiosState bios = new BiosState();
        public List<OsUser> users = new ArrayList<>();
        public Map<String, NetInterface> interfaces = new LinkedHashMap<>();
        public Map<String, ServiceState> services = new LinkedHashMap<>();
        public List<FirewallRule> firewallRules = new ArrayList<>();
        public List<NatRule> natRules = new ArrayList<>();
        public List<DhcpPool> dhcpPools = new ArrayList<>();
        public Map<String, MacEntry> macTable = new LinkedHashMap<>();
        public Map<String, ArpEntry> arpTable = new LinkedHashMap<>();
        public List<RouteEntry> routingTable = new ArrayList<>();
        public List<SessionEntry> activeSessions = new ArrayList<>();
        public Map<String, List<String>> logs = new LinkedHashMap<>();
        public Map<String, String> vfsFiles = new LinkedHashMap<>();
        public List<String> cronJobs = new ArrayList<>();
    }

    public static class NetInterface {
        public String portId;
        public String side = "FRONT";         // FRONT | REAR
        public String media = "COPPER_RJ45";  // COPPER_RJ45 | COPPER_IDC110 | FIBER_LC | POWER_AC | LOGICAL_VLAN
        public boolean hasSfpModule = false;  // SFP+ transceiver installed (for FIBER_LC switch ports)
        public String mac;
        public String ip;
        public String subnetMask = "255.255.255.0";
        public String gateway;
        public String dnsServer;
        public String connectedDeviceId;
        public String connectedPortId;
        public boolean linkUp;
        public boolean cableAttached = false; // true when a patch cable end is plugged in without remote link
        public String switchportMode = "ACCESS"; // ACCESS | TRUNK
        public int accessVlan = 1;
        public String allowedVlans = "1";        // comma-separated VLAN IDs for TRUNK
        public String stpState = "FORWARDING";   // FORWARDING | BLOCKING
        public int vlanId = 0;                   // explicit VLAN ID for LOGICAL_VLAN subinterfaces
        public boolean adminUp = true;           // administrative interface state

        public NetInterface() {}

        public NetInterface(String portId, String mac, String ip, String gateway, String dnsServer) {
            this.portId = portId;
            this.mac = mac;
            this.ip = ip;
            this.gateway = gateway;
            this.dnsServer = dnsServer;
        }

        public NetInterface(String portId, String side, String media, boolean hasSfpModule,
                            String mac, String ip, String gateway, String dnsServer) {
            this.portId = portId;
            this.side = side;
            this.media = media;
            this.hasSfpModule = hasSfpModule;
            this.mac = mac;
            this.ip = ip;
            this.gateway = gateway;
            this.dnsServer = dnsServer;
        }
    }

    public static class ServiceState {
        public String name;
        public int port;
        public String protocol; // tcp, udp
        public boolean active;
        public int ramMb;
        public boolean tlsEnabled = false;
        public String certSubject = null;
        public boolean certValid = true;

        public ServiceState() {}

        public ServiceState(String name, int port, String protocol, boolean active, int ramMb) {
            this.name = name;
            this.port = port;
            this.protocol = protocol;
            this.active = active;
            this.ramMb = ramMb;
        }
    }

    public static class FirewallRule {
        public String id;
        public String action; // ALLOW, DENY
        public String sourceCidr; // e.g. 10.0.10.0/24 or ANY
        public String dstCidr = "ANY";
        public int port; // 0 = ANY
        public String protocol; // tcp, udp, ANY
        public String direction = "IN"; // IN | OUT | FORWARD
        public String zone = "ANY";     // LAN | WAN | DMZ | ANY

        public FirewallRule() {}

        public FirewallRule(String id, String action, String sourceCidr, int port, String protocol) {
            this.id = id;
            this.action = action;
            this.sourceCidr = sourceCidr;
            this.port = port;
            this.protocol = protocol;
        }
    }

    public static class NatRule {
        public String id;
        public String type; // SNAT | MASQUERADE | DNAT
        public String srcCidr;
        public String outIface;
        public String translatedIp;
        public int originalPort;
        public int translatedPort;

        public NatRule() {}

        public NatRule(String id, String type, String srcCidr, String outIface,
                       String translatedIp, int originalPort, int translatedPort) {
            this.id = id;
            this.type = type;
            this.srcCidr = srcCidr;
            this.outIface = outIface;
            this.translatedIp = translatedIp;
            this.originalPort = originalPort;
            this.translatedPort = translatedPort;
        }
    }

    public static class DhcpPool {
        public String poolId;
        public int vlanId;
        public String networkCidr;
        public String rangeStart;
        public String rangeEnd;
        public String gateway;
        public String dnsServer;
        public Map<String, String> leases = new LinkedHashMap<>();

        public DhcpPool() {}

        public DhcpPool(String poolId, int vlanId, String networkCidr, String rangeStart,
                        String rangeEnd, String gateway, String dnsServer) {
            this.poolId = poolId;
            this.vlanId = vlanId;
            this.networkCidr = networkCidr;
            this.rangeStart = rangeStart;
            this.rangeEnd = rangeEnd;
            this.gateway = gateway;
            this.dnsServer = dnsServer;
        }
    }

    public static class DnsRecord {
        public String domain;
        public String ip;
        public String type = "A"; // A | CNAME
        public String target = null;
        public int ttl = 60;

        public DnsRecord() {}

        public DnsRecord(String domain, String ip) {
            this.domain = domain;
            this.ip = ip;
        }
    }

    public static class SessionEntry {
        public String sessionId;
        public String protocol; // SSH, HTTP, HTTPS, DNS, TCP
        public String srcIp;
        public int srcPort;
        public String dstIp;
        public int dstPort;
        public String state; // ESTABLISHED, TIME_WAIT
        public long startedTick;

        public SessionEntry() {}

        public SessionEntry(String sessionId, String protocol, String srcIp, int srcPort,
                            String dstIp, int dstPort, String state, long startedTick) {
            this.sessionId = sessionId;
            this.protocol = protocol;
            this.srcIp = srcIp;
            this.srcPort = srcPort;
            this.dstIp = dstIp;
            this.dstPort = dstPort;
            this.state = state;
            this.startedTick = startedTick;
        }
    }

    public static class Alert {
        public String alertId;
        public String deviceId;
        public String severity; // INFO, WARN, CRITICAL
        public String code; // NO_LINK, SERVICE_DOWN, FIREWALL_BLOCK, APP_UNREACHABLE, HIGH_TEMP, DEGRADED_WARN, FAILED, NO_DISK, CMOS_ERROR
        public String message;
        public boolean active;
        public long tick;

        public Alert() {}

        public Alert(String alertId, String deviceId, String severity, String code, String message, boolean active, long tick) {
            this.alertId = alertId;
            this.deviceId = deviceId;
            this.severity = severity;
            this.code = code;
            this.message = message;
            this.active = active;
            this.tick = tick;
        }
    }

    public static class MetricSample {
        public String deviceId;
        public long tick;
        public int cpuLoadPct;
        public int ramUsedMb;
        public double cpuTempC;
        public boolean linkHealthy;
        public int activeClients;
    }

    public static class TicketState {
        public String ticketId;
        public String title;
        public String description;
        public String department;
        public String status; // ACTIVO, RESUELTO
        public long rewardMxn;
        public int ventasReachableCount;
        public int ventasTotalCount;
    }

    public static class FaceplatePort {
        public String portId;           // p1..p6
        public String deviceId;         // e.g. PC-VENTAS-01 or PATCH-PANEL-01
        public String connectedTo;      // e.g. PC-VENTAS-01:eth0 or PATCH-PANEL-01:pp1
        public int cableHealth = 100;   // 0..100 (<= 0 means damaged)
        public String trunkFaceplateId; // e.g. FP-RACK-01
        public String trunkPortId;      // e.g. p1 on FP-RACK-01
        public boolean directSwitchWarning = false; // true if connected directly to switch bypassing patch panel
        public boolean cableAttached = false; // true when a patch cable end is plugged into this port

        public FaceplatePort() {}

        public FaceplatePort(String portId, String deviceId, String connectedTo, int cableHealth,
                             String trunkFaceplateId, String trunkPortId) {
            this.portId = portId;
            this.deviceId = deviceId;
            this.connectedTo = connectedTo;
            this.cableHealth = cableHealth;
            this.trunkFaceplateId = trunkFaceplateId;
            this.trunkPortId = trunkPortId;
            this.cableAttached = deviceId != null;
        }
    }

    public static class Faceplate {
        public static final int MAX_PORTS = 6;

        public String faceplateId; // e.g. FP-VEN-01, FP-RACK-01
        public String label;       // e.g. FP-V1, FP-RACK
        public String role = "department"; // department | rack
        public String floor;       // P1, P2, B1
        public int tx;
        public int ty;
        public String status = "EMPTY_WALL"; // EMPTY_WALL, CUT_OPEN, CABLE_PULLED, PUNCH_DOWN, INSTALLED
        public String serial;
        public String wiringStandard = "T568B"; // T568B | T568A
        public Map<String, FaceplatePort> ports = new LinkedHashMap<>();

        public Faceplate() {}

        public Faceplate(String faceplateId, String label, String role, String floor, int tx, int ty,
                         String status, String serial) {
            this.faceplateId = faceplateId;
            this.label = label;
            this.role = role;
            this.floor = floor;
            this.tx = tx;
            this.ty = ty;
            this.status = status;
            this.serial = serial;
            for (int i = 1; i <= MAX_PORTS; i++) {
                String pid = "p" + i;
                this.ports.put(pid, new FaceplatePort(pid, null, null, 100, null, null));
            }
        }
    }

    public static class BreakerSlot {
        public String slotId;       // b1..b7
        public String label;        // e.g. Fila 1 (y=2), Rack / UPS
        public int rowY;            // target desk row Y (e.g. 2, 4, 6...) or 21 for Rack
        public String status = "ON"; // ON | TRIPPED | BURNED | OFF
        public int loadWatts = 0;
        public int maxWatts = 1800;
        public int amperage = 15;   // 15A (1800W) or 20A (2400W) at 127V

        public BreakerSlot() {}

        public BreakerSlot(String slotId, String label, int rowY, String status, int loadWatts, int maxWatts) {
            this.slotId = slotId;
            this.label = label;
            this.rowY = rowY;
            this.status = status;
            this.loadWatts = loadWatts;
            this.maxWatts = maxWatts;
            this.amperage = maxWatts >= 2400 ? 20 : 15;
        }
    }

    public static class BreakerBox {
        public String boxId;       // e.g. BOX-P1-VEN
        public String label;       // e.g. CC-VENTAS
        public String floor;       // B1, P1, P2, P3
        public String room;        // VENTAS, RH, TI, SERVIDORES, etc.
        public int tx;             // 16 or 32
        public int ty;             // 2 or 18
        public String parentBoxId;     // e.g. BOX-MAIN
        public String parentBreakerId; // e.g. b-P1
        public boolean mainSwitchOn = true;
        public Map<String, BreakerSlot> breakers = new LinkedHashMap<>();

        public BreakerBox() {}

        public BreakerBox(String boxId, String label, String floor, String room, int tx, int ty) {
            this.boxId = boxId;
            this.label = label;
            this.floor = floor;
            this.room = room;
            this.tx = tx;
            this.ty = ty;
        }
    }

    public static class UpsOutlet {
        public String outletId;          // out1..out4
        public String group = "Group 1"; // Group 1 | Group 2
        public String connectedDeviceId; // null if free

        public UpsOutlet() {}

        public UpsOutlet(String outletId, String group, String connectedDeviceId) {
            this.outletId = outletId;
            this.group = group;
            this.connectedDeviceId = connectedDeviceId;
        }
    }

    public static class UpsBatterySlot {
        public int slotIndex;            // 0 or 1
        public String serial;            // e.g. BAT-UPS-MDF-01-1
        public String status = "CONNECTED"; // CONNECTED | DISCONNECTED | EMPTY
        public double health = 100.0;    // 0..100

        public UpsBatterySlot() {}

        public UpsBatterySlot(int slotIndex, String serial, String status, double health) {
            this.slotIndex = slotIndex;
            this.serial = serial;
            this.status = status;
            this.health = health;
        }
    }

    public static class UpsUnit {
        public String upsId;              // e.g. UPS-MDF-01
        public String label;              // e.g. UPS 5kVA (Rack)
        public String floor;              // B1
        public String room;               // SERVIDORES
        public int tx;                    // legacy map coordinate
        public int ty;                    // legacy map coordinate
        public String rackId;             // e.g. RACK-B1 (null if unmounted)
        public int startU = 0;            // 2U position inside rack (e.g. 23 in 24U, 11 in 12U)
        public int rackUnits = 2;
        public int capacityVa = 5000;
        public int maxWatts = 4000;
        public String inputBreakerId;     // e.g. BOX-B1-SRV:b1
        public boolean manualOff = false;
        public boolean internalBreakerTripped = false;
        public List<UpsOutlet> outlets = new ArrayList<>();
        public List<UpsBatterySlot> batteries = new ArrayList<>();
        public double batteryPct = 100.0; // 0..100
        public int capacityWh = 100;      // Energy capacity in Wh
        public int loadWatts = 0;         // Real downstream load in Watts
        public String status = "ONLINE";  // ONLINE | ON_BATTERY | CRITICAL | FAULT | OFF
        public String connectedBoxId;     // BOX-B1-SRV
        public String connectedBreakerId; // b1

        public UpsUnit() {}

        public UpsUnit(String upsId, String label, String floor, String room, int tx, int ty,
                       String connectedBoxId, String connectedBreakerId) {
            this.upsId = upsId;
            this.label = label;
            this.floor = floor;
            this.room = room;
            this.tx = tx;
            this.ty = ty;
            this.connectedBoxId = connectedBoxId;
            this.connectedBreakerId = connectedBreakerId;
            if (connectedBoxId != null && connectedBreakerId != null) {
                this.inputBreakerId = connectedBoxId + ":" + connectedBreakerId;
            }
            this.outlets.add(new UpsOutlet("out1", "Group 1", null));
            this.outlets.add(new UpsOutlet("out2", "Group 1", null));
            this.outlets.add(new UpsOutlet("out3", "Group 2", null));
            this.outlets.add(new UpsOutlet("out4", "Group 2", null));
            this.batteries.add(new UpsBatterySlot(0, "BAT-" + upsId + "-1", "CONNECTED", 100.0));
            this.batteries.add(new UpsBatterySlot(1, "BAT-" + upsId + "-2", "CONNECTED", 100.0));
        }

        public void connectOutlet(String outletId, String deviceId) {
            for (UpsOutlet o : outlets) {
                if (o.outletId.equals(outletId)) {
                    o.connectedDeviceId = deviceId;
                    return;
                }
            }
        }
    }

    public static class PduOutlet {
        public String outletId;          // c1..c8
        public String connectedDeviceId; // null if free

        public PduOutlet() {}

        public PduOutlet(String outletId, String connectedDeviceId) {
            this.outletId = outletId;
            this.connectedDeviceId = connectedDeviceId;
        }
    }

    public static class PduUnit {
        public String pduId;             // e.g. PDU-B1-01, PDU-P1-01
        public String label;
        public String floor;             // B1, P1, P2, P3
        public String rackId;            // e.g. RACK-B1
        public int startU = 0;           // 1U position (e.g. 22 in B1, 10 in P1..P3)
        public int maxWatts = 1800;
        public int loadWatts = 0;
        public boolean powerOn = true;
        public boolean tripped = false;
        public String sourceType = "UPS"; // UPS | BREAKER | NONE
        public String sourceRef;          // e.g. UPS-MDF-01:out1 or BOX-B1-SRV:b1
        public List<PduOutlet> outlets = new ArrayList<>();

        public PduUnit() {}

        public PduUnit(String pduId, String label, String floor, String rackId, int startU,
                       String sourceType, String sourceRef) {
            this.pduId = pduId;
            this.label = label;
            this.floor = floor;
            this.rackId = rackId;
            this.startU = startU;
            this.sourceType = sourceType;
            this.sourceRef = sourceRef;
            for (int i = 1; i <= 8; i++) {
                this.outlets.add(new PduOutlet("c" + i, null));
            }
        }

        public void connectOutlet(String outletId, String deviceId) {
            for (PduOutlet o : outlets) {
                if (o.outletId.equals(outletId)) {
                    o.connectedDeviceId = deviceId;
                    return;
                }
            }
        }
    }

    public static class WorkstationDesk {
        public String deskId;
        public String floor;
        public String department;
        public int tx;
        public int ty;
        public String deviceId; // null while empty
        public boolean hasMonitor;
        public boolean hasPeripherals;
        public String monitorSerial;
        public String peripheralsSerial;
        public boolean monitorAcConnected = true;
        public String keyboardUsbPort;
        public String mouseUsbPort;

        public WorkstationDesk() {}

        public WorkstationDesk(String deskId, String floor, String department, int tx, int ty, String deviceId) {
            this.deskId = deskId;
            this.floor = floor;
            this.department = department;
            this.tx = tx;
            this.ty = ty;
            this.deviceId = deviceId;
        }
    }

    public static class WorkbenchSlot {
        public String benchId;
        public String floor;
        public String warehouse;
        public int tx;
        public int ty;

        public WorkbenchSlot() {}

        public WorkbenchSlot(String benchId, String floor, String warehouse, int tx, int ty) {
            this.benchId = benchId;
            this.floor = floor;
            this.warehouse = warehouse;
            this.tx = tx;
            this.ty = ty;
        }
    }

    public static class WarehouseWorkerState {
        public String status = "IDLE"; // IDLE, GOING_TO_DOCK, RETURNING_TO_SHELF, WALKING_HOME
        public int homeX = 18;
        public int homeY = 23;
        public int tx = 18;
        public int ty = 23;
        public String carryingOrderId;
        public int targetDockSlot = -1;
        public String targetShelfCode;
        public int phaseProgress = 0; // 0..100
    }

    public static class EwasteBinState {
        public List<String> serials = new ArrayList<>();
        public int capacity = 12;
        public int triggerThreshold = 6;
        public int tx = 36;
        public int ty = 27;
    }

    public static class EwasteWorkerState {
        public String status = "IDLE"; // IDLE, GOING_TO_SHELF, CARRYING_TO_BIN, RETURNING_HOME
        public int homeX = 19;
        public int homeY = 23;
        public String carryingSerial;
        public String targetShelfCode;
        public int phaseProgress = 0; // 0..100
    }

    public static class CartUnit {
        public String cartId;
        public String label;
        public String color;
        public String floor = "B1";
        public int tx = 20;
        public int ty = 20;
        public String pushedByPlayerId;
        public List<String> serials = new ArrayList<>();
        public List<String> deviceIds = new ArrayList<>();

        public CartUnit() {}

        public CartUnit(String cartId, String label, String color, String floor, int tx, int ty) {
            this.cartId = cartId;
            this.label = label;
            this.color = color;
            this.floor = floor;
            this.tx = tx;
            this.ty = ty;
        }
    }

    public static class EwasteCollectorState {
        public String status = "IDLE"; // IDLE, ARRIVING, LOADING, LEAVING
        public int phaseProgress = 0; // 0..100
    }

    public static class MacEntry {
        public String mac;
        public String portId;
        public int vlanId = 1;
        public long lastSeenTick;

        public MacEntry() {}

        public MacEntry(String mac, String portId, int vlanId, long lastSeenTick) {
            this.mac = mac;
            this.portId = portId;
            this.vlanId = vlanId;
            this.lastSeenTick = lastSeenTick;
        }
    }

    public static class ArpEntry {
        public String ip;
        public String mac;
        public String iface;
        public long lastSeenTick;

        public ArpEntry() {}

        public ArpEntry(String ip, String mac, String iface, long lastSeenTick) {
            this.ip = ip;
            this.mac = mac;
            this.iface = iface;
            this.lastSeenTick = lastSeenTick;
        }
    }

    public static class RouteEntry {
        public String networkCidr;
        public String nextHop;
        public String outIface;
        public String type; // CONNECTED | STATIC

        public RouteEntry() {}

        public RouteEntry(String networkCidr, String nextHop, String outIface, String type) {
            this.networkCidr = networkCidr;
            this.nextHop = nextHop;
            this.outIface = outIface;
            this.type = type;
        }
    }

    public record TraceResult(
            boolean success,
            String statusCode, // OK, NO_POWER, NO_LINK, DNS_FAIL, NO_ROUTE, FIREWALL_BLOCK, PORT_CLOSED
            String message,
            String resolvedIp,
            List<String> hops,
            int latencyMs
    ) {}
}
