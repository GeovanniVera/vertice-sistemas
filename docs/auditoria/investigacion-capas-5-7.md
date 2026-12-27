# Investigación Técnica: Capas 5, 6 y 7 (Sesión, Presentación y Aplicación)

**Fecha:** 2026-12-26  
**Alcance:** Solo lectura sobre `vertice-core-model`, `vertice-engine-l2l3`, `app-server` y `frontend/src/features/os/`.

---

## 1. Estado actual de servicios L7 (DNS, HTTP/HTTPS, DHCP, SSH) en el backend

### 1.1 Servidores y servicios existentes (`ScenarioFactory.java`, `DeviceModel.java`)
- **`SRV-04` (`ScenarioFactory.java:100-116`):** Servidor Linux (`osMode = "server"`, `10.0.100.10/24`, gw `10.0.100.1`, dns `10.0.100.1`) con:
  - `nginx` (`80/tcp`, activo)
  - `openssh-server` (`22/tcp`, activo)
  - `ufw` (`port=0`, `ANY`, activo)
  - `siem-agent` (`port=0`, `ANY`, activo)
  - VFS con `/etc/nginx/sites-enabled/ventas.conf` (`listen 80; server_name ventas.vertice.local;`).
- **`SRV-BACKUP` (`ScenarioFactory.java:118-132`):** NAS Linux (`10.0.100.20/24`, gw `10.0.100.1`, dns `10.0.100.1`) con `backup-daemon` (`873/tcp`), `openssh-server` (`22/tcp`), `ufw` y `siem-agent`.
- **Workstations (`ScenarioFactory.java:172-186` y `220-228`):** `PC-VENTAS-01..42` (`openssh-server` en `22/tcp` inactivo por defecto) y `PC-TI-01` (`openssh-server` activo).
- **`ServiceState` (`DeviceModel.java:565-577`):** Solo tiene `name`, `port`, `protocol` (`tcp`, `udp`), `active` y `ramMb`. No distingue aún si un servicio usa TLS/HTTPS ni guarda metadatos de protocolo L7 (`http` vs `https`, certificado, CN).

### 1.2 Resolución DNS actual (`ScenarioFactory.java`, `DeviceModel.java`, `L2L3Engine.java`, `OsEngine.java`)
- **`WorldState.dnsRecords` (`DeviceModel.java:21`, `DeviceModel.java:650-660`):** Lista global de objetos `DnsRecord(domain, ip)` (solo registros `A`, sin tipo `A`/`CNAME`, sin TTL ni autoridad por servidor).
- **Zona inicial (`ScenarioFactory.java:39-49`):** Ya existen 11 registros estáticos apuntando principalmente a `10.0.100.10` (`ventas.vertice.local`, `srv-04.vertice.local`, `monitoring.vertice.local`, `topologia.vertice.local`, `almacen.vertice.local`, `vertice.almacen.local`, `siem.vertice.local`), `10.0.100.20` (`srv-backup.vertice.local`, `nas.vertice.local`), y `10.0.100.1` (`router-06.vertice.local`, `compras.vertice.com`).
- **Cómo resuelve `L2L3Engine.tracePacket` (`L2L3Engine.java:102-124`):**
  1. Valida que la NIC origen tenga `dnsServer` configurado (`10.0.100.1`).
  2. Verifica que exista el dispositivo dueño de `dnsServer`, que esté encendido y que haya ruta física L1-L3 hacia él (`resolveL2L3Hops`).
  3. **Brecha:** No valida que el servidor DNS tenga un servicio `dns` / `named` / `unbound` activo escuchando en `53/udp`, sino que consulta directamente la lista global `state.dnsRecords` (`L2L3Engine.java:572-576`).
- **Cómo resuelve `OsEngine` (`nslookup` / `dig`, `OsEngine.java:375-410`):**
  - Verifica alcance L3 al `dnsServer` con `tracePacket(state, dev.deviceId, primary.dnsServer, 0)` (puerto `0`, sin validar `53/udp`), y luego busca en `state.dnsRecords`.
  - Solo soporta consultas tipo `A` y no soporta `CNAME` ni `PTR`.
  - El comando `dns list|add|del` (`OsEngine.java:1148-1190`) permite administrar `state.dnsRecords` desde `ROUTER-06` o un servidor.

