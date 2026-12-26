package com.vertice.sistemas.model.port;

import com.vertice.sistemas.model.DeviceModel.WorldState;

public interface DevicePowerQuery {
    boolean isDevicePowered(WorldState state, String deviceId);
    boolean canPowerOn(WorldState state, String deviceId);
}
