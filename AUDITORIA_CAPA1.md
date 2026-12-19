# Auditoría Técnica de Capa 1 (Física) — Vértice Sistemas

**Alcance:** Solo Capa 1 (energía/respaldo, cableado/faceplates/rack, ponchado T568B, Cable Tester, validación óptica, persistencia/multijugador y tests).  
**Modo:** Solo lectura (sin modificaciones al proyecto).

---

## A. Resumen Ejecutivo

La Capa 1 de Vértice Sistemas tiene un **núcleo determinista funcional** para enlaces L1 básicos (`linkUp`), propagación de cortes de energía por zonas de `BreakerBox` / `UPS` y flujo estructurado `PC → Faceplate Depto → Faceplate Rack → PATCH-PANEL-01 → Switch`, sincronizado por WebSocket y persistido en PostgreSQL. Sin embargo, gran parte de la física eléctrica y de medios es **inexistente o puramente visual**:

1. **Cable Tester y Ponchadora no implementados (Crítico):** `cable-tester` y `punch-tool` están marcados con `implemented: false` (`HudMiniRail.tsx:52-64`); no existen estados `PASS/OPEN/MISWIRE/SHORT` ni validación de los 8 hilos T568B en backend (`FaceplateModal.tsx:88-92`, `GameBridge.java:454-516`).
2. **Sin validación óptica ni ODF/transceptores reales (Crítico):** `FP-FIBRA-P1/P2/P3` existen en `ScenarioFactory.java:239` sin uso; el enlace `IDF ↔ SW-CORE` es directo `Switch ↔ Switch` y no hay potencia Rx/Tx, láser ni presupuesto óptico.
3. **Sobrecarga eléctrica no dispara breakers (Alto):** `BreakerSlot.loadWatts` y `maxWatts` nunca se comparan ni suman en `HardwareEngine.java`; `TRIPPED` y `BURNED` solo ocurren por `SIMULATE_BREAKER_FAULT` (`GameBridge.java:991-1004`).
4. **UPS no usa watts, no cubre PCs y no auto-restaura (Alto):** La descarga es fija (`-2.0%` por tick) sin carga en watts (`HardwareEngine.java:86`); no hay UPS para PCs y al volver la luz los equipos apagados no re-arrancan (`HardwareEngine.java:76-129`).
5. **Encendido sin PSU y `TOGGLE_POWER` ignora Breaker/UPS (Alto):** `HardwareEngine.canPowerOn` (`HardwareEngine.java:59-64`) retorna `true` si `psu == null` y no valida `BreakerBox`/`UPS`, permitiendo encender momentáneamente un equipo sin luz hasta el siguiente tick.

---

## B. Tabla de Cumplimiento (Checklist Capa 1)

