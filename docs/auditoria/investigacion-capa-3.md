# Investigación Técnica — Preparación de Capa 3 (Red: IP, `/27`, ARP y Enrutamiento)

**Alcance:** Inspección de solo lectura sobre `vertice-core-model`, `vertice-engine-l2l3`, `app-server` (`ScenarioFactory`, `OsEngine`) y `frontend/src/features/infrastructure/rack/`.

---

## 1. Estado Actual de L3 en el Backend

### Campos IP/L3 existentes (`DeviceModel.java`)
* **`NetInterface` (`DeviceModel.java:515-531`):**
  * Posee `ip`, `subnetMask` (default `"255.255.255.0"`), `gateway`, `dnsServer`, `media = "LOGICAL_VLAN"` y `linkUp`.
  * **Faltantes:** `vlanId` explícito en subinterfaces `LOGICAL_VLAN` (actualmente depende del nombre `vlan10`, `vlan50`) y estado administrativo (`adminUp`).
* **`DeviceState` (`DeviceModel.java:470-515`):**
  * Posee `macTable` (Capa 2) y `firewallRules` (Capa 4/ufw).
  * **Faltantes:** `arpTable` (`Map<String, ArpEntry>` con `ip`, `mac`, `iface`, `lastSeenTick`) y `routingTable` (`List<RouteEntry>` con `networkCidr`, `nextHop`, `outIface`, `type`).

### Comportamiento actual de `L2L3Engine.java` entre subredes/VLANs distintas
* **Cálculo de subred (`L2L3Engine.java:142, 396-409`):** `sameSubnet` usa operación binaria `ipv4ToLong(ip) & ipv4ToLong(subnetMask)` (soporta cualquier máscara real como `/27`, no solo `/24`).
* **Tráfico cross-subnet (`L2L3Engine.java:150-169`):**
  1. Exige `srcIface.gateway` configurado y perteneciente a un dispositivo con `type = "router"` encendido (`powerQuery`) en la misma subred del origen.
  2. Verifica ruta L2 del origen al router (`toGw` en `srcVlan`) y del router al destino (`fromGw` en `dstVlan`).
* **Brechas actuales para L3 real:**
  1. **Sin verificación de subinterfaz/VLAN en el router:** `findDeviceByIp(state, srcIface.gateway)` acepta cualquier interfaz del router aunque el enlace troncal `SW-CORE:p1-gw ↔ ROUTER-06:eth0` no sea `TRUNK` para ambas VLANs (`SW-CORE:p1-gw` hoy es `ACCESS` VLAN 1 en `ScenarioFactory.java:83, 229`).
  2. **Sin resolución ARP (`arpTable`):** `tracePacket` busca directamente el dispositivo por IP (`findDeviceByIp`), sin simular ARP Request/Reply ni poblar tabla ARP.
  3. **Sin tabla de rutas (`routingTable`):** No evalúa rutas conectadas vs. estáticas ni enrutamiento multi-salto (ej. `ROUTER-06` ↔ `FW-01`).

---

## 2. Modelo Actual de `ROUTER-06` y `FW-01`

### `ScenarioFactory.java`
* **`ROUTER-06` (`ScenarioFactory.java:70-77, 229`):**
  * Físicos: `eth0` (`10.0.100.1`, conectado a `SW-CORE:p1-gw`), `eth1`, `eth2`, `eth3` (libres).
  * Lógicos: `vlan10` (`10.0.10.1`, `LOGICAL_VLAN`), `vlan50` (`10.0.50.1`, `LOGICAL_VLAN`).
  * Ambas interfaces y las PCs usan máscara `/24` por defecto (`255.255.255.0`), sin subredes `/27` (`10.0.10.1/27`, `10.0.10.33/27`, etc.).
* **`FW-01` (`ScenarioFactory.java:133-138`):**
  * Puertos `wan0`, `lan0`, `opt1`, `opt2` (`osMode = "firmware"`), todos sin IP ni reglas de tránsito configuradas.

### Frontend (`RackRouterUnit.tsx`)
* `RackRouterUnit.tsx:66-135` muestra `eth0..eth3`, LEDs `SYST`/`STAT` y un puerto `CONSOLA` que solo abre una caja estática local (`show ip interface brief`, `lines 49-58`).
* **Qué falta para Router-on-a-Stick:**
  * Conectar `RackRouterUnit` al `TerminalPane` real (como los switches) y añadir un panel compartido (análogo a `SwitchL2Panel.tsx`) para ver/editar subinterfaces VLAN (`eth0.<vlan>`), **Tabla ARP** y **Tabla de Rutas**.

