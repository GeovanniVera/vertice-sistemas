package com.vertice.sistemas.core;

import com.vertice.sistemas.model.DeviceModel.WorldState;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Authoritative multiplayer room instance holding WorldState, RNG, locks, and connected players.
 */
public class GameRoom {

    public record PlayerConnection(String playerId, String playerName, String sessionId) {}

    private final String roomCode;
    private String ownerUserId;
    private String ownerUsername;
    private WorldState worldState;
    private final SeededRng rng;
    private final DeviceLockManager lockManager = new DeviceLockManager();
    private final Map<String, PlayerConnection> players = new ConcurrentHashMap<>();
    private long stateRevision = 0;
    private long lastBroadcastRevision = -1;
    private long lastPersistedRevision = -1;
    private long lastTickHash = 0;

    public GameRoom(String roomCode, WorldState worldState, String ownerUserId, String ownerUsername) {
        this.roomCode = roomCode;
        this.worldState = worldState;
        this.ownerUserId = ownerUserId;
        this.ownerUsername = ownerUsername;
        this.rng = new SeededRng(worldState.seed);
    }

    public String getRoomCode() {
        return roomCode;
    }

    public String getOwnerUserId() {
        return ownerUserId;
    }

    public String getOwnerUsername() {
        return ownerUsername;
    }

    public synchronized WorldState getWorldState() {
        return worldState;
    }

    public SeededRng getRng() {
        return rng;
    }

    public DeviceLockManager getLockManager() {
        return lockManager;
    }

    public void markDirty() {
        stateRevision++;
    }

    public boolean isDirty() {
        return stateRevision != lastBroadcastRevision;
    }

    public long getLastTickHash() {
        return lastTickHash;
    }

    public void markBroadcasted(long tickHash) {
        this.lastBroadcastRevision = this.stateRevision;
        this.lastTickHash = tickHash;
    }

    public long getStateRevision() {
        return stateRevision;
    }

    public boolean needsPersist() {
        return stateRevision != lastPersistedRevision;
    }

    public void markPersisted(long revision) {
        this.lastPersistedRevision = revision;
    }

    public void addPlayer(String sessionId, String playerId, String playerName) {
        players.put(sessionId, new PlayerConnection(playerId, playerName, sessionId));
        worldState.playerInventories.computeIfAbsent(playerId,
                k -> new com.vertice.sistemas.model.DeviceModel.PlayerInventory(playerId, playerName));
        worldState.paused = false;
        markDirty();
    }

    public PlayerConnection removePlayer(String sessionId) {
        PlayerConnection removed = players.remove(sessionId);
        if (removed != null) {
            lockManager.releaseAllForPlayer(removed.playerId());
        }
        if (players.isEmpty()) {
            worldState.paused = true;
        }
        markDirty();
        return removed;
    }

    public int getPlayerCount() {
        return players.size();
    }

    public Map<String, PlayerConnection> getPlayers() {
        return players;
    }

    public List<Map<String, String>> getPlayerSummaries() {
        return players.values().stream()
                .map(p -> Map.of("playerId", p.playerId(), "playerName", p.playerName()))
                .toList();
    }
}
