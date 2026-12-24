# Hallazgo 2 — Bypass y desync de cables RJ45 / C13 en cableado físico

**Severidad:** Crítica  
**Módulos afectados:**
- `backend/src/main/java/com/vertice/sistemas/bridge/GameBridge.java`
- `backend/src/main/java/com/vertice/sistemas/engine/hardware/CableInventoryHelper.java`
- `backend/src/main/java/com/vertice/sistemas/engine/hardware/PhysicalLinkService.java`
- `frontend/src/features/infrastructure/FaceplateModal.tsx`

---

## Problemas encontrados

### 2.1 Patcheo en Faceplate de Rack ignora inventario
- **`GameBridge.java` (`CONNECT_RACK_FACEPLATE_PATCH`, líneas 1274-1328; `DISCONNECT_RACK_FACEPLATE_PATCH`, líneas 1329-1348):** No validan, consumen ni reembolsan `inv.sparePatchCables`.

### 2.2 Explotación de cables infinitos en Faceplate de Departamento ↔ PC
- **`GameBridge.java` (`CONNECT_DEVICE_FACEPLATE`, líneas 1044-1097):** Conecta PC ↔ faceplate **sin consumir** `inv.sparePatchCables`.
- **`GameBridge.java` (`DISCONNECT_DEVICE_FACEPLATE`, líneas 1098-1119):** Limpia `cableAttached = false` sin reembolsar `inv.sparePatchCables++`.
- **Generación infinita de cables:** Al conectar con `CONNECT_DEVICE_FACEPLATE` (0 consumidos) y luego llamar a `UNPLUG_PC_ETHERNET` (líneas 1120-1155, deja `linkedPort.cableAttached = true`) seguido de `UNPLUG_FACEPLATE_CABLE` (líneas 1196-1205, ve `fpPort.cableAttached == true` y hace `inv.sparePatchCables++`), o desconectando vía `DISCONNECT_CABLE` (`PhysicalLinkService.java:43-60`), se generan `sparePatchCables` gratis.
- **`FaceplateModal.tsx` (líneas 177-189, `triggerPortPrimaryAction`):** Hacer clic en un puerto vacío cuando `!pendingCable && sparePatchCables <= 0` no hace nada y no muestra aviso al jugador.

### 2.3 Bypass por `inv == null` y falsos positivos al desconectar energía
- **`CableInventoryHelper.java` (líneas 42-44, `consume`):** Retorna `true` cuando `inv == null`. Combinado con `PhysicalLinkService.java:30`, si un `playerId` no tiene inventario inicializado puede cablear gratis.
- **`PhysicalLinkService.java` (`disconnectPowerFromUps`, líneas 91-117; `disconnectPowerFromPdu`, líneas 147-169):** Si la toma no existe o ya estaba vacía (`prevRef == null`), devuelven `LinkResult(true, ...)` en lugar de error.

### 2.4 Pérdida de cable C13 en `PDU_SET_SOURCE`
- **`GameBridge.java` (`PDU_SET_SOURCE`, líneas 2643-2674):** Cuando `sourceType == "UPS"`, llama a `targetUps.connectOutlet(parts[1], pdu.pduId)` sin verificar si esa toma del UPS ya estaba ocupada por un `DeviceState`. Si lo estaba, sobrescribe `o.connectedDeviceId` y el dispositivo pierde su cable `POWER_C13` sin reembolso a `sparePowerCables`.
