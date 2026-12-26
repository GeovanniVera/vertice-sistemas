package com.vertice.sistemas.core;

import java.util.Collections;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Manages exclusive physical/interactive locks on devices in a multiplayer room
 * to prevent two players from mutating the same device simultaneously.
 */
public class DeviceLockManager {
    private final Map<String, LockInfo> locks = new ConcurrentHashMap<>();

    public record LockInfo(String deviceId, String playerId, String playerName, long acquiredAtTick) {}

    public synchronized boolean acquireLock(String deviceId, String playerId, String playerName, long tick) {
        LockInfo existing = locks.get(deviceId);
        if (existing != null && !existing.playerId().equals(playerId)) {
            return false;
        }
        locks.put(deviceId, new LockInfo(deviceId, playerId, playerName, tick));
        return true;
    }

    public synchronized boolean releaseLock(String deviceId, String playerId) {
        LockInfo existing = locks.get(deviceId);
        if (existing == null || !existing.playerId().equals(playerId)) {
            return false;
        }
        locks.remove(deviceId);
        return true;
    }

    public synchronized void releaseAllForPlayer(String playerId) {
        locks.entrySet().removeIf(entry -> entry.getValue().playerId().equals(playerId));
    }

    public LockInfo getLock(String deviceId) {
        return locks.get(deviceId);
    }

    public boolean isLockedByOther(String deviceId, String playerId) {
        LockInfo existing = locks.get(deviceId);
        return existing != null && !existing.playerId().equals(playerId);
    }

    public Map<String, LockInfo> getAllLocks() {
        return Collections.unmodifiableMap(locks);
    }
}