| Ítem | Estado | Evidencia (`archivo:línea`) | Comentario |
| :--- | :---: | :--- | :--- |
| **1. Cadena eléctrica completa** (`BreakerBox → UPS → PDU → PSU`); sin energía no enciende y puertos `linkDown` | ⚠️ | `HardwareEngine.java:16-129`, `HardwareEngine.java:59-64`, `GameBridge.java:102-112`, `NetworkEngine.java:19-38` | El tick apaga `powered = false` si falta Breaker/UPS/PDU/PSU y `NetworkEngine.tick` pone `linkUp = false`. Pero `canPowerOn` permite `psu == null` y no verifica Breaker/UPS (permite encender 1 tick). PCs no tienen UPS intermedio. |
| **2. Límite de carga en `BreakerBox` (`TRIPPED` por sobrecarga)**; exceder watts apaga zona hasta restaurar | ⚠️ | `DeviceModel.java:495-496`, `BreakerBoxModal.tsx:175`, `HardwareEngine.java:65-145`, `GameBridge.java:991-1004` | **Solo visual:** `BreakerBoxModal.tsx:175` muestra `loadWatts / maxWatts`, pero el backend nunca compara `loadWatts > maxWatts`. `TRIPPED`/`BURNED` solo se activan con `SIMULATE_BREAKER_FAULT`. Si está `TRIPPED` o `BURNED`, sí apaga la zona hasta restaurar/reemplazar. |
| **3. UPS en modo `ON_BATTERY` ante corte**; alerta, descarga según watts y apaga al 0% | ⚠️ | `HardwareEngine.java:76-96`, `MonitoringEngine.java:27-138`, `ScenarioFactory.java:235,243` | Cambia a `ON_BATTERY` (`<=25%` `CRITICAL`, `0%` `OFF`) y apaga IDF/MDF al llegar a `0%`. **Pero** descarga a tasa fija `-2.0%/tick` (ignora watts), **no genera alerta** de `ON_BATTERY` en `MonitoringEngine` y no existe UPS para PCs. |
| **4. Recorrido físico completo** (`PC → Faceplate escritorio → Faceplate IDF → Patch Panel → Switch IDF → ODF/SFP+ → SW-CORE`) | ⚠️ | `NetworkEngine.java:38-94,320-351`, `ScenarioFactory.java:147-193,238-244` | Cumple `PC → FP Depto → FP Rack/IDF → PATCH-PANEL-01 → Switch IDF`. **Falta ODF/SFP+**: `IDF-P1/P2:uplink` va directo a `SW-CORE` (`ScenarioFactory.java:150,265`); `FP-FIBRA-P1/P2/P3` están desconectados. |
| **5. Cortar o desconectar cualquier tramo apaga el enlace** (`linkUp = false` en ambos extremos) | ✅ | `NetworkEngine.java:19-58,118-156`, `GameBridge.java:252-267,589-609,644-694` | Desconectar cable (`DISCONNECT_CABLE`), desconectar faceplate (`DISCONNECT_DEVICE_FACEPLATE`, `DISCONNECT_RACK_FACEPLATE_PATCH`) o dañar cable (`cableHealth = 0`) pone `linkUp = false` en ambos extremos. |
| **6. `RackWorkspace` frontal/trasero consistente por piso**; conteo real en `PATCH-PANEL-01`, botones `ppXX` y etiquetas (`IDF-R1` vs `P1`) | ⚠️ | `RackWorkspace.tsx:111-126,412-435,700-835`, `ScenarioFactory.java:168,191,239` | Conteo por piso (`X/48 en P2 (Y total)`), vista frontal 24×2, bloque `SFP+` y botones `ppXX` compactos funcionan. **Inconsistencia:** en pisos (`P1/P2/P3`) muestra el `PATCH-PANEL-01` central de `B1` y el selector trasero permite mezclar `FP-FIBRA-*` con `FP-IDF-*` (`role="rack"`). |
| **7. Ponchado `T568B` / IDC 110** valida orden de 8 hilos; hilo suelto o par invertido degrada o tumba enlace | ❌ | `FaceplateModal.tsx:18-27,88-92,185-239`, `HudMiniRail.tsx:59-64`, `GameBridge.java:454-516` | **Solo visual en UI:** `FaceplateModal` pide pulsar 8 botones en cualquier orden; el backend no valida secuencia, pares ni herramienta `punch-tool` (`implemented: false`). No existen fallos por hilo. |
| **8. Cable Tester detecta `PASS` (1..8 sincronizado)** | ❌ | `HudMiniRail.tsx:52-57`, `DeviceModel.java:54` | **NO ENCONTRADO:** `cable-tester` tiene `implemented: false` (`(Próximamente)`). No hay UI ni lógica backend para `PASS`. |
| **9. Cable Tester detecta `OPEN`, `MISWIRE` y `SHORT`** | ❌ | `HudMiniRail.tsx:52-57` | **NO ENCONTRADO** en `backend/src` ni `frontend/src`. |
| **10. Validación óptica de fibra (`LC Duplex` / `SFP+`)**: continuidad, potencia Rx/Tx o estado del láser | ❌ | `RackWorkspace.tsx:41-46,253`, `ScenarioFactory.java:239` | **Solo visual en UI:** `RackWorkspace` pinta amarillo los puertos `uplink`/`riser` como `SFP+` y filtra `isSfpPort` al conectar, pero en backend son `NetInterface` genéricos sin potencia Rx/Tx, láser ni presupuesto óptico. |

