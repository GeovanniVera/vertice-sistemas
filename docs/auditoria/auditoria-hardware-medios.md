# Auditoría de Hardware, Dispositivos Finales y Medios — Vértice Sistemas

**Rol:** Ingeniería de Infraestructura / Redes y QA  
**Alcance:** Backend (`backend/src/main/java/com/vertice/sistemas`) y Frontend (`frontend/src`)  
**Objetivo:** Evaluar el estado actual del modelado de dispositivos finales, equipos de comunicación y medios de transmisión, detectar brechas de realismo/coherencia y proponer el diseño para **ODF / Bandeja de Fibra (`LC Duplex`)** y **cables armables en estación de trabajo**.

---

## 1. Tabla de Inventario Real vs Abstracción Objetivo

| Dispositivo / Medio | Piezas actuales (código) | Puertos actuales (código) | Archivos donde se define | Qué falta / Inconsistencias detectadas |
| :--- | :--- | :--- | :--- | :--- |
| **PC de Escritorio** (`type: "pc"`) | `ScenarioFactory.makeDevice`: `motherboard`, `cpu`, `ram`, `disk`, `psu`, `coolingFan`, `nic`, `cmosBattery` (8 slots).<br>`CREATE_WORKSTATION`: `cpu`, `ram`, `disk`, `psu`, `fan`, `cmos` (6 slots).<br>`PICKUP_ASSET` (`pc-chassis`): inicia vacía `{}` y acepta piezas en mesa. | `eth0` (`NetInterface`), `vgaConnected` (bool), `pduConnected` (bool). | `DeviceModel.java`, `ScenarioFactory.java`, `GameBridge.java`, `HardwareEngine.java`, `BiosBootEngine.java`, `StoreInventoryEngine.java`, `WorkbenchModal.tsx` | **1.** `HardwareEngine.canPowerOn` retorna `true` si `psu == null` (permite encender PC sin fuente).<br>**2.** `PICKUP_ASSET` inicializa `pc.pduConnected = true` en un gabinete en manos.<br>**3.** `INSTALL_WORKBENCH_PART` permite instalar `cpu`/`ram`/`disk`/`nic` sin `motherboard` previa y sobrescribe un slot ocupado sin devolver la pieza anterior.<br>**4.** `BiosBootEngine.runPostAndBoot` no valida `motherboard`, `coolingFan` ni `nic`, y devuelve `"NO_DISK"` aunque falte `cpu` o `ram`.<br>**5.** `CREATE_WORKSTATION` usa claves `"fan"` y `"cmos"` en lugar de `"coolingFan"` y `"cmosBattery"`, rompiendo la lectura térmica/CMOS en `HardwareEngine` y `BiosBootEngine`. |
| **Servidores** (`type: "server"`, `SRV-04`, `SRV-BACKUP`) | Mismos 8 slots de PC vía `makeDevice`: `motherboard`, `cpu`, `ram`, `disk`, `psu`, `coolingFan`, `nic`, `cmosBattery`. | `eth0` (`NetInterface` 1GbE), `pduConnected` (bool), `vgaConnected` (bool). | `ScenarioFactory.java`, `HardwareEngine.java`, `BiosBootEngine.java`, `RackModal.tsx`, `DeviceInspectorModal.tsx` | **1.** No existen en `StoreInventoryEngine.CATALOG` (no hay chasis 1U/2U, Xeon, RAM ECC, discos SAS/RAID, fuentes redundantes A/B ni NIC SFP+).<br>**2.** Solo poseen 1 puerto `eth0` (sin `eth1` ni uplink `SFP+`).<br>**3.** La PSU dice `"PSU 500W Redundant"` en texto, pero solo hay 1 slot `psu` y 1 booleano `pduConnected`.<br>**4.** `DeviceInspectorModal` no muestra `interfaces` ni permite conectar/desconectar cables. |
| **Router** (`type: "router"`, `ROUTER-06`) | Recibe los 8 slots de PC vía `makeDevice` (`motherboard`, `cpu`, `ram`, `disk`, `psu`, `coolingFan`, `nic`, `cmosBattery`). | `eth0` (`10.0.100.1`), `vlan10` (`10.0.10.1`), `vlan50` (`10.0.50.1`). | `ScenarioFactory.java`, `NetworkEngine.java`, `OsEngine.java`, `RackModal.tsx`, `DeviceInspectorModal.tsx` | **1.** `vlan10` y `vlan50` son subinterfaces lógicas en el mismo mapa `interfaces`, sin enlace físico (`connectedDeviceId == null`).<br>**2.** Carece de puerto `WAN` físico y puerto de consola.<br>**3.** Tiene `osMode = "firmware"`, por lo que `OsEngine` rechaza cualquier comando CLI (aunque `OsEngine` línea 541 menciona a `ROUTER-06` para `dns`).<br>**4.** No tiene UI activa para ver/conectar puertos (`TopologyPanel` y `BuildingMap2D` no están montados en `App.tsx`). |
| **Switch Core** (`type: "switch"`, `SW-CORE`) | Recibe los 8 slots de PC vía `makeDevice`. | 5 puertos: `p1-gw`, `p2-srv`, `p3-riser-p1`, `p4-riser-p2`, `p5-nas` (todos `NetInterface` genéricos). | `ScenarioFactory.java`, `NetworkEngine.java`, `RackModal.tsx`, `DeviceInspectorModal.tsx` | **1.** Solo 5 puertos totales y sin puerto de uplink/fibra para `IDF-P3`.<br>**2.** No distingue puertos `RJ45` de puertos `SFP+` (fibra); `connectCable` permite conectar cualquier par de interfaces.<br>**3.** En la UI activa (`RackModal` → `DeviceInspectorModal`) es imposible ver o patchear sus puertos.<br>**4.** Sin consola OS/firmware para VLANs, trunking o STP. |
| **Switches IDF** (`type: "switch"`, `IDF-P1`, `IDF-P2`) | Recibe los 8 slots de PC vía `makeDevice`. | `IDF-P1`: 49 puertos (`uplink` + `p1..p48`).<br>`IDF-P2`: 2 puertos (`uplink` + `p1`). | `ScenarioFactory.java`, `HardwareEngine.java`, `RackModal.tsx` | **1.** `IDF-P2` solo tiene `p1` (1 puerto de acceso) pese a que P2 aloja Contabilidad y TI (hasta 84 puertos potenciales en faceplates).<br>**2.** `IDF-P3` no está instanciado aunque existen `FP-FIBRA-P3`, `BOX-P3-IDF` y `UPS-P3-IDF`.<br>**3.** `uplink` se conecta **directo** `Switch ↔ Switch` hacia `SW-CORE`, ignorando `FP-FIBRA-P1` y `FP-FIBRA-P2`. |
| **Patch Panel** (`type: "patch_panel"`, `PATCH-PANEL-01`) | Recibe los 8 slots de PC vía `makeDevice` (incluyendo CPU, RAM, disco, PSU y ventilador). | 48 puertos (`pp1..pp48`). | `ScenarioFactory.java`, `NetworkEngine.java`, `RackModal.tsx`, `GameBridge.java` | **1.** Al crearse con `makeDevice`, es tratado como equipo activo por `HardwareEngine` (calcula temperatura, desgaste y exige PSU/PDU).<br>**2.** Los 48 puertos ya nacen 100% ocupados (`pp1..pp42` y `pp44..pp48` a `IDF-P1`, `pp43` a `IDF-P2`), dejando 0 puertos libres para nuevos faceplates. |
| **Medios: Cobre (`RJ45`)** | No existe entidad de cable para enlaces `Device ↔ Device`. En `FaceplatePort` existe `cableHealth` (0..100). | N/A (referencia por strings `connectedDeviceId` / `connectedPortId` o `connectedTo`). | `DeviceModel.java`, `NetworkEngine.java`, `GameBridge.java`, `FaceplateModal.tsx`, `StoreInventoryEngine.java` | **1.** No hay ítems de cable en `CATALOG` (ni patch cords, ni bobina UTP, ni conectores RJ45).<br>**2.** El ponchado T568B en `FaceplateModal` es puramente visual; no consume conectores, cable ni requiere usar la herramienta `punch-tool`.<br>**3.** Los cables `Device ↔ Device` no tienen `serial`, salud (`cableHealth`), categoría ni longitud. |
| **Medios: Fibra Óptica** | No existe entidad de fibra, ni transceptores `SFP+`, ni ODF. Solo existen `FP-FIBRA-P1/P2/P3` como `Faceplate` de 6 puertos. | `p1..p6` (heredados de `Faceplate.MAX_PORTS`) sin uso ni enlace en `NetworkEngine`. | `ScenarioFactory.java`, `DeviceModel.java`, `NetworkEngine.java` | **1.** `FP-FIBRA-P1/P2/P3` están desconectados de la topología real.<br>**2.** El enlace entre pisos es `IDF-XX:uplink ↔ SW-CORE:p3/p4-riser` directo, sin ODF/bandeja de fibra ni distinción de conector `LC Duplex` / `SFP+`. |

