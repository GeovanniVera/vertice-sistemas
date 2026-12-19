package com.vertice.sistemas.core;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vertice.sistemas.engine.network.BackupEngine;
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
                broadcastStatePatch(room);
            }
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
