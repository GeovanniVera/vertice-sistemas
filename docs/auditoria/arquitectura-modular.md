# Plan Técnico — Arquitectura Modular / Hexagonal (Multi-Módulo Maven)

**Objetivo:** Evolucionar `vertice-sistemas-backend` de un único módulo Spring Boot a una arquitectura multi-módulo limpia donde los motores de dominio sean **librerías Java puras** (sin Spring, sin WebSocket, sin Jackson y sin JPA), manteniendo `app-server` como único ensamblador de infraestructura, handlers y transporte.

---

## 1. Propuesta de Módulos / Librerías (`backend/pom.xml` como POM padre)

```text
backend/
├── pom.xml (packaging: pom, módulos abajo)
├── vertice-core-model/        # Java 21 puro (0 dependencias de Spring/Jackson/JPA)
├── vertice-engine-power/      # Java 21 puro (solo depende de vertice-core-model)
├── vertice-engine-l1/         # Java 21 puro (solo depende de vertice-core-model)
├── vertice-engine-economy/    # Java 21 puro (solo depende de vertice-core-model)
└── app-server/                # Spring Boot 3.4.3 (orquestación, handlers, WS, REST, JPA)
```

### Mapeo exacto de paquetes y clases actuales

| Módulo | Contenido (clases actuales y nuevas) | Dependencias permitidas |
| :--- | :--- | :--- |
| **`vertice-core-model`** | `DeviceModel` (dividido en `WorldState`, `PowerModel`, `NetworkModel`, `InventoryModel`), puertos/interfaces (`DevicePowerQuery`, `DeviceLogSink`, `DomainEventSink`, `InventoryPort`, `CableInventoryPort`), `SeededRng`, `KitPrivilegePolicy` (enums/políticas puras). | Solo JDK 21 |
| **`vertice-engine-power`** | `HardwareEngine` (cálculo eléctrico `BreakerBox → UPS → PDU → PSU`, 1800 W / sobrecarga, baterías, termales/desgaste). | `vertice-core-model` |
| **`vertice-engine-l1`** | `NetworkEngine` (grafo físico L1, ODF/SFP+, patch panels, faceplates RJ45, `l1Dirty`, L2/L3/DNS/firewall) + `PhysicalLinkService` (enlaces físicos puros usando `CableInventoryPort`). | `vertice-core-model` |
| **`vertice-engine-economy`** | `EconomyEngine`, `StoreInventoryEngine`, `ContainerRules`, `CableInventoryHelper` (tienda, catálogo, órdenes, carrito, mochila, almacén, E-Waste). | `vertice-core-model` |
| **`app-server`** | `VerticeSistemasApplication`, `ws/*` (`GameWebSocketHandler`, `AuthController`, `RoomController`, `WebSocketConfig`), `persistence/*` (`RoomEntity`, `RoomRepository`, `GameUserEntity`, `GameUserRepository`), `core/*` (`RoomRegistry`, `GameRoom`, `DeviceLockManager`, `WorldStateMigrator`), `bridge/*` (`GameBridge`, `ScenarioFactory`, `DomainActionHandler` + los 6 handlers), motores restantes (`OsEngine`, `BiosBootEngine`, `BackupEngine`, `SiemEngine`, `MonitoringEngine`) y `@Configuration` para registrar los motores puros como `@Bean` + mixins Jackson. | Todos los módulos + Spring Boot + JPA + WebSocket + Jackson |

---

## 2. Acoplamientos Prohibidos Detectados (Estado Actual)

A partir de la inspección directa de `backend/src/main/java`:

### A. Contaminación de Frameworks en Modelo y Motores
| Archivo | Línea(s) | Acoplamiento detectado |
| :--- | :--- | :--- |
| `model/DeviceModel.java` | `3–4`, `49`, `55` | Importa `com.fasterxml.jackson.annotation.JsonIgnore` y `JsonIgnoreProperties` en el modelo de dominio. |
| `core/GameRoom.java` | `4` | Importa `org.springframework.web.socket.WebSocketSession` directamente en la entidad de sala. |
| `engine/hardware/HardwareEngine.java` | `8–9`, `19` | Usa `@Component` y `@Lazy BiosBootEngine` (inyección de Spring en motor de dominio). |
| `engine/network/NetworkEngine.java` | `6` | Usa `@Component` de Spring. |
| `engine/network/MonitoringEngine.java` | `8` | Usa `@Component` de Spring. |
| `engine/network/BackupEngine.java` | `6` | Usa `@Component` de Spring. |
| `engine/network/SiemEngine.java` | `6` | Usa `@Component` de Spring. |
| `engine/economy/EconomyEngine.java` | `7` | Usa `@Component` de Spring. |
| `engine/economy/StoreInventoryEngine.java` | `8` | Usa `@Component` de Spring. |
| `engine/hardware/BiosBootEngine.java` | `7` | Usa `@Component` de Spring. |
| `engine/os/OsEngine.java` | `5` | Usa `@Component` de Spring. |

### B. Dependencias Cruzadas Directas entre Motores
| Motor origen | Línea(s) | Motor destino importado directamente |
| :--- | :--- | :--- |
| `HardwareEngine` | `3–4` | `MonitoringEngine`, `NetworkEngine` (`appendLog`), más `BiosBootEngine` (`@Lazy`). |
| `MonitoringEngine` | `3–4` | `EconomyEngine`, `HardwareEngine` *(viola la regla de motores hoja)*. |
| `StoreInventoryEngine` | `3–4` | `MonitoringEngine`, `NetworkEngine`. |
| `OsEngine` | `3` | `NetworkEngine`. |
| `BiosBootEngine` | `3` | `NetworkEngine`. |
| `PhysicalLinkService` | `3–5` | `CableInventoryHelper`, `MonitoringEngine`, `NetworkEngine`. |
| `CableInventoryHelper` | `3–4` | `ContainerRules`, `StoreInventoryEngine`. |