---

## 2. Brechas de Realismo en Hardware y Medios (Priorizadas)

### Crítica
1. **Sin UI activa para cableado de equipos de red (`SW-CORE`, `ROUTER-06`, `IDF-P1`, `IDF-P2`):**  
   `CONNECT_CABLE` y `DISCONNECT_CABLE` solo están conectados en `TopologyPanel.tsx` y `BuildingMap2D.tsx`, pero ninguno de los dos está montado en `App.tsx`. En el flujo activo (`RackModal` → `DeviceInspectorModal`), el jugador no puede ver ni conectar/desconectar puertos de switches o routers (por ejemplo, para resolver el fallo `INC-001` de `IDF-P1:uplink` desconectado).
2. **Encendido sin Fuente de Poder (`psu == null`) y ensamblaje sin Placa Base:**  
   `HardwareEngine.canPowerOn` (`psu == null || psu.health > 0`) permite encender una PC recién comprada sin PSU, y `PICKUP_ASSET` inicializa `pduConnected = true` en un gabinete vacío. Además, `INSTALL_WORKBENCH_PART` permite instalar CPU, RAM, SSD o NIC sin haber instalado `motherboard`.
3. **Enlaces de fibra IDF ↔ MDF modelados como cable directo `Switch ↔ Switch`:**  
   Aunque `ScenarioFactory` crea `FP-FIBRA-P1`, `FP-FIBRA-P2` y `FP-FIBRA-P3` en `(16, 0)`, `NetworkEngine` no los resuelve; la fibra entre pisos se simula como una conexión directa `IDF-P1:uplink ↔ SW-CORE:p3-riser-p1`, omitiendo la terminación pasiva (ODF/Bandeja) y los transceptores ópticos (`SFP+`).

