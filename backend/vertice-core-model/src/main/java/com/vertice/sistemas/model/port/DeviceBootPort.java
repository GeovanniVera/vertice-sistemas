package com.vertice.sistemas.model.port;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.WorldState;

@FunctionalInterface
public interface DeviceBootPort {
    void runPostAndBoot(WorldState state, DeviceState dev);
}
