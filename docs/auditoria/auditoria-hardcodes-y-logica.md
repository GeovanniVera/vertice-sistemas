# Auditoría de Hardcodes, Atajos y Consistencia Lógica — Vértice Sistemas

**Fecha:** 2026-12-26  
**Alcance:** Solo lectura sobre `backend/` (`vertice-core-model`, `vertice-engine-power`, `vertice-engine-l1`, `vertice-engine-l2`, `vertice-engine-l3`, `vertice-engine-l4`, `vertice-engine-l5l7`, `vertice-engine-l2l3`, `vertice-engine-economy`, `app-server`) y `frontend/src/`.

---

## 1. IPs, subredes, dominios, IDs y departamentos hardcodeados

### 1.1 IPs, prefijos y máscaras `/24` asumidas
- **CRÍTICA — `StoreInventoryEngine.java:70-89` (bug/atajo en motor de economía):**
  ```java
  boolean inTiSubnet = dev.interfaces.values().stream()
          .anyMatch(i -> i.ip != null && i.ip.startsWith("10.0.50."));
  ...
  TraceResult res = reachabilityPort.tracePacket(state, dev.deviceId, "router-06.vertice.local", 0);
  ```
  Asume prefijo fijo `"10.0.50."` (`/24`) en lugar de evaluar subred real con `IpCidrUtils` o departamento/ruta, y valida salida a Internet haciendo ping (`port = 0`) a `router-06.vertice.local` en vez de alcanzar `compras.vertice.com` en puerto `80`/`443` pasando por `FW-01`.
- **MEDIA — `IpCidrUtils.java:47, 53`, `OsEngine.java:248`, `RouterCliInterpreter.java:157`:**
  Fallback implícito a `"255.255.255.0"` (`/24`) cuando `subnetMask` viene vacía o inválida. Aunque seguro como último recurso, oculta configuraciones sin máscara.
- **LEGÍTIMO (Seed de escenario) — `ScenarioFactory.java:81-82, 149-150, 460`:** Reglas iniciales `/24` en `ROUTER-06`, `FW-01` y `SRV-04` para `edificio-operando`.
- **BAJA — `OsBiosActionHandler.java:1009`:** `INJECT_FAULT` (`BLOCK_VENTAS_PORT_80`) inyecta `DENY 10.0.10.0/24` fijo en `SRV-04`; si Ventas migró a `/27`, solo bloquea si coincide con `10.0.10.0/24`.

### 1.2 Dominios literales fuera de `ScenarioFactory.java` y `BrowserWebPages.tsx`
- **MEDIA — `L2L3Engine.java:288` (`countReachableVentasStations`):**
  ```java
  if ("Ventas".equals(dev.department) && "pc".equals(dev.type)) {
      TraceResult res = tracePacket(state, dev.deviceId, "ventas.vertice.local", 80);
  ```
  El cálculo de ticket de Ventas está acoplado al departamento literal `"Ventas"` y al dominio `"ventas.vertice.local":80` (aún funciona para el escenario actual, pero impedirá misiones genéricas en `MissionEngine`).
- **MEDIA — `L2L3Engine.java:315` (`navigateUrl`):**
  ```java
  if ("nas.vertice.local".equals(targetHost) || "srv-backup.vertice.local".equals(targetHost)) {
      int p = explicitPort > 0 ? explicitPort : 873;
  ```
  Regla especial por nombre de host para usar puerto `873` si no se especifica puerto.
- **BAJA — `BackupEngine.java:59, 147` y `SiemEngine.java:36`:** Construyen `nas.deviceId.toLowerCase() + ".vertice.local"` o consultan `"siem.vertice.local"` en puerto `80`.

### 1.3 Prefijos de ID y IDs literales en lógica de negocio
- **ALTA — `HardwareEngine.java:422-429` y `879` (motor de energía):**
  ```java
  private boolean isIdfSwitch(DeviceState dev) {
      return dev != null && "switch".equals(dev.type) && dev.deviceId != null && dev.deviceId.startsWith("IDF-");
  }
  private boolean isMdfDevice(DeviceState dev) {
      return dev != null && !isIdfSwitch(dev)
              && (...)
              && ("B1".equals(dev.floor) || "SRV-04".equals(dev.deviceId) || "SRV-BACKUP".equals(dev.deviceId)
                      || "SW-CORE".equals(dev.deviceId) || "ROUTER-06".equals(dev.deviceId));
  }
  ```
  1. Clasifica switches IDF por prefijo `"IDF-"` en lugar de piso/rack.
  2. `isMdfDevice` enumera IDs fijos y **omite `"FW-01"`** (aunque `FW-01` vive en `B1`, solo entra por `"B1".equals(dev.floor)` mientras siga en `B1`).
  3. `HardwareEngine.java:879` usa `dev.deviceId.startsWith("PC-VENTAS-")` para inferir breaker de workstation.
