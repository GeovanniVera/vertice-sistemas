package com.vertice.sistemas.model.port;

import com.vertice.sistemas.model.DeviceModel.L1LinkPath;
import com.vertice.sistemas.model.DeviceModel.WorldState;

import java.util.List;

public interface L1TopologyQuery {
    List<L1LinkPath> getActiveLinks(WorldState state);
    boolean isInterfaceLinkUp(WorldState state, String deviceId, String portId);
}
