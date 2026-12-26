# Inventario Técnico — Preparación de Capa 2 (`vertice-engine-l2l3`)

**Alcance:** Inspección de solo lectura sobre `vertice-core-model`, `vertice-engine-l1` (`NetworkEngine.java`), `ScenarioFactory.java` y `OsEngine.java`.

---

## 1. Qué existe hoy de L2 / L3 / DNS / Firewall

### A. Modelo de Dominio (`DeviceModel.java`)
* **Interfaces físicas y lógicas (`NetInterface`, `DeviceModel.java:515-531`):**
  * `mac`, `ip`, `subnetMask` (default `"255.255.255.0"`), `gateway`, `dnsServer`, `media` (`"LOGICAL_VLAN"` para subinterfaces VLAN), `linkUp`.
  * **Faltantes L2:** No existen campos de VLAN por puerto (`switchportMode` `ACCESS|TRUNK`, `accessVlan`, `allowedVlans`, `nativeVlan`), tabla CAM/MAC por switch (`macTable`), tabla ARP por dispositivo (`arpTable`), ni estado STP (`stpState` `FORWARDING|BLOCKING`).
* **Reglas de firewall y DNS (`DeviceModel.java:21, 509`):**
  * `WorldState.dnsRecords` (`List<DnsRecord>`) y `DeviceState.firewallRules` (`List<FirewallRule>`).
  * **Faltantes L3:** No existe tabla de rutas estáticas/dinámicas por router ni estado DHCP (`DhcpPool` / leases).

### B. Escenario Inicial (`ScenarioFactory.java`)
* **VLANs lógicas en Router (`ScenarioFactory.java:75-76`):** `ROUTER-06` tiene subinterfaces lógicas `vlan10` (`10.0.10.1`) y `vlan50` (`10.0.50.1`) con `media = "LOGICAL_VLAN"`, que hoy solo heredan `eth0.linkUp` (`NetworkEngine.java:142-151`).
* **DNS corporativo (`ScenarioFactory.java:39-49`):** 11 registros `DnsRecord` (`ventas.vertice.local` → `10.0.100.10`, `router-06.vertice.local` → `10.0.100.1`, etc.).
* **Firewall (`ScenarioFactory.java:103-109, 124-127, 446-447, 464`):** `SRV-04` y `SRV-BACKUP` tienen servicio `ufw` activo con `FirewallRule` y `firewall.log` (`FW-01` existe en `133`, pero sin reglas de tránsito perimetral evaluadas).

### C. Lógica Actual en `NetworkEngine.java` (`vertice-engine-l1`) y `OsEngine.java`
* **L2 existente (`NetworkEngine.java:427-432, 468-473, 622-635`):**
  * Únicamente validación de unicidad de MAC (`hasDuplicateMac` → `"MAC_CONFLICT"`).
  * **Sin switching real:** `findPhysicalPath` (`NetworkEngine.java:569-619`) hace BFS sobre `state.l1Links` sin aprender MACs, sin segmentación por VLAN/dominio de broadcast, sin flooding/unicast CAM y sin detección de bucles STP.
* **L3 / Enrutamiento (`NetworkEngine.java:476-501, 637-686`):**
  * `hasDuplicateIp` (`"IP_CONFLICT"`), `sameSubnet` con `subnetMask`, validación de `gateway` (`"router".equalsIgnoreCase(gw.type)` y alcanzabilidad por BFS), y `findDeviceByIp`.
  * En `OsEngine.java:232-275`, comandos `ip a`, `ip route`, `ip set <ip[/cidr]> <gw> [dns]`.
* **DNS (`NetworkEngine.java:439-459, 675-680`, `OsEngine.java:351-385, 563-590`):**
  * Verifica que `dnsServer` exista, esté encendido y sea alcanzable vía `findPhysicalPath`, y resuelve contra `state.dnsRecords`. Comandos `nslookup` y `dns list|add|del`.
