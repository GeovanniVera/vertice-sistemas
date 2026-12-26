# Auditoría Técnica — Clean Code, Clean Architecture y Rendimiento

**Proyecto:** Vértice Sistemas (`vertice-sistemas-backend` / `vertice-sistemas-frontend`)  
**Alcance:** Solo lectura y diagnóstico sobre `backend/src`, `frontend/src`, `backend/pom.xml` y `frontend/package.json`.  
**Total analizado:** ~39,443 líneas de código Java y TypeScript/React.

---

## 1. Resumen Ejecutivo

El proyecto cuenta con una base funcional sólida y una separación conceptual clara entre motores de dominio (`engine/*`) y vistas React, además de convenciones ya establecidas en `GEMINI.md` y una política reciente de roles/privilegios (`KitPrivilegePolicy`). Sin embargo, el crecimiento rápido de mecánicas ha concentrado demasiada responsabilidad en **clases y componentes monolíticos** ("God Classes / God Components") y ha generado **cuellos de botella de serialización y renderizado**.

### Los 5 cuellos de botella críticos
1. **`GameBridge.java` como monolito de 3,389 líneas:** Concentra ~90 `case` en un único `switch` dentro de `handleAction(...)`, mezclando parsing de `Map<String, Object>`, reglas de negocio, mutaciones directas de `WorldState` e invocación a motores.
2. **Serialización JSON completa en cada tick y en cada acción (`RoomRegistry.java`):** `tickAllRooms()` serializa todo el `WorldState` en `computeRoomStateSignature()` para detectar cambios y vuelve a serializarlo en `broadcastStatePatch()` y `persistRoom()`. Con un estado grande, esto genera presión de CPU/GC a 2 Hz y envía payloads completos (`STATE_PATCH`) en cada movimiento o clic.
3. **Componentes React sobredimensionados y prop drilling desde `App.tsx`:** Archivos como `WorkbenchAssemblyCanvas.tsx` (971 líneas), `GameWorldCanvas.tsx` (955), `WorkstationModal.tsx` (911), `RackWorkspace.tsx` (849) y `CartModal.tsx` (841) reciben decenas de props desde `App.tsx` (610 líneas) y mezclan lógica de canvas, atajos de teclado, reglas de UI y estado local.
4. **Acoplamiento de migraciones de esquema en `RoomRegistry.java`:** `migrateWorldIfNeeded(...)` (líneas 128–340) contiene creación de dispositivos (`FW-01`), cableado y reglas de racks/UPS mezcladas dentro del servicio de ciclo de vida de salas.
5. **Seguridad y validación en límites del sistema:** `WebSocketConfig.java` permite `setAllowedOrigins("*")`, `AuthController.java` expone `GET /api/auth/users` con la lista completa de usuarios/correos sin autenticación y usa `SHA-256` simple con el email como salt en lugar de `BCrypt`/`Argon2`.

---

## 2. Matriz de Hallazgos

