# Hallazgo 9 — Inventarios, Contenedores y Diablitos (`CartModal` / Mochila)

**Severidad:** Alta  
**Módulos afectados:**
- `backend/src/main/java/com/vertice/sistemas/bridge/GameBridge.java`
- `backend/src/main/java/com/vertice/sistemas/engine/economy/ContainerRules.java`
- `frontend/src/features/inventory/CartModal.tsx`
- `frontend/src/features/inventory/inventoryGrouping.ts`
- `frontend/src/features/hud/BackpackDrawer.tsx`
- `frontend/src/features/hud/CartDrawer.tsx`

---

## Problemas encontrados

### 9.1 Bypass de capacidad de Mochila y desync de `ItemSize.LARGE`
- **`ContainerRules.java` (`sizeForSlot`, líneas 25-33) vs `StoreInventoryEngine.CATALOG`:** Slots como `motherboard`, `psu`, `psuB`, `breaker`, `upsBattery` y `furniture_*` caen en `default -> ItemSize.LARGE` (`maxPerSlot("BAG", LARGE) == 0`), pero `CATALOG` los etiqueta `"small"`.
- **`GameBridge.java` (`PICKUP_DOCK_ORDER`, líneas 1532-1536; `REMOVE_FACEPLATE`, líneas 679-684):** Añaden ítems directo a `inv.bagSerials` sin llamar a `ContainerRules.checkBagCapacity`, permitiendo desbordar los 12 slots de Mochila e introducir ítems `LARGE`.
- **`PICKUP_ASSET` (`monitor`/`pc`, líneas 1421-1455) y `PICKUP_DOCK_ORDER` (líneas 1508-1530):** Llaman a `storeInventoryEngine.pickupAsset` (deja `trace.status = "EN_MOCHILA"` y `currentLocation = "Mochila de ..."`) aunque el ítem se coloque en `inv.handsDeviceId`. Además, `PICKUP_DOCK_ORDER` omite `pc.requireInternalCables = true` (que sí pone `PICKUP_ASSET` en línea 1452) y muestra `"Tus manos están ocupadas con null"` si `picked == 0`.

### 9.2 `TRANSFER_ASSET` (`spareKind` y `transferSingleSerial`)
- **`GameBridge.java` (`TRANSFER_ASSET`, líneas 2051-2111):** Los cables `spareKind` (`cat6`, `fiber`, `c13`) acuñados desde `sparePatchCables`/`spareFiberJumpers`/`sparePowerCables` no permiten destino `WAREHOUSE` directo desde `BAG` ni se reintegran a los contadores `spare*` al volver a `BAG`.
- **`transferSingleSerial` (`GameBridge.java:2918-2934, 2948-2975`):**
  - En `WAREHOUSE -> ...`, llama a `pickupAsset` primero y registra un evento espurio `"Mochila de ..."` incluso al mover directo a `CART` o `HANDS`.
  - En `... -> WAREHOUSE`, remueve `serial` del contenedor origen *antes* de llamar a `storeToWarehouse`; si `storeToWarehouse` falla, el ítem desaparece del origen.

### 9.3 Diablitos (`GRAB_CART` / `DROP_CART`) y `CartModal.tsx`
- **Radio inconsistente:** `GRAB_CART` (`GameBridge.java:1655`) exige distancia `<= 3.0`, mientras `resolveAccessibleCart` (`GameBridge.java:2887`) y `cartHelpers.ts:15` usan `<= 4.0`.
- **Código muerto en `DROP_CART`:** `GameBridge.java:1682-1689` tiene un bucle `for` que hace `break` sin guardar el valor antes del bucle real en líneas 1690-1703.
- **`CartModal.tsx` muestra carritos inaccesibles (`floorCarts`):** Filtra solo por `c.floor === currentFloor` en lugar de `isCartAccessible(c, inventory)`, permitiendo intentar mover ítems hacia diablitos que el backend rechazará por distancia.
- **`CartModal.tsx` animaciones con `srcSlotIdx = 0`:** En transferencia por `[E]` / clic (líneas 210, 232, 260, 270, 294), la animación siempre sale del slot `0` en vez del slot seleccionado.

### 9.4 Desyncs heredados en `BackpackDrawer`, `inventoryGrouping` y `CartDrawer`
- **`BackpackDrawer.tsx` (líneas 74-79, 126-127) e `inventoryGrouping.ts` (líneas 180-185):** Escanean `a.status === 'EN_INVENTARIO'` (estado obsoleto que el backend ya no emite), y `BackpackDrawer.tsx` agrupa `patchCable`/`fiberJumper`/`powerCable` de `bagSerials` de 4 en 4 en lugar de 12 en 12.
- **`CartDrawer.tsx` (líneas 59, 65-66) y `ContainerRules.checkCartCapacity` (líneas 82-84):** Mantienen fallback/referencias legacy a `inv.cartSerials` / `inv.cartDeviceIds`.
