# Auditoría de Arquitectura General — Vértice Sistemas

**Fecha:** 2026-12-26  
**Alcance:** Solo lectura sobre `backend/` (`vertice-core-model`, `vertice-engine-power`, `vertice-engine-l1`, `vertice-engine-l2l3`, `app-server`) y `frontend/src/`.  
**Objetivo:** Identificar deuda técnica, acoplamientos, duplicaciones y desajustes de contrato antes de implementar `MissionEngine`.

---

## Resumen Ejecutivo de Métricas

| Archivo | Líneas | Métodos / Clases | Rol principal |
|---|---:|---:|---|
| `DeviceModel.java` | 1,137 | 47 clases estáticas | Modelo completo de dominio (`WorldState`, `DeviceState`, L1–L7, economía, energía) |
| `HardwareEngine.java` | 1,002 | — | Motor eléctrico y térmico (`BreakerBox -> UPS -> PDU -> PSU`) |
| `NetworkEngine.java` | 420 | — | Motor físico L1 (cableado, ODF, patch panels, faceplates, `l1Dirty`) |
| `L2L3Engine.java` | 702 | 29 métodos | Motor L2–L7 (VLAN/STP/ARP/Rutas + Firewall/NAT/DHCP + DNS/TLS/Sesiones) |
| `SwitchingEngine.java` | 236 | — | Conmutación 802.1Q, CAM (`macTable`) y STP |
| `OsEngine.java` | 1,402 | 41 métodos | Intérprete CLI (Linux, Switch, Router, Firewall, DNS, SSH) |
| `OsBiosActionHandler.java` | 1,068 | — | Handler WebSocket para BIOS, SO, hardware, L2 y L3 |
| `ScenarioFactory.java` | 653 | — | Inicialización de escenarios (`edificio-operando`, etc.) |
| `RoomRegistry.java` | 323 | — | Tick loop (2 Hz), broadcast `STATE_PATCH` y persistencia PostgreSQL |
| `WorldStateMigrator.java` | 240 | — | Migración de esquemas heredados de `WorldState` |
| `simulation.ts` | 629 | — | Contratos TypeScript del cliente |
| `DesktopOsModal.tsx` | 796 | — | Escritorio OS simulado (WM, navegador, terminal, torres, USB) |
| `RackWorkspace.tsx` | 922 | — | Vista de rack frontal/trasera, cableado SVG y consola |
| `WorkstationModal.tsx` | 911 | — | Estación de trabajo (monitor + torre + periféricos) |
| `WorkbenchAssemblyCanvas.tsx` | 971 | — | Mesa de ensamblaje de PC/componentes |

---

## 1. Modelo de dominio (`backend/vertice-core-model`)

### Estado actual
- **`DeviceModel.java` (`1,137` líneas, `47` clases estáticas internas):**
  - `WorldState` (`13–52`): 36 campos (`devices`, `dnsRecords`, `alerts`, `metrics`, `activeTicket`, `l1Links`, `powerLinks`, `l1Dirty`, etc.).
  - `DeviceState` (`468–519`): 37 campos entre físico, energía, hardware interno, BIOS, SO, L2 (`macTable`), L3 (`arpTable`, `routingTable`), L4 (`firewallRules`, `natRules`, `dhcpPools`) y L5 (`activeSessions`).
  - `NetInterface` (`521–563`): 17 campos cubriendo L1 (`side`, `media`, `hasSfpModule`, `linkUp`, `cableAttached`), L2 (`switchportMode`, `accessVlan`, `allowedVlans`, `stpState`) y L3 (`ip`, `subnetMask`, `gateway`, `dnsServer`, `vlanId`, `adminUp`).
  - `ServiceState` (`565–584`), `FirewallRule` (`586–605`), `NatRule` (`607–628`), `DhcpPool` (`630–652`), `DnsRecord` (`654–667`), `SessionEntry` (`669–692`).

