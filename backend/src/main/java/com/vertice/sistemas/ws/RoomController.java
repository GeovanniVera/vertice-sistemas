package com.vertice.sistemas.ws;

import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.model.DeviceModel.CatalogItem;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class RoomController {

    private final RoomRegistry roomRegistry;

    public RoomController(RoomRegistry roomRegistry) {
        this.roomRegistry = roomRegistry;
    }

    public record CreateRoomRequest(String roomCode, String scenarioId, Long seed, String ownerUserId, String ownerUsername) {}

    @GetMapping("/catalog")
    public List<CatalogItem> getCatalog() {
        return StoreInventoryEngine.CATALOG;
    }

    @GetMapping("/scenarios")
    public List<Map<String, String>> listScenarios() {
        return List.of(
                Map.of(
                        "id", "vertical-slice-ventas",
                        "name", "Vertical Slice: Ventas no alcanza su aplicación",
                        "description", "Diagnóstico de punta a punta: cableado IDF-P1 <-> SW-CORE, firewall ufw en SRV-04 y monitoreo."
                ),
                Map.of(
                        "id", "edificio-operando",
                        "name", "Edificio Completo Operando (Base)",
                        "description", "Todos los enlaces y servicios activos; ideal para probar inyección de fallas."
                )
        );
    }

    @PostMapping("/rooms")
    public ResponseEntity<Map<String, Object>> createRoom(@RequestBody(required = false) CreateRoomRequest req) {
        String code = req != null ? req.roomCode() : null;
        String scenarioId = (req != null && req.scenarioId() != null) ? req.scenarioId() : "vertical-slice-ventas";
        Long seed = req != null ? req.seed() : null;
        String ownerId = req != null ? req.ownerUserId() : null;
        String ownerName = req != null ? req.ownerUsername() : null;

        GameRoom room = roomRegistry.createRoom(code, scenarioId, seed, ownerId, ownerName);
        WorldState state = room.getWorldState();
        return ResponseEntity.ok(Map.of(
                "roomCode", room.getRoomCode(),
                "scenarioId", state.scenarioId,
                "tickCount", state.tickCount
        ));
    }

    @GetMapping("/saves")
    public List<Map<String, Object>> listSaves(@RequestParam String userId) {
        return roomRegistry.listSavesForUser(userId).stream()
                .map(s -> Map.<String, Object>of(
                        "roomCode", s.getRoomCode(),
                        "scenarioId", s.getScenarioId(),
                        "tickCount", s.getTickCount(),
                        "updatedAt", s.getUpdatedAt().toString()
                ))
                .toList();
    }

    @GetMapping("/rooms/{roomCode}")
    public ResponseEntity<Map<String, Object>> getRoom(@PathVariable String roomCode) {
        return roomRegistry.getOrLoadRoom(roomCode)
                .map(room -> ResponseEntity.ok(Map.<String, Object>of(
                        "roomCode", room.getRoomCode(),
                        "scenarioId", room.getWorldState().scenarioId,
                        "tickCount", room.getWorldState().tickCount,
                        "playerCount", room.getPlayerCount(),
                        "hostOnline", room.getPlayerCount() > 0,
                        "ownerUsername", room.getOwnerUsername() != null ? room.getOwnerUsername() : ""
                )))
                .orElse(ResponseEntity.notFound().build());
    }
}
