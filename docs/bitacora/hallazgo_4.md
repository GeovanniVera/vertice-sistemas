# Hallazgo 4 — Mesa de Ensamblaje (`Workbench`)

**Severidad:** Crítica  
**Módulos afectados:**
- `backend/src/main/java/com/vertice/sistemas/bridge/GameBridge.java`
- `backend/src/main/java/com/vertice/sistemas/engine/hardware/HardwareEngine.java`
- `frontend/src/features/infrastructure/WorkbenchModal.tsx`
- `frontend/src/features/infrastructure/WorkbenchAssemblyCanvas.tsx`

---

## Problemas encontrados

### 4.1 `INSTALL_WORKBENCH_PART` no valida compatibilidad de slot y sobrescribe piezas
- **`GameBridge.java` (líneas 2171-2229):** Solo llama a `hardwareEngine.canInstallComponent(dev, targetSlot)` (que verifica el padre `defaultParentForSlot`), pero **nunca valida que `trace.slot` sea compatible con `targetSlot`** (a diferencia de `REPLACE_COMPONENT` en línea 291). Cualquier pieza en bandeja (incluso un cable SATA o RAM) puede instalarse en cualquier slot (ej. `cpu` o `gpu`).
- **`GameBridge.java` (línea 2203) / `HardwareEngine.java` (líneas 890-903):** `canInstallComponent` tampoco comprueba `dev.components.containsKey(targetSlot)`, por lo que `dev.components.put(targetSlot, ...)` sobrescribe en silencio cualquier pieza ya instalada sin devolverla a la bandeja ni actualizar su `AssetTrace`.

### 4.2 Piezas dañadas se reparan mágicamente al instalarse en mesa
- **`GameBridge.java` (línea 2203):** Crea `new HardwareComponent(targetSlot, serial, trace.name, 100, trace.capacityValue)` fijando `health = 100` en lugar de usar `trace.health` (como sí hace `INSERT_DISK` en línea 441).

### 4.3 Cables internos de PSU rotos para `server` y `nas`
- **`WorkbenchAssemblyCanvas.tsx` (líneas 184, 200, 326):** Habilita `atx24`, `pwrDisk` y `pwrDisk2` comprobando `comps.psu || comps.psuA || comps.psuB`.
- **`GameBridge.java` (`TOGGLE_INTERNAL_CABLE`, líneas 2344-2350):** Solo verifica `dev.components.containsKey("psu")`, por lo que conectar cables internos en servidores/NAS con `psuA`/`psuB` siempre falla.

### 4.4 Bandeja sin límite real, `setHoverInfo` muerto y desync de wattaje/Manos
- **Bandeja sin límite (`WorkbenchModal.tsx:249` vs `GameBridge.java:1924-1938, 2263-2268`):** La UI muestra `totalSlots={8}`, pero `STAGE_PART_BENCH` y `REMOVE_WORKBENCH_PART` no imponen límite de 8 ni validan que el ítem sea pieza pequeña/interna.
- **Feedback perdido (`WorkbenchAssemblyCanvas.tsx:66`):** `const setHoverInfo = (_msg: string) => {};` descarta todos los mensajes de error o guía (equipo encendido, falta placa base, incompatibilidad).
- **Wattaje desincronizado (`WorkbenchModal.tsx:58-60` vs `HardwareEngine.java:363-391`):** El frontend suma `c.watts || 0`, mientras que el backend usa `defaultWattsForSlot` cuando `c.watts <= 0` y suma `10W` por `storageBay` ocupada.
- **Pieza en `HANDS` (`WorkbenchModal.tsx:231`):** `selectedPart` excluye `selection.source === 'HANDS'`, impidiendo instalar una pieza que el jugador tenga en manos sin pasarla antes a bandeja.