### Alta
4. **Cero validación de compatibilidad física de puertos (`RJ45` vs `SFP+` vs `WAN`):**  
   `NetInterface` no tiene `mediaType` ni `speedMbps`. `NetworkEngine.connectCable` permite conectar cualquier puerto con cualquier otro, sin validar medio (cobre vs fibra) ni velocidad.
5. **Patch Panel tratado como equipo activo con CPU/RAM/PSU:**  
   `PATCH-PANEL-01` usa `makeDevice(...)` y `HardwareEngine.tick` le aplica reglas térmicas y de energía. Además, sus 48 puertos nacen 100% ocupados, bloqueando el crecimiento de RH, Contabilidad, TI y P3.
6. **Equipos `firmware` sin consola ni configuración:**  
   `ROUTER-06`, `SW-CORE` e `IDF-*` no tienen CLI (`OsEngine` bloquea `osMode == "firmware"`) ni UI de configuración de puertos, VLANs o enrutamiento.
7. **Inconsistencia de slots en `CREATE_WORKSTATION`:**  
   Usa `"fan"` y `"cmos"` en lugar de `"coolingFan"` y `"cmosBattery"`, y omite `motherboard` y `nic`, provocando que `HardwareEngine` y `BiosBootEngine` no detecten fallos reales en esas estaciones.

### Media
8. **Ausencia total de cables y herramientas consumibles en Tienda/Almacén:**  
   `StoreInventoryEngine.CATALOG` no vende cables `RJ45`, bobinas UTP, conectores, fibra `LC Duplex` ni módulos `SFP+`. Los accesorios (`punch-tool`, `cable-tester`) se entregan gratis al inicio y no se exigen en backend para ponchar o probar.
9. **`IDF-P2` subdimensionado y `IDF-P3` ausente:**  
   `IDF-P2` solo tiene 1 puerto de acceso (`p1`), y P3 no tiene switch IDF ni patch panel propio.
10. **Diagnóstico POST impreciso:**  
    `BiosBootEngine.runPostAndBoot` devuelve `"NO_DISK"` cuando falta `cpu` o `ram`, dificultando el diagnóstico realista de fallos de hardware.