---

## C. Mapa del Proyecto e Inventario de Capa 1 (Pasos 1–3 y 12)

### 1. Arquitectura y Stack
- **Backend:** Java 21 + Spring Boot 3.4.3 (`spring-boot-starter-web`, `websocket`, `data-jpa`, PostgreSQL en runtime y H2 en test) (`backend/pom.xml:18-53`).
  - **Modelo de datos:** `DeviceModel.java` (`WorldState`, `DeviceState`, `NetInterface`, `HardwareComponent`, `BiosState`, `Faceplate`, `FaceplatePort`, `BreakerBox`, `BreakerSlot`, `UpsUnit`).
  - **Tick loop (2 Hz):** `RoomRegistry.tickAllRooms()` (`RoomRegistry.java:120-146`) ejecuta cada 500 ms: `osEngine.tick → hardwareEngine.tick → networkEngine.tick → backupEngine.tick → storeInventoryEngine.tick → siemEngine.tick → monitoringEngine.tick`, persiste cada 20 ticks y emite `STATE_PATCH`.
  - **WebSocket / HTTP:** `GameWebSocketHandler.java:60-74` (JSON puro: `JOIN_ROOM`, `PLAYER_ACTION`, `TERMINAL_CMD`, `NAVIGATE_URL`, `SAVE_GAME`) y `RoomController.java` (`/api/catalog`, `/api/rooms`, `/api/saves`).
- **Frontend:** React 18.3.1 + TypeScript 5.6.3 + Vite 6.0.5 (`frontend/package.json:11-24`).
  - **Estado y red:** `App.tsx:22-140` mantiene `worldState` recibido por `STATE_PATCH` y envía `PLAYER_ACTION`.
  - **UI Capa 1:** `GameWorldCanvas.tsx`, `BreakerBoxModal.tsx`, `FaceplateModal.tsx`, `RackWorkspace.tsx`, `DeviceInspectorModal.tsx`, `HudMiniRail.tsx`.

### 2. Fuente de Verdad: ¿Guardado o Derivado?
- **`powered`:** **Híbrido (guardado + sobreescrito por `HardwareEngine`).** Se guarda en `DeviceState.powered` (`DeviceModel.java:292`). `GameBridge` (`TOGGLE_POWER`, `TOGGLE_PDU`) lo muta por evento, y cada tick `HardwareEngine.tick()` / `updatePowerAndUps()` (`HardwareEngine.java:25-30,97-130`) lo fuerza a `false` si falta Breaker, UPS, PDU o PSU (`health <= 0`), pero **nunca** lo vuelve a `true` automáticamente al restaurar energía.
- **`linkUp`:** **Derivado cada tick y tras acciones de red.** `NetInterface.linkUp` (`DeviceModel.java:324`) se recalcula en `NetworkEngine.tick()` (`NetworkEngine.java:17-58`): primero limpia/evalúa enlaces directos `Device ↔ Device` y luego resuelve `Faceplate ↔ PATCH-PANEL-01 ↔ Switch`.
- **`cableHealth`:** **Guardado** en `FaceplatePort.cableHealth` (`DeviceModel.java:439`), modificado solo por `TOGGLE_FACEPLATE_CABLE_DAMAGE` (`GameBridge.java:675-694`).

