# Auditoría del Motor OS y Terminal — Vértice Sistemas

**Fecha:** 2026-12-19  
**Archivos auditados:**
- `backend/src/main/java/com/vertice/sistemas/engine/os/OsEngine.java`
- `frontend/src/features/os/TerminalPane.tsx`

---

## 1. Respuesta Directa a tus 3 Preguntas

| Pregunta | Estado Actual | Diagnóstico |
|---|---|---|
| **¿Cómo sé cuál es mi DNS?** | **Parcial / Con trampa** | Solo aparece al final de la línea `inet ... gw ... dns <ip>` en `ip a`. No existe `nslookup`, `dig`, `host` ni `/etc/resolv.conf` dinámico. Además, `dns list` muestra la tabla global del mundo desde cualquier PC aunque no tenga red ni DNS configurado. |
| **¿Cómo veo mi configuración de red NIC?** | **Parcial** | `ip a` / `ip addr` lista `portId`, `UP/DOWN`, `mac`, `ip`, `gw` y `dns`, pero **hardcodea `/24`** (ignora `subnetMask` real) y `ip set <ip> <gw> [dns]` descarta el `/CIDR` y solo soporta `eth0`. Faltan `ip route`, `ethtool` y validación de IP/máscara. |
| **¿Cómo veo los servicios y puertos abiertos?** | **No existe** | **Hueco crítico:** `systemctl status <svc>` exige saber el nombre exacto del servicio. No hay forma de listar servicios instalados/activos (`systemctl list-units`, `service --status-all`, `ps`) ni puertos en escucha (`ss -tulnp`, `netstat -tulnp`). |

---

## 2. Matriz de Hallazgos en `OsEngine.java` y `TerminalPane.tsx`

| Categoría | Archivo / Línea | Comportamiento Actual | Brecha vs Realidad | Severidad | Recomendación |
|---|---|---|---|---|---|
| **Servicios y Puertos** | `OsEngine.java:250-279` | Solo `systemctl status\|start\|stop\|restart <svc>`. | Imposible descubrir qué servicios existen o qué puertos TCP/UDP están abiertos en el equipo. | **Crítica** | Implementar `ss -tulnp` / `netstat -tulnp` (leyendo `dev.services` activos y sus puertos) y `systemctl list-units` (o `systemctl status` sin argumento). |
| **Resolución DNS** | `OsEngine.java:331-360` | `dns list` imprime `state.dnsRecords` global desde cualquier PC. | Un alumno en Ventas sin red puede ver todos los registros DNS sin consultar realmente su servidor DNS. | **Alta** | Agregar `nslookup <dominio>` / `dig <dominio>` pasando por `tracePacket` al `dnsServer` de la NIC; restringir `dns list` a `isDnsAuthority` (o mostrar caché local). |
| **Configuración NIC / Máscara** | `OsEngine.java:157-185` | `ip a` imprime `/24` fijo; `ip set` hace `parts[2].split("/")[0]` y descarta el prefijo CIDR. | Si una subred usa `/25`, `/26` o `/16`, `ip a` miente mostrando `/24` y `ip set` no permite cambiar `subnetMask`. | **Alta** | Mostrar CIDR real calculado desde `iface.subnetMask`, soportar `/CIDR` en `ip set`, validar IPv4 y agregar `ip route` / `ethtool eth0`. |
| **Diagnóstico L3 (`ping` vs `traceroute`)** | `OsEngine.java:187-205` | `ping` imprime todos los saltos (`ruta: PC -> FP -> ... -> SRV`). | En la vida real `ping` solo mide RTT/TTL; la ruta salto a salto la da `traceroute`. | **Media** | Mover el detalle de saltos a `traceroute <host\|ip>` (o `mtr`) y dejar `ping` con salida ICMP limpia. |
| **Sesión SSH y Usuario** | `OsEngine.java:86,220-248` y `TerminalPane.tsx:33` | `whoami` devuelve `"sysadmin"` fijo; el prompt siempre muestra `sysadmin@<host>`. No existe `exit`. | Al hacer `ssh root@srv-04`, el sistema sigue diciendo `sysadmin`. Para salir de SSH depende del botón UI. | **Media** | Soportar `exit` / `logout` en terminal y propagar el usuario autenticado en sesión (o `id` / `users`). |
| **UX de Terminal** | `TerminalPane.tsx:57-94` | Solo soporta Enter, Backspace y flecha arriba (`\x1b[A`). | Falta flecha abajo (`\x1b[B`), `Tab` para autocompletar comandos/servicios/archivos y `Ctrl+L` / `Ctrl+C`. | **Baja** | Agregar navegación bidireccional de historial, `Ctrl+C` (limpiar línea), `Ctrl+L` (`clear`) y autocompletado básico con `Tab`. |
| **Archivos de Sistema (`/etc`)** | `OsEngine.java:112-141` | `cat` lee `vfsFiles` estáticos. | `cat /etc/resolv.conf` o `/etc/hosts` no reflejan cambios hechos con `ip set` o `dns add`. | **Baja** | Sintetizar `/etc/resolv.conf` desde `eth0.dnsServer` cuando se lea con `cat`. |

---

## 3. Set Mínimo Recomendado para Cerrar el Motor OS

1. **Visibilidad de red local y rutas:**
   - `ip a` (con CIDR real desde `subnetMask` + interfaz/estado físico)
   - `ip set <ip>[/<cidr>] <gw> [dns]` (con validación IPv4 y actualización de `subnetMask`)
   - `ip route` / `route -n`
   - `ethtool <iface>` (enlace físico UP/DOWN, velocidad, MAC)
2. **Visibilidad de servicios y puertos:**
   - `ss -tulnp` / `netstat -tulnp` (puertos en escucha, protocolo y servicio)
   - `systemctl list-units` (y `systemctl status` sin argumentos listando todos los servicios del equipo)
   - `ps` / `ps aux` (procesos activos del equipo)
3. **Diagnóstico DNS y conectividad real:**
   - `nslookup <dominio>` / `dig <dominio>` (consultando realmente el `dnsServer` de la NIC vía `NetworkEngine`)
   - `traceroute <host|ip>` (saltos L1/L2/L3 reales)
4. **Sesión y UX:**
   - `exit` (regresar de sesión SSH al equipo local)
   - `Tab` (autocompletado) + flecha abajo + `Ctrl+C` en `TerminalPane.tsx`
