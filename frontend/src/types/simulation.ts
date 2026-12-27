export interface NetInterface {
  portId: string;
  side?: 'FRONT' | 'REAR';
  media?: 'COPPER_RJ45' | 'COPPER_IDC110' | 'FIBER_LC' | 'POWER_AC' | 'LOGICAL_VLAN';
  hasSfpModule?: boolean;
  mac: string;
  ip: string | null;
  subnetMask: string;
  gateway: string | null;
  dnsServer: string | null;
  connectedDeviceId: string | null;
  connectedPortId: string | null;
  linkUp: boolean;
  cableAttached?: boolean;
  switchportMode?: 'ACCESS' | 'TRUNK';
  accessVlan?: number;
  allowedVlans?: string;
  stpState?: 'FORWARDING' | 'BLOCKING';
  vlanId?: number;
  adminUp?: boolean;
}

export interface ArpEntry {
  ip: string;
  mac: string;
  iface: string;
  lastSeenTick: number;
}

export interface RouteEntry {
  networkCidr: string;
  nextHop: string;
  outIface: string;
  type: string;
}

export interface MacEntry {
  mac: string;
  portId: string;
  vlanId: number;
  lastSeenTick: number;
}

export interface ServiceState {
  name: string;
  port: number;
  protocol: string;
  active: boolean;
  ramMb: number;
  tlsEnabled?: boolean;
  certSubject?: string | null;
  certValid?: boolean;
}

export interface DnsRecord {
  domain: string;
  ip: string | null;
  type?: 'A' | 'CNAME' | string;
  target?: string | null;
  ttl?: number;
}

export interface SessionEntry {
  sessionId: string;
  protocol: string;
  srcIp: string;
  srcPort: number;
  dstIp: string;
  dstPort: number;
  state: string;
  startedTick: number;
}

export interface FirewallRule {
  id: string;
  action: 'ALLOW' | 'DENY';
  sourceCidr: string;
  dstCidr?: string;
  port: number;
  protocol: string;
  direction?: string;
  zone?: string;
}

export interface NatRule {
  id: string;
  type: 'SNAT' | 'MASQUERADE' | 'DNAT' | string;
  srcCidr: string;
  outIface: string;
  translatedIp: string;
  originalPort: number;
  translatedPort: number;
}

export interface DhcpPool {
  poolId: string;
  vlanId: number;
  networkCidr: string;
  rangeStart: string;
  rangeEnd: string;
  gateway: string;
  dnsServer: string;
  leases: Record<string, string>;
}

export interface HardwareComponent {
  slot: string;
  serial: string;
  modelName: string;
  health: number;
  capacityValue: number;
  level?: number;
  parentSlot?: string | null;
  watts?: number;
}

export interface UsbMount {
  serial: string;
  name: string;
  iso: string;
}

export interface BiosState {
  bootOrder: string[];
  usbInserted: string | null;
  usbSerial?: string | null;
  usbPort?: string | null;
  usbPorts?: Record<string, UsbMount>;
  systemDate: string;
  cmosBatteryOk: boolean;
  acPowerRecovery: 'off' | 'on' | 'last';
  postStatus: string;
  osInstalled: boolean;
  osRunning: boolean;
}

export interface StorageBay {
  bayIndex: number;
  slotState: 'BLANK' | 'EMPTY' | 'OCCUPIED';
  latchState: 'LOCKED' | 'OPEN' | 'PULLED';
  diskSerial?: string | null;
  diskModel?: string | null;
  diskHealth: number;
  capacityGb: number;
}