| ID | Severidad | Categoría | Archivo:Línea | Problema | Solución recomendada |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **H-01** | Crítica | SOLID (SRP/OCP) | `backend/.../bridge/GameBridge.java:1-370` | *(Resuelto en arquitectura)* Reducido de 3,389 a **370 líneas (-89%)** extrayendo `DomainActionHandler`, `ActionContext`, `FaceplateActionHandler`, `PowerActionHandler`, `InventoryActionHandler`, `WorkbenchActionHandler`, `OsBiosActionHandler` y `FurnitureActionHandler`. Solo conserva `MOVE_PLAYER`, `EQUIP_ACCESSORY` y helpers compartidos. | Opcional: tipar payloads con DTOs por acción. |
| **H-02** | Crítica | Rendimiento | `backend/.../core/RoomRegistry.java:371-443` | *(Parcialmente resuelto)* `computeRoomStateSignature()` serializaba todo `WorldState` a JSON en cada tick (2 Hz); reemplazado por `stateRevision`/`dirty` en `GameRoom` + `computeTickStateHash()`. Queda pendiente enviar deltas/patches en lugar de `STATE_PATCH` completo. | Enviar **deltas/patches** (solo `devices`, `faceplates` o `playerInventories` modificados) en lugar del snapshot completo. |
| **H-03** | Crítica | Seguridad / Deuda | `backend/.../ws/AuthController.java:25-95` | *(Resuelto)* Se eliminó `GET /api/auth/users` y se migró `hashPassword` a `PBKDF2WithHmacSHA256` (120k iteraciones + salt aleatorio por usuario, con compatibilidad y upgrade transparente desde SHA-256 legacy). | Evaluar emisión de token/JWT si se agregan roles de servidor. |
| **H-04** | Alta | Seguridad | `backend/.../ws/WebSocketConfig.java:18-21` | *(Parcialmente resuelto)* `allowedOrigins` ahora es configurable vía `vertice.ws.allowed-origins` (default `*` para dev). Falta derivar identidad del jugador desde token autenticado en el handshake. | Derivar `playerId` desde sesión/token autenticado en `GameWebSocketHandler`. |
| **H-05** | Alta | Clean Architecture (SRP) | `backend/.../core/RoomRegistry.java:128-340` | *(Resuelto)* Extraído a `WorldStateMigrator.java` (transformación pura de `WorldState`), y `roomRepository.save(...)` / persistencia movidos fuera de `synchronized (room)` usando `stateRevision`. | Mantener migraciones futuras exclusivamente en `WorldStateMigrator`. |
| **H-06** | Alta | SOLID (DIP/SRP) | `backend/.../model/DeviceModel.java:1-1040` | Archivo único de 1,040 líneas con todas las entidades mutables de campos `public` sin encapsulación ni invariantes. | Separar por subdominios (`NetworkModel`, `PowerModel`, `InventoryModel`, `WorldState`) y encapsular invariantes críticas mediante métodos de dominio. |
| **H-07** | Alta | Clean Architecture | `backend/.../engine/hardware/HardwareEngine.java:1-66` | `HardwareEngine` importa `NetworkEngine` para llamar `NetworkEngine.appendLog(...)` directamente e inyecta `@Lazy BiosBootEngine`, manteniendo acoplamiento entre motores. | Extraer un servicio/utilidad pasiva `DeviceLogService` (o evento de dominio) para logs y romper la dependencia directa `HardwareEngine -> NetworkEngine`. |
| **H-08** | Alta | Rendimiento / React | `frontend/src/app/App.tsx:1-258` | *(Resuelto en orquestación)* `App.tsx` reducido de 607 a **258 líneas** extrayendo `useWorldSocket`, `useUiModals` y `WorldModalsHost` (`React.memo` + selectores `useMemo`). Los timers de toasts ya se limpian en unmount. | Siguiente: dividir componentes grandes (H-09, H-10, H-12) si crecen. |
| **H-09** | Alta | SOLID (SRP) | `frontend/src/features/infrastructure/WorkbenchAssemblyCanvas.tsx:1-971` | Componente de 971 líneas que mezcla renderizado SVG de múltiples dispositivos, animación por `setInterval` (línea 69) y lógica de cableado interno. | Dividir en subcomponentes por tipo de hardware (`PcAssemblySvg`, `ServerAssemblySvg`) y extraer el hook `useComponentAnimation`. |
| **H-10** | Alta | SOLID (SRP) | `frontend/src/features/world/GameWorldCanvas.tsx:1-955` | Mezcla loop de Canvas 2D, listeners globales de teclado, lógica de interacción primaria/secundaria, y orquestación de 6 modales locales (`BreakerBox`, `Warehouse`, `Workbench`, `Cart`, `Elevator`, `Pause`). | Separar la capa de Canvas/Input (`useWorldInput`) de un contenedor de modales del mundo (`WorldModalsHost`). |
| **H-11** | Media | SOLID (SRP/OCP) | `frontend/src/features/world/interactions.ts:477-653` | `executeInteraction(...)` usa una cadena larga de `if (hit.kind === ...)` con lógica de inventario/capacidad incrustada (ej. `hasFaceplate`, `hasCat6` en líneas 509-527). | Usar un mapa de estrategias `Record<InteractTarget['kind'], InteractionStrategy>` y mover las consultas de inventario (`hasItemSku`) a `inventorySelectors.ts`. |
| **H-12** | Media | Rendimiento / React | `frontend/src/features/os/WorkstationModal.tsx:1-911` | Componente de 911 líneas con múltiples vistas (`general`, `monitor`, `gabinete`) y cálculo de inventario/carrito dentro del render principal. | Extraer cada vista a su propio componente y memoizar los selectores de mochila/carrito con `useMemo`. |
| **H-13** | Media | Rendimiento / Algoritmo | `backend/.../engine/network/NetworkEngine.java:56-90` | *(Resuelto)* Agregada bandera `@JsonIgnore transient boolean l1Dirty` en `WorldState`, marcada en mutaciones de topología/energía/acciones y limpiada solo tras completar `recomputeL1Links`. | Cubierto. |
| **H-14** | Media | Rendimiento / Datos | `backend/.../ws/AuthController.java:25-33` | `listUsers()` usa `findAll()` sin paginación y `RoomRegistry.persistRoom` guarda un blob JSON completo cada 20 ticks (`snapshot-interval-ticks:20`) de forma síncrona dentro del bloque `synchronized (room)`. | Paginar consultas si se requiere listado y mover la serialización/persistencia a disco/PostgreSQL fuera del lock `synchronized (room)` (copiando o encolando snapshot). |
| **H-15** | Baja | Clean Code / Deuda | `frontend/src/features/infrastructure/RackWorkspace.tsx:1-849` y `CartModal.tsx:1-841` | Props extensas (>20 props en `RackWorkspaceProps`) y constantes/helpers de agrupación mezclados con componentes grandes. | Agrupar props relacionadas en objetos de contexto (`RackSessionProps`, `CableHandlers`) y mantener componentes de vista bajo ~300 líneas. |