### 3. Nomenclatura e Inconsistencias (Paso 12)
| Término en UI / Usuario | Término en Código / Datos | Evidencia | Inconsistencia |
| :--- | :--- | :--- | :--- |
| **Roseta / Faceplate** | `Faceplate` (`role: "department"` vs `"rack"`) | `DeviceModel.java:457-468`, `FaceplateModal.tsx:106` | Un mismo modelo representa la roseta de pared del departamento y la salida trunk en pared del IDF/MDF. |
| **MDF / Sala de Servidores** | `floor: "B1"`, `department: "MDF"`, `room: "SERVIDORES"`, `SW-CORE` | `ScenarioFactory.java:47,53,229`, `renderer.ts:229` | En B1 conviven `department="MDF"`, `department="TI"` (`PATCH-PANEL-01:102`) y `room="SERVIDORES"`. |
| **IDF-P1 vs IDF-R1** | `IDF-P1` (switch) vs `FP-IDF-P2-R1` (`label: "IDF-R1"`, faceplate) | `ScenarioFactory.java:94,191`, `RackWorkspace.tsx:715` | `IDF-R1` significa "IDF lado Derecho col 1" (en P2), pero visualmente parece "Rack 1" o "Piso 1" al aparecer en el selector de `RackWorkspace`. |
| **SFP+ / Fibra** | `uplink` / `p3-riser-p1` / `FP-FIBRA-P1` | `ScenarioFactory.java:56,95,239`, `RackWorkspace.tsx:41-46` | Solo la UI etiqueta `uplink` y `riser` como `SFP+ / Fibra`; en el backend son `NetInterface` de cobre idénticos. |

---

## D. Hallazgos Detallados

1. **[Crítico] Cable Tester (`PASS`/`OPEN`/`MISWIRE`/`SHORT`) y Ponchadora 110 no existen**
   - **Evidencia:** `HudMiniRail.tsx:52-64` (`implemented: false`), `FaceplateModal.tsx:88-92,185-239`, `GameBridge.java:454-516`.
   - **Descripción:** Los 8 hilos T568B en `FaceplateModal` aceptan cualquier orden de clics; no existe modelo de 8 hilos, fallos de ponchado ni comprobador de continuidad.
   - **Reproducción:** Abrir cualquier Faceplate en estado `CABLE_PULLED`, pulsar los 8 pines en orden aleatorio o inverso y completar la instalación; el enlace funciona al 100%.

2. **[Crítico] Enlace de fibra `IDF ↔ MDF` ignora `FP-FIBRA-*` y carece de validación óptica**
   - **Evidencia:** `ScenarioFactory.java:150,238-244,265`, `NetworkEngine.java:38-94`, `RackWorkspace.tsx:41-46`.
   - **Descripción:** `FP-FIBRA-P1/P2/P3` no participan en `NetworkEngine.resolveFaceplateLink`. `IDF-P1:uplink` e `IDF-P2:uplink` se conectan directo a `SW-CORE` sin ODF, sin transceptores `SFP+` y sin potencia Rx/Tx.
   - **Reproducción:** Inspeccionar `FP-FIBRA-P1` en el mapa; sus 6 puertos están vacíos mientras `IDF-P1` ya tiene enlace hacia `SW-CORE`.

3. **[Alto] `BreakerSlot` no dispara por sobrecarga (`loadWatts` vs `maxWatts` solo visual)**
   - **Evidencia:** `DeviceModel.java:495-496`, `BreakerBoxModal.tsx:175`, `HardwareEngine.java:65-145`.
   - **Descripción:** El backend nunca calcula ni suma watts reales de PCs/servidores ni dispara `TRIPPED` al superar `maxWatts`.
   - **Reproducción:** Conectar o encender todas las PCs de una fila o revisar `HardwareEngine.java`; `slot.loadWatts` permanece estático (`420W` / `1800W`).

