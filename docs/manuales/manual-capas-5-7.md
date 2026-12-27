# Manual de Estudio: Capas 5, 6 y 7 (Sesión, Presentación y Aplicación) en Vértice Sistemas

## 1. Visión general de L5, L6 y L7

Mientras las Capas 1–4 se encargan de llevar el paquete desde el cable físico hasta el puerto TCP/UDP correcto pasando por switches, routers y firewall, las **Capas 5, 6 y 7** definen **la sesión activa, el cifrado/formato de los datos y el servicio de aplicación**:

| Capa OSI | Responsabilidad en red real | Implementación en Vértice Sistemas |
|---|---|---|
| **Capa 5 — Sesión** | Establece, mantiene y cierra diálogos entre cliente y servidor (*sockets* y *conntrack*). | `DeviceState.activeSessions` (`SessionEntry`: protocolo, `srcIp:srcPort`, `dstIp:dstPort`, `ESTABLISHED`, `startedTick`), visible en `ss -tunp` y `FW-01# show sessions` / pestaña `Sesiones (L5)`. |
| **Capa 6 — Presentación** | Cifrado, compresión y negociación TLS/SSL (certificados X.509). | `ServiceState` (`tlsEnabled`, `certSubject`, `certValid`), validación en puerto `443` dentro de `L2L3Engine`, `curl https://` e indicadores de candado en `BrowserApp.tsx`. |
| **Capa 7 — Aplicación** | Protocolos de usuario final: DNS (`53/udp`), HTTP (`80/tcp`), HTTPS (`443/tcp`), SSH (`22/tcp`), DHCP (`67-68/udp`). | `DnsRecord` (`A` y `CNAME` con protección anti-bucle), `ServiceState`, `DhcpPool`, `nslookup`/`dig`/`curl`/`dns`/`ssh` en `OsEngine` y apps en `DesktopOsModal`. |

---

## 2. Referencia de comandos CLI (Capas 5–7)

### 2.1 Hosts y Servidores Linux (`OsEngine`)

- **`nslookup <dominio>` / `dig <dominio>`** (Capa 7 — DNS)  
  Consulta al servidor DNS configurado en la NIC primaria (`cat /etc/resolv.conf`). Valida conectividad L1–L3 al DNS, que el servicio `53/udp` esté activo (si existe servicio DNS registrado) y sigue cadenas `CNAME -> A` hasta 5 saltos.
  ```text
  PC-VENTAS-01$ dig portal.vertice.local
  ; <<>> DiG <<>> portal.vertice.local
  ;; SERVER: 10.0.100.1#53(10.0.100.1)
  ;; status: NOERROR

  ;; ANSWER SECTION:
  portal.vertice.local.   60   IN   CNAME   ventas.vertice.local.
  ventas.vertice.local.   60   IN   A       10.0.100.10
  ```

- **`dns list | dns add <dominio> [A|CNAME] <valor> | dns del <dominio>`** (Autoridad DNS en `ROUTER-06` o servidores)  
  Administra la zona DNS global (`state.dnsRecords`).
  ```text
  SRV-04$ dns add portal.vertice.local CNAME ventas.vertice.local
  SRV-04$ dns add api.vertice.local 10.0.100.10
  ```

- **`curl <http://|https://><host|ip>[:puerto]`** (Capas 6 y 7 — HTTP / HTTPS)  
  - `http://...` (o sin esquema) apunta por defecto al puerto `80/tcp`.
  - `https://...` apunta por defecto al puerto `443/tcp` y ejecuta validación TLS (Capa 6): verifica `tlsEnabled == true` y `certValid == true`.
  ```text
  PC-VENTAS-01$ curl https://portal.vertice.local
  * TLSv1.3 handshake OK (Subject=*.vertice.local, Cert=VALID)
  HTTP/1.1 200 OK
  Server: nginx/vertice
  Content-Type: text/html
  ```

