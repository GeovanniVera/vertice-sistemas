package com.vertice.sistemas.core;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vertice.sistemas.engine.network.BackupEngine;
import com.vertice.sistemas.model.DeviceModel.AssetEvent;
import com.vertice.sistemas.model.DeviceModel.AssetTrace;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.Faceplate;
import com.vertice.sistemas.model.DeviceModel.FaceplatePort;
import com.vertice.sistemas.model.DeviceModel.HardwareComponent;
import com.vertice.sistemas.model.DeviceModel.PduUnit;
import com.vertice.sistemas.model.DeviceModel.PlayerInventory;
import com.vertice.sistemas.model.DeviceModel.UpsBatterySlot;
import com.vertice.sistemas.model.DeviceModel.UpsOutlet;
import com.vertice.sistemas.model.DeviceModel.UpsUnit;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.engine.os.OsEngine;
import com.vertice.sistemas.bridge.ScenarioFactory;
import com.vertice.sistemas.engine.network.SiemEngine;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.persistence.RoomEntity;
import com.vertice.sistemas.persistence.RoomRepository;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.io.IOException;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Central registry of active GameRooms, authoritative TickClock loop,
 * periodic PostgreSQL snapshot persistence, and graceful shutdown saving.
 */
@Service
public class RoomRegistry {

    private static final Logger log = LoggerFactory.getLogger(RoomRegistry.class);

    private final Map<String, GameRoom> activeRooms = new ConcurrentHashMap<>();
    private final Map<String, String> lastTickSnapshots = new ConcurrentHashMap<>();
    private final RoomRepository roomRepository;
    private final ScenarioFactory scenarioFactory;
    private final NetworkEngine networkEngine;
    private final OsEngine osEngine;
    private final MonitoringEngine monitoringEngine;
    private final HardwareEngine hardwareEngine;
    private final BackupEngine backupEngine;
    private final SiemEngine siemEngine;
    private final StoreInventoryEngine storeInventoryEngine;
    private final ObjectMapper objectMapper;

    @Value("${vertice.simulation.snapshot-interval-ticks:20}")
    private int snapshotIntervalTicks;

    public RoomRegistry(RoomRepository roomRepository,
                        ScenarioFactory scenarioFactory,
                        NetworkEngine networkEngine,
                        OsEngine osEngine,
                        MonitoringEngine monitoringEngine,
                        HardwareEngine hardwareEngine,
                        BackupEngine backupEngine,
                        SiemEngine siemEngine,
                        StoreInventoryEngine storeInventoryEngine,
                        ObjectMapper objectMapper) {
        this.roomRepository = roomRepository;
        this.scenarioFactory = scenarioFactory;
        this.networkEngine = networkEngine;
        this.osEngine = osEngine;
        this.monitoringEngine = monitoringEngine;
        this.hardwareEngine = hardwareEngine;
        this.backupEngine = backupEngine;
        this.siemEngine = siemEngine;
        this.storeInventoryEngine = storeInventoryEngine;
        this.objectMapper = objectMapper;
    }

    public GameRoom createRoom(String requestedCode, String scenarioId, Long requestedSeed) {
        return createRoom(requestedCode, scenarioId, requestedSeed, null, null);
    }

    public GameRoom createRoom(String requestedCode, String scenarioId, Long requestedSeed, String ownerUserId, String ownerUsername) {
        String code = (requestedCode != null && !requestedCode.isBlank())
                ? requestedCode.trim().toUpperCase(Locale.ROOT)
                : generateRoomCode();
        long seed = requestedSeed != null ? requestedSeed : System.currentTimeMillis();
        WorldState worldState = scenarioFactory.createWorld(code, scenarioId, seed);
        GameRoom room = new GameRoom(code, worldState, ownerUserId, ownerUsername);
        activeRooms.put(code, room);
        persistRoom(room);
        return room;
    }

    public List<RoomEntity> listSavesForUser(String userId) {
        if (userId == null || userId.isBlank()) return List.of();
        return roomRepository.findByOwnerUserIdOrderByUpdatedAtDesc(userId);
    }