4. **[Alto] `HardwareEngine.canPowerOn` permite encender sin PSU y omite validación de Breaker/UPS**
   - **Evidencia:** `HardwareEngine.java:59-64`, `GameBridge.java:102-112`.
   - **Descripción:** `psu == null || psu.health > 0` retorna `true` sin PSU. Además `TOGGLE_POWER` no verifica si el `BreakerBox` o `UPS` está activo, encendiendo el equipo por ~0.5s hasta el siguiente `tick()`.
   - **Reproducción:** Bajar el breaker `b1` de `BOX-P1-VEN`, pulsar `TOGGLE_POWER` en `PC-VENTAS-01`: `ACTION_RESULT` responde `ok: true` ("encendido") y medio segundo después se apaga.

5. **[Alto] UPS no descuenta según watts, no respalda PCs y no re-enciende equipos al volver la luz**
   - **Evidencia:** `HardwareEngine.java:76-130`, `GameBridge.java:143`, `ScenarioFactory.java:235,243`.
   - **Descripción:** Descarga constante `-2.0%/tick`; `BiosState.acPowerRecovery` solo se evalúa en `TOGGLE_PDU`, nunca cuando `UPS` o `BreakerBox` recuperan AC.
   - **Reproducción:** Apagar el interruptor principal de `BOX-B1-SRV`, esperar a que `UPS-MDF-01` llegue a `0%` (`OFF`), volver a encender el interruptor: el UPS recarga a `ONLINE`, pero `SRV-04` y `SW-CORE` quedan apagados.

6. **[Medio] `NetworkEngine.findPhysicalPath` omite dispositivos `powered == false` pero `RackWorkspace` muestra `PATCH-PANEL-01` de B1 en todos los pisos**
   - **Evidencia:** `RackWorkspace.tsx:84,89`, `ScenarioFactory.java:102`.
   - **Descripción:** En `P1`, `P2` y `P3`, `RackWorkspace` renderiza el `PATCH-PANEL-01` único de `B1`, mezclando la vista física de un cuarto IDF de piso con el patch panel central.
   - **Reproducción:** Abrir el Rack de `P2` (`IDF-P2`): aparece `PATCH-PANEL-01` (48 puertos) junto a `IDF-P2`.

7. **[Medio] Falta de alertas en `MonitoringEngine` para UPS `ON_BATTERY` / `CRITICAL` y `BreakerBox` `TRIPPED`**
   - **Evidencia:** `MonitoringEngine.java:27-138`.
   - **Descripción:** No se generan alertas cuando un UPS entra a batería; solo se alertan `DEVICE_DOWN` cuando los equipos ya cayeron al agotarse el UPS.

8. **[Bajo] Desincronización de claves en `CREATE_WORKSTATION` (`fan`/`cmos` vs `coolingFan`/`cmosBattery`)**
   - **Evidencia:** `GameBridge.java:412-413` vs `HardwareEngine.java:39` y `BiosBootEngine.java:52`.
   - **Descripción:** Las PCs creadas con `CREATE_WORKSTATION` no reportan temperatura de ventilador ni errores CMOS correctamente.

---

## E. Trazas de Escenarios (Paso 13)

- **a) Se dispara el breaker de la zona de un PC:**
  `BreakerSlot.status` pasa a `"TRIPPED"` (`GameBridge.java:999`). En `HardwareEngine.updatePowerAndUps` (`HardwareEngine.java:116-129`), `findDeptBoxForPc` y `findBreakerSlotForPc` detectan `!"ON".equals(slot.status)` y fuerzan `dev.powered = false` y `dev.bios.osRunning = false`. En el mismo tick, `NetworkEngine.tick` (`NetworkEngine.java:21-26`) pone `eth0.linkUp = false` y el puerto conectado en `IDF` pasa a `linkUp = false`.
