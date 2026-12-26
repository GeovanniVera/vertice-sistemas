package com.vertice.sistemas.ws;

import org.springframework.stereotype.Component;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Infrastructure registry mapping WebSocket sessionIds to live WebSocketSession
 * instances, keeping GameRoom free of Spring WebSocket types.
 */
@Component
public class RoomSessionRegistry {

    private final Map<String, WebSocketSession> sessions = new ConcurrentHashMap<>();

    public void register(WebSocketSession session) {
        if (session != null) {
            sessions.put(session.getId(), session);
        }
    }

    public void unregister(String sessionId) {
        if (sessionId != null) {
            sessions.remove(sessionId);
        }
    }

    public boolean sendText(String sessionId, String payload) throws IOException {
        WebSocketSession session = sessions.get(sessionId);
        if (session == null || !session.isOpen()) {
            return false;
        }
        synchronized (session) {
            session.sendMessage(new TextMessage(payload));
        }
        return true;
    }
}
