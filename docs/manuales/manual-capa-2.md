# Manual de Estudio — Capa 2 (Enlace de Datos) en Vértice Sistemas

Este manual explica los fundamentos reales de **Capa 2 (Enlace de Datos)** y cómo se operan, diagnostican y validan dentro de **Vértice Sistemas** (`L2L3Engine`, `SwitchingEngine`, `OsEngine`, `RackSwCoreUnit`, `RackIdfSwitchUnit`, `RackPortInspector` y `SwitchL2Panel`).

---

## 1. ¿Qué es la Capa 2 y cómo se ve en la vida real vs. en el juego?

La **Capa 2 (Enlace de Datos)** del modelo OSI se encarga de mover tramas dentro de un mismo segmento de red local usando direcciones físicas **MAC** (de 48 bits, ej. `02:00:00:00:00:10`) y delimitar dominios de broadcast mediante **VLANs (IEEE 802.1Q)**.

Mientras que la **Capa 1** responde *"¿hay electricidad y continuidad física en el cobre o la fibra?"*, la **Capa 2** responde *"¿qué puerto pertenece a qué VLAN, qué MAC vive detrás de cada puerto y hay algún bucle entre switches?"*.

### Acceso por Consola Directa (`CONSOLE` RJ45/USB-C) vs. SSH / GUI
| Método | Vida real | En Vértice Sistemas | Cuándo usarlo |
| :--- | :--- | :--- | :--- |
| **Consola física (`CONSOLE`)** | Cable serial rollover RJ45/USB-C directo de tu laptop al puerto azul del switch. Funciona **sin IP ni red**. | Botón **Consola** en `SwitchL2Panel` o clic en el puerto RJ45 `CONSOLA` en `SW-CORE` / `IDF-P1..P3`. Abre `TerminalPane` directo contra `OsEngine`. | Cuando el switch no tiene IP, cortaste un trunk o necesitas ver `show spanning-tree` / `show interfaces status` sin depender de una PC. |
| **SSH** | Conexión cifrada TCP/22 sobre IP ya configurada y alcanzable. | Comando `ssh usuario@host` desde una PC Linux o servidor. | Administración remota cuando L1, L2 y L3 ya funcionan. |
| **Inspector GUI** | Interfaz web / NMS del fabricante. | Clic en cualquier puerto del rack para abrir `RackPortInspector`, más la pestaña **Tabla MAC (CAM)** en `SwitchL2Panel`. | Inspección visual rápida de `ACCESS`/`TRUNK`, VLANs, `stpState` y limpieza de CAM. |

---

## 2. Los 5 Conceptos Clave de Capa 2

| Concepto | Qué es en redes reales | Cómo funciona en el juego | Analogía sencilla |
| :--- | :--- | :--- | :--- |
| **`switchportMode`** (`ACCESS` vs. `TRUNK`) | `ACCESS` conecta un equipo final a **una** sola VLAN (tráfico sin etiqueta hacia la PC). `TRUNK` transporta **múltiples** VLANs etiquetadas (802.1Q) entre switches o hacia un router. | `NetInterface.switchportMode` (`ACCESS` \| `TRUNK`). Por defecto los puertos nacen en `ACCESS`. | `ACCESS` es la puerta de una oficina específica; `TRUNK` es el pasillo principal por donde circulan personas de varias oficinas con gafete de color. |
| **`accessVlan`** (`1`–`4094`) | Identificador numérico del dominio de broadcast de un puerto `ACCESS`. | `NetInterface.accessVlan` (default `1`). Las PCs conservan su NIC sin etiquetar (`1`) y el motor `L2L3Engine` hereda automáticamente la VLAN del puerto `ACCESS` del switch vecino. | El número de piso o departamento al que pertenece esa toma de pared. |
| **`allowedVlans`** (802.1Q) | Lista de VLANs autorizadas para cruzar por un puerto `TRUNK`. | `NetInterface.allowedVlans` (ej. `"1,10,50"`, `"ALL"` o `"*"`). Si falta la VLAN en cualquiera de los dos extremos del trunk, la trama se descarta. | La lista de gafetes autorizados en el control de acceso entre dos edificios. |
| **`stpState`** (`FORWARDING` vs. `BLOCKING`) | **Spanning Tree Protocol (802.1D/w)** detecta enlaces redundantes que forman un bucle L2 y bloquea un puerto para evitar tormentas de broadcast. | `SwitchingEngine.recomputeStp` usa Union-Find sobre enlaces `LINK_UP` entre switches y marca el puerto redundante como `BLOCKING` (LED ámbar y cable SVG ámbar punteado). | Un puente levadizo cerrado en una carretera circular para que el tráfico no dé vueltas infinitas. |
| **`macTable`** (Tabla CAM) | Memoria asociativa del switch que mapea `(VLAN, MAC) -> Puerto` aprendiendo de la MAC origen de cada trama entrante. | `DeviceState.macTable` guarda `MacEntry(mac, portId, vlanId, lastSeenTick)`. Se poda automáticamente si el puerto cae (`!linkUp`), entra en `BLOCKING` o cambia de VLAN. | El directorio de recepción que anota en qué cubículo entró cada visitante para no gritar por todo el edificio. |