### Baja
11. **Servidores sin redundancia real ni compra en tienda:**  
    Los servidores tienen 1 sola NIC (`eth0`), 1 sola PSU lógica y no existen en el catálogo para comprar o armar nuevos servidores.
12. **Subinterfaces VLAN mezcladas con puertos físicos en `ROUTER-06`:**  
    `vlan10` y `vlan50` comparten `DeviceState.interfaces` con `eth0`, lo que obliga a filtrarlos manualmente en UI (`!i.portId.startsWith("vlan")`).

---

## 3. Diseño Sugerido: ODF / Bandeja de Fibra (`LC Duplex`) y Cables Armables

### 3.1. Ajuste de Puertos y Tipado de Interfaces (`NetInterface`)

Agregar metadatos físicos a `DeviceModel.NetInterface`:

```java
public static class NetInterface {
    public String portId;
    public String mediaType = "RJ45"; // RJ45 | SFP_PLUS | WAN_RJ45 | CONSOLE | LOGICAL_VLAN
    public int speedMbps = 1000;      // 1000 (1G), 10000 (10G)
    public boolean transceiverInstalled = true; // para SFP_PLUS: requiere módulo SFP+ LC
    public String cableId;            // referencia a PhysicalCable en WorldState.cables
    // ... campos existentes (mac, ip, connectedDeviceId, connectedPortId, linkUp)
}
```

**Distribución sugerida de puertos por equipo de red:**
- **`SW-CORE` (MDF B1):** `p1..p16` (`RJ45` 1GbE para servidores/router/gestión) + `sfp1..sfp4` (`SFP_PLUS` 10GbE para uplinks hacia ODF MDF y servidores NAS/App).
- **`IDF-P1`, `IDF-P2`, `IDF-P3`:** `p1..p24` o `p1..p48` (`RJ45` 1GbE) + `sfp1..sfp2` (`SFP_PLUS` 10GbE para uplink hacia ODF del piso).
- **`ROUTER-06`:** `wan0` (`WAN_RJ45`), `eth0` (`RJ45` trunk hacia `SW-CORE`), y subinterfaces `vlan10`/`vlan50` marcadas con `mediaType = "LOGICAL_VLAN"`.
- **`PATCH-PANEL-01` (y futuros `PATCH-PANEL-P1/P2`):** `type = "patch_panel"`, `osMode = "passive"`, `components = {}` (sin CPU/PSU/temperatura), excluido de `HardwareEngine.tick`.

---

### 3.2. Diseño de ODF / Bandeja de Fibra (`LC Duplex`)

Equivalente óptico al flujo `Faceplate (Depto) ↔ FP-RACK ↔ Patch Panel ↔ Switch`, pero para enlaces troncales entre **IDF (P1/P2/P3)** y **MDF (B1)**:

```text
[IDF-P1:sfp1 (SFP+)]
        │  Patch Cord Fibra LC-LC Duplex (OM3/OS2)
        ▼
[ODF-P1:lc1]  (en cuarto IDF de P1, reemplaza/evoluciona a FP-FIBRA-P1)
        ║  Troncal Vertical Riser (Fibra 6/12 hilos fusionada en bandeja)
        ▼
[ODF-MDF-01:lc1]  (Bandeja ODF 12P LC Duplex montada en Rack 12U B1)
        │  Patch Cord Fibra LC-LC Duplex (OM3/OS2)
        ▼
[SW-CORE:sfp1 (SFP+)]
```

**Modelo de datos sugerido (`FiberOdf` en `DeviceModel.java`):**

```java
public static class OdfPort {
    public String portId;             // lc1..lc12 (LC Duplex)
    public String localPatchDeviceId; // ej. IDF-P1 o SW-CORE
    public String localPatchPortId;   // ej. sfp1
    public String patchCableId;       // serial del patch cord fibra LC-LC
    public String remoteOdfId;        // ej. ODF-MDF-01
    public String remoteOdfPortId;    // ej. lc1
    public boolean spliced = false;   // true cuando la fusión/terminación está hecha
    public double attenuationDb = 0.3;// > 3.0 dB o fiberHealth <= 0 corta enlace
    public int fiberHealth = 100;     // 0..100
}

public static class FiberOdf {
    public String odfId;              // ODF-MDF-01, ODF-P1, ODF-P2, ODF-P3
    public String label;
    public String role;               // "mdf" | "idf"
    public String floor;
    public int tx, ty;
    public String status;             // EMPTY_RACK | FIBER_PULLED | SPLICED | INSTALLED
    public Map<String, OdfPort> ports = new LinkedHashMap<>();
}
```