- **b) El UPS de un PC pasa a `ON_BATTERY` y se agota:**
  **No aplica a PCs (NO ENCONTRADO).** Los PCs no están conectados a ningún `UpsUnit` (`ScenarioFactory.java:235,243`). Si ocurre en `UPS-P1-IDF` o `UPS-MDF-01`, `HardwareEngine.java:86-96` resta `2.0%` por tick hasta `0.0%` (`status = "OFF"`), y en `HardwareEngine.java:105-115` fuerza `powered = false` en el switch IDF o equipos del MDF.
- **c) Se desconecta el patch cord entre Patch Panel y Switch IDF:**
  `DISCONNECT_CABLE` (`GameBridge.java:252-267`) limpia `connectedDeviceId` y `connectedPortId` en `PATCH-PANEL-01:ppX` y en `IDF-Px:pY`, y pone `linkUp = false` en ambos (`NetworkEngine.java:143-155`). `resolveFaceplateLink` (`NetworkEngine.java:87-91`) retorna `null` y en `NetworkEngine.tick` el `eth0` del PC queda con `linkUp = false`.
- **d) Se corta la fibra entre ODF y `SW-CORE`:**
  **No existe ODF.** Actualmente `IDF-Px:uplink` está conectado directo a `SW-CORE:p3/p4-riser`. Al ejecutar `DISCONNECT_CABLE` sobre `IDF-P1:uplink` (`GameBridge.java:252,1014`), se rompe el enlace directo entre ambos switches (`linkUp = false` en ambos) y `findPhysicalPath` (`NetworkEngine.java:293-354`) deja de encontrar ruta hacia `SW-CORE` y `SRV-04`.
- **e) Un hilo abierto en el par 1-2 contra uno en el par 7-8:**
  **NO ENCONTRADO.** No existe modelo por hilo ni por par. Ambos casos son indistinguibles; solo existe `FaceplatePort.cableHealth` (`0..100`) para todo el puerto (`DeviceModel.java:439`).
- **f) El tester da `PASS` pero el cable tiene par dividido:**
  **NO ENCONTRADO.** El `cable-tester` no está implementado (`HudMiniRail.tsx:52-57`) y no existe el fallo de par dividido.
- **g) Guardar con un tramo cortado y volver a cargar:**
  `RoomRegistry.persistRoom` (`RoomRegistry.java:148-166`) serializa `WorldState` completo en JSON (incluyendo `interfaces[*].connectedDeviceId`, `faceplates[*].ports[*].cableHealth`, `breakerBoxes` y `upsUnits`). Al cargar (`RoomRegistry.getOrLoadRoom`, línea `108`), el tramo cortado sigue desconectado (`connectedDeviceId == null` o `cableHealth == 0`). **Riesgo de inconsistencia:** al cargar desde PostgreSQL, `getOrLoadRoom` **no** ejecuta `networkEngine.tick()` ni `hardwareEngine.tick()` inmediatamente (se espera al primer tick tras `JOIN_ROOM`); sin embargo, `JOIN_ROOM` hace `broadcastStatePatch` antes del siguiente tick (`GameWebSocketHandler.java:92`).
- **h) Un segundo jugador se conecta mientras hay un breaker disparado:**
  `GameWebSocketHandler.handleJoinRoom` (`GameWebSocketHandler.java:89-93`) agrega al jugador a `GameRoom` y le envía inmediatamente `broadcastStatePatch(room)` con el `WorldState` autoritativo actual, por lo que ve exactamente el mismo `BreakerSlot.status == "TRIPPED"` y los mismos equipos apagados.
- **i) Hay más rosetas instaladas que puertos libres en el patch panel:**
  Las rosetas (`Faceplate`) se pueden seguir creando e instalando hasta `INSTALLED` (`GameBridge.java:428-516`), pero al intentar patchear en la parte trasera (`CONNECT_RACK_FACEPLATE_PATCH`, `GameBridge.java:629-635`), los puertos ocupados de `PATCH-PANEL-01` rechazan nuevas conexiones y `RackWorkspace.tsx:832` muestra `"Sin puertos libres"`.

---