### Convención de IDs de VLAN: de `10` en `10` vs. IDs libres
* Usar múltiplos de 10 (`VLAN 10` Ventas, `VLAN 20` RH, `VLAN 30` Finanzas, `VLAN 50` TI, `VLAN 100` Servidores) deja huecos intermedios (`11`, `12`, `21`...) para crecer o crear sub-redes auxiliares (voz, invitados, gestión) sin renumerar las VLANs existentes.

---

## 3. Referencia de Comandos CLI del Switch (`OsEngine`)

Todos los switches administrados (`SW-CORE`, `IDF-P1`, `IDF-P2`, `IDF-P3`) aceptan los siguientes comandos en su consola (`SW-CORE#` / `IDF-P1#`):

| Comando | Qué hace | Ejemplo de salida real |
| :--- | :--- | :--- |
| `help` | Lista los comandos L2 permitidos en el switch. | `Comandos CLI de Switch (IDF-P1): ...` |
| `show mac address-table` | Recalcula STP/poda y muestra la tabla CAM `(VLAN, MAC, Puerto, tick)`. | `10      02:00:00:00:00:10 DYNAMIC     p25 (tick 142)` |
| `show interfaces status` | Muestra cada puerto con estado L1 (`connected` / `notconnect` / `down` / `blocking`), modo, VLAN y estado STP. | `p25       connected    ACCESS   10                FORWARDING` |
| `show spanning-tree` | Muestra modo, estado STP (`FORWARDING` / `BLOCKING`) y enlace físico de cada puerto. | `uplink      TRUNK       FORWARDING   UP` |
| `clear mac address-table` | Limpia manualmente todas las entradas dinámicas de `macTable` del switch. | `Tabla MAC de IDF-P1 limpiada.` |
| `switchport mode <puerto> <access\|trunk>` | Cambia el modo del puerto y recalcula STP/CAM. | `Puerto uplink configurado en modo TRUNK.` |
| `switchport access vlan <puerto> <vlanId>` | Fija el puerto en `ACCESS` con VLAN `1..4094` y poda CAM obsoleta. | `Puerto p25 asignado a VLAN 10 (ACCESS).` |
| `switchport trunk allowed vlan <puerto> <lista>` | Configura el puerto en `TRUNK` con lista separada por comas (`1,10,50`). | `Puerto uplink (TRUNK) allowedVlans=1,10,50.` |
| `hostname` / `exit` | Muestra el hostname del switch o cierra la sesión de consola. | `idf-p1` / `Sesión de consola cerrada.` |

---

## 4. Flujo Paso a Paso de un Paquete en Capa 2

Cuando `PC-VENTAS-01` (conectada a `IDF-P1:p25`) envía una trama hacia otro equipo en la misma VLAN `10`:

1. **Verificación L1 (`L1TopologyQuery`):** `L2L3Engine` verifica que `PC-VENTAS-01` esté encendido y su interfaz `eth0` tenga `linkUp == true`. Si `l1Dirty` estaba activo, `NetworkEngine.recomputeL1Links` reconstruye el grafo físico.
2. **Estado STP y poda CAM (`SwitchingEngine.recomputeStp` + `pruneStaleMacEntries`):** Se verifica que no haya bucles L2 sin bloquear y se eliminan entradas CAM de puertos caídos, bloqueados o cuya VLAN cambió.
3. **Resolución de VLAN efectiva (`L2L3Engine.resolveEffectiveVlan`):** Aunque la NIC de `PC-VENTAS-01` no tenga etiqueta (`accessVlan = 1`), el motor inspecciona el puerto `ACCESS` del switch conectado (`IDF-P1:p25`) y determina que la trama entra al dominio de **VLAN 10**.
4. **Cruce por puertos y trunk 802.1Q (`SwitchingEngine.findL2Path`):**
   - El puerto `IDF-P1:p25` (`ACCESS 10`) acepta la trama (`allowsVlan(p25, 10) == true`).
   - Al salir hacia `SW-CORE` por `IDF-P1:uplink` (`TRUNK`), el motor exige `stpState != "BLOCKING"` y que `10` esté dentro de `allowedVlans` en **ambos** extremos del trunk (`IDF-P1:uplink` y `SW-CORE:sfp1`).