### Deuda técnica y riesgos
- **MEDIA — Archivo monolítico (`DeviceModel.java:1-1137`):** Concentrar 47 POJOs en un solo archivo dificulta navegar los límites por capa (L1 vs. L2–L7 vs. Economía vs. Energía).
- **MEDIA — Migración defensiva incompleta en `WorldStateMigrator.java:17-68`:** Al deserializar salas antiguas desde PostgreSQL, si Jackson encuentra claves faltantes o `null` explícitos en JSON (`arpTable`, `routingTable`, `natRules`, `dhcpPools`, `activeSessions`, `dnsRecords`), `WorldStateMigrator` solo migra GPU, `cableAttached`, USB inicial, racks y UPS/PDU, pero **no** garantiza colecciones no-nulas en `DeviceState` ni defaults (`adminUp = true`, `type = "A"` en `DnsRecord`, `dstCidr = "ANY"` en `FirewallRule`).
- **BAJA — Campos heredados / redundantes en `DeviceState`:** `psuSwitch` vs `powerSwitch` vs `psuAOn`/`psuBOn` (`DeviceModel.java:479-485`) y `sataCableSerial`/`sataCable2Serial` junto a `internalCables` (`499-501`).

### Plan de refactorización incremental
1. Añadir un paso ligero de normalización en `WorldStateMigrator.migrateWorldIfNeeded` que asegure listas/mapas no-nulos en `DeviceState` y defaults en `DnsRecord`/`FirewallRule`/`NetInterface` tras deserializar.
2. En una fase posterior, dividir `DeviceModel.java` en archivos por paquete (`model/l1/`, `model/network/`, `model/economy/`, `model/power/`) manteniendo alias o imports limpios si es necesario.

---

## 2. Motores puros (`vertice-engine-power`, `vertice-engine-l1`, `vertice-engine-l2l3`)

### Estado actual
- `HardwareEngine.java` (`1,002` líneas) y `NetworkEngine.java` (`420` líneas) ya operan como motores puros por capa.
- **`L2L3Engine.java` (`702` líneas, `29` métodos):** Ya delega L2 en `SwitchingEngine.java` (`236` líneas), pero hoy concentra 5 dominios distintos:
  1. **L3 / Enrutamiento y ARP (`145–285`, `424–440`):** `sameSubnet`, `resolveL2L3Hops`, `resolveViaNextHopRoute`, `findSubnetInterface` (LPM), `learnArp`, `pruneStaleArpEntries`.
  2. **L4 / Firewall tránsito, `ufw`, NAT y DHCP (`319–345`, `442–538`):** `evaluateTransitFirewalls`, `evaluateFirewall`, `assignDhcpLease`, `matchesCidr`.
  3. **L7 / DNS (`102–125`, `599–610`, `662–682`):** `isDnsServiceAvailable`, `resolveDns` (`CNAME -> A`).
  4. **L6 / TLS (`341–354`, `378–420`):** validación de `tlsEnabled`/`certValid` en `443` y `navigateUrl`.
  5. **L5 / Sesiones (`612–660`):** `pruneStaleSessions`, `recordActiveSessions`, `upsertSession`.

### Deuda técnica y riesgos
- **MEDIA — Violación de SRP en `L2L3Engine.java` (`702` líneas):** Aunque es JDK 21 puro y respeta fronteras Hexagonales, `L2L3Engine` mezcla L3, L4 (NAT/ACL/DHCP) y L5–L7 (DNS/TLS/Sesiones), lo que crecerá aún más al conectar misiones o protocolos adicionales.
- **BAJA — `resolveViaNextHopRoute` (`L2L3Engine.java:424-440`):** Realiza búsqueda por orden de inserción sin LPM explícito sobre `routingTable` (a diferencia de `findSubnetInterface` que sí usa LPM).

### Plan de refactorización incremental (sin romper firmas públicas ni tests)
1. Extraer colaboradores package-private dentro de `vertice-engine-l2l3`:
   - `DnsTlsResolver` (resolución `CNAME -> A`, `53/udp`, validación TLS L6).
   - `FirewallNatDhcpEvaluator` (`evaluateTransitFirewalls`, `evaluateFirewall`, `matchesCidr`, `assignDhcpLease`).
   - `SessionTracker` (`recordActiveSessions`, `upsertSession`, `pruneStaleSessions`).
2. Mantener `L2L3Engine` como fachada pública (`tracePacket`, `navigateUrl`, `recomputeStp`, `countReachableVentasStations`, `assignDhcpLease`) delegando en esos 3 colaboradores.

---

## 3. Orquestación y backend (`backend/app-server`)