### 1.3 Consultas actuales a puertos `80`, `443`, `53` y `22`
- **`80/tcp` (HTTP):** `navigateUrl` (`L2L3Engine.java:353-394`) y `handleCurl` (`OsEngine.java:412-422`) hacen strip de `^https?://` y siempre usan puerto `80` por defecto (a menos que se especifique `:puerto` explícito en `navigateUrl`). `SRV-04` escucha en `80/tcp` (`nginx`).
- **`443/tcp` (HTTPS):** Si se pide `:443` explícito, `evaluateDestination` (`L2L3Engine.java:329-336`) comprueba `dst.services.values().stream().anyMatch(s -> s.active && s.port == 443)`. Hoy ningún servidor de `ScenarioFactory.java` tiene un servicio en puerto `443`, por lo que devuelve `PORT_CLOSED`.
- **`53/udp` (DNS):** No existe servicio `dns`/`bind9`/`dnsmasq` en `ROUTER-06` ni en `SRV-04`; las consultas DNS pasan con `port = 0`.
- **`22/tcp` (SSH):** `handleSsh` (`OsEngine.java:460-480`) llama a `tracePacket(..., targetArg, 22)` y valida `openssh-server` activo y usuario válido en `targetDev.users`.
- **DHCP (L7 sobre UDP 67/68):** Existe `DhcpPool` y `L2L3Engine.assignDhcpLease` (`L2L3Engine.java:457`), pero aún no hay un flujo L7/CLI en hosts (`dhclient`) que solicite IP dinámica al pool.

---

## 2. Estado actual de Capa 6 (Presentación — TLS / Certificados / Formato)

- **Backend (`DeviceModel.java`):** No existen campos para certificados TLS (`subject`, `issuer`, `validUntil`, `selfSigned` / `trusted`), ni bandera `tlsEnabled` en `ServiceState`, ni distinción de esquema (`http` vs `https`) en `TraceResult` o `BrowserTabState`.
- **Engine (`L2L3Engine.java:354` y `OsEngine.java:416`):** Tanto `navigateUrl` como `handleCurl` eliminan el prefijo `http://` o `https://` (`replaceFirst("^https?://", "")`), tratando ambas URLs exactamente igual (puerto `80` en texto plano).
- **Frontend (`BrowserApp.tsx`, `BrowserWebPages.tsx`):** No existe indicador visual de protocolo seguro (candado HTTPS / TLS válido vs. advertencia "No seguro" HTTP / certificado inválido o autofirmado).

---

## 3. Estado actual de Capa 5 (Sesión — SSH, Conntrack, Sesiones activas)

- **Sesiones SSH (`OsEngine.java:18`, `OsEngine.java:78`, `OsEngine.java:478`):** `OsEngine` guarda únicamente `activeSessionUsers` (`Map<deviceId, username>`) en memoria del servicio Spring (no persistido en `WorldState`), sin registrar IP origen, puerto efímero, timestamp/tick de inicio ni estado de la sesión.
- **Tabla de sockets (`handleSs`, `OsEngine.java:424-439`):** `ss -tulnp` / `netstat -tulnp` lista únicamente puertos en estado `LISTEN` (`0.0.0.0:<port>`). No muestra conexiones `ESTABLISHED` ni sesiones activas en `Peer Address:Port`.
- **Firewall `FW-01` (Conntrack / Sesiones):** `DeviceState` no tiene aún tabla de sesiones activas (*conntrack* / `activeSessions`) ni comando `show sessions` en `executeFirewallCommand` (`OsEngine.java:580-610`).
- **Frontend (`TerminalPane.tsx`):** Mantiene `targetDeviceId` y `localDeviceId` en refs para manejar el cambio de prompt al hacer `ssh` y regresar con `exit`/`logout`.

---

## 4. Frontend actual de aplicaciones / navegador en el SO simulado

En `frontend/src/features/os/` y `frontend/src/features/os/apps/`:
- **`DesktopOsModal.tsx` (`121-130`):** Define accesos directos por defecto según equipo:
  - `PC-TI-01`: `monitoring.vertice.local`, `topologia.vertice.local`, `compras.vertice.com`, `vertice.almacen.local`, `ventas.vertice.local`.
  - PCs de Ventas: `ventas.vertice.local`.
- **`BrowserApp.tsx` (`56-85`):** Barra de URL con `home`, `reload`, input de dirección/puerto, página de inicio con buscador y accesos directos editables, y renderizado de páginas de error (`DNS_FAIL`, `FIREWALL_BLOCK`, `SERVICE_DOWN`).
- **`BrowserWebPages.tsx` (`46-160`):** Resuelve contenido local según el `host` (`ventas.vertice.local`, `compras.vertice.com`, `vertice.almacen.local`, `monitoring.vertice.local`, `topologia.vertice.local`, `siem.vertice.local`) una vez que `navigateUrl` en backend devuelve `success = true`.
- **Otras apps disponibles:** `SysMonitorApp.tsx`, `NetworkStatusApp.tsx`, `FilesApp.tsx`, `TerminalPane.tsx`, `VerticeStorePage.tsx` y `AlmacenTracePage.tsx`. No existe aún una vista GUI para administrar registros DNS ni ver certificados TLS en el navegador.

---

## 5. Propuesta de Vertical Slice mínimo para Capas 5–7