export interface DeviceState {
  deviceId: string;
  name: string;
  type: 'router' | 'switch' | 'firewall' | 'server' | 'pc' | 'patch_panel' | 'odf';
  floor: string;
  department: string;
  tx?: number;
  ty?: number;
  mountingState: 'INSTALLED' | 'IN_HANDS' | 'ON_WORKBENCH';
  rackId?: string | null;
  rackUnits?: number;
  osMode: 'server' | 'desktop' | 'firmware' | 'passive';
  macTable?: Record<string, MacEntry>;
  arpTable?: Record<string, ArpEntry>;
  routingTable?: RouteEntry[];
  activeSessions?: SessionEntry[];
  hostname: string;
  powered: boolean;
  powerSwitch?: boolean;
  psuSwitch?: boolean;
  hasPower?: boolean;
  pduConnected: boolean;
  powerBoxId?: string | null;
  powerBreakerId?: string | null;
  psuAOn?: boolean;
  psuBOn?: boolean;
  vgaConnected: boolean;
  cpuLoadPct: number;
  ramUsedMb: number;
  ramTotalMb: number;
  diskTotalGb: number;
  diskUsedGb: number;
  cpuTempC: number;
  thermalThresholdC: number;
  throttling: boolean;
  components: Record<string, HardwareComponent>;
  internalCables?: string[];
  requireInternalCables?: boolean;
  storageBays?: StorageBay[];
  bios: BiosState;
  interfaces: Record<string, NetInterface>;
  services: Record<string, ServiceState>;
  firewallRules: FirewallRule[];
  natRules?: NatRule[];
  dhcpPools?: DhcpPool[];
}

export interface Alert {
  alertId: string;
  deviceId: string;
  severity: 'INFO' | 'WARN' | 'CRITICAL';
  code: string;
  message: string;
  active: boolean;
  tick: number;
}

export interface MetricSample {
  deviceId: string;
  tick: number;
  cpuLoadPct: number;
  ramUsedMb: number;
  cpuTempC: number;
  linkHealthy: boolean;
  activeClients: number;
}

export interface TicketState {
  ticketId: string;
  title: string;
  description: string;
  department: string;
  status: 'ACTIVO' | 'RESUELTO';
  rewardMxn: number;
  ventasReachableCount: number;
  ventasTotalCount: number;
}

export interface BackupJob {
  jobId: string;
  sourceDeviceId: string;
  targetNasId: string;
  category: 'sql' | 'system';
  scheduleCron: string;
  retentionCount: number;
  estimatedSizeGb: number;
  lastStatus: string;
  lastRunTick: number;
}

export interface BackupSnapshot {
  snapshotId: string;
  jobId: string;
  sourceDeviceId: string;
  category: 'sql' | 'system';
  createdAtTick: number;
  systemDate: string;
  sizeGb: number;
  savedAppRecordCount: number;
}

export interface SiemLogEntry {
  sourceDeviceId: string;
  logFile: string;
  timestamp: string;
  message: string;
}

export interface SiemIncident {
  incidentId: string;
  ruleCode: string;
  severity: string;
  sourceDeviceId: string;
  summary: string;
  tick: number;
}

export interface CatalogItem {
  sku: string;
  name: string;
  slot: string;
  unitPrice: number;
  sizeCategory: string;
  capacityValue: number;
}

export interface LedgerEntry {
  entryId: string;
  tick: number;
  amount: number;
  category: string;
  referenceId: string;
  note: string;
}

export interface StoreOrder {
  orderId: string;
  items?: Array<{ sku: string; name: string; qty: number; unitPrice: number }>;
  totalMxn: number;
  status: 'PAGADO' | 'EN_TRANSITO' | 'ENTREGADO_ANDEN' | 'RECOGIDO_ANDEN' | 'ENTREGADO_ALMACEN';
  dockSlot?: number;
  createdAtTick: number;
  deliverAtTick: number;
  deliveryLocation: string;
}

export interface AssetEvent {
  tick: number;
  type: string;
  actor: string;
  location: string;
  note: string;
}

export interface AssetTrace {
  serial: string;
  sku: string;
  name: string;
  slot: string;
  capacityValue: number;
  orderId: string;
  status: string;
  currentLocation: string;
  shelfCode?: string;
  shelfLevel?: number;
  shelfSlot?: number;
  health?: number;
  markedForDisposal?: boolean;
  history: AssetEvent[];
}

export interface CartUnit {
  cartId: string;
  label: string;
  color: string;
  floor: 'B1' | 'P1' | 'P2' | 'P3';
  tx: number;
  ty: number;
  pushedByPlayerId?: string | null;
  serials: string[];
  deviceIds: string[];
}