## F. Reglas Implícitas y Lagunas

### Reglas implícitas del código actual
1. Un `BreakerBox` solo pasa a `TRIPPED` o `BURNED` mediante `SIMULATE_BREAKER_FAULT` o estado inicial (`BOX-P1-RH:b2 = BURNED`), nunca por exceso de `loadWatts`.
2. Un `UpsUnit` descarga exactamente `2.0%` por tick (50 ticks = 25 segundos a 2 Hz) sin importar cuántos equipos alimente, y recarga `1.5%` por tick al volver AC.
3. Un `patch_panel` (`osMode = "passive"`) propaga `linkUp` en `NetworkEngine` sin requerir energía (`HardwareEngine` lo ignora desde la última actualización).
4. Los dispositivos con `osMode = "firmware"` (`ROUTER-06`, `SW-CORE`, `IDF-P1`, `IDF-P2`) tienen bloqueo total de CLI en `OsEngine.java:52-54`.
5. Un equipo sin fuente de poder (`psu == null`) puede encenderse en `HardwareEngine.canPowerOn` (`HardwareEngine.java:62`).
6. Para desmontar un equipo del rack (`UNMOUNT_DEVICE`), debe estar apagado y con `pduConnected == false`, `vgaConnected == false` y todos los `interfaces[*].connectedDeviceId == null` (`HardwareEngine.java:147-152`).

### Lagunas (Checklist vs Código)
- **El checklist asume pero el código NO define:** cálculo dinámico de watts y disparo automático por sobrecarga; descarga de UPS proporcional a watts; UPS para estaciones PC; validación de los 8 hilos T568B/IDC 110 y sus fallos; herramienta `cable-tester` (`PASS/OPEN/MISWIRE/SHORT`); ODF pasivo de fibra y métricas ópticas (`Rx/Tx`, láser, `LC Duplex` físico).
- **El código tiene pero el checklist NO menciona:** `vb` / `acPowerRecovery` en `BiosState` (solo funcional en `TOGGLE_PDU`); desgaste térmico por `cpuLoadPct` y `coolingFan.health` cada 50 ticks (`HardwareEngine.java:49-56`); bloqueo multijugador por dispositivo (`DeviceLockManager`); y estado `BURNED` en `BreakerSlot` que exige repuesto `breaker-20a` (`GameBridge.java:948-990`).

---

## G. Estado de Tests Existentes (Paso 14)

- **Cobertura de Capa 1 en `backend/src/test/java/com/vertice/sistemas/`:**
  - `HardwareBiosIntegrationTest.java`: cubre fallo de disco (`KILL_DISK_SRV04`), reemplazo con equipo apagado (`REPLACE_COMPONENT`), fallo CMOS, fallo de ventilador/throttling, y validación de desmontaje (`canUnmountFromRack`).
  - `WorldMapRackIntegrationTest.java`: cubre desmontaje completo de `SRV-04` (`TOGGLE_POWER`, `TOGGLE_PDU`, `DISCONNECT_CABLE`, `UNMOUNT_DEVICE`), mesa de trabajo y remontaje (`MOUNT_DEVICE`).
  - `VerticalSliceIntegrationTest.java`: cubre desconexión/reconexión de `IDF-P1:uplink ↔ SW-CORE`.
  - **Sin cobertura en tests:** `BreakerBox` (`TRIPPED`/`BURNED`), `UpsUnit` (`ON_BATTERY` / `0%`), `PATCH-PANEL-01` pasivo, `Faceplate` T568B, `cable-tester` ni fibra óptica.
- **Resultado de ejecución en este entorno:**
  - `mvn -f backend/pom.xml test` **NO se pudo ejecutar** (`bash: línea 1: mvn: orden no encontrada`).
  - Frontend (`cd frontend && npx tsc --noEmit && npm run build`) compiló limpio en la sesión previa (`0` errores TS, `1603` módulos).