### Estado actual
- **`OsEngine.java` (`1,402` líneas, `41` métodos):** Concentra 4 intérpretes CLI completos en una sola clase:
  - Linux host/servidor (`47–214`, `291–630`, `1356–1400`): `ls`, `cat`, `tail`, `ip`, `ping`, `traceroute`, `nslookup`/`dig`, `curl`, `ss`, `ps`, `ssh`, `systemctl`, `ufw`, `man`.
  - Router `ROUTER-06` (`632–665`, `931–1091`): `show ip interface brief`, `show ip route`, `show arp`, `clear arp-cache`, `ip route`, `interface`.
  - Firewall `FW-01` (`667–929`): `show interfaces|firewall rules|nat|dhcp leases|sessions`, `firewall allow|deny|del`, `nat add|del`.
  - Switch `SW-CORE` / `IDF-*` (`1093–1210`): `show mac|interfaces|spanning-tree`, `clear mac`, `switchport`.
  - Utilidades IPv4 duplicadas (`1321–1354`: `isValidIpv4`, `maskToCidr`, `cidrToMask`, `ipv4ToLong`, `networkAddress`), varias ya existentes en `L2L3Engine`.
- **`OsBiosActionHandler.java` (`1,068` líneas):** Centraliza acciones de BIOS, discos, USB, terminal, L2 (`SET_SWITCHPORT_CONFIG`, `CLEAR_MAC_TABLE`) y L3 (`CLEAR_ARP_TABLE`).
- **`RoomRegistry.java` (`323` líneas):**
  - El loop de `@Scheduled` corre a **2 Hz** (`RoomRegistry.java:140`).
  - `computeTickStateHash` (`195–245`) evita serializar cuando no hay cambios.
  - **Broadcast (`283–304`):** Cuando hay cambio o tick dirty, `broadcastStatePatch` serializa **el `WorldState` completo** (`msg.put("state", room.getWorldState())`) junto con `locks` y `players`, y lo envía por WebSocket a cada jugador.

### Deuda técnica y riesgos
- **ALTA — Tamaño y mezcla de responsabilidades en `OsEngine.java` (`1,402` líneas) y `OsBiosActionHandler.java` (`1,068` líneas):** Agregar comandos de `MissionEngine` o nuevos equipos haría inmanejable `OsEngine`.
- **MEDIA — Payload completo en `STATE_PATCH` (`RoomRegistry.java:286`):** Con 42 PCs, 7+7 faceplates, logs SIEM, `dnsRecords`, `macTable`, `arpTable` y `activeSessions`, enviar todo el `WorldState` en cada tick activo incrementa ancho de banda y parsing JSON en el cliente.
- **BAJA — Duplicación de utilidades IPv4 (`OsEngine.java:1321-1354` vs `L2L3Engine.java:684-715`):** Misma lógica aritmética de máscaras y subredes en dos módulos.

### Plan de refactorización incremental
1. Extraer de `OsEngine` tres delegados en `engine/os/`: `SwitchCliInterpreter`, `RouterCliInterpreter` y `FirewallCliInterpreter`, dejando `OsEngine` con `< 500` líneas (solo Linux + dispatcher).
2. Centralizar `Ipv4Utils` en `vertice-core-model` para eliminar duplicación entre `L2L3Engine` y `OsEngine`.
3. Separar de `OsBiosActionHandler.java` un `NetworkConfigActionHandler` para acciones de red (`SET_SWITCHPORT_CONFIG`, `CLEAR_MAC_TABLE`, `CLEAR_ARP_TABLE`, futuras acciones L4/L7).

---

## 4. Frontend — Infraestructura y Rack (`frontend/src/features/infrastructure/`)

### Estado actual
- Paneles por capa debajo del chasis:
  - `SwitchL2Panel.tsx` (`140` líneas): botones `Consola` + `Tabla MAC (CAM)`.
  - `RouterL3Panel.tsx` (`234` líneas): botones `Consola` + `Subinterfaces` + `Tabla ARP` + `Rutas`.
  - `FirewallL4Panel.tsx` (`262` líneas): botones `Consola` + `Reglas (ACL)` + `NAT` + `DHCP` + `Sesiones (L5)`.