export interface PlayerInventory {
  playerId: string;
  playerName: string;
  floor: 'B1' | 'P1' | 'P2' | 'P3';
  x: number;
  y: number;
  handsDeviceId: string | null;
  pushingCartId?: string | null;
  bagSerials: string[];
  cartSerials?: string[];
  cartDeviceIds?: string[];
  equippedAccessory?: string | null;
  accessories?: string[];
  activePrivileges?: KitPrivilege[];
}

export type KitPrivilege =
  | 'VIEW_CONDUITS'
  | 'VIEW_CONSTRUCTION_GRID'
  | 'VIEW_ELECTRICAL'
  | 'CABLE_CONNECT'
  | 'CABLE_DISCONNECT'
  | 'FACEPLATE_BUILD'
  | 'FACEPLATE_DISMANTLE'
  | 'FURNITURE_BUILD_DISMANTLE'
  | 'BREAKER_OPERATE'
  | 'WORKBENCH_REPAIR';

export interface WorkbenchState {
  assemblySlotDeviceId: string | null;
  partsTraySerials: string[];
}

export type FaceplateStatus =
  | 'EMPTY_WALL'
  | 'CUT_OPEN'
  | 'CABLE_PULLED'
  | 'PUNCH_DOWN'
  | 'INSTALLED';

export interface FaceplatePort {
  portId: string;
  deviceId: string | null;
  connectedTo: string | null;
  cableHealth: number;
  trunkFaceplateId: string | null;
  trunkPortId: string | null;
  directSwitchWarning?: boolean;
  cableAttached?: boolean;
}

export interface RackUnitSlot {
  uPosition: number;
  deviceId: string | null;
}

export interface RackModel {
  rackId: string;
  label: string;
  floor: string;
  totalUnits: number;
  slots: RackUnitSlot[];
}

export interface Faceplate {
  faceplateId: string;
  label: string;
  role: 'department' | 'rack';
  floor: string;
  tx: number;
  ty: number;
  status: FaceplateStatus;
  serial: string | null;
  wiringStandard?: string;
  ports: Record<string, FaceplatePort>;
}

export interface PendingCable {
  fromKind: 'faceplate_port' | 'pc' | 'rack_faceplate_port' | 'patch_panel' | 'wall_trunk';
  faceplateId?: string;
  portId?: string;
  deviceId?: string;
  label: string;
  mode?: 'disconnecting' | 'connecting';
}

export interface PendingUsb {
  serial: string;
  name: string;
  iso: string;
}

export interface L1LinkPath {
  linkId: string;
  fromDeviceId: string;
  fromPortId: string;
  toDeviceId: string;
  toPortId: string;
  media: 'COPPER_RJ45' | 'FIBER_LC' | string;
  status: 'LINK_UP' | 'LINK_DOWN' | 'DISCONNECTED';
  hops: string[];
  practiceWarning?: string | null;
  note?: string | null;
}

export interface PowerLinkEdge {
  linkId: string;
  fromId: string;
  fromPort: string;
  toId: string;
  toPort: string;
  energized: boolean;
  note?: string | null;
}

export interface WorkbenchSlot {
  benchId: string;
  floor: string;
  warehouse: string;
  tx: number;
  ty: number;
}

