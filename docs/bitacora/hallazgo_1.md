# Hallazgo 1 — Faceplates gratuitos, duplicables e inconsistentes

**Severidad:** Crítica  
**Módulos afectados:**
- `backend/src/main/java/com/vertice/sistemas/bridge/GameBridge.java`
- `frontend/src/features/infrastructure/FaceplateModal.tsx`

---

## Problemas encontrados

### 1.1 Creación e instalación gratuita de Faceplates (sin consumir inventario)
- **`GameBridge.java` (`CREATE_FACEPLATE`, líneas 896-921):** Crea un nuevo `Faceplate` en `state.faceplates` sin validar ni consumir ningún ítem `faceplate-6p` / `furniture_faceplate` del inventario del jugador.
- **`GameBridge.java` (`ADVANCE_FACEPLATE_STEP`, líneas 922-956):** Al avanzar al estado `"INSTALLED"` (líneas 938-956), si no se pasa `serial` y `inv.bagSerials` no tiene un serial con prefijo `FP-`, `ROS-` o `*OUTLET*` (cuando en realidad `StoreInventoryEngine` genera seriales `SN-*` para `faceplate-6p`), el sistema genera un serial sintético `fp.serial = "FP-" + fp.label + "-" + (state.tickCount % 1000)` (líneas 953-955) e instala el faceplate **gratis**.

### 1.2 Duplicación infinita de `faceplate-6p` en `REMOVE_FACEPLATE`
- **`GameBridge.java` (`REMOVE_FACEPLATE`, líneas 666-689):**
  - No valida `fp.status`: puede ejecutarse incluso cuando `fp.status` ya es `"EMPTY_WALL"`, `"CUT_OPEN"`, etc.
  - Resetea `fp.status = "EMPTY_WALL"` y **crea un `AssetTrace` nuevo (`SN-FURN-FP-...`, SKU `faceplate-6p`)** dentro de `inv.bagSerials` (líneas 680-685). Repetir `ADVANCE_FACEPLATE_STEP` → `REMOVE_FACEPLATE` (o spamear `REMOVE_FACEPLATE`) genera `faceplate-6p` infinitos.
  - Tampoco verifica si un faceplate `"rack"` sigue referenciado por `trunkFaceplateId` / `trunkPortId` de faceplates `"department"`.

### 1.3 Tendido de mazo UTP gratuito y sobrescritura de puertos troncales
- **`GameBridge.java` (`CONNECT_WALL_TRUNK`, líneas 1013-1043; `ADVANCE_FACEPLATE_STEP` -> `CABLE_PULLED`, líneas 957-976):** Ninguno verifica ni consume cable UTP/RJ45 del inventario del jugador.
- **`CONNECT_WALL_TRUNK` (líneas 1030-1035):** Sobrescribe `deptPort.trunkFaceplateId` y `deptPort.trunkPortId` para `p1..p6` sin verificar si `rackFp:p1..p6` ya están asignados a otro faceplate de departamento (a diferencia de `ASSIGN_FACEPLATE_PAIR` en líneas 998-1003).

### 1.4 JSX muerto duplicado en `FaceplateModal.tsx`
- **`FaceplateModal.tsx` (líneas 419-549):** Dentro de la rama `(faceplate.status === 'CABLE_PULLED' || faceplate.status === 'PUNCH_DOWN')` y dentro de `T568B_PINS.map(...)`, existe una copia inalcanzable de `if (faceplate.status === 'INSTALLED') { return (...); }` antes del `<button>` del pin.
