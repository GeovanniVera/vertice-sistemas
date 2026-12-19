package com.vertice.sistemas.ws;

import com.vertice.sistemas.persistence.GameUserEntity;
import com.vertice.sistemas.persistence.GameUserRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final GameUserRepository userRepository;

    public AuthController(GameUserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public record RegisterRequest(String email, String displayName, String password) {}
    public record LoginRequest(String email, String password) {}

    @GetMapping("/users")
    public List<Map<String, String>> listUsers() {
        return userRepository.findAll().stream()
                .map(u -> Map.of(
                        "userId", u.getUserId(),
                        "email", u.getEmail(),
                        "displayName", u.getDisplayName()
                ))
                .toList();
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest req) {
        if (req == null || req.email() == null || req.email().isBlank()
                || req.password() == null || req.password().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Correo electrónico y contraseña obligatorios."));
        }
        String cleanEmail = req.email().trim().toLowerCase();
        if (!cleanEmail.contains("@") || !cleanEmail.contains(".")) {
            return ResponseEntity.badRequest().body(Map.of("error", "Ingresa un correo electrónico válido."));
        }
        if (userRepository.findByEmailIgnoreCase(cleanEmail).isPresent()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Ese correo ya está registrado."));
        }
        String display = (req.displayName() != null && !req.displayName().isBlank())
                ? req.displayName().trim()
                : cleanEmail.split("@")[0];
        String userId = "usr-" + UUID.randomUUID().toString().substring(0, 8);
        GameUserEntity entity = new GameUserEntity(
                userId,
                cleanEmail,
                display,
                hashPassword(cleanEmail, req.password()),
                Instant.now()
        );
        userRepository.save(entity);
        return ResponseEntity.ok(Map.of(
                "userId", entity.getUserId(),
                "email", entity.getEmail(),
                "displayName", entity.getDisplayName()
        ));
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest req) {
        if (req == null || req.email() == null || req.password() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Ingresa correo electrónico y contraseña."));
        }
        String cleanEmail = req.email().trim().toLowerCase();
        return userRepository.findByEmailIgnoreCase(cleanEmail)
                .filter(u -> u.getPasswordHash().equals(hashPassword(cleanEmail, req.password())))
                .<ResponseEntity<?>>map(u -> ResponseEntity.ok(Map.of(
                        "userId", u.getUserId(),
                        "email", u.getEmail(),
                        "displayName", u.getDisplayName()
                )))
                .orElseGet(() -> ResponseEntity.status(401).body(Map.of("error", "Correo o contraseña incorrectos.")));
    }

    private String hashPassword(String salt, String raw) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] bytes = md.digest((salt + ":" + raw).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(bytes);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
