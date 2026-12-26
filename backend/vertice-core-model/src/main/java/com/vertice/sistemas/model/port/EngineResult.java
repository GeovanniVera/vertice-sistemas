package com.vertice.sistemas.model.port;

public record EngineResult(
        boolean ok,
        String message,
        boolean topologyChanged,
        boolean powerChanged
) {
    public EngineResult(boolean ok, String message) {
        this(ok, message, false, false);
    }
}
