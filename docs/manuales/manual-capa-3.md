# Manual de Estudio — Capa 3 (Red: IP, `/27`, ARP y Enrutamiento) en Vértice Sistemas

Este manual explica los fundamentos reales de **Capa 3 (Red)** y cómo se configuran, operan y diagnostican dentro de **Vértice Sistemas** (`L2L3Engine`, `OsEngine`, `ROUTER-06`, `RouterL3Panel`, `RackRouterUnit` y `TerminalPane`).

---

## 1. ¿Qué es la Capa 3 y cómo se conecta con Capa 2?

La **Capa 3 (Red)** del modelo OSI permite comunicar equipos que pertenecen a **distintas redes o VLANs** usando direcciones lógicas **IPv4** (32 bits, ej. `10.0.10.11/27`) y tablas de enrutamiento.

* **MAC (Capa 2) vs. IP (Capa 3):** La dirección MAC identifica físicamente una interfaz dentro de su segmento local (no cambia de dominio de broadcast); la dirección IP identifica lógicamente a un host y su subred para que los routers sepan hacia dónde reenviar los paquetes.
* **Dominio de broadcast vs. Subred:** Cada VLAN de Capa 2 corresponde normalmente a una subred IP de Capa 3. Para salir de una VLAN hacia otra, el host envía el paquete a la MAC de su **Default Gateway** (`ROUTER-06`), resuelta previamente mediante **ARP**.

---

## 2. Conceptos Clave en Vértice Sistemas

### A. IPv4 Privado (`RFC 1918`) vs. IP Pública del ISP
* **Direcciones privadas (`RFC 1918`):** `10.0.0.0/8`, `172.16.0.0/12` y `192.168.0.0/16` se usan internamente en LAN y datacenters (en Vértice Sistemas: `10.0.10.x`, `10.0.50.x`, `10.0.100.x`). No son enrutables en Internet sin **NAT** en el borde (`FW-01` / salida ISP).

### B. Subnetting y VLSM con `/27` desde `10.0.10.0/24`
Para departamentos de **21 estaciones**, usar una máscara `/24` (254 hosts útiles) desperdicia direcciones. Con **VLSM** dividimos `10.0.10.0/24` en bloques **`/27`** (`255.255.255.224`):
* **Total por subred:** `32` direcciones IP.
* **Útiles:** `30` direcciones (`32 - 2`, descontando dirección de red y broadcast).
* **Distribución recomendada:** `1` IP para el Gateway (`ROUTER-06`) y `29` IPs disponibles para PCs/equipos (cubre las 21 estaciones con margen de crecimiento).

| Subred | Rango Total | Red | Gateway (`ROUTER-06`) | Rango PCs (29 útiles) | Broadcast |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **VLAN 10 (P1 Ventas)** | `10.0.10.0/27` | `10.0.10.0` | `10.0.10.1` | `10.0.10.2` – `10.0.10.30` | `10.0.10.31` |
| **VLAN 20 (P2 RH)** | `10.0.10.32/27` | `10.0.10.32` | `10.0.10.33` | `10.0.10.34` – `10.0.10.62` | `10.0.10.63` |
| **VLAN 30 (P3 Finanzas)** | `10.0.10.64/27` | `10.0.10.64` | `10.0.10.65` | `10.0.10.66` – `10.0.10.94` | `10.0.10.95` |

### C. Router-on-a-Stick (`eth0` trunk + subinterfaces `vlan10`, `vlan20`, `vlan50`)
`ROUTER-06` usa un solo enlace físico (`eth0` conectado a `SW-CORE:p1-gw` en modo `TRUNK`) y múltiples subinterfaces lógicas (`LOGICAL_VLAN` con `vlanId`), cada una actuando como puerta de enlace de su respectiva VLAN.

