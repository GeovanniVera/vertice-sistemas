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
import com.vertice.sistemas.engine.network.L2L3Engine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.engine.os.OsEngine;
import com.vertice.sistemas.bridge.ScenarioFactory;
import com.vertice.sistemas.engine.network.SiemEngine;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.persistence.RoomEntity;
import com.vertice.sistemas.persistence.RoomRepository;
import com.vertice.sistemas.ws.RoomSessionRegistry;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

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
    private final RoomRepository roomRepository;
    private final ScenarioFactory scenarioFactory;
    private final NetworkEngine networkEngine;
    private final L2L3Engine l2l3Engine;
    private final OsEngine osEngine;
    private final MonitoringEngine monitoringEngine;
    private final HardwareEngine hardwareEngine;
    private final BackupEngine backupEngine;
    private final SiemEngine siemEngine;
    private final StoreInventoryEngine storeInventoryEngine;
    private final RoomSessionRegistry roomSessionRegistry;
    private final ObjectMapper objectMapper;

    @Value("${vertice.simulation.snapshot-interval-ticks:20}")
    private int snapshotIntervalTicks;

    public RoomRegistry(RoomRepository roomRepository,
                        ScenarioFactory scenarioFactory,
                        NetworkEngine networkEngine,
                        L2L3Engine l2l3Engine,
                        OsEngine osEngine,
                        MonitoringEngine monitoringEngine,
                        HardwareEngine hardwareEngine,
                        BackupEngine backupEngine,
                        SiemEngine siemEngine,
                        StoreInventoryEngine storeInventoryEngine,
                        RoomSessionRegistry roomSessionRegistry,
                        ObjectMapper objectMapper) {
        this.roomRepository = roomRepository;
        this.scenarioFactory = scenarioFactory;
        this.networkEngine = networkEngine;
        this.l2l3Engine = l2l3Engine;
        this.osEngine = osEngine;
        this.monitoringEngine = monitoringEngine;
        this.hardwareEngine = hardwareEngine;
        this.backupEngine = backupEngine;
        this.siemEngine = siemEngine;
        this.storeInventoryEngine = storeInventoryEngine;
        this.roomSessionRegistry = roomSessionRegistry;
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
                WorldStateMigrator.migrateWorldIfNeeded(loaded, networkEngine);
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

    @Scheduled(fixedRateString = "#{1000 / ${vertice.simulation.tick-rate-hz:2}}")
    public void tickAllRooms() {
        record PendingSave(GameRoom room, RoomEntity entity, long revision) {}
        List<PendingSave> pendingSaves = new ArrayList<>();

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
                boolean l1WasDirty = state.l1Dirty;
                networkEngine.tick(state);
                if (l1WasDirty) {
                    l2l3Engine.recomputeStp(state);
                }
                backupEngine.tick(state);
                storeInventoryEngine.tick(state);
                siemEngine.tick(state);
                monitoringEngine.tick(state);

                long tickHash = computeTickStateHash(room);
                if (room.isDirty() || tickHash != room.getLastTickHash()) {
                    room.markDirty();
                    broadcastStatePatch(room, tickHash);
                }

                if (snapshotIntervalTicks > 0 && state.tickCount % snapshotIntervalTicks == 0 && room.needsPersist()) {
                    RoomEntity entity = buildSnapshotEntity(room);
                    if (entity != null) {
                        pendingSaves.add(new PendingSave(room, entity, room.getStateRevision()));
                    }
                }
            }
        }

        // Persist snapshots outside synchronized(room) blocks to avoid holding room locks during DB I/O
        for (PendingSave save : pendingSaves) {
            try {
                roomRepository.save(save.entity());
                save.room().markPersisted(save.revision());
            } catch (Exception e) {
                log.error("Error persisting snapshot for room {}", save.room().getRoomCode(), e);
            }
        }
    }

    /**
     * Lightweight, allocation-free structural hash of mutable simulation state
     * so idle ticks do not serialize the entire WorldState to JSON.
     */
    private long computeTickStateHash(GameRoom room) {
        WorldState state = room.getWorldState();
        long h = 17L;
        h = 31L * h + Boolean.hashCode(state.paused);
        h = 31L * h + Double.doubleToLongBits(state.balanceMxn);
        h = 31L * h + (state.alerts != null ? state.alerts.size() : 0);
        h = 31L * h + (state.l1Links != null ? state.l1Links.size() : 0);
        h = 31L * h + (state.storeOrders != null ? state.storeOrders.size() : 0);
        h = 31L * h + (state.siemLogs != null ? state.siemLogs.size() : 0);
        h = 31L * h + (state.snapshots != null ? state.snapshots.size() : 0);
        h = 31L * h + room.getPlayerCount();
        h = 31L * h + room.getLockManager().getAllLocks().size();
        if (state.devices != null) {
            h = 31L * h + state.devices.size();
            for (DeviceState dev : state.devices.values()) {
                h = 31L * h + Boolean.hashCode(dev.powered);
                h = 31L * h + Boolean.hashCode(dev.hasPower);
                h = 31L * h + Boolean.hashCode(dev.throttling);
                h = 31L * h + Double.doubleToLongBits(dev.cpuTempC);
                h = 31L * h + (dev.bios != null ? Boolean.hashCode(dev.bios.osRunning) : 0);
                if (dev.interfaces != null) {
                    for (var iface : dev.interfaces.values()) {
                        h = 31L * h + Boolean.hashCode(iface.linkUp);
                    }
                }
            }
        }
        if (state.upsUnits != null) {
            for (UpsUnit ups : state.upsUnits.values()) {
                h = 31L * h + Double.doubleToLongBits(ups.batteryPct);
                h = 31L * h + Objects.hashCode(ups.status);
                h = 31L * h + ups.loadWatts;
            }
        }
        if (state.breakerBoxes != null) {
            for (var box : state.breakerBoxes.values()) {
                h = 31L * h + Boolean.hashCode(box.mainSwitchOn);
                if (box.breakers != null) {
                    for (var br : box.breakers.values()) {
                        h = 31L * h + Objects.hashCode(br.status) + br.loadWatts;
                    }
                }
            }
        }
        return h;
    }

    private RoomEntity buildSnapshotEntity(GameRoom room) {
        try {
            WorldState state = room.getWorldState();
            String json = objectMapper.writeValueAsString(state);
            return new RoomEntity(
                    room.getRoomCode(),
                    state.scenarioId,
                    room.getOwnerUserId(),
                    room.getOwnerUsername(),
                    state.seed,
                    state.tickCount,
                    json,
                    Instant.now()
            );
        } catch (Exception e) {
            log.error("Error serializing snapshot for room {}", room.getRoomCode(), e);
            return null;
        }
    }

    public void persistRoom(GameRoom room) {
        RoomEntity entity;
        long revision;
        synchronized (room) {
            revision = room.getStateRevision();
            entity = buildSnapshotEntity(room);
        }
        if (entity != null) {
            try {
                roomRepository.save(entity);
                room.markPersisted(revision);
            } catch (Exception e) {
                log.error("Error persisting snapshot for room {}", room.getRoomCode(), e);
            }
        }
    }

    public void broadcastStatePatch(GameRoom room) {
        broadcastStatePatch(room, computeTickStateHash(room));
    }

    private void broadcastStatePatch(GameRoom room, long tickHash) {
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
        room.markBroadcasted(tickHash);
        for (GameRoom.PlayerConnection conn : room.getPlayers().values()) {
            try {
                roomSessionRegistry.sendText(conn.sessionId(), payload);
            } catch (IOException e) {
                log.debug("Failed sending STATE_PATCH to session {}", conn.sessionId());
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