### Paso 1 — Modelo L5–L7 en `vertice-core-model` (`DeviceModel.java`)
1. **DNS (`DnsRecord`):** Extender conservando el constructor `(domain, ip)` agregando `type` (`"A"` | `"CNAME"`, default `"A"`), `value` / `target` (alias para `CNAME`) y `ttl` (default `60`).
2. **TLS / Capa 6 (`ServiceState` y `TlsCertificate`):**
   - Agregar en `ServiceState`: `tlsEnabled` (default `false`) y `certSubject` / `certValid` (o POJO `TlsCertificate` en `DeviceState.certificates`).
3. **Sesiones activas / Capa 5 (`SessionEntry`):**
   - Agregar en `DeviceState`: `List<SessionEntry> activeSessions = new ArrayList<>()` con `sessionId`, `protocol` (`SSH`, `HTTP`, `HTTPS`, `DNS`), `srcIp`, `srcPort`, `dstIp`, `dstPort`, `state` (`ESTABLISHED`, `TIME_WAIT`), `startedTick`.

### Paso 2 — DNS real (UDP/53), HTTPS/TLS y sesiones en `vertice-engine-l2l3` (`L2L3Engine.java`)
1. **Resolución DNS L7:** Soportar registros `CNAME` (con límite de saltos anti-bucle, ej. máx. 5) antes de resolver `A`, y validar servicio `dns` activo (`port == 53`, `udp`) si existe en el servidor DNS objetivo (manteniendo fallback retrocompatible para `ROUTER-06` si no tiene lista `services` poblada en escenarios antiguos).
2. **HTTPS y Capa 6 (`navigateUrl` / `tracePacket`):**
   - Respetar el esquema `https://` -> puerto `443` vs `http://` -> puerto `80` en `navigateUrl`.
   - Validar que si se solicita `https://` (puerto `443`), el servicio destino tenga `tlsEnabled == true` y certificado válido; de lo contrario devolver error de presentación/TLS (`TLS_HANDSHAKE_FAIL` o `CERT_INVALID`).
3. **Registro de sesiones L5 (`activeSessions`):** Al completar conexiones exitosas en `tracePacket` (ej. `22`, `80`, `443`), registrar o actualizar sesiones activas en `dst` (y en `FW-01` si cruza el firewall) con poda por antigüedad/caída de enlace.

### Paso 3 — CLI L5–L7 en `OsEngine.java`
1. **Host/Servidor Linux:**
   - `curl`: respetar esquema `http://` (puerto `80`) vs `https://` (puerto `443`), mostrando cabeceras TLS/certificado en HTTPS o error TLS si falta certificado / puerto `443` cerrado.
   - `nslookup` / `dig`: mostrar cadena `CNAME -> A` y consultar estado del servicio DNS (`53/udp`).
   - `ss -tunp` / `netstat -tunp`: listar sockets `LISTEN` y conexiones `ESTABLISHED` desde `dev.activeSessions`.
   - `dns add <dominio> <A|CNAME> <valor>` (conservando `dns add <dominio> <ip>` como atajo `A`).
   - `dhclient [iface]` (opcional en el mismo slice o complementario): solicitar lease IP desde `FW-01` (`DhcpPool`).
2. **Firewall `FW-01`:**
   - Agregar `show sessions` para inspeccionar `activeSessions` / *conntrack* en tránsito.

### Paso 4 — UI en el SO simulado (`frontend/src/features/os/`)
1. **Barra de protocolo y TLS en `BrowserApp.tsx`:**
   - Mostrar candado verde (`HTTPS · TLS válido`) cuando la URL use `https://` y el servidor responda con TLS válido, advertencia ámbar (`HTTP · No seguro`) en puerto `80`, y pantalla de error TLS (`ERR_CERT_AUTHORITY_INVALID` / `ERR_SSL_PROTOCOL_ERROR`) si falla Capa 6.
2. **Inspector DNS / Sesiones (opcional o en `NetworkStatusApp.tsx` / `FirewallL4Panel.tsx`):**
   - Mostrar tabla de sesiones activas en `FW-01` y registros DNS consultables sin romper el layout actual.

### Riesgos y contratos a cuidar
- **Retrocompatibilidad JSON / PostgreSQL (`WorldStateMigrator`):** Todos los campos nuevos en `DnsRecord`, `ServiceState` y `DeviceState` deben tener defaults seguros (`type = "A"`, `tlsEnabled = false`, `activeSessions = new ArrayList<>()`) para no romper partidas guardadas ni los tests existentes (`/24`, `EndToEndNewPcAndFirewallTest`, `VerticalSliceIntegrationTest`).
- **Tests existentes con `navigateUrl`:** Hoy `VerticalSliceIntegrationTest` y `L2L3EnginePureTest` navegan `ventas.vertice.local` sin esquema (usando puerto `80` con `nginx`). El puerto por defecto sin esquema debe seguir siendo `80` para no romper compatibilidad, usando `443` cuando el esquema sea `https://` o `:443` explícito.