### D. ARP Dinámico (`IP -> MAC`) y `arpTable`
Antes de encapsular un paquete IP en una trama Ethernet, el emisor consulta su **`arpTable`**:
* Si conoce la MAC asociada a la IP del destino (misma subred) o del Gateway (otra subred), reenvía la trama.
* En `L2L3Engine`, `tracePacket` puebla dinámicamente `arpTable` (`ip`, `mac`, `iface`, `lastSeenTick`) en origen, `ROUTER-06` y destino, y `pruneStaleArpEntries` elimina entradas obsoletas cuando cae `!linkUp` o `!adminUp`.

### E. Tabla de Rutas (`C` conectadas vs. `S` estáticas)
* **Rutas conectadas (`C`):** Se derivan automáticamente de cada interfaz o subinterfaz activa (`linkUp && adminUp`) con IP asignada.
* **Rutas estáticas (`S`):** Se agregan manualmente en `dev.routingTable` con `ip route add <cidr> via <nextHop>` para alcanzar redes remotas que no están conectadas directamente al router.

---

## 3. Referencia Completa de Comandos CLI (`ROUTER-06#` y Hosts Linux)

### Comandos en `ROUTER-06#` (`OsEngine.executeRouterCommand`)
| Comando | Qué hace | Ejemplo |
| :--- | :--- | :--- |
| `help` | Lista los comandos L3 permitidos en el router. | `ROUTER-06# help` |
| `show ip interface brief` | Muestra `Interface \| IP-Address \| Mask/CIDR \| VLAN \| Status \| Protocol`. | `vlan10  10.0.10.1  255.255.255.224/27  10  up  up` |
| `show ip route` | Lista rutas conectadas (`C`) y rutas estáticas (`S`). | `C 10.0.10.0/27 is directly connected, vlan10` |
| `show arp` | Muestra `arpTable` del router (`IP \| MAC \| Interface \| Age/Tick`). | `10.0.10.2  02:00:00:00:00:10  vlan10  tick 42` |
| `clear arp-cache` | Limpia manualmente `dev.arpTable`. | `Caché ARP de ROUTER-06 limpiada.` |
| `ip route add <cidr> via <nextHop> [dev <if>]` | Agrega una ruta estática (`1..30`) en `dev.routingTable`. | `ip route add 10.0.99.0/27 via 10.0.100.254 dev eth0` |
| `ip route del <cidr>` | Elimina la ruta estática coincidente. | `ip route del 10.0.99.0/27` |
| `interface <vlanIf> ip <ip/cidr>` | Crea o actualiza una subinterfaz `LOGICAL_VLAN` con su `vlanId`, IP y máscara. | `interface vlan20 ip 10.0.10.33/27` |
| `hostname` / `exit` | Muestra el hostname o cierra la sesión de consola. | `router-06` |

### Comandos en Hosts Linux (`PC` / Servidores)
| Comando | Qué hace |
| :--- | :--- |
| `ip a` | Muestra interfaces, MAC, IP/CIDR, gateway y DNS. |
| `ip route` / `route` | Muestra la ruta por defecto (`default via ...`) y la subred conectada. |
| `ip set <ip[/cidr]> <gw> [dns]` | Configura IP, máscara (ej. `/27`), gateway y DNS en `eth0`. |
| `arp -a` / `ip neigh` | Muestra la tabla ARP local (`dev.arpTable`) del host. |
| `ping <host\|ip>` / `traceroute <host\|ip>` | Verifica conectividad y saltos L1–L3 usando `L2L3Engine.tracePacket`. |

---

## 4. Flujo Paso a Paso de un Paquete IP entre Subredes `/27`

Cuando `PC-A` (`10.0.10.2/27`, gw `10.0.10.1`, VLAN `10`) envía un paquete hacia `PC-B` (`10.0.10.34/27`, gw `10.0.10.33`, VLAN `20`):