- **`ss -tunp` / `netstat -tunp`** (Capa 5 — Sockets y Sesiones)  
  Muestra primero los puertos en escucha (`LISTEN`) de `dev.services` y debajo las sesiones activas (`ESTABLISHED`) de `dev.activeSessions` con IP/puerto local, IP/puerto remoto y `tick` de actividad.

### 2.2 Firewall Perimetral (`FW-01#`)

- **`show sessions`** (Capa 5 — *Conntrack*)  
  Lista todas las sesiones activas que han atravesado `FW-01` (`ID | Proto | Src | Dst | State | Tick`). También puede consultarse en tiempo real desde la pestaña **`Sesiones (L5)`** en `FirewallL4Panel`.

*(Nota: los comandos L4 de `FW-01#` — `show interfaces`, `show firewall rules`, `firewall allow|deny|del`, `show nat`, `nat add|del`, `show dhcp leases` — complementan la inspección de seguridad antes de que el tráfico llegue a L5–L7.)*

---

## 3. Indicadores en el navegador (`BrowserApp.tsx`)

En el navegador del SO simulado (`DesktopOsModal`):
1. **Barra de direcciones (estado de protocolo y TLS):**
   - **`HTTPS · TLS válido`** (candado verde): la URL inicia con `https://`, el servicio en puerto `443` tiene `tlsEnabled = true` y `certValid = true`.
   - **`HTTPS · Error TLS`** (escudo rojo): la URL inicia con `https://` pero falló el handshake o el certificado.
   - **`HTTP · No seguro`** (advertencia ámbar): tráfico en texto plano por puerto `80`.
2. **Pantallas de error dedicadas:**
   - `DNS_FAIL` (`ERR_NAME_NOT_RESOLVED`): dominio inexistente, bucle `CNAME`, o servicio DNS `53/udp` caído.
   - `PORT_CLOSED` (`ERR_CONNECTION_REFUSED`): servicio detenido en el puerto destino (`80` o `443`).
   - `TLS_HANDSHAKE_FAIL` (`ERR_SSL_PROTOCOL_ERROR`): el puerto `443` está abierto pero `tlsEnabled = false`.
   - `CERT_INVALID` (`ERR_CERT_AUTHORITY_INVALID`): el servicio tiene TLS activo pero `certValid = false`.
   - `FIREWALL_BLOCK` (`ERR_CONNECTION_BLOCKED`): bloqueado por `ufw` en el servidor o por ACL en `FW-01`.
3. **Zona DNS activa (inicio del navegador):**  
   Muestra en solo lectura los registros `A` y `CNAME` activos en `WorldState.dnsRecords` para agilizar el diagnóstico sin depender exclusivamente de la terminal.

---

## 4. Errores comunes y diagnóstico rápido

| Síntoma | Código / Salida | Causa más frecuente | Cómo diagnosticarlo |
|---|---|---|---|
| La URL `https://...` falla al instante | `TLS_HANDSHAKE_FAIL` (`ERR_SSL_PROTOCOL_ERROR`) | El servicio escucha en `443` sin TLS habilitado (`tlsEnabled = false`) o falta servicio HTTPS. | `curl https://<host>` y `ss -tunp` en el servidor destino. |
| Navegador muestra advertencia de privacidad | `CERT_INVALID` (`ERR_CERT_AUTHORITY_INVALID`) | Certificado vencido, autofirmado o marcado como inválido (`certValid = false`). | `curl https://<host>` para revisar `Cert` y `Subject`. |
| Alias corporativo no resuelve | `DNS_FAIL` (`NXDOMAIN`) | Falta el registro `CNAME` o el `A` final, existe un bucle `CNAME`, o el servicio `53/udp` está detenido. | `dig <dominio>` (muestra la cadena `CNAME -> A`) y `systemctl status dns` si aplica. |
| Conexión exitosa pero no aparece sesión | Lista vacía en `ss -tunp` o `show sessions` | El tráfico no llegó al destino o solo fue ICMP (`ping`, puerto `0`), o el equipo perdió energía/enlace y las sesiones fueron podadas. | Generar tráfico TCP (`curl`, `ssh`) y revisar `show sessions` en `FW-01` o `ss -tunp` en el servidor. |