**Regla en `NetworkEngine.tick`:**  
El enlace `IDF-Px:sfp1 ↔ SW-CORE:sfpX` solo levanta `linkUp = true` si:
1. Ambos switches están encendidos (`powered == true`) y tienen `transceiverInstalled == true` en sus puertos `SFP_PLUS`.
2. Ambos patch cords de fibra (`IDF ↔ ODF-Px` y `ODF-MDF-01 ↔ SW-CORE`) tienen `cableHealth > 0` y `mediaType == "FIBER_LC_DUPLEX"`.
3. El enlace troncal entre `ODF-Px:lcN` y `ODF-MDF-01:lcN` tiene `spliced == true` y `fiberHealth > 0`.

---

### 3.3. Modelo de Datos para Cables Armables (Cobre y Fibra)

Para soportar el armado de cables en la **Mesa de Ensamblaje (`WorkbenchModal`)** a partir de insumos comprados en tienda:

#### A. Insumos en `StoreInventoryEngine.CATALOG`
- **Cobre:**
  - `utp-roll-cat6`: Bobina Cable UTP Cat6 (100m, `slot = "cable_spool"`, `capacityValue = 100`).
  - `rj45-plug-pack`: Bolsa de Conectores RJ45 (20 pzas, `slot = "connector_rj45"`, `capacityValue = 20`).
  - `crimper-rj45` (opcional o en `accessories`): Pinza Ponchadora RJ45.
- **Fibra:**
  - `fiber-roll-om3`: Bobina Fibra Óptica Multimodo OM3 (100m, `slot = "fiber_spool"`, `capacityValue = 100`).
  - `lc-duplex-pack`: Conectores LC Duplex (10 pzas, `slot = "connector_lc"`, `capacityValue = 10`).
  - `sfp-plus-10g`: Módulo Transceptor SFP+ 10GBASE-SR (`slot = "sfp_plus"`, `capacityValue = 10000`).

#### B. Entidad de Cable Armado (`PhysicalCable` + `AssetTrace`)
Cada cable armado genera un `AssetTrace` con `serial` único (ej. `CBL-UTP-0042` o `CBL-LC-0015`) guardado en `WorldState.cables`:

```java
public static class PhysicalCable {
    public String cableId;        // mismo que AssetTrace.serial
    public String mediaType;      // COPPER_RJ45 | FIBER_LC_DUPLEX
    public String spec;           // Cat6 | OM3
    public String wiringStandard; // T568B | CROSSOVER | LC_DUPLEX
    public int lengthMeters;      // consumido de la bobina
    public int health = 100;      // 0..100 (afectado por mal ponchado/doblez)
    public boolean testedOk;      // validado con cable-tester
    public String endADeviceId;   // null si está en mochila/almacén
    public String endAPortId;
    public String endBDeviceId;
    public String endBPortId;
}
```

#### C. Flujo de Armado en Estación de Trabajo (`CRAFT_CABLE`)
1. El jugador coloca en `workbench.partsTraySerials` una bobina (`utp-roll-cat6` o `fiber-roll-om3`) y conectores (`rj45-plug-pack` o `lc-duplex-pack`).
2. Selecciona longitud (ej. 2m para patch cord de rack, 5m para estación) y ejecuta el minijuego de armado (orden T568B para cobre; pelado/limpieza/alineación LC para fibra).
3. El backend descuenta `lengthMeters` de `capacityValue` de la bobina, descuenta `2` conectores del paquete, registra un nuevo `PhysicalCable` + `AssetTrace` en `bagSerials` del jugador, y valida con `cable-tester` (`testedOk = true`).
4. Al conectar en `RackModal` / `FaceplateModal` / `DesktopOsModal`, `PendingCable` transporta `cableId` para que `CONNECT_CABLE` / `CONNECT_DEVICE_FACEPLATE` / `CONNECT_RACK_FACEPLATE_PATCH` vinculen el cable físico real y reflejen su `health` y `mediaType`.
