package com.vertice.sistemas;

import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.bridge.GameBridge;
import com.vertice.sistemas.ws.AuthController;
import com.vertice.sistemas.ws.RoomController;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class AuthAndSaveIntegrationTest {

    @Autowired
    private AuthController authController;

    @Autowired
    private RoomController roomController;

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private GameBridge gameBridge;

    @Test
    @SuppressWarnings("unchecked")
    void registerLoginAndSaveLoadCoordinates() {
        ResponseEntity<?> reg = authController.register(new AuthController.RegisterRequest("inge1@vertice.com", "Inge Uno", "pass123"));
        assertEquals(200, reg.getStatusCode().value());
        Map<String, String> user = (Map<String, String>) reg.getBody();
        String userId = user.get("userId");
        assertEquals("inge1@vertice.com", user.get("email"));
        assertEquals("Inge Uno", user.get("displayName"));

        // Duplicate rejected
        assertEquals(400, authController.register(new AuthController.RegisterRequest("inge1@vertice.com", "Dup", "pass123")).getStatusCode().value());

        // Login wrong vs right password
        assertEquals(401, authController.login(new AuthController.LoginRequest("inge1@vertice.com", "wrong")).getStatusCode().value());
        assertEquals(200, authController.login(new AuthController.LoginRequest("inge1@vertice.com", "pass123")).getStatusCode().value());

        // Create room owned by user, move player, save, and list saves
        GameRoom room = roomRegistry.createRoom("SAVE-01", "vertical-slice-ventas", 42L, userId, "Inge Uno");
        gameBridge.handleAction(room.getWorldState(), room.getLockManager(), userId, "Inge Uno",
                "MOVE_PLAYER", Map.of("floor", "B1", "x", 75.0, "y", 30.0));
        roomRegistry.persistRoom(room);

        var saves = roomController.listSaves(userId);
        assertEquals(1, saves.size());
        assertEquals("SAVE-01", saves.get(0).get("roomCode"));

        // Verify hostOnline is false when 0 players connected
        var roomMeta = (Map<String, Object>) roomController.getRoom("SAVE-01").getBody();
        assertEquals(false, roomMeta.get("hostOnline"));
    }
}
