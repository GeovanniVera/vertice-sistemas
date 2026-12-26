package com.vertice.sistemas.ws;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.TraceResult;
import com.vertice.sistemas.bridge.GameBridge;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.engine.os.OsEngine;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Pure JSON WebSocket handler (no STOMP) for multiplayer room synchronization,
 * PlayerAction dispatch via GameBridge, and terminal command execution.
 */
@Component
public class GameWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(GameWebSocketHandler.class);

    private record SessionContext(String roomCode, String playerId, String playerName) {}

    private final Map<String, SessionContext> sessionContexts = new ConcurrentHashMap<>();
    private final RoomRegistry roomRegistry;
    private final RoomSessionRegistry roomSessionRegistry;
    private final GameBridge gameBridge;
    private final ObjectMapper objectMapper;

    public GameWebSocketHandler(RoomRegistry roomRegistry,
                                RoomSessionRegistry roomSessionRegistry,
                                GameBridge gameBridge,
                                ObjectMapper objectMapper) {
        this.roomRegistry = roomRegistry;
        this.roomSessionRegistry = roomSessionRegistry;
        this.gameBridge = gameBridge;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        Map<String, Object> msg = objectMapper.readValue(message.getPayload(), new TypeReference<>() {});
        String type = str(msg, "type");

        switch (type) {
            case "PING" -> sendJson(session, Map.of("type", "PONG"));
            case "JOIN_ROOM" -> handleJoinRoom(session, msg);
            case "PLAYER_ACTION" -> handlePlayerAction(session, msg);
            case "TERMINAL_CMD" -> handleTerminalCmd(session, msg);
            case "NAVIGATE_URL" -> handleNavigateUrl(session, msg);
            case "SAVE_GAME" -> handleSaveGame(session);
            default -> sendJson(session, Map.of("type", "ERROR", "message", "Tipo de mensaje desconocido: " + type));
        }
    }

    private void handleJoinRoom(WebSocketSession session, Map<String, Object> msg) throws IOException {
        String roomCode = str(msg, "roomCode");
        String playerId = str(msg, "playerId");
        String playerName = str(msg, "playerName");
        if (playerId.isBlank()) playerId = session.getId();
        if (playerName.isBlank()) playerName = "SysAdmin-" + playerId.substring(0, Math.min(4, playerId.length()));

        Optional<GameRoom> roomOpt = roomRegistry.getOrLoadRoom(roomCode);
        if (roomOpt.isEmpty()) {
            sendJson(session, Map.of("type", "ACTION_RESULT", "ok", false, "message", "Sala no encontrada: " + roomCode));
            return;
        }
        GameRoom room = roomOpt.get();
        synchronized (room) {
            roomSessionRegistry.register(session);
            room.addPlayer(session.getId(), playerId, playerName);
            sessionContexts.put(session.getId(), new SessionContext(room.getRoomCode(), playerId, playerName));
            roomRegistry.broadcastStatePatch(room);
        }
    }

    @SuppressWarnings("unchecked")
    private void handlePlayerAction(WebSocketSession session, Map<String, Object> msg) throws IOException {
        SessionContext ctx = sessionContexts.get(session.getId());
        if (ctx == null) {
            sendJson(session, Map.of("type", "ACTION_RESULT", "ok", false, "message", "No estás unido a ninguna sala."));
            return;
        }
        Optional<GameRoom> roomOpt = roomRegistry.getOrLoadRoom(ctx.roomCode());
        if (roomOpt.isEmpty()) return;

        GameRoom room = roomOpt.get();
        String requestId = str(msg, "requestId");
        String action = str(msg, "action");
        Map<String, Object> payload = msg.get("payload") instanceof Map<?, ?> m
                ? (Map<String, Object>) m
                : Map.of();

        GameBridge.ActionResult result;
        synchronized (room) {
            result = gameBridge.handleAction(room.getWorldState(), room.getLockManager(),
                    ctx.playerId(), ctx.playerName(), action, payload);
            room.markDirty();
            roomRegistry.broadcastStatePatch(room);
        }

        Map<String, Object> ack = new LinkedHashMap<>();
        ack.put("type", "ACTION_RESULT");
        ack.put("requestId", requestId);
        ack.put("action", result.action());
        ack.put("ok", result.ok());
        ack.put("message", result.message());
        if (result.reason() != null) {
            ack.put("reason", result.reason());
        }
        sendJson(session, ack);
    }

    private void handleTerminalCmd(WebSocketSession session, Map<String, Object> msg) throws IOException {
        SessionContext ctx = sessionContexts.get(session.getId());
        if (ctx == null) return;
        Optional<GameRoom> roomOpt = roomRegistry.getOrLoadRoom(ctx.roomCode());
        if (roomOpt.isEmpty()) return;

        GameRoom room = roomOpt.get();
        String requestId = str(msg, "requestId");
        String deviceId = str(msg, "deviceId");
        String command = str(msg, "command");

        OsEngine.TerminalResult termRes;
        synchronized (room) {
            termRes = gameBridge.executeTerminalCommand(room.getWorldState(), deviceId, command);
            if (termRes.stateChanged()) {
                room.markDirty();
                roomRegistry.broadcastStatePatch(room);
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("type", "TERMINAL_OUTPUT");
        out.put("requestId", requestId);
        out.put("deviceId", deviceId);
        out.put("output", termRes.output());
        if (termRes.newTargetDeviceId() != null) {
            out.put("newTargetDeviceId", termRes.newTargetDeviceId());
        }
        sendJson(session, out);
    }

    private void handleNavigateUrl(WebSocketSession session, Map<String, Object> msg) throws IOException {
        SessionContext ctx = sessionContexts.get(session.getId());
        if (ctx == null) return;
        Optional<GameRoom> roomOpt = roomRegistry.getOrLoadRoom(ctx.roomCode());
        if (roomOpt.isEmpty()) return;

        GameRoom room = roomOpt.get();
        String requestId = str(msg, "requestId");
        String sourceDeviceId = str(msg, "sourceDeviceId");
        String rawUrl = str(msg, "url");

        TraceResult res;
        synchronized (room) {
            res = gameBridge.navigateUrl(room.getWorldState(), sourceDeviceId, rawUrl);
            room.markDirty();
            roomRegistry.broadcastStatePatch(room);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("type", "NAVIGATE_RESULT");
        out.put("requestId", requestId);
        out.put("url", rawUrl);
        out.put("ok", res.success());
        out.put("statusCode", res.statusCode());
        out.put("message", res.message());
        sendJson(session, out);
    }

    private void handleSaveGame(WebSocketSession session) throws IOException {
        SessionContext ctx = sessionContexts.get(session.getId());
        if (ctx == null) return;
        Optional<GameRoom> roomOpt = roomRegistry.getOrLoadRoom(ctx.roomCode());
        if (roomOpt.isEmpty()) return;
        GameRoom room = roomOpt.get();
        synchronized (room) {
            roomRegistry.persistRoom(room);
        }
        sendJson(session, Map.of("type", "ACTION_RESULT", "action", "SAVE_GAME", "ok", true, "message", "Partida, coordenadas y datos guardados."));
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        roomSessionRegistry.unregister(session.getId());
        SessionContext ctx = sessionContexts.remove(session.getId());
        if (ctx != null) {
            roomRegistry.getOrLoadRoom(ctx.roomCode()).ifPresent(room -> {
                synchronized (room) {
                    room.removePlayer(session.getId());
                    if (room.getPlayerCount() == 0) {
                        roomRegistry.persistRoom(room);
                    } else {
                        roomRegistry.broadcastStatePatch(room);
                    }
                }
            });
            log.info("Player {} disconnected from room {}", ctx.playerName(), ctx.roomCode());
        }
    }

    private void sendJson(WebSocketSession session, Map<String, Object> data) throws IOException {
        if (session.isOpen()) {
            String json = objectMapper.writeValueAsString(data);
            synchronized (session) {
                session.sendMessage(new TextMessage(json));
            }
        }
    }

    private String str(Map<String, Object> map, String key) {
        Object v = map.get(key);
        return v != null ? v.toString() : "";
    }
}