- Otros archivos grandes en el módulo: `WorkbenchAssemblyCanvas.tsx` (`971`), `RackWorkspace.tsx` (`922`), `FaceplatePunchDownView.tsx` (`636`), `RackServerUnit.tsx` (`562`), `FaceplateModal.tsx` (`527`), `RackPatchPanel.tsx` (`484`).
- **Archivos huérfanos:** No existen `RackModal.tsx` ni `MonitoringPanel.tsx` en el árbol actual; todos los `.tsx` bajo `infrastructure/rack/` están referenciados desde `RackDeviceUnit.tsx` o `RackWorkspace.tsx`. Tampoco quedan consolas estáticas locales en `RackRouterUnit` ni `RackFirewallUnit`.

### Deuda técnica y riesgos
- **MEDIA — Duplicación visual entre `SwitchL2Panel`, `RouterL3Panel` y `FirewallL4Panel`:** Los tres repiten el mismo bloque de botones `btn-small mm-mono` (`padding: '3px 8px'`, `fontSize: '10px'`, borde `#38bdf8` activo), estilos de botón `Consola` deshabilitado y grids inline en lugar de un componente compartido (ej. `DeviceConsoleToolbar` + `CompactDataGrid`).
- **MEDIA — Componentes sobredimensionados (`> 300` líneas según `AGENTS.md`):** `RackWorkspace.tsx` (`922`), `WorkbenchAssemblyCanvas.tsx` (`971`), `RackServerUnit.tsx` (`562`) y `RackPatchPanel.tsx` (`484`).

### Plan de refactorización incremental
1. Extraer un componente reutilizable `RackDeviceToolbar.tsx` en `infrastructure/rack/` para unificar los botones de pestañas + botón `Consola` de L2, L3 y L4.
2. En una iteración posterior, dividir `RackWorkspace.tsx` (`922` líneas) extrayendo el cálculo de líneas SVG de cables a un hook/subcomponente dedicado.

---

## 5. Frontend — SO Simulado (`frontend/src/features/os/`)

### Estado actual
- **`TerminalPane.tsx` (`255` líneas):** Maneja `xterm.js`, autocompletado Tab (`22` comandos Linux en lista estática `TerminalPane.tsx:16-39`), historial por sesión (`historyRef`), SSH (`exit`/`logout`) y prompts diferenciados por prefijo (`SW-`, `IDF-`, `ROUTER-`, `RTR-`, `FW-`).
- **`DesktopOsModal.tsx` (`796` líneas):** Maneja WM de ventanas, tema/acento, menú de energía, estado de pestañas del navegador (`browserStates`), accesos directos en `localStorage`, montaje de USB y torre PC (`PcTowerPane.tsx`, `588` líneas).
- **`BrowserApp.tsx` (`348` líneas):** Barra de URL con indicador `HTTPS · TLS válido` / `HTTP · No seguro`, páginas de error L4–L7, inicio con accesos directos y vista de Zona DNS.
- **`BrowserWebPages.tsx` (`163` líneas):** Renderiza vistas locales (`ventas.vertice.local`, `compras.vertice.com`, `vertice.almacen.local`, `monitoring.vertice.local`, `topologia.vertice.local`, `siem.vertice.local`).
- **`NetworkStatusApp.tsx` (`29` líneas):** Solo muestra `eth0` (link, IP, gateway, DNS y roseta).

### Deuda técnica y riesgos
- **MEDIA — Detección de tipo de dispositivo por prefijo de ID en `TerminalPane.tsx:83-94`:** `formatPrompt` y el banner inicial infieren el rol por prefijo (`SW-`, `IDF-`, `ROUTER-`, `RTR-`, `FW-`) en lugar de recibir `deviceType?: DeviceState['type']`. Si un equipo se renombra o tiene otro ID, mostraría prompt Linux `sysadmin@...`. Además, `AUTOCOMPLETE_CMDS` (`16-39`) solo contiene comandos Linux y no sugiere comandos de switch/router/firewall.
- **MEDIA — Tamaño de `DesktopOsModal.tsx` (`796` líneas) y `WorkstationModal.tsx` (`911` líneas):** Superan ampliamente el límite blando de `< 300` líneas de `AGENTS.md`.
- **BAJA — `NetworkStatusApp.tsx` (`29` líneas):** No muestra tablas ARP locales (`arpTable`) ni sesiones activas (`activeSessions`) del host aunque ya existen en `DeviceState`.

