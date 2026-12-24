# Hallazgo 7 — Almacén, Capacidad y Trazabilidad (`AssetTrace`)

**Severidad:** Alta  
**Módulos afectados:**
- `backend/src/main/java/com/vertice/sistemas/engine/economy/StoreInventoryEngine.java`
- `backend/src/main/java/com/vertice/sistemas/engine/economy/ContainerRules.java`
- `backend/src/main/java/com/vertice/sistemas/bridge/GameBridge.java`
- `frontend/src/features/inventory/inventoryGrouping.ts`
- `frontend/src/features/os/apps/AlmacenTracePage.tsx`

---

## Problemas encontrados

### 7.1 Desbordamiento silencioso del Almacén (`findFreeShelfSlot`)
- **`StoreInventoryEngine.java` (`findFreeShelfSlot`, líneas 117-177; `storeToWarehouse`, líneas 468-487):**
  - Cuando las 30 gabetas (`ORDERED_SHELVES`) están llenas, `findFreeShelfSlot` cae en el fallback `return new ShelfPos("A2_G1", 1, 1);` (línea 176).
  - `ContainerRules.java` define `SHELF_SLOTS = 12` y `maxPerSlot("WAREHOUSE", ...)` (líneas 21, 48-52), pero no existe ningún método `checkWarehouseCapacity` ni `storeToWarehouse` rechaza por falta de espacio.
  - **`inventoryGrouping.ts` (`getWarehouseSlotTargets`, líneas 118-129):** Cuando `(A2_G1, 1, 1)` se desborda con SKUs mezclados, `byPos.get(0)` agrupa todo bajo `firstChunk[0].name` y oculta el resto de los SKUs.

### 7.2 Colisión de seriales por `state.assetTraces.size() + 1`
- **`StoreInventoryEngine.java` (líneas 199-201)** y **`GameBridge.java` (líneas 606, 623, 655, 678, 694, 2079, 2090):**
  - Generan seriales usando `state.assetTraces.size() + 1`. Si algún `AssetTrace` fue eliminado (ej. rollback de `spareKind` en `GameBridge.java:2097`), `size() + 1` colisiona con un serial existente y sobrescribe su registro en `state.assetTraces`.

### 7.3 Auto-stocker roba ítems de las manos del jugador y transición prematura
- **`StoreInventoryEngine.java` (`tickWarehouseWorker`, líneas 239-259):** `GOING_TO_DOCK` registra los ítems con `PICKED_UP_DOCK` → `status = "EN_MANO"`. En `RETURNING_TO_SHELF` (líneas 254-258) barre *todos* los `assetTraces` con `orderId.equals(t.orderId) && "EN_MANO".equals(t.status)`. Si el jugador recogió un equipo de esa orden en `inv.handsDeviceId`, el NPC se lo guarda al almacén sin limpiar `inv.handsDeviceId`.
- **`storeToWarehouse` (líneas 475-485):** Solo comprueba `EN_ANDEN` y `EN_MANO` para marcar el pedido como `"ENTREGADO_ALMACEN"`, ignorando `"EN_MOCHILA"` y `"EN_CARRITO"`.

### 7.4 `STORE_TO_WAREHOUSE` roto para Mochila y desync de estados en `AlmacenTracePage.tsx`
- **`GameBridge.java` (`STORE_TO_WAREHOUSE`, líneas 1568-1575):** Busca `"EN_MANO".equals(t.status)` dentro de `inv.bagSerials`, cuando los ítems de mochila tienen `status = "EN_MOCHILA"`, por lo que no guarda nada.
- **`AlmacenTracePage.tsx` (líneas 19, 31, 236):**
  - Usa `'EN_MESA'` en `STATUS_STYLE` y `TRANSIT_STATUSES`, pero el backend emite `'EN_MANTENIMIENTO'`.
  - No contempla el estado `'DANADO'` que `StoreInventoryEngine.recordAssetEvent` asigna en `case "FAILED"` (línea 300).
  - Muestra el botón `Baja` (`DISPOSE_ASSET`) en ítems que están en `'EN_BASURERO'`, `'EN_TRASLADO_EWASTE'` o `'EN_MANO'`.
