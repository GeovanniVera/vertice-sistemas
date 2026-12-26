# Diagnóstico Técnico Exhaustivo — Capa 1 (L1)

**Fecha:** 2026-12-26  
**Alcance:** `vertice-core-model`, `vertice-engine-power`, `vertice-engine-l1`, `vertice-engine-economy`, `app-server` y `frontend/src` (auditoría de solo lectura).

---

## 1. Resumen de Salud L1

* **OK:** 20 ítems (`E-01`..`E-06`, `R-01`..`R-03`, `C-01`..`C-06`, `F-01`, `F-02`, `M-01`..`M-03`)
* **Parcial:** 3 ítems (`R-04`, `F-03`, `M-04`)
* **Falla:** 1 ítem (`R-05`)

> **Conclusión ejecutiva:** El núcleo eléctrico (`E-01..E-05`), cableado estructurado (`C-01..C-06`), backbone óptico (`F-01..F-02`) y motor L1 (`M-01..M-02`) están **completamente operativos (0 bloqueantes críticos en esas áreas)**. El único ítem en `Falla` es `R-05` (bypass en backend de `KitPrivilegePolicy` cuando `equippedAccessory` es `null`).

---

## 2. Tabla Completa de Verificación

| ID | Punto de verificación | Estado | Evidencia (`archivo:línea`) | Brecha / Acción requerida |
| :--- | :--- | :--- | :--- | :--- |
| **E-01** | Carga real de breakers (`BreakerBox`) | **OK** | `HardwareEngine.java:320-353, 501-603`, `ScenarioFactory.java:341-360, 382, 643`, `BreakerBoxModal.tsx:24-26, 200-230, 349-360`, `BreakerLoadAndUpsProportionalTest.java:36-68` | — |
| **E-02** | Jerarquía `Breaker → UPS → PDU → PSU` | **OK** | `HardwareEngine.java:144-211, 214-297, 480-499`, `OsBiosActionHandler.java:127-134`, `PowerAndAcRecoveryIntegrationTest.java:33-60, 146-191` | — |
| **E-03** | `acPowerRecovery` (`OFF` manual / `ON` auto) | **OK** | `DeviceModel.java:446`, `OsBiosActionHandler.java:468-478`, `HardwareEngine.java:302-318`, `PowerAndAcRecoveryIntegrationTest.java:63-143` | — |
| **E-04** | Descarga y recarga de UPS | **OK** | `HardwareEngine.java:355-374, 396-463`, `MonitoringEngine.java:199-236`, `BreakerLoadAndUpsProportionalTest.java:70-128` | — |
| **E-05** | Estados visuales de monitores y LEDs | **OK** | `DesktopOsModal.tsx:473, 476, 750`, `PcTowerPane.tsx:66-70, 200-209`, `rackHelpers.ts:209-253`, `RackSwCoreUnit.tsx:50, 122-155`, `RackIdfSwitchUnit.tsx:36, 108-142` | Detalle menor no bloqueante: `RackPortButton.tsx:58-67` (fallback genérico) pinta `#f97316` si `connected` aunque `!dev.powered`, y `directWall` mantiene `warn` en switches si hay bypass directo. |
| **E-06** | UPS modular y PDU aislado | **OK** | `RackUpsUnit.tsx:105-445`, `RackPduUnit.tsx:46-284`, `PowerActionHandler.java:193-224, 244-356` | — |
| **R-01** | Inventario y racks por piso (`B1`–`P3`) | **OK** | `ScenarioFactory.java:48-55`, `ModularRackAndFiberOdfIntegrationTest.java:30-54`, `interactions.ts:78-80, 358-364`, `renderInfrastructure.ts:417, 439` | — |
| **R-02** | Acomodo estándar en rack (`U1` ODF, `U2` PP, `U3` SW) | **OK** | `ScenarioFactory.java:58-217, 280-308`, `FurnitureActionHandler.java:572-603`, `rackHelpers.ts:49-79`, `RackRearView.tsx:64-65` | — |
| **R-03** | Chasis y numeración de puertos | **OK** | `ScenarioFactory.java:67-138, 155-215, 409-475`, `RackRouterUnit.tsx:29-56`, `RackSwCoreUnit.tsx:53-89`, `RackIdfSwitchUnit.tsx:37-76`, `RackPatchPanel.tsx:59-63, 164-168`, `RackOdfUnit.tsx:29-34, 118-123`, `RackFirewallUnit.tsx:8-13` | Nota menor: `RackServerUnit.tsx:491-521` usa `auxNics` locales cosméticos para `eth1` e `iDRAC`. |
| **R-04** | Montaje/desmontaje y reparación | **Parcial** | Backend OK: `FurnitureActionHandler.java:425-481, 550-618`, `HardwareEngine.java:893-913`, `WorkbenchActionHandler.java:46-88`, `WorldMapRackIntegrationTest.java:31-95` | Frontend: `RackDeviceUnit.tsx:53-135` delega a subcomponentes especializados y solo `RackIdfSwitchUnit.tsx:210-218` expone el botón `UNMOUNT_DEVICE`; falta exponerlo en `RackSwCoreUnit`, `RackRouterUnit`, `RackServerUnit`, `RackFirewallUnit`, `RackPatchPanel` y `RackOdfUnit`. |
| **R-05** | Kit de Construcción (slot 2) | **Falla** | `KitPrivilegePolicy.java:32-65`, `GameBridge.java:96-108`, `interactions.ts:507-527`, `kitPrivileges.ts:6-28` | `GameBridge.java:99` condiciona la validación a `actorInv.equippedAccessory != null && !isBlank()`. Si el jugador no tiene ningún kit equipado, el backend omite `KitPrivilegePolicy` y permite `CREATE_RACK`, `CREATE_FACEPLATE`, `CREATE_DESK`, etc. |
| **C-01** | Montaje de rosetas RJ45 (`Faceplate`) | **OK** | `renderInfrastructure.ts:51-67`, `interactions.ts:368-405, 499-572`, `useUiModals.ts:47-68`, `FaceplateActionHandler.java:187-257, 318-365` | — |
| **C-02** | Ponchado con validación de estándar | **OK** | `FaceplatePunchDownView.tsx:28-31, 58-60, 107-225, 249-251, 354-397, 580-614`, `FaceplateActionHandler.java:199-215`, `NetworkEngine.java:220-223` | — |
| **C-03** | Conexión frontal PC ↔ Faceplate | **OK** | `FaceplateModal.tsx:120-165`, `WorkstationModal.tsx:346-378`, `FaceplateActionHandler.java:425-483`, `NetworkEngine.java:60-137, 146-240`, `L1LinkRecalculationIntegrationTest.java:56-74` | — |
| **C-04** | Conexión trasera Faceplate ↔ Patch Panel | **OK** | `FaceplateActionHandler.java:505-597`, `NetworkEngine.java:163-238`, `L1LinkRecalculationIntegrationTest.java:76-92` | — |
| **C-05** | Conexión directa PC ↔ Switch | **OK** | `NetworkEngine.java:93-134, 288-297, 325`, `MonitoringEngine.java:285-299`, `L1LinkRecalculationIntegrationTest.java:112-136` | — |
| **C-06** | Persistencia de cortes | **OK** | `RoomRegistry.java:112-125`, `WorldStateMigrator.java:36-62`, `L1LinkRecalculationIntegrationTest.java:94-110` | — |
| **F-01** | Enlace `SW-CORE` ↔ Switch IDF | **OK** | `ScenarioFactory.java:91-94, 154, 193, 210, 234-241, 463, 525-535`, `NetworkEngine.java:90-141, 180-187, 246-281` | — |
| **F-02** | Validación SFP+ faltante | **OK** | `NetworkEngine.java:65-69, 110-116, 129-133, 285, 325`, `ModularRackAndFiberOdfIntegrationTest.java:112-130` | — |
| **F-03** | Inventario de fibra y cables | **Parcial** | `PhysicalLinkService.java:39-82`, `CableInventoryHelper.java:25-54, 120-139`, `OsBiosActionHandler.java:842-854` | Cables `FIBER_LC` se consumen/devuelven correctamente, pero `TOGGLE_SFP_MODULE` alterna `hasSfpModule` sin SKU/inventario ni rechazo en puertos pasivos de ODF, y `CableInventoryHelper` no separa riser de fibra vs jumper LC. |
| **M-01** | Bandera `l1Dirty` | **OK** | `NetworkEngine.java:41-44, 153, 364, 387, 408`, `HardwareEngine.java:42-65`, `PowerActionHandler.java:375-380`, `FaceplateActionHandler.java:652-656`, `FurnitureActionHandler.java:477-479, 611-613`, `GameBridge.java:116-125` | — |
| **M-02** | Propagación `Power → L1` | **OK** | `HardwareEngine.java:239-249, 436-500`, `RoomRegistry.java:151-152`, `PhysicalLinkService.java:258-261`, `NetworkEngine.java:65-75, 111-126`, `PowerAndAcRecoveryIntegrationTest.java:36-62, 115-146` | — |
| **M-03** | Consola / Diagrama vs `WorldState` | **OK** | `useWorldSocket.ts:86-90`, `TopologyPanel.tsx:131-139`, `topologyGraph.ts:74-135, 314-328`, `RackSwCoreUnit.tsx:96-102, 211-216`, `RackIdfSwitchUnit.tsx:82-87, 224-229` | Observación menor: `RackOdfUnit.tsx:100-110` guarda pasos locales de empalme/polaridad en `useState` efímero y no en `WorldState`. |
| **M-04** | Suite de pruebas L1 / Power | **Parcial** | `app-server/src/test/java/com/vertice/sistemas/` (12 suites, 37 pruebas), `vertice-engine-power/src/test` (inexistente), `vertice-engine-l1/src/test` (inexistente) | Faltan pruebas unitarias puras (sin `@SpringBootTest`) dentro de `vertice-engine-power` y `vertice-engine-l1` conforme a `AGENTS.md` §5.3. |

