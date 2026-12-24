# Hallazgo 11 — Arquitectura (`GEMINI.md`), WebSocket y Motores

**Severidad:** Media-Alta  
**Módulos afectados:**
- `backend/src/main/java/com/vertice/sistemas/ws/GameWebSocketHandler.java`
- `backend/src/main/java/com/vertice/sistemas/engine/network/MonitoringEngine.java`
- `backend/src/main/java/com/vertice/sistemas/engine/network/NetworkEngine.java`
- `backend/src/main/java/com/vertice/sistemas/engine/hardware/HardwareEngine.java`

---

## Problemas encontrados

### 11.1 Reglas de dominio e inyección directa de motores en `GameWebSocketHandler.java`
- **Violación de Regla 2 y 4 de `GEMINI.md`:** `GameWebSocketHandler.java` (líneas 39-41, 145-146, 179-207) inyecta directamente `OsEngine`, `MonitoringEngine` y `NetworkEngine` en lugar de coordinar vía `GameBridge`.
- `handleTerminalCmd` (línea 146) y `handleNavigateUrl` (línea 206) llaman directo a `monitoringEngine.tick(room.getWorldState())`.
- `handleNavigateUrl` (líneas 179-203) hardcodea reglas de control de acceso por subred (`10.0.50.` / `10.0.100.` para `compras.vertice.com` y `topologia.vertice.local`) y mapeo de puertos (`873` para `nas.vertice.local` / `srv-backup.vertice.local`) dentro del handler WebSocket en vez de vivir en `NetworkEngine`.

### 11.2 Acoplamiento entre motores
- **`MonitoringEngine.java` (líneas 4, 21-27, 90, 151, 163-165, 198):** Depende simultáneamente de `HardwareEngine`, `NetworkEngine` y `EconomyEngine` (invocando `HardwareEngine.estimateUpsMinutesRemaining`, `networkEngine.countReachableVentasStations`, mutando `state.activeTicket` y llamando `economyEngine.credit`).
- **`HardwareEngine.java` (líneas 3-4, 25, 66, 560-572, 595, 697, 726):** Mantiene referencia bidireccional con `MonitoringEngine` (para logging estático) y usa `@Lazy BiosBootEngine` en el constructor, señal de acoplamiento circular latente dentro del paquete `hardware`.

### 11.3 Mutaciones laterales durante evaluación de red
- **`NetworkEngine.java` (`tracePacket`, líneas 491-500; `recomputeL1Links`, líneas 48-55, 319):** `tracePacket` muta `dst.logs` al trazar paquetes y `recomputeL1Links` muta `fpPort.directSwitchWarning`.
