# Hallazgo 8 — E-Waste, Mobiliario y Colisiones de ID

**Severidad:** Alta  
**Módulos afectados:**
- `backend/src/main/java/com/vertice/sistemas/engine/economy/StoreInventoryEngine.java`
- `backend/src/main/java/com/vertice/sistemas/bridge/GameBridge.java`

---

## Problemas encontrados

### 8.1 Desync y doble pago en E-Waste (`tickEwasteWorker`, `tickEwasteCollector`, `DISPOSE_ASSET`)
- **`StoreInventoryEngine.java` (`tickEwasteWorker`, líneas 392-430):**
  - Fija `t.status = "EN_TRASLADO_EWASTE"` directamente (línea 405) sin llamar a `recordAssetEvent`, dejando `t.currentLocation` apuntando al anaquel y sin registro en `history`.
  - En `CARRYING_TO_BIN` (línea 415) no vuelve a verificar `bin.serials.size() < bin.capacity` antes de añadir al contenedor.
- **`StoreInventoryEngine.java` (`tickEwasteCollector`, líneas 432-466):**
  - En `LOADING` (líneas 446-455), llama a `disposeAsset(...)` sin comprobar si devolvió `"OK"`. Si el ítem ya había sido dado de baja con `DISPOSE_ASSET`, el camión vuelve a sumar su valor a `totalPayout` y acredita dinero duplicado.
- **`GameBridge.java` (`DISPOSE_ASSET`, líneas 1585-1599):**
  - No limpia `inv.handsDeviceId` si el ítem dado de baja estaba en manos.
  - No lo elimina de `state.ewasteBin.serials` (causando el doble pago arriba descrito).
  - Conserva referencia legacy `inv.cartSerials.remove(serial)`.

### 8.2 Explotación infinita en `REMOVE_SHELF` y falta de `CREATE_SHELF`
- **`GameBridge.java` (`REMOVE_SHELF`, líneas 688-703):**
  - `ORDERED_SHELVES` es una lista estática de 30 gabetas y no existe `state.shelves`. `REMOVE_SHELF` no valida que `shelfCode` exista ni elimina ninguna gabeta del mundo, pero cada llamada emite un `AssetTrace` nuevo `SN-FURN-SHELF-...` (`shelf-gabeta`).
  - Tampoco existe un handler `CREATE_SHELF` para construir el ítem comprado `"shelf-gabeta"` (`furniture_shelf`).

### 8.3 Colisiones de ID con `size() + 1` en mobiliario y PCs
- **`GameBridge.java`:**
  - `CREATE_RACK` (línea 636): `RACK-%s-%02d` usando `state.racks.size() + 1` sobrescribe un rack existente tras usar `REMOVE_RACK`.
  - `CREATE_WORKBENCH` (línea 717): `BENCH-%s-%02d` usando `state.workbenches.size() + 1` sobrescribe una mesa existente tras usar `REMOVE_WORKBENCH`.
  - `PICKUP_ASSET` (`pc`, líneas 1434-1435): `PC-CUSTOM-%02d` usando `count + 1` puede colisionar con un PC existente si otro fue renombrado o desmontado.
- **`REMOVE_WORKBENCH` (línea 601):** Solo bloquea el desmontaje si `assemblySlotDeviceId != null && state.workbenches.size() <= 1`, sin revisar si el equipo en ensamblaje está en esa mesa específica.
- **`placeUnmountedFurniture` (líneas 2981-3004):** Crea `AssetTrace` con `status = "EN_CARRITO"` / `"EN_MANO"` sin añadir `AssetEvent` a `t.history`.
