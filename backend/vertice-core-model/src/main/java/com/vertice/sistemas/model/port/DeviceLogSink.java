package com.vertice.sistemas.model.port;

import com.vertice.sistemas.model.DeviceModel.DeviceState;

public interface DeviceLogSink {
    void appendLog(DeviceState dev, String logFile, String line);
}