* **Firewall y servicios (`NetworkEngine.java:504-559, 703-744`, `OsEngine.java:508-553`):**
  * `evaluateFirewall` (`ALLOW`/`DENY` por CIDR `/24` o IP exacta, puerto y protocolo), registro en `firewall.log`, verificación de puerto en escucha (`PORT_CLOSED`) y restricciones por subred en `navigateUrl`. Comandos `ufw status|allow|deny|delete`.

---

## 2. Propuesta de Frontera para `vertice-engine-l2l3`

### Qué se extrae de `NetworkEngine.java` hacia `vertice-engine-l2l3`
* `vertice-engine-l1` conserva únicamente **Capa 1** (`recomputeL1Links`, `buildPhysicalAdjacency`, `walkPassiveChainToActive`, `connectCable`, `disconnectCable`, `PhysicalLinkService`).
* `vertice-engine-l2l3` (JDK 21 puro, **solo depende de `vertice-core-model`**) asume:
  * **L2:** Tabla MAC dinámica (CAM) por switch, evaluación de VLANs Access/Trunk (802.1Q), dominios de broadcast y detección/bloqueo básico de bucles (STP).
  * **L3 / Servicios:** `tracePacket`, `navigateUrl`, `countReachableVentasStations`, `sameSubnet`, `hasDuplicateMac`/`hasDuplicateIp`, resolución DNS y evaluación de `ufw` (`evaluateFirewall`), además de futuro ARP y tabla de rutas.

### Puertos mínimos en `vertice-core-model` (sin importar `vertice-engine-l1`)
1. **`L1TopologyQuery`** *(nuevo puerto en `model/port/`)*:
   * `List<L1LinkPath> getActiveLinks(WorldState state)` (o `List<String> findPhysicalPath(WorldState state, String srcId, String dstId)` implementado sobre `state.l1Links` ya calculado por L1, asegurando `recomputeL1Links` si `state.l1Dirty`).
   * `boolean isInterfaceLinkUp(WorldState state, String deviceId, String portId)`.
2. **Puertos ya existentes reutilizables:**
   * `DeviceLogSink` (para escribir `firewall.log` desde `vertice-engine-l2l3` sin acoplar a `NetworkEngine.appendLog`).
   * `DomainEventSink` (para alertar bucles STP, conflictos MAC/IP o bloqueos críticos).
   * `DevicePowerQuery` (para verificar equipos encendidos).
3. **Ajuste en `StoreInventoryEngine`:** Ya usa `NetworkReachabilityPort`; en `EngineConfiguration` solo se re-apunta `NetworkReachabilityPort` del bean `NetworkEngine` al nuevo bean `L2L3Engine` (`l2l3Engine::tracePacket`).

---

## 3. Primer Vertical Slice de Capa 2 — ✅ IMPLEMENTADO

1. ✅ **Extendido `vertice-core-model`:** `NetInterface` (`switchportMode`, `accessVlan`, `allowedVlans`, `stpState`), `DeviceState.macTable` (`MacEntry`) y puerto `L1TopologyQuery`.
2. ✅ **Creado módulo `vertice-engine-l2l3` (JDK 21 puro):** `L2L3Engine` + `SwitchingEngine` (STP básico por Union-Find, filtrado 802.1Q Access/Trunk, tabla MAC dinámica con poda al caer puerto, L3/DNS/ufw extraídos de `NetworkEngine`).
3. ✅ **Integrado en `app-server`:** Registrado `L2L3Engine` como `@Bean` en `EngineConfiguration`, re-apuntado `NetworkReachabilityPort`, actualizados `BackupEngine`/`SiemEngine`/`MonitoringEngine`/`OsEngine`/`GameBridge`, y agregado `show mac address-table` en `OsEngine`.
4. ✅ **Pruebas unitarias puras (`L2L3EnginePureTest` en `vertice-engine-l2l3/src/test`):** Aislamiento VLAN 10/50, trunk `allowedVlans`, aprendizaje/limpieza de tabla MAC y detección/bloqueo STP de bucles sin perder conectividad.