1. **Evaluación de subred (`sameSubnet`):** `10.0.10.2 & 255.255.255.224` (`10.0.10.0`) es distinto de `10.0.10.34 & 255.255.255.224` (`10.0.10.32`). `PC-A` sabe que debe usar su gateway `10.0.10.1`.
2. **Validación del Gateway y subinterfaz:** `L2L3Engine` localiza `ROUTER-06`, verifica que esté encendido, que `10.0.10.1` pertenezca a la misma subred `/27` de `PC-A` y que `vlan10` coincida con la VLAN `10` de `PC-A`.
3. **Tramo L2 Origen → Router (`toGw`):** La trama cruza `IDF/SW-CORE` por VLAN `10` hasta `ROUTER-06:eth0` (`TRUNK` con `10` en `allowedVlans`).
4. **Tramo L2 Router → Destino (`fromGw`):** `ROUTER-06` enruta hacia su subinterfaz `vlan20` (`10.0.10.33/27`), validando que `vlan20` coincida con la VLAN `20` de `PC-B`, y cruza el trunk hacia `PC-B`.
5. **Aprendizaje ARP dinámico:** Se registran entradas en `arpTable` de `PC-A` (`10.0.10.1 -> MAC_vlan10`), `ROUTER-06` (`10.0.10.2 -> MAC_PCA` y `10.0.10.34 -> MAC_PCB`) y `PC-B` (`10.0.10.33 -> MAC_vlan20`).

---

## 5. Resultados de la Auditoría de los 12 Escenarios

Validación ejecutada sobre `mvn -f backend/pom.xml test` (`Tests run: 40` en `app-server`, `6` en `vertice-engine-l2l3`, `3` en `vertice-engine-l1`, `3` en `vertice-engine-power` — **0 fallos**) y `npm --prefix frontend run build` (**código 0**):

| # | Escenario | Resultado | Evidencia (`test` o `archivo:línea`) | Observaciones |
| :---: | :--- | :---: | :--- | :--- |
| **1** | Subinterfaces `LOGICAL_VLAN` (`vlan10`, `vlan50`, creación de `vlan20` `/27`) | **PASS** | `ScenarioFactory.java:75-76`; `OsEngine.java:589-623`; `RouterL3CliIntegrationTest.java:46-49` | Asigna `vlanId`, `ip` y `subnetMask` real (`255.255.255.224`). |
| **2** | Cálculo binario `sameSubnet` para `/24` y `/27` | **PASS** | `L2L3Engine.java:446-459`; `L2L3EnginePureTest.java:225-280` | Usa máscara binaria real sobre 32 bits. |
| **3** | Resolución ARP dinámica y `show arp` / `arp -a` | **PASS** | `L2L3Engine.java:155-205`; `OsEngine.java:638-647`; `RouterL3CliIntegrationTest.java:56-68` | Puebla origen, `ROUTER-06` y destino con `lastSeenTick`. |
| **4** | Limpieza de caché ARP (`clear arp-cache` / `CLEAR_ARP_TABLE`) | **PASS** | `OsEngine.java:520-525`; `OsBiosActionHandler.java:955-968`; `RouterL3Panel.tsx:167-176` | Limpia `dev.arpTable` desde CLI y GUI. |
| **5** | Poda automática de `arpTable` al caer un enlace (`!linkUp`) | **PASS** | `L2L3Engine.java:230-243`; `L2L3EnginePureTest.java:276-279` | `recomputeStp` y `tracePacket` podan entradas con `!linkUp` o `!adminUp`. |
| **6** | Rutas conectadas (`C`) y estáticas (`S`) con `ip route add/del` | **PASS** | `OsEngine.java:545-587`; `RouterL3CliIntegrationTest.java:36-45`; `RouterL3Panel.tsx:52-74` | Derivación automática de `C` y persistencia de `S` en `routingTable`. |
| **7** | Enrutamiento inter-VLAN (`/27` vía `ROUTER-06`) | **PASS** | `L2L3Engine.java:162-204`; `L2L3EnginePureTest.java:225-274` | Comunica `10.0.10.2/27` (VLAN 10) con `10.0.10.34/27` (VLAN 20). |
| **8** | Bloqueo cross-subnet sin gateway / router apagado / trunk sin VLAN | **PASS** | `L2L3Engine.java:163-193`; `EndToEndNewPcAndFirewallTest.java:218-221` | Devuelve `NO_ROUTE` o `NO_LINK` según la falla exacta. |
| **9** | Guard `"firmware"` intacto para `FW-01` | **PASS** | `OsEngine.java:54-62`; `RouterL3CliIntegrationTest.java:51-52` | Solo `switch` y `router` tienen CLI dedicada; `FW-01` conserva guard. |
| **10** | Integración UI: `RackRouterUnit`, `TerminalPane` (`ROUTER-06#`) y `RouterL3Panel` | **PASS** | `RackRouterUnit.tsx:100-137`; `RouterL3Panel.tsx:1-210`; `TerminalPane.tsx:76-82, 114-127` | Consola real + pestañas Subinterfaces, ARP y Rutas. |
| **11** | Validación de entrada en `interface ... ip` e `ip route add` | **PASS** | `OsEngine.java:560-610` | Rechaza IPv4 malformada y prefijos fuera de `1..30`. |
| **12** | Subredes traslapadas (`10.0.10.1/24` vs. `10.0.10.33/27`) | **PASS** | `OsEngine.java:705-718, 755-762`; `L2L3Engine.java:245-260`; `L2L3EnginePureTest.java:283-301`; `RouterL3CliIntegrationTest.java:45-55` | `handleRouterInterface` rechaza traslapes (permitiendo migrar la misma interfaz a `/27`) y `findSubnetInterface` aplica *Longest-Prefix Match (LPM)*. |

