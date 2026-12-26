package com.vertice.sistemas.model.port;

import com.vertice.sistemas.model.DeviceModel.TraceResult;
import com.vertice.sistemas.model.DeviceModel.WorldState;

@FunctionalInterface
public interface NetworkReachabilityPort {
    TraceResult tracePacket(WorldState state, String srcDeviceId, String dstHost, int dstPort);
}
