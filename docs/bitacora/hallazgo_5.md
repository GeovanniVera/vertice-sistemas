# Hallazgo 5 — Estación de Trabajo, Periféricos y USB

**Severidad:** Crítica  
**Módulos afectados:**
- `backend/src/main/java/com/vertice/sistemas/bridge/GameBridge.java`
- `frontend/src/features/os/WorkstationModal.tsx`
- `frontend/src/features/os/PcTowerPane.tsx`

---

## Problemas encontrados

### 5.1 Acciones Ethernet rotas en `WorkstationModal.tsx`
- **`WorkstationModal.tsx` (`handleEth0Action`, líneas 339-355):**
  - Línea 340 despacha `'CONNECT_PC_TO_FACEPLATE'` (no existe en `GameBridge.java`, el nombre real es `'CONNECT_DEVICE_FACEPLATE'`).
  - Línea 353 despacha `'DISCONNECT_DEVICE_CABLE'` (no existe en `GameBridge.java`, los nombres reales son `'UNPLUG_PC_ETHERNET'` / `'DISCONNECT_DEVICE_FACEPLATE'`).
  - Ambas acciones devuelven `"Acción desconocida"`.

### 5.2 `PLACE_PC_ON_DESK` fuerza `vgaConnected = true` y no valida ensamblaje
- **`GameBridge.java` (líneas 724-759):**
  - Línea 748 fija `dev.vgaConnected = true` incluso cuando `desk.hasMonitor` es `false`.
  - Al renombrar `PC-CUSTOM-XX` → `PC-VEN-01` (líneas 736-743), no actualiza `AssetTrace.currentLocation` de los componentes internos ya instalados en ese PC.
  - No valida que el PC tenga lo mínimo ensamblado (puede montarse un chasis vacío).

### 5.3 Fuga de `AssetTrace` y duplicación al desmontar Monitor y Periféricos
- **`GameBridge.java` (`PLACE_MONITOR_ON_DESK` / `PLACE_PERIPHERALS_ON_DESK` / `UNMOUNT_DESK_EXTRAS`, líneas 760-799, 1787-1820):**
  - `WorkstationDesk` solo guarda booleanos (`hasMonitor`, `hasPeripherals`) sin guardar el `serial` original.
  - Al desmontar (`UNMOUNT_DESK_EXTRAS`, líneas 1793, 1813), crea seriales nuevos `"SN-MON-..."` y `"SN-PER-..."` dejando los originales permanentemente en `"INSTALLED"`.
  - No valida `dev.vgaConnected` ni `desk.monitorAcConnected` al desmontar monitor (y `WorkstationModal.tsx:644` no deshabilita `"Desmontar"` aunque VGA esté conectado).
  - Al desmontar periféricos (línea 1818) agrega a `inv.bagSerials` sin llamar a `ContainerRules.checkBagCapacity`.

### 5.4 Puertos USB huérfanos, `INSERT_USB` legacy y falta de bloqueos
- **`UNMOUNT_DEVICE` (`GameBridge.java:1744-1780`):** Limpia `dk.deviceId = null` (línea 1769), pero **no limpia `dk.keyboardUsbPort` ni `dk.mouseUsbPort`**. Si luego se coloca otro PC en esa mesa, `WorkstationModal.tsx:222-223` muestra teclado y ratón conectados aunque el nuevo PC tenga `bios.usbPorts` vacío.
- **`INSERT_USB` (`GameBridge.java:311-317`):** Sigue activo como acción legacy que inyecta `dev.bios.usbInserted = iso` sin exigir memoria USB en inventario.
- **`PLUG_USB_FROM_BAG` / `UNPLUG_USB_TO_BAG` (`GameBridge.java:318-385`):** `PLUG_USB_FROM_BAG` no valida que el puerto pertenezca a `front1..front2, rear1..rear4`; `UNPLUG_USB_TO_BAG` no valida `checkBagCapacity` ni actualiza `trace.status`/`currentLocation`.
- **Bloqueo multijugador ausente:** Ninguna de las acciones USB/monitor/VGA (`PLUG_DESK_PERIPHERAL_USB`, `UNPLUG_DESK_PERIPHERAL_USB`, `PLUG_USB_FROM_BAG`, `UNPLUG_USB_TO_BAG`, `SELECT_USB_BOOT`, `SET_BOOT_ORDER`, `INSERT_USB`, `SET_AC_RECOVERY`, `TOGGLE_MONITOR_AC`, `TOGGLE_VGA`) verifica `lockManager.isLockedByOther`.

### 5.5 Desyncs en `PcTowerPane.tsx`
- Línea 73: `realPower` no comprueba `device.requireInternalCables && !device.internalCables?.includes('atx24')`.
- Línea 359: Muestra el texto fijo `"PSU 500W · 110V AC"` sin leer la PSU instalada.
- Línea 86: `canUnmountPc` solo revisa `eth0`, mientras `HardwareEngine.canUnmountFromRack` revisa todas las interfaces.
