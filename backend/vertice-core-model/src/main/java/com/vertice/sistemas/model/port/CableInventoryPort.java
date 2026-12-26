package com.vertice.sistemas.model.port;

import com.vertice.sistemas.model.DeviceModel.PlayerInventory;
import com.vertice.sistemas.model.DeviceModel.WorldState;

public interface CableInventoryPort {
    String resolveKind(String media);
    int available(WorldState state, PlayerInventory inv, String kind);
    boolean consumeCable(WorldState state, PlayerInventory inv, String kind, String playerName, String target);
    void refundCable(WorldState state, PlayerInventory inv, String kind, String playerName);
    String missingCableMessage(String kind);
}
