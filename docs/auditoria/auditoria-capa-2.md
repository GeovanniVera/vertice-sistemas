# Auditoría Técnica de Solo Lectura — Integración Capa 2

**Fecha:** 2026-12-26  
**Alcance:** `vertice-engine-l2l3`, `app-server` (`EngineConfiguration`, `OsEngine`, `OsBiosActionHandler`, `RoomRegistry`, `GameBridge`, `ScenarioFactory`, `JacksonConfig`) y `frontend/src/features/infrastructure/rack/` + `TerminalPane.tsx` + `simulation.ts`.

---

## 1. Estado por Área

| Área | Estado | Resumen |
| :--- | :--- | :--- |
| **1. Cableado y propagación L1 → L2** | **OK** | `RoomRegistry.java:152-157`, `GameBridge.java:118-122` y `SwitchingEngine.java:91-94` ahora propagan `l2l3Engine.recomputeStp(state)` y podan `macTable` al cambiar L1 o VLAN. |
| **2. Switching 802.1Q y STP** | **OK** | `L2L3Engine.java:94, 155, 186, 194-224` resuelve la VLAN efectiva desde el puerto `ACCESS` del switch conectado (`hostWithDefaultVlan1UsesConnectedSwitchAccessVlan10` verificado). |
| **3. Consola CLI (`OsEngine` y `TerminalPane`)** | **OK** | `TerminalPane.tsx:76-82, 207-215` filtra `lastOutput.deviceId === targetDeviceId` y usa prompt `SW-CORE#`/`IDF-P1#`; `RackWorkspace.tsx:242-255, 902` aísla con `key={consoleDeviceId}` y cierra con `Esc`; `OsEngine.java:91-95` documenta comandos L2 en `help`. |
| **4. Frontend (`Rack*`, `SwitchL2Panel`, `RackPortInspector`)** | **OK** | `RackSwCoreUnit.tsx`, `RackIdfSwitchUnit.tsx` y `RackWorkspace.tsx:338-365` reflejan `FORWARDING`, `BLOCKING` (ámbar/punteado) y SFP+ sin módulo (ámbar), sin código muerto en `RackDeviceUnit.tsx`. |

---

## 2. Lista Priorizada de Bugs y Brechas — ✅ RESUELTOS (P1–P5)

Todos los hallazgos `P1`–`P5` fueron corregidos y validados con `mvn -f backend/pom.xml test` (`BUILD SUCCESS`) y `npm --prefix frontend run build` (`código 0`).

### P1 (Crítico) — `L2L3Engine.tracePacket` usa la VLAN del host (`1`) y no la del puerto `ACCESS` del switch
* **Evidencia:** `L2L3Engine.java:94, 144, 155, 160-161, 186`; `OsBiosActionHandler.java:916`; `OsEngine.java:612`; `DeviceModel.java:525`.
* **Causa raíz:** `SET_SWITCHPORT_CONFIG` y `switchport access vlan` solo modifican `NetInterface.accessVlan` en puertos de **switch**, mientras las NICs de PCs/servidores (`eth0`) permanecen con `accessVlan = 1`. `L2L3Engine.tracePacket` toma `srcVlan = srcIface.accessVlan` (`1`) y exige `allowsVlan(switchPort, 1)` al entrar al switch, rechazando con `NO_LINK` cualquier puerto configurado en otra VLAN (ej. VLAN 10 o 50).

### P2 (Alto) — `recomputeStp` y `pruneStaleMacEntries` no se ejecutan tras desconexiones/apagados sin `tracePacket`
* **Evidencia:** `RoomRegistry.java:138-144`; `MonitoringEngine.java:64, 92, 146-147`; `PhysicalLinkService.java:65-82`; `GameBridge.java:118-121`; `OsBiosActionHandler.java:141-177, 863-911`.
* **Causa raíz:** El loop de ticks y los handlers de cable/energía actualizan L1 (`recomputeL1Links`), pero solo invocan L2 (`recomputeStp` / `pruneStaleMacEntries`) dentro de `L2L3Engine.tracePacket` (cuando `srcIface.linkUp == true`) o al correr `show` en CLI. Si `SRV-04` está apagado y no hay ticket activo, `macTable` y `stpState` quedan obsoletos tras desconectar un cable o apagar un switch.

### P3 (Alto) — `TerminalPane` reproduce salida obsoleta de otro dispositivo y `Esc` cierra todo `RackWorkspace`
* **Evidencia:** `TerminalPane.tsx:207-215`; `RackWorkspace.tsx:238-248, 862, 890-900`; `useWorldSocket.ts:28-32`.
* **Causa raíz:**
  1. `TerminalPane` no filtra `lastOutput.deviceId === targetDeviceId` en su `useEffect`, imprimiendo el último `lastTermOutput` global (ej. de una PC) al abrir la consola del switch.
  2. `<TerminalPane>` en `RackWorkspace.tsx:896` carece de `key={consoleDeviceId}`, por lo que cambiar de switch no reinicia xterm ni `lineBufferRef`.
  3. El listener global de `Escape` en `RackWorkspace.tsx:238-248` llama `onClose()` del rack completo sin comprobar si `consoleDeviceId` o `inspectedUps` están abiertos.

### P4 (Medio) — Inconsistencias visuales de estado L2/SFP+ en Frontend
* **Evidencia:**
  1. `RackSwCoreUnit.tsx:174` y `RackIdfSwitchUnit.tsx:157`: `linkUp={Boolean(isPowered && !stpBlocking && (iface.linkUp || directWall))}` fuerza LED verde cuando existe `directWall` incluso si `iface.linkUp === false`.
  2. `RackWorkspace.tsx:664-672`: Las líneas SVG de parcheo usan solo `iface.linkUp` y no marcan `stpState === 'BLOCKING'` como ámbar/discontinuo.
  3. `RackSwCoreUnit.tsx:195-202` y `RackIdfSwitchUnit.tsx:178-181`: Un puerto SFP+ con fibra conectada pero sin módulo (`hasFiber && !hasMod`) queda en LED gris (`''`) en vez de ámbar (`'x'`).

### P5 (Bajo) — Prompt de switch, `help`, poda CAM por VLAN y código muerto
* **Evidencia:**
  1. `TerminalPane.tsx:76-77` vs `RackWorkspace.tsx:884`: el prompt muestra `sysadmin@sw-core:~$ ` en lugar de `SW-CORE# `.
  2. `OsEngine.java:71-95`: `help` omite los comandos `show`, `clear mac address-table` y `switchport`.
  3. `SwitchingEngine.java:83-96`: `pruneStaleMacEntries` no elimina entradas de `macTable` cuya VLAN dejó de estar permitida en ese puerto.
  4. `RackSwCoreUnit.tsx:1, 96-103`, `RackIdfSwitchUnit.tsx:1, 80-86` y `RackDeviceUnit.tsx:287-325`: imports `useState` sin uso, memos `macTableLines`/`macLines` muertos y rama `isSwitch` inalcanzable.