5. **Aprendizaje dinámico en CAM (`SwitchingEngine.learnMacAlongPath`):** Cada switch en la ruta registra `(10, MAC_origen) -> puerto_de_entrada` con el `tickCount` actual en su `macTable`.
6. **Entrega o rechazo:** Si la ruta L2 en VLAN 10 llega al destino sin cruzar puertos incompatibles, la trama se entrega; si hay aislamiento de VLAN o un trunk sin la VLAN `10`, `tracePacket` devuelve `NO_LINK`.

---

## 5. Resultados de la Auditoría de los 12 Escenarios

Validación ejecutada sobre `mvn -f backend/pom.xml test` (`Tests run: 38` en `app-server`, `5` en `vertice-engine-l2l3`, `3` en `vertice-engine-l1`, `3` en `vertice-engine-power`, **0 fallos**) y `npm --prefix frontend run build` (**código 0**):

| # | Escenario | Resultado | Evidencia (`test` o `archivo:línea`) | Observaciones |
| :---: | :--- | :---: | :--- | :--- |
| **1** | Enlace troncal (`TRUNK`) entre `IDF-P1:uplink` y `SW-CORE` (`allowedVlans` coincidentes, LED verde `FORWARDING`) | **PASS** | `L2L3EnginePureTest.java:105-133`; `RackSwCoreUnit.tsx:195-210`; `RackIdfSwitchUnit.tsx:178-193` | LED verde solo cuando `isPowered && hasMod && hasFiber && linkUp && !stpBlocking`. |
| **2** | Puerto de usuario en `ACCESS` y VLAN asignada (`switchport access vlan p25 10`) | **PASS** | `OsEngine.java:575-588, 625-638`; `OsBiosActionHandler.java:910-939`; `RackPortInspector.tsx:120-220` | Refleja modo, VLAN y STP de inmediato en CLI e inspector. |
| **3** | Resolución automática de VLAN efectiva desde el puerto `ACCESS` del switch | **PASS** | `L2L3Engine.java:194-224`; `L2L3EnginePureTest.java:198-219` | Host con NIC `accessVlan=1` hereda la VLAN `10` de su switch sin devolver `NO_LINK`. |
| **4** | Aprendizaje dinámico en tabla MAC (CAM) | **PASS** | `SwitchingEngine.java:212-224`; `L2L3EnginePureTest.java:136-162`; `SwitchL2Panel.tsx:59-115` | Registra `(vlanId, mac) -> portId` con `lastSeenTick` en cada switch transitado. |
| **5** | Limpieza manual de CAM (`clear mac address-table` / `CLEAR_MAC_TABLE`) | **PASS** | `OsEngine.java:599-607`; `OsBiosActionHandler.java:941-952`; `SwitchL2Panel.tsx:83`; `TerminalPane.tsx:117` | `TerminalPane` solo intercepta `clear` exacto, dejando pasar `clear mac address-table` al backend. |
| **6** | Aislamiento real entre VLANs distintas en el mismo switch | **PASS** | `L2L3EnginePureTest.java:78-102`; `SwitchingEngine.java:167-168` | Puerto en VLAN 10 no alcanza puerto en VLAN 1 sin router (`NO_LINK`). |
| **7** | VLAN no autorizada en `allowedVlans` del `TRUNK` | **PASS** | `L2L3EnginePureTest.java:127-132`; `SwitchingEngine.java:195-210` | Aunque el enlace físico esté `LINK_UP`, el tráfico de la VLAN omitida se bloquea. |
| **8** | Corte de cable o apagado de equipo (poda L1 → L2) | **PASS** | `RoomRegistry.java:152-157`; `GameBridge.java:118-122`; `SwitchingEngine.java:83-96`; `L2L3EnginePureTest.java:155-161` | Al caer `!linkUp`, `recomputeStp` poda la entrada de `macTable`. |
| **9** | Cambio de VLAN de un puerto activo (poda de CAM) | **PASS** | `OsBiosActionHandler.java:935`; `OsEngine.java:623, 636, 647`; `SwitchingEngine.java:93` | `!allowsVlan(port, mac.vlanId)` elimina entradas de la VLAN anterior al instante. |
| **10** | Bucle físico / STP (estado `BLOCKING`) | **PASS** | `SwitchingEngine.java:31-79`; `L2L3EnginePureTest.java:165-195`; `RackWorkspace.tsx:338-365` | Union-Find bloquea un puerto redundante (`BLOCKING`, ámbar y línea punteada) sin perder conectividad. |
| **11** | Puerto SFP+ con fibra conectada pero sin módulo transceptor | **PASS** | `RackSwCoreUnit.tsx:195-210`; `RackIdfSwitchUnit.tsx:178-193` | `hasFiber && !hasMod` fuerza clase `.swc-led.x` (ámbar `#ffb347`). |
| **12** | Aislamiento de consola CLI y tecla `Escape` | **PASS** | `TerminalPane.tsx:114-124, 211-218`; `RackWorkspace.tsx:242-255, 902`; `ModularRackAndFiberOdfIntegrationTest.java:137-151` | `key={consoleDeviceId}`, filtro por `deviceId`, `Esc` cierra consola primero y `OsEngine` aísla CLI de switch. |