- **MEDIA — `OsEngine.java:649` (`handleDns`):**
  `boolean isDnsAuthority = "ROUTER-06".equals(dev.deviceId) || "server".equals(dev.osMode) || "router".equals(dev.type);` — mezcla ID literal `"ROUTER-06"` con `dev.type`.
- **BAJA — `TerminalPane.tsx:19-22`:** Ya usa `deviceType` explícito como fuente principal y deja prefijos (`SW-`, `IDF-`, `ROUTER-`, `FW-`) solo como fallback.
- **LEGÍTIMO (Migración / Escenario) — `WorldStateMigrator.java:152-224` y `FurnitureActionHandler.java:278, 375`:** Generación de nombres e IDs en creación de escritorios o migración de salas viejas.

---

## 2. Atajos y divergencias entre CLI, GUI y Motores

- **CRÍTICA — `DesktopOsModal.tsx:405-422` (`goUrl` elimina `https://` antes de llamar al backend):**
  ```ts
  const goUrl = (winId: number, url: string) => {
    const clean = url.replace(/^https?:\/\//, '').split('/')[0].trim().toLowerCase();
    ...
    onNavigate(device.deviceId, clean);
  };
  ```
  **Impacto:** Cuando el usuario escribe `https://portal.vertice.local` en `BrowserApp`, `DesktopOsModal` borra `https://` antes de enviarlo por WebSocket a `L2L3Engine.navigateUrl`. El backend recibe `"portal.vertice.local"` sin esquema, usa puerto `80` en vez de `443`, **se salta por completo la validación TLS (Capa 6)** y en `BrowserApp` siempre cae en `HTTP · No seguro`! En cambio, `curl https://...` en `OsEngine` sí conserva el esquema y valida Capa 6.
- **ALTA — `SiemEngine.java:37-39` (recolecta logs incluso con `FIREWALL_BLOCK`):**
  ```java
  TraceResult route = l2l3Engine.tracePacket(state, dev.deviceId, "siem.vertice.local", 80);
  if (!route.success() && !"FIREWALL_BLOCK".equals(route.statusCode())) {
      continue;
  }
  ```
  Si un firewall bloquea el puerto `80` hacia `siem.vertice.local`, `SiemEngine` **ignora el bloqueo** y sigue recolectando los logs del equipo como si el agente SIEM hubiera podido enviarlos.
- **MEDIA — `OsEngine.java:395` (`handleDnsLookup` usa `port = 0`):**
  Para verificar alcance al servidor DNS en `nslookup`/`dig`, usa `tracePacket(..., primary.dnsServer, 0)` (ICMP) y luego valida `isDnsServiceAvailable`, en lugar de trazar `53/udp` de punta a punta a través de `FW-01` (si `FW-01` bloquea UDP 53, `nslookup` podría pasar por ICMP).
- **MEDIA — `BrowserWebPages.tsx:26-153`:** Acepta IPs literales (`'10.0.100.10'`, `'10.0.100.20'`) y dominios fijos para renderizar la UI de las páginas web; si el jugador cambia la IP de `SRV-04` o `SRV-BACKUP` en una misión, el navegador no sabrá qué app mostrar al visitar la nueva IP directa.

---

## 3. Integridad de estado y persistencia

- **MEDIA — `OsEngine.java:24` (`activeSessionUsers` solo en memoria de Spring):**
  ```java
  private final Map<String, String> activeSessionUsers = new ConcurrentHashMap<>();
  ```
  Las sesiones SSH activas viven en un mapa en memoria del bean `OsEngine`, fuera de `WorldState`. No se persisten en PostgreSQL si el servidor reinicia, ni distinguen entre dos salas distintas que tengan un dispositivo con el mismo `deviceId` (ej. `"SRV-04"` en sala `VRT-A` y sala `VRT-B` comparten la misma clave `dev.deviceId`!).
- **MEDIA — `OsEngine.java:535` (`handleSsh`) vs `L2L3Engine`:**
  `handleSsh` muta `activeSessionUsers` cuando `tracePacket(..., 22)` pasa, pero si el cable se desconecta o el servidor se apaga después, `activeSessionUsers` no se limpia hasta que el usuario ejecute `exit` o `shutdown`.
