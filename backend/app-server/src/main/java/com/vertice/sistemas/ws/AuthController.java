package com.vertice.sistemas.ws;

import com.vertice.sistemas.persistence.GameUserEntity;
import com.vertice.sistemas.persistence.GameUserRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final String PBKDF2_PREFIX = "pbkdf2$";
    private static final int PBKDF2_ITERATIONS = 120_000;
    private static final int PBKDF2_KEY_BITS = 256;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final GameUserRepository userRepository;

    public AuthController(GameUserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public record RegisterRequest(String email, String displayName, String password) {}
    public record LoginRequest(String email, String password) {}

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
                hashPassword(req.password()),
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
                .filter(u -> matchesPassword(cleanEmail, req.password(), u.getPasswordHash()))
                .<ResponseEntity<?>>map(u -> {
                    if (!u.getPasswordHash().startsWith(PBKDF2_PREFIX)) {
                        u.setPasswordHash(hashPassword(req.password()));
                        userRepository.save(u);
                    }
                    return ResponseEntity.ok(Map.of(
                            "userId", u.getUserId(),
                            "email", u.getEmail(),
                            "displayName", u.getDisplayName()
                    ));
                })
                .orElseGet(() -> ResponseEntity.status(401).body(Map.of("error", "Correo o contraseña incorrectos.")));
    }

    private String hashPassword(String raw) {
        byte[] salt = new byte[16];
        SECURE_RANDOM.nextBytes(salt);
        byte[] derived = pbkdf2(salt, raw);
        return PBKDF2_PREFIX + HexFormat.of().formatHex(salt) + "$" + HexFormat.of().formatHex(derived);
    }

    private boolean matchesPassword(String email, String raw, String stored) {
        if (stored == null || raw == null) return false;
        if (stored.startsWith(PBKDF2_PREFIX)) {
            String[] parts = stored.split("\\$");
            if (parts.length != 3) return false;
            byte[] salt = HexFormat.of().parseHex(parts[1]);
            byte[] expected = HexFormat.of().parseHex(parts[2]);
            byte[] actual = pbkdf2(salt, raw);
            return MessageDigest.isEqual(expected, actual);
        }
        return MessageDigest.isEqual(
                stored.getBytes(StandardCharsets.UTF_8),
                legacySha256(email, raw).getBytes(StandardCharsets.UTF_8)
        );
    }

    private byte[] pbkdf2(byte[] salt, String raw) {
        try {
            PBEKeySpec spec = new PBEKeySpec(raw.toCharArray(), salt, PBKDF2_ITERATIONS, PBKDF2_KEY_BITS);
            SecretKeyFactory skf = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            return skf.generateSecret(spec).getEncoded();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private String legacySha256(String salt, String raw) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] bytes = md.digest((salt + ":" + raw).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(bytes);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
