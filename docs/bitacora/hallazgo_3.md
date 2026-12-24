# Hallazgo 3 — Racks, Breakers y Cadena Eléctrica

**Severidad:** Alta  
**Módulos afectados:**
- `backend/src/main/java/com/vertice/sistemas/bridge/GameBridge.java`
- `backend/src/main/java/com/vertice/sistemas/engine/hardware/HardwareEngine.java`
- `frontend/src/features/infrastructure/BreakerBoxModal.tsx`
- `frontend/src/features/infrastructure/RackWorkspace.tsx`
- `frontend/src/features/infrastructure/rack/RackRearView.tsx`

---

## Problemas encontrados

### 3.1 Desync entre `REPLACE_BREAKER` y `BreakerBoxModal.tsx`
- **`GameBridge.java` (`REPLACE_BREAKER`, líneas 2441-2460):** Acepta tanto `inv.spareBreakers > 0` como un `AssetTrace` `breaker-20a` en `inv.bagSerials` (que es como llegan las compras de tienda).
- **`BreakerBoxModal.tsx` (líneas 55, 134, 211-214):** Solo lee `inventory?.spareBreakers ?? 0`. Una vez gastados los 3 iniciales, muestra `0x 20A` y deshabilita el reemplazo aunque el jugador tenga breakers comprados en `bagSerials`.
- Además, `GameBridge.java` (líneas 2438-2440) permite reemplazar/subir un breaker `"ON"` de 15A a 20A/2400W en vivo sin exigir que esté `"BURNED"` u `"OFF"`.

### 3.2 Parpadeo de estado en `TOGGLE_PDU` y `TOGGLE_SWITCH_PSU`
- **`GameBridge.java` (`TOGGLE_PDU`, líneas 142-158; `TOGGLE_SWITCH_PSU`, líneas 2696-2706):** Mutan `dev.pduConnected` / `dev.psuAOn` / `dev.psuBOn` directamente sin validar `sparePowerCables` ni las tomas en `UpsUnit`/`PduUnit`. En el siguiente `updatePowerAndUps(state)`, `HardwareEngine.resolveRackLineEnergized` (`HardwareEngine.java:231-241`) sobrescribe esos campos cuando `state.pduUnits` no está vacío.

### 3.3 `UNMOUNT_DEVICE` y referencias colgantes
- **`GameBridge.java` (`UNMOUNT_DEVICE`, líneas 1733-1790):** No ejecuta `hardwareEngine.updatePowerAndUps(state)` ni `networkEngine.recomputeL1Links(state)` después de desmontar el equipo.
- **`HardwareEngine.java` (`canUnmountFromRack`, líneas 863-868):** Revisa `dev.interfaces`, pero **no** valida si un `FaceplatePort` de tipo `"rack"` tiene `connectedTo` apuntando al equipo desmontado, dejando referencias colgantes.

### 3.4 Bug multijugador en `RackWorkspace.tsx` y flujo muerto en `RackRearView.tsx`
- **`RackWorkspace.tsx` (líneas 127-143):** Lee `Object.values(worldState.playerInventories || {})[0]` en lugar del inventario del jugador actual (`currentPlayerId`), mostrando cables/discos de otro jugador en partidas multijugador.
- **`RackRearView.tsx` (líneas 86-97, `handlePowerInletClick`):** Pasa `isCompatible: () => false` y `onConnect: () => {}` a `powerConn.handlePortClick`, dejando la selección de entrada de energía en un estado muerto que nunca completa la conexión.
