# Investigación Técnica — Preparación de Capa 4 / Seguridad (`FW-01`, NAT, ACLs/Firewall y DHCP)

**Alcance:** Inspección de solo lectura sobre `vertice-core-model`, `vertice-engine-l2l3`, `app-server` (`ScenarioFactory`, `WorldStateMigrator`, `OsEngine`) y `frontend/src/features/infrastructure/rack/`.

---

## 1. Estado Actual de `FW-01` y Firewall en el Backend

### Modelo de Dominio (`DeviceModel.java`)
* **`FirewallRule` (`DeviceModel.java:580-595`):**
  * Campos actuales: `id`, `action` (`ALLOW` | `DENY`), `sourceCidr`, `port` (`0 = ANY`), `protocol` (`tcp`, `udp`, `ANY`).
  * `DeviceState.firewallRules` (`DeviceModel.java:509`) existe en cualquier dispositivo, pero hoy solo se usa en servidores Linux (`SRV-04`, `SRV-BACKUP`) con servicio `ufw`.
  * **Faltantes para Capa 4:**
    * Destino/dirección en ACLs (`dstCidr`, `direction` `IN|OUT|FORWARD`, `zone` `LAN|WAN|DMZ`).
    * Modelo de **NAT** (`NatRule`: `type` `SNAT|MASQUERADE|DNAT`, `srcCidr`, `outIface`, `translatedIp`, `originalPort`, `translatedPort`).
    * Modelo de **DHCP** (`DhcpPool`: `poolId`, `vlanId`, `networkCidr`, `rangeStart`, `rangeEnd`, `gateway`, `dnsServer`, `leases`).
* **Configuración actual de `FW-01` (`ScenarioFactory.java:133-139, 228, 374`, `WorldStateMigrator.java:162-196`):**
  * `FW-01` (`type = "firewall"`, `osMode = "firmware"`, `RACK-B1` U9, alimentado en `PDU-B1-01:c5`) ya tiene `FW-01:lan0 ↔ ROUTER-06:eth1` conectado físicamente.
  * Sus 4 puertos (`wan0`, `lan0`, `opt1`, `opt2`) tienen `ip = null`. No existe aún un nodo/subred WAN simulada en `wan0`.

### Evaluación actual en `L2L3Engine.java`
* **Firewall solo en destino (`L2L3Engine.java:301-326, 389-407`):**
  * `evaluateDestination` solo evalúa `dst.firewallRules` cuando `dst.services.get("ufw")` está activo (`port > 0`).
  * **Bug/Limitación de `matchesCidr` (`L2L3Engine.java:400-407`):** Solo soporta `"ANY"`, `"0.0.0.0/0"`, sufijo `"/24"` o IP exacta. No soporta `/27` ni máscaras arbitrarias (a diferencia de `sameSubnet`).
* **Tránsito, NAT y DHCP:**
  * **Sin firewall de tránsito:** `L2L3Engine` no intercepta tráfico que cruce `FW-01` entre `LAN` (`ROUTER-06:eth1`) y `WAN`/`DMZ`.
  * **Sin NAT ni DHCP:** No existen reglas NAT ni pools/leases DHCP en el motor ni en `DeviceModel`.

---

## 2. UI y CLI Actual para Seguridad / Firewall

### Frontend (`RackFirewallUnit.tsx`)
* `RackFirewallUnit.tsx:8-137` renderiza los 4 puertos (`wan0 WAN`, `lan0 LAN`, `opt1 DMZ`, `opt2 MGMT`), LEDs `PWR`/`STAT`, y una consola local estática (`FW-01# opnsense-cli interfaces`) usando `useState` local (`showConsole`).
* **Qué falta:**
  * Reemplazar la consola local por conexión al `TerminalPane` real en `RackWorkspace` (`onOpenConsole(dev.deviceId)`).
  * Crear `FirewallL4Panel.tsx` (siguiendo el patrón de `SwitchL2Panel` y `RouterL3Panel`) para mostrar en vivo **Reglas / ACLs**, **Tabla NAT** y **Pools/Leases DHCP** (en tema oscuro, sin emojis).

### CLI (`OsEngine.java` y `TerminalPane.tsx`)
* `OsEngine.java:54-62`: `if ("firmware".equals(dev.osMode))` sigue bloqueando `FW-01`, ya que solo `"switch"` y `"router"` tienen métodos dedicados (`executeSwitchCommand`, `executeRouterCommand`).
* `TerminalPane.tsx:76-82, 114-127`: Reconoce prefijos `SW-`, `IDF-`, `ROUTER-`, `RTR-`; falta agregar `FW-` para mostrar prompt `FW-01#` y banner de CLI de Firewall.

---

## 3. Propuesta de Vertical Slice Mínimo para Capa 4

1. **Paso 1 — Modelo L4 y borde `FW-01` en `vertice-core-model` + `ScenarioFactory`:**
   * Extender `FirewallRule` (opcional `dstCidr` con default `"ANY"`, `zone`) y agregar `NatRule` (`DeviceState.natRules`) + `DhcpPool` (`WorldState.dhcpPools` o `DeviceState.dhcpPools`) con defaults seguros para `WorldStateMigrator`.
   * Asignar IP de tránsito entre `ROUTER-06:eth1` y `FW-01:lan0` (ej. `/30`) y un enlace/IP pública simulada en `FW-01:wan0`.
2. **Paso 2 — Tránsito, NAT y `/27` en `matchesCidr` (`L2L3Engine.java`):**
   * Generalizar `matchesCidr` para cualquier CIDR (`/1`–`/30`, incluyendo `/27`).
   * Evaluar ACLs de tránsito y `MASQUERADE`/SNAT cuando un paquete salga por `FW-01:wan0` hacia destinos externos (como `compras.vertice.com` o WAN), más endpoint/acción `DHCP_LEASE` o servicio DHCP para subredes `/27`.
3. **Paso 3 — CLI de `FW-01` en `OsEngine.java`:**
   * Desbloquear `"firewall".equalsIgnoreCase(dev.type)` hacia `executeFirewallCommand(...)` con `help`, `show firewall rules`, `firewall allow|deny ...`, `show nat`, `nat add|del ...`, `show dhcp leases`, `show interfaces`.
4. **Paso 4 — UI (`FirewallL4Panel.tsx` + `RackFirewallUnit.tsx` + `TerminalPane.tsx`) y pruebas puras:**
   * Conectar `FW-01` a `TerminalPane` (`FW-01#`), crear `FirewallL4Panel.tsx` y añadir pruebas unitarias puras en `L2L3EnginePureTest` (ACLs `/27` en tránsito, NAT hacia WAN y bloqueo por política `DENY`).

### Riesgos y contratos a cuidar
* **Retrocompatibilidad:** `FirewallRule` conserva su constructor de 5 argumentos para no romper `ScenarioFactory`, `BackupEngine` (`savedFirewallRules`), `OsEngine` (`ufw`) ni `VerticalSliceIntegrationTest` / `EndToEndNewPcAndFirewallTest`.
* **Contratos WebSocket / PostgreSQL:** Nuevos campos (`natRules`, `dhcpPools`, `dstCidr`) deben inicializar con colecciones vacías / `"ANY"` para deserializar salas antiguas sin errores.