---

## 6. Errores Comunes en Capa 3 (y cómo diagnosticarlos)

1. **Subredes traslapadas:**
   * *Síntoma:* Una subred `/24` antigua se solapa con una `/27` nueva y el tráfico cae en la interfaz equivocada o falla por VLAN.
   * *Diagnóstico:* Ejecuta `show ip interface brief` en `ROUTER-06#` y verifica que las máscaras no se traslapen (`10.0.10.0/27` termina en `.31`; la siguiente empieza en `.32`).
2. **Gateway fuera de subred:**
   * *Síntoma:* `tracePacket` / `ping` devuelve `NO_ROUTE` (`Gateway inválido o inalcanzable`).
   * *Diagnóstico:* Ejecuta `ip a` en la PC y valida que su IP y su `gw` compartan la misma red binaria bajo su máscara (ej. `10.0.10.34/27` no puede usar `10.0.10.1` como gateway, debe usar `10.0.10.33`).
3. **Trunk asimétrico hacia el router:**
   * *Síntoma:* `ROUTER-06` está encendido y tiene la subinterfaz `vlan20`, pero las PCs de VLAN 20 no llegan al gateway.
   * *Diagnóstico:* Revisa `SW-CORE:p1-gw` (`show interfaces status`); debe estar en `TRUNK` incluyendo todas las VLANs en `allowedVlans`.
4. **Falta de ruta:**
   * *Síntoma:* `NO_ROUTE` hacia una red remota fuera de las subredes directamente conectadas.
   * *Diagnóstico:* Ejecuta `show ip route` en `ROUTER-06#` y agrega la ruta faltante con `ip route add <cidr> via <nextHop>`.

---

## 7. Puente hacia Capa 4 y Seguridad (`FW-01`)

Con el direccionamiento `/27`, la resolución **ARP** y el enrutamiento inter-VLAN operativos en `ROUTER-06`, el siguiente paso arquitectónico es habilitar **Capa 4 / Seguridad Perimetral** en `FW-01`:
* **NAT (SNAT / Masquerade y DNAT):** Traducir direcciones privadas `RFC 1918` (`10.0.10.0/27`, etc.) hacia la IP pública asignada en `FW-01:wan0`.
* **ACLs y Firewall de Tránsito:** Evaluar reglas entre zonas (`LAN -> DMZ -> WAN`) por IP origen/destino, protocolo (`TCP/UDP/ICMP`) y puerto.
* **DHCP:** Asignación automática de IP, máscara `/27`, gateway y DNS por VLAN para evitar errores manuales en estaciones de trabajo.
