# Hallazgo 6 — BIOS / POST, Térmica y Terminal OS

**Severidad:** Crítica  
**Módulos afectados:**
- `backend/src/main/java/com/vertice/sistemas/engine/hardware/BiosBootEngine.java`
- `backend/src/main/java/com/vertice/sistemas/engine/hardware/HardwareEngine.java`
- `backend/src/main/java/com/vertice/sistemas/engine/os/OsEngine.java`

---

## Problemas encontrados

### 6.1 Las PCs armadas en taller siempre fallan el POST en `BiosBootEngine`
- **`BiosBootEngine.java` (`runPostAndBoot`, líneas 38-44):**
  - Solo busca `dev.components.get("ram")` y `dev.components.get("disk")`.
  - Sin embargo, `WorkbenchAssemblyCanvas` y `INSTALL_WORKBENCH_PART` (`GameBridge.java:2189`) instalan la RAM en **`ram1`..`ram4`** y permiten discos en **`ssd_nvme`** o **`disk2`**.
  - Como `components.get("ram")` es `null` en PCs armadas en taller (y `disk` es `null` si solo hay NVMe), el POST falla siempre con `"NO_DISK"`.
  - Además, si falta `cpu` o `ram`, devuelve el mismo código `"NO_DISK"` en vez de un error de CPU/RAM (línea 42).

### 6.2 Requisitos de hardware y cables internos ignorados al arrancar/instalar
- **`BiosBootEngine.java` (líneas 38-44, 96-100):** `runPostAndBoot` e `installOsFromUsb` nunca verifican:
  - Presencia/salud de `motherboard`.
  - `internalCables` (`sata` / `pwrDisk`) cuando `dev.requireInternalCables` es `true`: una PC puede arrancar e instalar un SO en un disco SATA sin tener conectado el cable SATA ni el cable de poder.
- **`HardwareEngine.java` (`tick`, línea 54):** Si `dev.components.get("coolingFan") == null`, asume `fanHealth = 100` por defecto, permitiendo operar sin cooler instalado sin penalización térmica.

### 6.3 Estado de USB tras instalar SO (`installOsFromUsb`)
- **`BiosBootEngine.java` (línea 138):** Limpia `dev.bios.usbInserted = null`, pero deja la memoria montada en `dev.bios.usbPorts` / `usbPort` / `usbSerial`.

### 6.4 Bugs en `OsEngine.java`
- **Comando `shutdown` (líneas 101-108):** Pone `dev.powered = false; dev.bios.osRunning = false;` sin poner `dev.powerSwitch = false` ni recalcular `hardwareEngine.updatePowerAndUps` / `networkEngine.tick`. Con `acPowerRecovery = "last"`, un corte de luz vuelve a encender el equipo.
- **`activeSessionUsers` (líneas 15, 58):** Es compartido por `deviceId` (no por jugador) y asume `"sysadmin"` por defecto incluso si ese usuario no se creó durante `installOsFromUsb` o nadie ha hecho login.
- **`ip set` (líneas 183-222):** Hardcodea `"eth0"` ignorando otras NICs.
- **`dns add` (líneas 439-449):** No valida formato IPv4 para la IP agregada.