---

## 3. Violaciones Críticas a Clean Architecture

1. **Capa de Transporte (`GameWebSocketHandler`) ↔ Capa de Aplicación (`GameBridge`):**
   - `GameWebSocketHandler.java` (líneas 85-95) extrae `Map<String, Object>` crudo y lo pasa sin validación de esquema a `GameBridge.handleAction(...)`. `GameBridge` termina actuando como controlador HTTP/WS (extrayendo strings, booleans y haciendo casts) y como servicio de dominio al mismo tiempo.
   - **Desacople:** Definir comandos tipados (`record ConnectFaceplateCmd(...)`) deserializados en la capa `ws` o mediante un `ActionDispatcher`, dejando a `GameBridge` libre de parsing de mapas sin tipo.

2. **Infraestructura / Persistencia (`RoomRegistry`) contaminada con Reglas de Dominio:**
   - `RoomRegistry.java` (líneas 128-340) conoce detalles internos de `FW-01`, `SW-CORE`, `ROUTER-06`, puertos `sfp1..sfp8`, GPU de PCs y USBs iniciales para migrar partidas guardadas.
   - **Desacople:** Mover la migración a `WorldStateMigrator` dentro de `persistence` o `bridge`, y dejar `RoomRegistry` exclusivamente para ciclo de vida de salas, tick loop y broadcast.

3. **Acoplamiento entre Motores (`HardwareEngine` → `NetworkEngine`):**
   - `HardwareEngine.java` (línea 55) llama directamente a `NetworkEngine.appendLog(...)` y mantiene `@Lazy BiosBootEngine` (línea 19).
   - **Desacople:** Extraer `DeviceSyslog` / `DomainEventBus` como colaborador transversal sin estado para que los motores hoja permanezcan independientes.

4. **Lógica de Inventario y Reglas de Negocio duplicadas en Frontend:**
   - `interactions.ts` (líneas 509-527) y `App.tsx` (líneas 577-588) filtran manualmente `bagSerials` y `assetTraces` por `slot` / `sku` (`patchCable`, `cable-cat6`, `furniture_faceplate`).
   - **Desacople:** Centralizar selectores de dominio en un módulo único (`frontend/src/features/inventory/inventorySelectors.ts`) y, a mediano plazo, exponer capacidades derivadas desde el backend en `WorldState`.

---

## 4. Plan de Refactorización en Fases

### Fase 1: Quick Wins (Bajo riesgo, alto impacto) — ✅ COMPLETADA
1. **Seguridad inmediata en `AuthController` y `WebSocketConfig`:**
   - ✅ Retirado `GET /api/auth/users` (`AuthController.java`).
   - ✅ Migrado `hashPassword` a `PBKDF2WithHmacSHA256` (120,000 iteraciones + salt aleatorio por usuario, con auto-actualización de hashes legacy).
   - ✅ Configurado `allowedOrigins` por propiedad `vertice.ws.allowed-origins` en `WebSocketConfig.java`.
