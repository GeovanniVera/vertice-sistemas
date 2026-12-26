package com.vertice.sistemas.bridge;

import com.vertice.sistemas.core.DeviceLockManager;
import com.vertice.sistemas.model.DeviceModel.AssetTrace;
import com.vertice.sistemas.model.DeviceModel.PlayerInventory;
import com.vertice.sistemas.model.DeviceModel.WorldState;

import java.util.Map;

/**
 * Per-action execution context passed from GameBridge to modular DomainActionHandler implementations.
 */
public record ActionContext(
        WorldState state,
        DeviceLockManager lockManager,
        String playerId,
        String playerName,
        String action,
        Map<String, Object> payload,
        GameBridge bridge
) {
    public String str(String key) {
        if (payload == null) return "";
        Object val = payload.get(key);
        return val != null ? val.toString() : "";
    }

    public PlayerInventory inventory() {
        return bridge.getOrCreateInventory(state, playerId, playerName);
    }

    public String placeUnmountedFurniture(PlayerInventory inv, String cartId, AssetTrace trace) {
        return bridge.placeUnmountedFurniture(state, inv, playerName, cartId, trace);
    }

    public String resolveRackFaceplateId(String reqRackId, String floor) {
        return bridge.resolveRackFaceplateId(state, reqRackId, floor);
    }
}