---

## 6. Errores Comunes al Configurar Capa 2 (y cómo diagnosticarlos)

1. **`TRUNK` de un solo lado (asimetría):**
   * *Síntoma:* El enlace físico aparece `LINK UP`, pero las PCs en VLAN 10 pierden conectividad hacia `SW-CORE`.
   * *Diagnóstico:* Ejecuta `show interfaces status` en `IDF-P1#` y en `SW-CORE#`; ambos extremos deben decir `TRUNK`.
2. **VLAN faltante en `allowedVlans`:**
   * *Síntoma:* VLAN 1 funciona, pero VLAN 10 no pasa por el uplink.
   * *Diagnóstico:* Revisa `allowedVlans` en `RackPortInspector` o `show interfaces status`; asegúrate de incluir todas las VLANs activas (`1,10,50`).
3. **Puerto en `BLOCKING` por STP:**
   * *Síntoma:* Un enlace redundante recién conectado muestra LED ámbar y cable punteado ámbar aunque ambos extremos tengan energía y SFP+.
   * *Diagnóstico:* Ejecuta `show spanning-tree` en el switch; verás ese puerto en `BLOCKING` previniendo un bucle L2. Es comportamiento esperado si hay dos caminos activos entre los mismos switches.
4. **SFP+ sin transceptor:**
   * *Síntoma:* La fibra LC está conectada al puerto `sfp1` o `uplink`, pero el LED está ámbar y `show interfaces status` marca `notconnect`.
   * *Diagnóstico:* Selecciona el puerto en `RackPortInspector` y haz clic en **Instalar SFP+** (requiere un `sfp-10g` en mochila).
5. **Link físico `UP` vs. Tráfico permitido:**
   * *Regla de oro:* Un LED verde indica que **L1** (cable + luz + SFP+) está arriba y el puerto no está bloqueado por STP, pero **no** garantiza que tu VLAN esté autorizada en el trunk ni que exista un router para cruzar a otra VLAN.

---

## 7. Puente hacia Capa 3

* Una **VLAN** aísla un dominio de broadcast: dos PCs en `VLAN 10` y `VLAN 50` nunca pueden comunicarse directamente en Capa 2, aunque compartan el mismo switch físico.
* Para comunicar VLANs distintas (por ejemplo, Ventas en `VLAN 10` hacia Servidores en `VLAN 100`), las tramas deben subir a **Capa 3** mediante una puerta de enlace (*Router-on-a-Stick* o subinterfaces `vlan10`, `vlan50` en `ROUTER-06`).
* **Estrategia de direccionamiento `/27` para departamentos de 21 estaciones:**
  * Una máscara `/27` (`255.255.255.224`) divide el bloque en subredes de **32 direcciones IP** totales.
  * Descontando la dirección de red y la dirección de broadcast quedan **30 IPs útiles** (1 para el gateway en `ROUTER-06` y **29 disponibles para PCs/equipos**), cubriendo cómodamente las 21 estaciones por piso con margen de crecimiento sin desperdiciar espacio IP.