---

## 3. Consola CLI (`OsEngine.java`) y Componentes Reutilizables

### Comandos L3 existentes y guards
* **Disponibles en PCs/Servidores (`OsEngine.java:203-345`):** `ip a`, `ip route`, `ip set <ip[/cidr]> <gw> [dns]` (ya valida CIDR `/1`–`/30`, incluyendo `/27`), `ethtool`, `ping`, `traceroute`.
* **Guard bloqueante (`OsEngine.java:57-59`):**
  * `if ("firmware".equals(dev.osMode))` bloquea por completo `ROUTER-06` y `FW-01` (tal como antes ocurría con los switches).
* **Comandos faltantes:** `arp -a` / `show arp`, `show ip interface brief`, `show ip route`, `ip route add|del`, y creación/configuración de subinterfaces (`interface eth0.<vlan>` / `ip set vlan<id>`).

### Componentes UI reutilizables
* **`TerminalPane.tsx` + `RackWorkspace.tsx` (`consoleDeviceId`):** Ya existen y soportan prompts por dispositivo (`SW-CORE#`, extensible a `ROUTER-06#`).
* **`RackPortInspector.tsx`:** Reutilizable para editar IP, máscara CIDR (`/27`) y gateway/subinterfaces al hacer clic en puertos del router.
* **`SwitchL2Panel.tsx`:** Patrón exacto a replicar/generalizar para mostrar `ARP Table`, `Routing Table` y subinterfaces `LOGICAL_VLAN` debajo de `RackRouterUnit`.

---

## 4. Propuesta de Vertical Slice Mínimo para Capa 3

1. **Paso 1 — Modelo L3 y Router-on-a-Stick en `vertice-core-model`:**
   * Agregar `ArpEntry` + `DeviceState.arpTable`, `RouteEntry` + `DeviceState.routingTable`, y `vlanId` en `NetInterface`.
   * Configurar `SW-CORE:p1-gw` y `ROUTER-06:eth0` como `TRUNK` 802.1Q y definir subinterfaces `/27` (`255.255.255.224`) en `ROUTER-06`.
2. **Paso 2 — `arpTable` dinámica y validación de subredes `/27` en `vertice-engine-l2l3`:**
   * Resolver ARP al iniciar `tracePacket` (poblando `arpTable` en origen, router y destino; podar entradas si cae `!linkUp`).
   * Validar que `ROUTER-06` tenga subinterfaz `LOGICAL_VLAN` en la VLAN de origen/destino y dentro de la subred `/27` correspondiente.
3. **Paso 3 — Tabla de rutas y CLI en `OsEngine`:**
   * Desbloquear `ROUTER-06` en `OsEngine` (`executeRouterCommand`), agregando `show ip interface brief`, `show ip route`, `show arp`, `ip route add/del` y `arp -a` en PCs.
4. **Paso 4 — UI en `RackRouterUnit` y `RackPortInspector` + pruebas puras:**
   * Conectar botón **Consola** de `ROUTER-06` a `TerminalPane`, mostrar tabla ARP / rutas / subinterfaces en `RackRouterUnit`, y añadir pruebas unitarias puras de `/27`, ARP e inter-VLAN en `L2L3EnginePureTest`.

### Riesgos y contratos WebSocket a cuidar
* **Contratos JSON:** Los nuevos campos (`arpTable`, `routingTable`, `vlanId`) deben tener defaults seguros (`new LinkedHashMap<>()`, `new ArrayList<>()`, `0`) en `DeviceModel.java` para mantener retrocompatibilidad con partidas guardadas en PostgreSQL (`WorldStateMigrator`).
* **Pruebas de integración existentes:** `EndToEndNewPcAndFirewallTest`, `VerticalSliceIntegrationTest` y `L1LinkRecalculationIntegrationTest` asumen hoy direcciones `/24` (`10.0.10.x`, `10.0.50.x`, `10.0.100.x`) y `SW-CORE:p1-gw` en VLAN 1; el slice inicial de `/27` debe mantener compatibilidad o migrar los escenarios de forma explícita sin romper esas pruebas.
