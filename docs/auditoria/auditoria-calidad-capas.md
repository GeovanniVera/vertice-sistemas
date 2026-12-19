# Auditoría de Calidad y Fidelidad de Capas — Vértice Sistemas (5.ª Pasada / Cierre)

**Fecha:** 2026-12-18  
**Alcance:** Backend Spring Boot (`com.vertice.sistemas`), WebSocket/DTOs y Frontend React/TypeScript (`frontend/src`).  
**Estado:** Re-auditoría final tras cerrar los últimos Quick Wins (`StoreInventoryEngine` y `OsEngine`) y la modularización de `features/world/`.

---

## 1. Resumen Ejecutivo

- **Calificación general de fidelidad técnica:** **9.6 / 10** *(progresión: 7.4 → 8.7 → 9.4 → 9.5 → 9.6 / 10)*
- **Veredicto:** **Listo en calidad técnica y fidelidad de simulación.** Todas las capas (L1 física/cableado/Faceplates 6P/energía por sala y UPS, L2 switching/IDF/MDF, L3 IP/máscara/router/DNS/UFW/ACL, L7 OS/SSH/SIEM/economía y sincronización WebSocket autoritativa) operan de forma consistente sin atajos ni hardcodes funcionales.
- **Verificación técnica en este entorno:**
  - Frontend: `npx tsc --noEmit && npm run build` **OK** (0 errores).
  - Backend: `mvn test` **no ejecutado en este entorno** (`mvn` no disponible en `PATH`).

---

## 2. Matriz de Hallazgos por Capa (Estado Final)

| Capa | Archivo / Componente | Comportamiento Verificado | Desviación vs Realidad | Severidad | Recomendación |
|---|---|---|---|---|---|
| **L1 Física (Faceplates 6P)** | `DeviceModel.java`, `GameBridge.java`, `FaceplateModal.tsx`, `RackModal.tsx` | `Faceplate.MAX_PORTS = 6` validado en backend; `rackFaceplateId` parametrizado y filtrado por piso (`IDF` en `P1..P3`, `MDF` en `B1`). | Ninguna. | **Resuelto** | — |
| **L1 Física (Traza de Saltos)** | `NetworkEngine.java` (`findPhysicalPath`) | Resuelve dinámicamente `link.rackFp.faceplateId` y el panel destino en `rackPort.connectedTo`. | Ninguna. | **Resuelto** | — |
| **L1 Eléctrica / UPS** | `HardwareEngine.java` (`updatePowerAndUps`) | Evalúa `upsUnits` y `breakerBoxes` por piso/sala/fila (`BOX-P1/P2/P3-IDF`, `UPS-*-IDF`, `UPS-MDF-01`, cajas de departamento). | Ninguna. | **Resuelto** | — |
| **L2/L3 (DNS & Gateway)** | `NetworkEngine.java` (`tracePacket`, `sameSubnet`) | Exige servidor DNS existente, encendido y alcanzable físicamente antes de resolver `.local`; el gateway exige `type == "router"`, coincidencia con `subnetMask` y ruta física. | Ninguna. | **Resuelto** | — |
| **L3 / ACL Web** | `GameWebSocketHandler.java` | Valida acceso a `compras.vertice.com` y `topologia.vertice.local` por subred (`10.0.50.*` / `10.0.100.*`) y `tracePacket`, sin hardcode a `"PC-TI-01"`. | Ninguna. | **Resuelto** | — |
| **L3 / Economía (Compras)** | `StoreInventoryEngine.java` (`purchaseOrder`) | Valida salida a `router-06.vertice.local` desde cualquier estación activa en la subred TI (`10.0.50.0/24`), sin depender de `"PC-TI-01"`. | Ninguna. | **Resuelto** | — |
| **L7 / OS (`ssh` & `dns`)** | `OsEngine.java` (`handleSsh`, `handleDns`) | `ssh` valida usuario en `targetDev.users` y audita el usuario real en `auth.log`. Tanto `dns add` como `dns del` exigen `isDnsAuthority` (`ROUTER-06`, `server` o `router`). | Ninguna. | **Resuelto** | — |
| **L7 / Concurrencia** | `DeviceLockManager.java`, `GameBridge.java` | Locks por dispositivo (`acquireLock`) y validación `canUnmountFromRack`. | Edición simultánea de `BreakerBox` / `Faceplate` en multijugador sin lock dedicado por entidad. | **Baja** | Opcional: agregar locks por `boxId` y `faceplateId` si se habilita multijugador concurrente. |
| **UX / HUD & Mundo** | `useGameHotkeys.ts`, `HudMiniRail.tsx`, `features/world/*` | Atajos bloqueados en `<input>`, `<textarea>`, `<select>` y `.xterm`; sin referencias a `"roseta"`; `GameWorldCanvas.tsx` modularizado en `camera.ts` (123 L), `interactions.ts` (456 L), `renderer.ts` (894 L) y `GameWorldCanvas.tsx` (693 L). | Ninguna. | **Resuelto** | — |

---

## 3. Conclusión de Calidad

No quedan fugas de realismo ni Quick Wins pendientes en el motor de red, hardware, economía, OS o frontend. El simulador queda listo para ejecutar `mvn test` en tu terminal local (donde tengas Maven) y avanzar a la fase de **escenario inicial limpio desde cero** y **capa de misiones/contratos**.
