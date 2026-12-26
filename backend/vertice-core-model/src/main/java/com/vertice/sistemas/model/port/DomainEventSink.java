package com.vertice.sistemas.model.port;

import com.vertice.sistemas.model.DeviceModel.WorldState;

public interface DomainEventSink {
    void appendEvent(WorldState state, String message);
}