    public Optional<GameRoom> getOrLoadRoom(String roomCode) {
        if (roomCode == null || roomCode.isBlank()) {
            return Optional.empty();
        }
        String normalized = roomCode.trim().toUpperCase(Locale.ROOT);
        GameRoom inMemory = activeRooms.get(normalized);
        if (inMemory != null) {
            return Optional.of(inMemory);
        }
        return roomRepository.findById(normalized).map(entity -> {
            try {
                WorldState loaded = objectMapper.readValue(entity.getStateJson(), WorldState.class);
                migrateWorldIfNeeded(loaded);
                networkEngine.recomputeL1Links(loaded);
                GameRoom room = new GameRoom(normalized, loaded, entity.getOwnerUserId(), entity.getOwnerUsername());
                activeRooms.put(normalized, room);
                log.info("Loaded room {} from PostgreSQL at tick {}", normalized, loaded.tickCount);
                return room;
            } catch (JsonProcessingException e) {
                log.error("Failed to deserialize room {}", normalized, e);
                return null;
            }
        });
    }

    private void migrateWorldIfNeeded(WorldState state) {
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
    }

    private void migrateLegacyUpsAndPduIfNeeded(WorldState state) {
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
                    swCore.interfaces.put(pid, new com.vertice.sistemas.model.DeviceModel.NetInterface(
                            pid, "FRONT", "COPPER_RJ45", false,
                            String.format("02:1A:00:00:00:%02x", i), null, null, null));
                }
            }
            for (int i = 1; i <= 8; i++) {
                String sid = "sfp" + i;
                if (!swCore.interfaces.containsKey(sid)) {
                    swCore.interfaces.put(sid, new com.vertice.sistemas.model.DeviceModel.NetInterface(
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
                    router06.interfaces.put(eid, new com.vertice.sistemas.model.DeviceModel.NetInterface(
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
            fw01.interfaces.put("wan0", new com.vertice.sistemas.model.DeviceModel.NetInterface("wan0", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:00", null, null, null));
            fw01.interfaces.put("lan0", new com.vertice.sistemas.model.DeviceModel.NetInterface("lan0", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:01", null, null, null));
            fw01.interfaces.put("opt1", new com.vertice.sistemas.model.DeviceModel.NetInterface("opt1", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:02", null, null, null));
            fw01.interfaces.put("opt2", new com.vertice.sistemas.model.DeviceModel.NetInterface("opt2", "FRONT", "COPPER_RJ45", false, "02:00:00:00:09:03", null, null, null));
            state.devices.put("FW-01", fw01);

            com.vertice.sistemas.model.DeviceModel.RackModel rackB1 = state.racks != null ? state.racks.get("RACK-B1") : null;
            if (rackB1 != null && rackB1.slots != null) {
                rackB1.slots.stream().filter(s -> s.uPosition == 9 && s.deviceId == null).findFirst().ifPresent(s -> s.deviceId = "FW-01");
            }
            if (state.pduUnits != null && state.pduUnits.get("PDU-B1-01") != null) {
                state.pduUnits.get("PDU-B1-01").connectOutlet("c5", "FW-01");
            }
            networkEngine.connectCable(state, "FW-01", "lan0", "ROUTER-06", "eth1");
        }
    }

    private void migrateLegacyRacksIfNeeded(WorldState state) {
        if (state.racks != null && !state.racks.isEmpty()) return;
        if (state.racks == null) state.racks = new LinkedHashMap<>();

        com.vertice.sistemas.model.DeviceModel.RackModel rackB1 = new com.vertice.sistemas.model.DeviceModel.RackModel("RACK-B1", "MDF Principal (24U)", "B1", 24);
        com.vertice.sistemas.model.DeviceModel.RackModel rackP1 = new com.vertice.sistemas.model.DeviceModel.RackModel("RACK-P1", "IDF Piso 1 (12U)", "P1", 12);
        com.vertice.sistemas.model.DeviceModel.RackModel rackP2 = new com.vertice.sistemas.model.DeviceModel.RackModel("RACK-P2", "IDF Piso 2 (12U)", "P2", 12);
        com.vertice.sistemas.model.DeviceModel.RackModel rackP3 = new com.vertice.sistemas.model.DeviceModel.RackModel("RACK-P3", "IDF Piso 3 (12U)", "P3", 12);
        state.racks.put("RACK-B1", rackB1);
        state.racks.put("RACK-P1", rackP1);
        state.racks.put("RACK-P2", rackP2);
        state.racks.put("RACK-P3", rackP3);

        for (com.vertice.sistemas.model.DeviceModel.DeviceState dev : state.devices.values()) {
            if ("pc".equals(dev.type) || !"INSTALLED".equals(dev.mountingState)) continue;
            String fl = dev.floor != null ? dev.floor : "B1";
            com.vertice.sistemas.model.DeviceModel.RackModel r = state.racks.getOrDefault("RACK-" + fl, rackB1);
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

    @Scheduled(fixedRateString = "#{1000 / ${vertice.simulation.tick-rate-hz:2}}")
    public void tickAllRooms() {
        for (GameRoom room : activeRooms.values()) {
            if (room.getPlayerCount() == 0) {
                continue; // Auto-pause TickClock when 0 players connected
            }
            synchronized (room) {
                WorldState state = room.getWorldState();
                if (state.paused) {
                    continue;
                }
                state.tickCount++;
                osEngine.tick(state);
                hardwareEngine.tick(state);
                networkEngine.tick(state);
                backupEngine.tick(state);
                storeInventoryEngine.tick(state);
                siemEngine.tick(state);
                monitoringEngine.tick(state);

                if (snapshotIntervalTicks > 0 && state.tickCount % snapshotIntervalTicks == 0) {
                    persistRoom(room);
                }
                String sig = computeRoomStateSignature(room);
                String prevSig = lastTickSnapshots.get(room.getRoomCode());
                if (sig == null || !sig.equals(prevSig)) {
                    if (sig != null) {
                        lastTickSnapshots.put(room.getRoomCode(), sig);
                    }
                    broadcastStatePatch(room);
                }
            }
        }
    }

    private String computeRoomStateSignature(GameRoom room) {
        WorldState state = room.getWorldState();
        long savedTick = state.tickCount;
        try {
            state.tickCount = 0;
            Map<String, Object> sigMap = new LinkedHashMap<>();
            sigMap.put("state", state);
            sigMap.put("locks", room.getLockManager().getAllLocks());
            sigMap.put("players", room.getPlayerSummaries());
            return objectMapper.writeValueAsString(sigMap);
        } catch (JsonProcessingException e) {
            return null;
        } finally {
            state.tickCount = savedTick;
        }
    }

    public void persistRoom(GameRoom room) {
        try {
            WorldState state = room.getWorldState();
            String json = objectMapper.writeValueAsString(state);
            RoomEntity entity = new RoomEntity(
                    room.getRoomCode(),
                    state.scenarioId,
                    room.getOwnerUserId(),
                    room.getOwnerUsername(),
                    state.seed,
                    state.tickCount,
                    json,
                    Instant.now()
            );
            roomRepository.save(entity);
        } catch (Exception e) {
            log.error("Error persisting snapshot for room {}", room.getRoomCode(), e);
        }
    }

    public void broadcastStatePatch(GameRoom room) {
        Map<String, Object> msg = new LinkedHashMap<>();
        msg.put("type", "STATE_PATCH");
        msg.put("state", room.getWorldState());
        msg.put("locks", room.getLockManager().getAllLocks());
        msg.put("players", room.getPlayerSummaries());
        String payload;
        try {
            payload = objectMapper.writeValueAsString(msg);
        } catch (JsonProcessingException e) {
            return;
        }
        String sig = computeRoomStateSignature(room);
        if (sig != null) {
            lastTickSnapshots.put(room.getRoomCode(), sig);
        }
        TextMessage textMessage = new TextMessage(payload);
        for (GameRoom.PlayerConnection conn : room.getPlayers().values()) {
            WebSocketSession session = conn.session();
            if (session.isOpen()) {
                try {
                    synchronized (session) {
                        session.sendMessage(textMessage);
                    }
                } catch (IOException e) {
                    log.debug("Failed sending STATE_PATCH to session {}", session.getId());
                }
            }
        }
    }

    @PreDestroy
    public void onGracefulShutdown() {
        log.info("Graceful shutdown: persisting {} active room(s) to PostgreSQL...", activeRooms.size());
        for (GameRoom room : activeRooms.values()) {
            persistRoom(room);
        }
    }

    private String generateRoomCode() {
        String chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        Random r = new Random();
        StringBuilder sb = new StringBuilder("VRT-");
        for (int i = 0; i < 4; i++) {
            sb.append(chars.charAt(r.nextInt(chars.length())));
        }
        return sb.toString();
    }
}
