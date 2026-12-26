package com.vertice.sistemas.persistence;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "game_rooms")
public class RoomEntity {

    @Id
    @Column(name = "room_code", nullable = false, length = 32)
    private String roomCode;

    @Column(name = "scenario_id", nullable = false, length = 64)
    private String scenarioId;

    @Column(name = "owner_user_id", length = 64)
    private String ownerUserId;

    @Column(name = "owner_username", length = 64)
    private String ownerUsername;

    @Column(name = "seed", nullable = false)
    private long seed;

    @Column(name = "tick_count", nullable = false)
    private long tickCount;

    @Column(name = "state_json", nullable = false, columnDefinition = "TEXT")
    private String stateJson;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public RoomEntity() {}

    public RoomEntity(String roomCode, String scenarioId, String ownerUserId, String ownerUsername, long seed, long tickCount, String stateJson, Instant updatedAt) {
        this.roomCode = roomCode;
        this.scenarioId = scenarioId;
        this.ownerUserId = ownerUserId;
        this.ownerUsername = ownerUsername;
        this.seed = seed;
        this.tickCount = tickCount;
        this.stateJson = stateJson;
        this.updatedAt = updatedAt;
    }

    public String getRoomCode() { return roomCode; }
    public void setRoomCode(String roomCode) { this.roomCode = roomCode; }

    public String getScenarioId() { return scenarioId; }
    public void setScenarioId(String scenarioId) { this.scenarioId = scenarioId; }

    public String getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(String ownerUserId) { this.ownerUserId = ownerUserId; }

    public String getOwnerUsername() { return ownerUsername; }
    public void setOwnerUsername(String ownerUsername) { this.ownerUsername = ownerUsername; }

    public long getSeed() { return seed; }
    public void setSeed(long seed) { this.seed = seed; }

    public long getTickCount() { return tickCount; }
    public void setTickCount(long tickCount) { this.tickCount = tickCount; }

    public String getStateJson() { return stateJson; }
    public void setStateJson(String stateJson) { this.stateJson = stateJson; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