export interface WorldState {
  roomCode: string;
  scenarioId: string;
  seed: number;
  tickCount: number;
  paused: boolean;
  balanceMxn: number;
  devices: Record<string, DeviceState>;
  carts?: Record<string, CartUnit>;
  alerts: Alert[];
  metrics: Record<string, MetricSample>;
  activeTicket: TicketState | null;
  dnsRecords?: DnsRecord[];
  eventLog: string[];
  appRecordCount: number;
  backupJobs: BackupJob[];
  snapshots: BackupSnapshot[];
  siemLogs: SiemLogEntry[];
  siemIncidents: SiemIncident[];
  ledger: LedgerEntry[];
  storeOrders: StoreOrder[];
  warehouseWorker?: {
    status: 'IDLE' | 'GOING_TO_DOCK' | 'RETURNING_TO_SHELF' | 'WALKING_HOME';
    homeX: number;
    homeY: number;
    tx: number;
    ty: number;
    carryingOrderId?: string;
    targetDockSlot: number;
    targetShelfCode?: string;
    phaseProgress: number;
  };
  ewasteBin?: {
    serials: string[];
    capacity: number;
    triggerThreshold: number;
    tx: number;
    ty: number;
  };
  ewasteWorker?: {
    status: 'IDLE' | 'GOING_TO_SHELF' | 'CARRYING_TO_BIN' | 'RETURNING_HOME';
    homeX: number;
    homeY: number;
    carryingSerial?: string;
    targetShelfCode?: string;
    phaseProgress: number;
  };
  ewasteCollector?: {
    status: 'IDLE' | 'ARRIVING' | 'LOADING' | 'LEAVING';
    phaseProgress: number;
  };
  assetTraces: Record<string, AssetTrace>;
  playerInventories: Record<string, PlayerInventory>;
  workbench: WorkbenchState;
  faceplates?: Record<string, Faceplate>;
  breakerBoxes?: Record<string, BreakerBox>;
  upsUnits?: Record<string, UpsUnit>;
  pduUnits?: Record<string, PduUnit>;
  desks?: Record<string, WorkstationDesk>;
  workbenches?: Record<string, WorkbenchSlot>;
  racks?: Record<string, RackModel>;
  l1Links?: L1LinkPath[];
  powerLinks?: PowerLinkEdge[];
}

export interface WorkstationDesk {
  deskId: string;
  floor: 'B1' | 'P1' | 'P2' | 'P3';
  department: string;
  tx: number;
  ty: number;
  deviceId: string | null;
  hasMonitor?: boolean;
  hasPeripherals?: boolean;
  monitorAcConnected?: boolean;
  keyboardUsbPort?: string | null;
  mouseUsbPort?: string | null;
}

export type BreakerStatus = 'ON' | 'TRIPPED' | 'BURNED' | 'OFF';

export interface BreakerSlot {
  slotId: string;
  label: string;
  rowY: number;
  status: BreakerStatus;
  loadWatts: number;
  maxWatts: number;
  amperage?: number;
  position?: 'LEFT' | 'RIGHT';
  loadAmps?: number;
}

export interface BreakerBox {
  boxId: string;
  label: string;
  floor: 'B1' | 'P1' | 'P2' | 'P3';
  room: string;
  tx: number;
  ty: number;
  parentBoxId?: string | null;
  parentBreakerId?: string | null;
  mainSwitchOn: boolean;
  breakers: Record<string, BreakerSlot>;
}

export type UpsStatus = 'ONLINE' | 'ON_BATTERY' | 'CRITICAL' | 'FAULT' | 'OFF';

export interface UpsOutlet {
  outletId: string;
  group: string;
  connectedDeviceId?: string | null;
}

export interface UpsBatterySlot {
  slotIndex: number;
  serial?: string | null;
  status: 'CONNECTED' | 'DISCONNECTED' | 'EMPTY';
  health: number;
}

export interface UpsUnit {
  upsId: string;
  label: string;
  floor: 'B1' | 'P1' | 'P2' | 'P3';
  room: string;
  tx: number;
  ty: number;
  rackId?: string | null;
  startU?: number;
  rackUnits?: number;
  capacityVa?: number;
  maxWatts?: number;
  inputBreakerId?: string | null;
  manualOff?: boolean;
  internalBreakerTripped?: boolean;
  outlets?: UpsOutlet[];
  batteries?: UpsBatterySlot[];
  batteryPct: number;
  capacityWh?: number;
  loadWatts?: number;
  status: UpsStatus;
  connectedBoxId: string;
  connectedBreakerId: string;
}

export interface PduOutlet {
  outletId: string;
  connectedDeviceId?: string | null;
}

export interface PduUnit {
  pduId: string;
  label: string;
  floor: 'B1' | 'P1' | 'P2' | 'P3';
  rackId?: string | null;
  startU?: number;
  maxWatts: number;
  loadWatts: number;
  powerOn: boolean;
  tripped: boolean;
  sourceType: 'UPS' | 'BREAKER' | 'NONE';
  sourceRef?: string | null;
  outlets?: PduOutlet[];
}

export interface LockInfo {
  deviceId: string;
  playerId: string;
  playerName: string;
  acquiredAtTick: number;
}

export interface PlayerSummary {
  playerId: string;
  playerName: string;
}
