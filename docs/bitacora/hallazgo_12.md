# Hallazgo 12 — Archivos Huérfanos, Props Muertos y Estado Local

**Severidad:** Media  
**Módulos afectados:**
- `frontend/src/features/world/BuildingMap2D.tsx`
- `frontend/src/features/world/GameWorldCanvas.tsx`
- `frontend/src/features/infrastructure/DeviceInspectorModal.tsx`
- `frontend/src/features/hud/CartDrawer.tsx`

---

## Problemas encontrados

### 12.1 Archivo huérfano (`BuildingMap2D.tsx`)
- **`frontend/src/features/world/BuildingMap2D.tsx` (líneas 1-291):** No se importa ni utiliza en ningún archivo de `frontend/src/`. Fue reemplazado por `GameWorldCanvas.tsx` y permanece en el repositorio incumpliendo la Regla 4 de `GEMINI.md` (*"Cero archivos huérfanos"*).

### 12.2 Props y callbacks muertos en `GameWorldCanvas.tsx`
- **`onInspectDevice`:** Declarado en `GameWorldCanvasProps` (línea 90) y pasado desde `App.tsx` (línea 334), pero nunca desestructurado ni invocado en `GameWorldCanvas.tsx` (línea 117).
- **`onOpenEmptyWall`:** Declarado (línea 95), desestructurado (línea 137) y guardado en `stateRef` (líneas 361, 374), pero nunca pasado a `InteractionHandlers` en `triggerInteract` (líneas 400-419).
- **`pauseMenuOpen` vs `useGameHotkeys` (líneas 236-247, 287-295):** `pauseMenuOpen` bloquea el movimiento del canvas en `anyModalOpen`, pero no se incluye en `disabled` de `useGameHotkeys`.

### 12.3 Estado local desincronizado en `DeviceInspectorModal.tsx` y fallback legacy en `CartDrawer.tsx`
- **`DeviceInspectorModal.tsx` (línea 18):** `useState(device.hostname || ...)` inicializa `hostname` una sola vez sin `useEffect` ni `key={inspectedDeviceId}` en `App.tsx` (línea 484), pudiendo mostrar un hostname obsoleto al cambiar de dispositivo sin cerrar el modal.
- **`CartDrawer.tsx` (líneas 59, 65-66):** Conserva fallback a `inventory.cartDeviceIds` / `inventory.cartSerials`, campos legacy que el backend actual ya no llena.