### Plan de refactorización incremental
1. Pasar `deviceType` opcional a `TerminalPane` (manteniendo fallback por prefijo) y separar listas de autocompletado por rol (`linux`, `switch`, `router`, `firewall`).
2. Extraer de `DesktopOsModal.tsx` el manejo de `browserStates` + `shortcuts` a un hook `useOsBrowserManager.ts`.

---

## 6. Contratos y persistencia (`simulation.ts` vs. Java POJOs)

### Estado actual
Comparando `frontend/src/types/simulation.ts` (`629` líneas) con `DeviceModel.java` (`1,137` líneas):
- **Alineados en L2–L7:** `NetInterface`, `MacEntry`, `ArpEntry`, `RouteEntry`, `FirewallRule`, `NatRule`, `DhcpPool`, `DnsRecord`, `ServiceState` y `SessionEntry` ya coinciden en nombres y tipos principales.
- **Campos presentes en Java (`DeviceModel.java`) y ausentes en `simulation.ts`:**
  - `DeviceState.users` (`OsUser`), `DeviceState.logs`, `DeviceState.vfsFiles`, `DeviceState.cronJobs` (`DeviceModel.java:507, 516-518`).
  - `DeviceState.sataCableSerial`, `DeviceState.sataCable2Serial` (`500-501`).
  - `FaceplatePort.cableHealth`, `FaceplatePort.trunkFaceplateId`, `FaceplatePort.trunkPortId` (verificar en `simulation.ts` si faltan opcionales).
  - `WorldState.powerLinks`, `WorldState.ewasteWorker`, `WorldState.ewasteCollector` (`DeviceModel.java:43, 46-48`).
- **Tipado de acciones WebSocket:**
  - Tanto `WorldModalsHost.tsx:43` como los componentes de rack tipan `onAction: (action: string, payload: Record<string, unknown>) => void` de forma abierta sin unión discriminada de acciones (`'CLEAR_MAC_TABLE' | 'CLEAR_ARP_TABLE' | 'SET_SWITCHPORT_CONFIG' | ...`).

### Deuda técnica y riesgos
- **MEDIA — `onAction(action: string, payload: Record<string, unknown>)` sin contrato tipado en TypeScript:** Un typo en el nombre de acción o en una clave del payload (`deviceId`, `portId`, `accessVlan`) compila en verde en `tsc` y solo falla silenciosamente en tiempo de ejecución contra `OsBiosActionHandler.java:115-117`.
- **BAJA — Brecha menor de tipos en `DeviceState` (`simulation.ts:100-160`):** Faltan `users`, `logs`, `vfsFiles` y `cronJobs` en `DeviceState` si algún futuro panel de auditoría o `MissionEngine` los lee en frontend.

### Plan de refactorización incremental
1. Crear `frontend/src/types/actions.ts` con la unión discriminada de acciones y payloads soportados por los `ActionHandler` del backend (empezando por L1–L4: `SET_SWITCHPORT_CONFIG`, `CLEAR_MAC_TABLE`, `CLEAR_ARP_TABLE`, `TOGGLE_SFP_MODULE`, `UNMOUNT_DEVICE`), manteniendo compatibilidad gradual con `onAction`.
2. Completar los campos opcionales faltantes en `DeviceState` y `WorldState` dentro de `simulation.ts`.

---

## Orden Sugerido antes de `MissionEngine`

1. **Prioridad 1 (Seguridad de datos / Contratos):** Normalizar colecciones/defaults en `WorldStateMigrator.java` + tipar acciones L2–L4 en `frontend/src/types/actions.ts`.
2. **Prioridad 2 (Mantenibilidad Backend):** Dividir `OsEngine.java` (`1,402` líneas) en intérpretes por tipo de dispositivo + extraer `DnsTlsResolver`, `FirewallNatDhcpEvaluator` y `SessionTracker` dentro de `vertice-engine-l2l3`.
3. **Prioridad 3 (Mantenibilidad Frontend):** Unificar `RackDeviceToolbar.tsx` entre L2/L3/L4 y pasar `deviceType` explícito a `TerminalPane.tsx`.