---

## 3. Bloqueantes para Cerrar L1 y Pasar a Capa 2

1. **Bloqueantes críticos en `E-01..E-05`, `C-03..C-06`, `F-01` y `M-01..M-02`:** **Ninguno (0 bloqueantes)**. Todos estos puntos críticos verificaron `OK`.
2. **Pendientes recomendados de cierre L1 (priorizados):**
   * **P1 — `R-05` (`Falla`):** Corregir `GameBridge.java:99` para exigir `KitPrivilegePolicy.requiredPrivilegeForAction(action)` incluso cuando `actorInv.equippedAccessory` sea `null`/vacío (asegurando el setup de `builder-kit` en las pruebas E2E).
   * **P2 — `R-04` (`Parcial`):** Exponer el botón `UNMOUNT_DEVICE` en los subcomponentes especializados de rack (`RackSwCoreUnit`, `RackRouterUnit`, `RackServerUnit`, `RackFirewallUnit`, `RackPatchPanel`, `RackOdfUnit`) o en `RackChassisFrame`.
   * **P3 — `F-03` (`Parcial`):** Agregar SKU e inventario trazable para módulos SFP+ en `StoreInventoryEngine` y validarlo en `OsBiosActionHandler.handleToggleSfpModule` (bloqueando puertos pasivos de ODF).
   * **P4 — `M-04` (`Parcial`):** Añadir pruebas unitarias puras (JUnit 5 sin Spring) en `vertice-engine-power` y `vertice-engine-l1`.