---

## 3. Contratos de Integración (Puertos en `vertice-core-model`)

Para que `vertice-engine-power`, `vertice-engine-l1` y `vertice-engine-economy` no se importen entre sí, se comunican únicamente mediante interfaces pequeñas en `vertice-core-model`:

```java
// 1. Consulta de estado eléctrico (consumido por NetworkEngine / OsEngine / Monitoring)
public interface DevicePowerQuery {
    boolean isDevicePowered(WorldState state, String deviceId);
    boolean canPowerOn(WorldState state, String deviceId);
}

// 2. Escritura de syslog/auth.log sin importar NetworkEngine
public interface DeviceLogSink {
    void appendLog(DeviceState dev, String logFile, String line);
}

// 3. Registro de eventos globales sin importar MonitoringEngine
public interface DomainEventSink {
    void appendEvent(WorldState state, String message);
}

// 4. Consumo/devolución de cables e inventario sin importar StoreInventoryEngine
public interface CableInventoryPort {
    boolean consumeCable(WorldState state, PlayerInventory inv, String kind, String playerName, String target);
    void refundCable(WorldState state, PlayerInventory inv, String kind, String playerName);
    String missingCableMessage(String kind);
}

// 5. Resultado estándar de operaciones físicas/enlace (DTO puro)
public record EngineResult(boolean ok, String message, boolean topologyChanged, boolean powerChanged) {}
```

- **Banderas `dirty`:** `WorldState.l1Dirty` (y un futuro `WorldState.powerDirty`) permanecen en `vertice-core-model` sin `@JsonIgnore`; la exclusión de serialización JSON se mueve a un **Jackson MixIn** en `app-server` (`WorldStateMixin`).
- **Configuración de Beans:** `app-server` define `EngineConfiguration` con `@Bean` para instanciar `HardwareEngine`, `NetworkEngine`, `StoreInventoryEngine`, etc., inyectándoles los puertos implementados.

---

## 4. Ruta de Migración Incremental (3 Pasos sin Romper Compilación ni Pruebas)

### Paso 1: Extraer `vertice-core-model` (Cero cambios funcionales) — ✅ COMPLETADO
1. ✅ Convertido `backend/pom.xml` en POM padre (`<packaging>pom</packaging>`) con módulos `vertice-core-model` y `app-server`.
2. ✅ Movidos `DeviceModel`, `SeededRng`, `KitPrivilegePolicy` y las interfaces de puerto (`DevicePowerQuery`, `DeviceLogSink`, `DomainEventSink`, `CableInventoryPort`, `EngineResult`) a `vertice-core-model` (JDK 21 puro, compilado sin dependencias externas).
3. ✅ Eliminadas las anotaciones `@JsonIgnore` / `@JsonIgnoreProperties` de `DeviceModel.java` y creado `JacksonConfig` con MixIns en `app-server`.
4. **Validación en máquina con Maven:** `mvn -f backend/pom.xml test`

### Paso 2: Extraer `vertice-engine-power` y `vertice-engine-economy` — ✅ COMPLETADO
1. ✅ Creados los módulos `vertice-engine-power` y `vertice-engine-economy` (Java 21 puros, dependiendo únicamente de `vertice-core-model`).
2. ✅ Movido `HardwareEngine` a `vertice-engine-power`, eliminando `@Component`/`@Lazy` y desacoplando `BiosBootEngine`, `NetworkEngine.appendLog` y `MonitoringEngine.appendEvent` mediante `DeviceBootPort`, `DeviceLogSink` y `DomainEventSink`.
3. ✅ Movidos `EconomyEngine`, `StoreInventoryEngine`, `ContainerRules` y `CableInventoryHelper` a `vertice-engine-economy`, desacoplando `NetworkEngine.tracePacket` y `MonitoringEngine.appendEvent` mediante `NetworkReachabilityPort` y `DomainEventSink`.
4. ✅ Creada `EngineConfiguration` en `app-server` registrando los motores puros como `@Bean` e inyectándoles las implementaciones de los puertos.
5. **Validación:** `mvn -f backend/pom.xml test` (`Tests run: 37, Failures: 0, Errors: 0, Skipped: 0`).

### Paso 3: Extraer `vertice-engine-l1` y consolidar `app-server` — ✅ COMPLETADO
1. ✅ Creado el módulo `vertice-engine-l1` (Java 21 puro, dependiendo únicamente de `vertice-core-model`).
2. ✅ Movidos `NetworkEngine` y `PhysicalLinkService` a `vertice-engine-l1`, eliminando `@Component` y reemplazando las dependencias directas a `MonitoringEngine`, `CableInventoryHelper` y `HardwareEngine` por `DomainEventSink`, `DevicePowerQuery` y `CableInventoryPort`.
3. ✅ Registrados `NetworkEngine` y `PhysicalLinkService` como `@Bean` en `EngineConfiguration` dentro de `app-server`.
4. ✅ Desacoplado `GameRoom` (y `RoomRegistry`) de `WebSocketSession` usando `RoomSessionRegistry` en `ws/` mapeado por `sessionId`.
5. **Validación:** `mvn -f backend/pom.xml test` (`Tests run: 37, Failures: 0, Errors: 0, Skipped: 0`).