- **BAJA — `OsEngine.java:268-274` (`ip set`):** Mutar la IP de una interfaz desde `ip set` llama a `networkEngine.tick(state)`, lo cual actualiza `l1Dirty`, pero no invoca inmediatamente `l2l3Engine.recomputeStp(state)` para podar entradas viejas de `arpTable` y `activeSessions` hasta el siguiente tick/traza.

---

## 4. Tabla consolidada de hallazgos

| Archivo:Línea | Qué está hardcodeado / Atajo | Severidad | Cómo corregirlo de forma real |
|---|---|---|---|
| `DesktopOsModal.tsx:405-422` | `goUrl` borra `https://` antes de llamar a `onNavigate`, anulando Capa 6/TLS en el navegador | **CRÍTICA** | Conservar `http://` / `https://` en `url` al llamar `onNavigate` y normalizar solo al comparar o mostrar si hace falta |
| `StoreInventoryEngine.java:70-89` | `ip.startsWith("10.0.50.")` + `tracePacket(..., "router-06.vertice.local", 0)` | **CRÍTICA** | Consultar estaciones de departamento `"TI"` con salida real hacia `compras.vertice.com` (puerto `80`/`443`) o gateway configurado |
| `OsEngine.java:24` | `activeSessionUsers` keyed solo por `deviceId` en memoria (colisión entre salas y sin persistencia) | **ALTA** | Usar clave compuesta `state.roomCode + ":" + dev.deviceId` o mover sesión SSH a `DeviceState` / `WorldState` |
| `HardwareEngine.java:422-429, 879` | `IDF-` / `PC-VENTAS-` / IDs literales en lógica eléctrica de MDF/IDF | **ALTA** | Clasificar por `rackId` / piso (`"B1"` vs `"P1"-"P3"`) y `powerBoxId` en lugar de prefijos de `deviceId` |
| `SiemEngine.java:37-39` | Ignora `FIREWALL_BLOCK` al recolectar logs SIEM | **ALTA** | Exigir `route.success()` real para que las reglas ACL sobre `80`/`514` sí afecten al SIEM |
| `L2L3Engine.java:288` | `countReachableVentasStations` hardcodea `"Ventas"` y `"ventas.vertice.local"` | **MEDIA** | Parametrizar departamento y destino objetivo (o delegar en futuro `MissionEngine`) |
| `L2L3Engine.java:315` | `nas.vertice.local` / `srv-backup.vertice.local` mapeado fijo a puerto `873` | **MEDIA** | Permitir puerto explícito o usar esquema/servicio estándar sin acoplar al hostname |
| `OsEngine.java:395` | `nslookup`/`dig` traza `port = 0` (ICMP) al servidor DNS | **MEDIA** | Validar alcance al DNS con puerto `53` (UDP) cuando atraviese firewall |
| `BrowserWebPages.tsx:26-153` | IPs literales `10.0.100.10` / `10.0.100.20` para renderizar apps web | **MEDIA** | Resolver qué app servir por `ServiceState` / dominio en `dnsRecords` o rol del servidor |
| `OsBiosActionHandler.java:1009` | `BLOCK_VENTAS_PORT_80` inyecta CIDR fijo `10.0.10.0/24` | **BAJA** | Derivar el CIDR desde la subred actual de las PCs de Ventas |

---

## Top 5 Arreglos Recomendados (por impacto en el simulador)

1. **Preservar `https://` en `DesktopOsModal.tsx:405` (`goUrl`)** para que `BrowserApp` realmente dispare Capa 6 (puerto `443`, `TLS_HANDSHAKE_FAIL`, `CERT_INVALID` y candado verde `HTTPS · TLS válido`).
2. **Corregir `StoreInventoryEngine.java:70-89`** para validar salida real desde estaciones `"TI"` hacia `compras.vertice.com` en lugar de `ip.startsWith("10.0.50.")` + `port = 0`.
3. **Aislar `activeSessionUsers` por sala (`roomCode + ":" + deviceId`) en `OsEngine.java:24`** para evitar fugas de sesión SSH entre salas concurrentes.
4. **Respetar `FIREWALL_BLOCK` en `SiemEngine.java:37-39`** para que bloquear el tráfico hacia `siem.vertice.local` realmente impida el envío de logs.
5. **Eliminar prefijos `IDF-` / `PC-VENTAS-` en `HardwareEngine.java:422-429, 879`** usando `rackId`, `floor` y `powerBoxId`.