2. **Higiene en Frontend (`App.tsx`, `interactions.ts`):**
   - ✅ Limpieza de `setTimeout` en `toast` y `powerToast` en `App.tsx` con `useRef` + cleanup al desmontar.
   - ✅ Extraído `countPlayerAssets` / `hasPlayerAsset` a `frontend/src/features/inventory/inventorySelectors.ts` y reutilizado en `App.tsx` e `interactions.ts`.

### Fase 2: Optimización (Rendimiento medible) — ✅ COMPLETADA (Backend)
1. **Eliminar doble serialización y locks en `RoomRegistry.java`:**
   - ✅ Reemplazado `computeRoomStateSignature()` (serialización completa a JSON cada 500 ms) por `stateRevision`/`dirty` en `GameRoom` + `computeTickStateHash()`.
   - ✅ Sacado `roomRepository.save(entity)` fuera del bloque `synchronized (room)` (snapshot preparado solo cuando `needsPersist()` y guardado fuera del lock).
2. **Evitar recálculo ocioso en `NetworkEngine.recomputeL1Links`:**
   - ✅ Agregada bandera `l1Dirty` en `WorldState`, marcada en mutaciones de cables/puertos/energía/acciones y limpiada solo tras `recomputeL1Links`.
3. **Reducir re-renders en React:**
   - ⏳ Pendiente (Fase 3): dividir `App.tsx` separando el estado del WebSocket/WorldState del estado de modales abiertos.

### Fase 3: Refactor Arquitectónico (Desacoplamiento profundo) — 🔄 EN PROGRESO
1. **Descomponer `GameBridge.java`:**
   - ✅ Completado: introducido `DomainActionHandler` + `ActionContext` y extraídos 6 handlers (`FaceplateActionHandler`, `PowerActionHandler`, `InventoryActionHandler`, `WorkbenchActionHandler`, `OsBiosActionHandler`, `FurnitureActionHandler`), reduciendo `GameBridge.java` de **3,389 a 370 líneas**.
   - ✅ Completado: `App.tsx` refactorizado (607 → 258 líneas) extrayendo `useWorldSocket`, `useUiModals` y `WorldModalsHost`.
   - ⏳ Siguiente: descomponer componentes React monolíticos (H-09, H-10, H-12).
2. **Dividir `DeviceModel.java` (1,040 líneas) y extraer `WorldStateMigrator`:**
   - Separar modelos por dominio y mover `migrateWorldIfNeeded` fuera de `RoomRegistry.java`.
3. **Descomponer UI monolíticas:**
   - Partir `WorkbenchAssemblyCanvas.tsx` (971), `GameWorldCanvas.tsx` (955), `WorkstationModal.tsx` (911) y `RackWorkspace.tsx` (849) en componentes de presentación (<300 líneas) + hooks de entrada/estado.

---

## 5. Propuesta de Reglas (`AGENTS.md` / Linter)

Para evitar que la deuda técnica regrese, se proponen estas 5 reglas estrictas (verificables en CI / Checkstyle / ESLint):

1. **Límite de tamaño por archivo y función:**
   - Ninguna clase Java o componente TSX puede superar **400 líneas** ni ningún método/handler **50 líneas** (ESLint `max-lines` / `max-lines-per-function`, Checkstyle `FileLength` / `MethodLength`).
2. **Cero `Map<String, Object>` crudo en handlers de aplicación:**
   - Todo `case` de acción en `GameBridge` (o sus `ActionHandler`) debe recibir un `record` DTO tipado y validado antes de entrar al dominio.
3. **Prohibido serializar `WorldState` dentro de loops periódicos para comparar igualdad:**
   - Toda detección de cambios en `RoomRegistry` / motores debe usar contadores de versión (`dirty` / `revision`), nunca `objectMapper.writeValueAsString(state)` en `@Scheduled`.
4. **Cero lógica de negocio o filtrado de `assetTraces` en componentes `.tsx`:**
   - Los componentes React solo llaman selectores puros (`inventorySelectors`, `kitPrivileges`) y despachan `onAction(...)`.
5. **Seguridad obligatoria en endpoints y WebSocket:**
   - Prohibido `setAllowedOrigins("*")` en producción, prohibido exponer listados completos sin paginación/auth y obligatorio usar `BCrypt` (o `Argon2`) para credenciales.
