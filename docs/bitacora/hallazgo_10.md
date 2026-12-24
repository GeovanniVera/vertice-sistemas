# Hallazgo 10 — Mundo 2D e Interacciones (`GameWorldCanvas` / `interactions`)

**Severidad:** Media-Alta  
**Módulos afectados:**
- `frontend/src/features/world/GameWorldCanvas.tsx`
- `frontend/src/features/world/interactions.ts`

---

## Problemas encontrados

### 10.1 Simulación paralela en React que sobrescribe `WorldState`
- **`GameWorldCanvas.tsx` (líneas 172-173, 607-724):** Mantiene `demoDockOrdersRef`, `demoShelfTracesRef`, `demoWorkerRef` y `collectorAnimRef` en refs de React simulando pedidos, estantes y animaciones localmente, sobrescribiendo `worldState.warehouseWorker`, `worldState.storeOrders`, `worldState.assetTraces` y `worldState.ewasteCollector` al renderizar (violando la regla de única fuente de verdad en `WorldState`).
- **`activeFloor` (`GameWorldCanvas.tsx:205`):** Se guarda en `useState` local inicializado una sola vez desde `myInv?.floor`, sin sincronizarse si el backend cambia el piso del jugador.

### 10.2 Re-renders continuos a ~60Hz en `requestAnimationFrame`
- **`GameWorldCanvas.tsx` (línea 567):** Llama a `setNearbyTarget(target)` en cada frame del loop `raf` (~60 veces por segundo), pasando un objeto nuevo devuelto por `findBestInteractable(...)` y provocando re-renders constantes incluso con el jugador quieto.

### 10.3 Colisiones y spawn incorrectos en `interactions.ts`
- **`resolveSpawnPos` (línea 151):** Usa `FLOOR_GRIDS.B1[row]?.[col]` fijo en lugar de `FLOOR_GRIDS[inv.floor]`, evaluando colisiones contra el plano de `B1` cuando el jugador aparece en `P1`/`P2`/`P3`.
- **`isTileBlocked` (líneas 215, 221):**
  - Comprueba `tile === 1 || tile === 2`, aunque `buildFloorGrid` solo genera `0`, `1` o `4`.
  - Solo bloquea `WAREHOUSE_NODE` (`tx: 9, ty: 15`), dejando las otras 29 gabetas (`WAREHOUSE_SHELVES`) totalmente atravesables.

### 10.4 Código muerto y etiquetas engañosas en mesas (`desk`)
- **`interactions.ts` (`executeInteraction`, líneas 564-592):** Como `onOpenWorkstation` siempre está definido desde `App.tsx` y `GameWorldCanvas.tsx`, el `return` temprano en línea 564 vuelve inalcanzables las líneas 568-592 (colocación directa con `[E]`). Sin embargo, `findBestInteractable` (líneas 382-409) sigue mostrando etiquetas engañosas como `"[E] Colocar Monitor en mesa"` o `"[E] Desmontar Monitor"`.
- **Estaciones completas (`interactions.ts:183-186, 198-203`):** Una estación completa se emite como `kind: 'pc'` (abre directo el OS/Terminal) y no permite abrir `WorkstationModal` desde `[E]` en el mapa 2D.
