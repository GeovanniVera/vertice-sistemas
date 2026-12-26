# AGENTS.md — Vértice Sistemas

Este archivo define las reglas obligatorias de arquitectura, código limpio (Robert C. Martin / "Tío Bob") y rendimiento para cualquier cambio generado por humanos o agentes de IA en este repositorio.

---

## 1. Arquitectura Modular y Regla de Dependencias (Backend)

El backend usa un monorepo multi-módulo Maven bajo Arquitectura Hexagonal:

* `vertice-core-model`: **JDK 21 puro**. Cero dependencias de Spring, Jackson, JPA o WebSocket. Contiene el dominio (`DeviceModel`), utilidades puras (`SeededRng`, `KitPrivilegePolicy`) y puertos (`model/port/*`).
* `vertice-engine-power`, `vertice-engine-l1`, `vertice-engine-economy` (y futuros motores como `vertice-engine-l2l3`): **JDK 21 puro**. Solo pueden depender de `vertice-core-model`.
* `app-server`: Único módulo con Spring Boot, JPA, WebSocket, REST, `JacksonConfig` (MixIns), `RoomSessionRegistry`, `EngineConfiguration` y los `DomainActionHandler`.

### Reglas estrictas
1. **Prohibido importar entre motores.** Ningún `vertice-engine-*` puede importar clases de otro `vertice-engine-*`. La comunicación entre capas ocurre únicamente a través de **puertos** en `vertice-core-model` (`DevicePowerQuery`, `DeviceLogSink`, `DomainEventSink`, `CableInventoryPort`, `EngineResult`) o coordinada desde `app-server`.
2. **Prohibido contaminar el dominio.** No agregues `@Component`, `@Service`, `@Lazy`, `@JsonIgnore`, `@JsonIgnoreProperties`, ni anotaciones de JPA/Spring dentro de `vertice-core-model` ni en ningún `vertice-engine-*`. Cualquier exclusión JSON se resuelve con **MixIns** en `JacksonConfig` dentro de `app-server`.
3. **Prohibido reintroducir `WebSocketSession` en el dominio.** La gestión de sesiones vive exclusivamente en `RoomSessionRegistry` dentro de `ws/`.

---

## 2. Reglas de Clean Code & SOLID ("Tío Bob")

1. **Principio de Responsabilidad Única (SRP) y tamaño de archivos:**
   * Ninguna clase de orquestación o dispatcher (como `GameBridge.java`) debe crecer con lógica de negocio: las acciones nuevas se agregan en su `DomainActionHandler` correspondiente o en un handler nuevo (**OCP**), nunca en un `switch` gigante.
   * Mantén los métodos pequeños, con un solo nivel de abstracción y máximo 3 parámetros (usa `record` / DTO si requieres más). Evita parámetros booleanos que cambien el flujo interno de una función.
   * **Límite blando en frontend:** Los componentes React nuevos o refactorizados deben mantenerse idealmente `< 300 líneas`, extrayendo lógica de estado/eventos a custom hooks y subcomponentes puros.
2. **Inversión de Dependencias (DIP):**
   * Los motores reciben sus colaboradores (puertos) por constructor y se registran como `@Bean` en `EngineConfiguration`.
3. **Legibilidad y Boy Scout Rule:**
   * Prohibidos números o strings mágicos repetidos (usa enums o constantes de dominio).
   * Los comentarios explican el **por qué** de una decisión o invariante, nunca el **qué** hace el código.
   * No dejes código muerto, módulos huérfanos ni handlers sin registrar.

---

## 3. Rendimiento y Concurrencia

1. **Banderas `dirty` y cero serialización innecesaria:**
   * No serialices `WorldState` a JSON para detectar cambios. Usa contadores/banderas (`stateRevision`, `l1Dirty`, etc.).
   * Toda mutación que altere energía, topología, puertos, patch panels, ODF/SFP+ o faceplates **debe** marcar `l1Dirty = true`.
2. **Locks mínimos:**
   * Prohibido ejecutar `roomRepository.save(...)`, I/O o serialización JSON pesada dentro de `synchronized (room)`.
3. **Frontend sin re-renders en cascada:**
   * `App.tsx` debe permanecer como un shell delgado de composición.
   * No mezcles estado efímero de UI (modales, toasts, pestañas) con el subárbol que recibe cada `STATE_PATCH` (2 Hz). Mantén `useWorldSocket`, `useUiModals` y `WorldModalsHost` separados.

---

## 4. Reglas de Seguridad y Contratos

1. No expongas endpoints de listado/administración sin autenticación.
2. No uses hashes simples (SHA-256) para contraseñas; mantén hashing seguro (BCrypt/Argon2).
3. No uses `setAllowedOrigins("*")` en producción/configuración WebSocket.
4. No cambies contratos JSON existentes del WebSocket o REST sin actualizar en el mismo cambio el backend, el frontend y sus pruebas.

---

## 5. Criterio de Terminado (Definition of Done)

Antes de dar por terminada cualquier tarea o PR:
1. Backend: `mvn -f backend/pom.xml test` debe pasar con **0 fallos** en todos los módulos.
2. Frontend: `npm --prefix frontend run build` debe finalizar con **código 0**.
3. Si agregas una nueva regla de simulación (ej. Capa 2/3, VLANs, firewall/DNS), crea pruebas unitarias puras (sin `@SpringBootTest`) dentro de su propio módulo de motor.
