# Checklist Maestro de Acciones por Nivel y Plan de Refactorización

## Estado Actual por Nivel

### Nivel 1 · Player Base
- [x] `1.1` Interactuar con estaciones de trabajo e ingresar como usuario final (`OS_LOGIN`, `TOGGLE_POWER`)
- [x] `1.2` Conectar / desconectar cable de luz IEC en PC (`TOGGLE_PDU`)
- [x] `1.3` Conectar / desconectar cable RJ45 PC ↔ Faceplate (`CONNECT_DEVICE_FACEPLATE`, `UNPLUG_PC_ETHERNET`)
- [x] `1.4` Validar permisos de rol en backend (`GameBridge`) para que acciones avanzadas requieran su kit correspondiente (`EQUIP_ACCESSORY` + `workshop-kit`)

### Nivel 2 · Ingeniero de Redes (`xray-glasses`)
- [x] `2.1` Conectar cables Fibra / RJ45 / IEC en Racks (`CONNECT_CABLE`, `CONNECT_RACK_FACEPLATE_PATCH`, `PDU_CONNECT_OUTLET`, `UPS_CONNECT_OUTLET`)
- [x] `2.2` Desconectar cables Fibra / RJ45 / IEC en Racks (`DISCONNECT_CABLE`, `DISCONNECT_RACK_FACEPLATE_PATCH`, `PDU_DISCONNECT_OUTLET`, `UPS_DISCONNECT_OUTLET`)
- [x] `2.3` Desmontar dispositivos de Rack / Estaciones PC (`UNMOUNT_DEVICE`)
- [x] `2.4` Montar dispositivos en Racks / Estación PC (`MOUNT_DEVICE`, `PLACE_PC_ON_DESK`)
- [x] `2.5.2` Transportar partes en Mochila (`bagSerials`) + 1 equipo en Manos (`handsDeviceId`)
- [x] `2.5.1` **Carrito** (inventario secundario para transportar múltiples dispositivos armados y muebles)

### Nivel 3 · Kit Constructor (`builder-kit`)
- [x] `3.1` Montar Faceplate (`CREATE_FACEPLATE`, `ADVANCE_FACEPLATE_STEP`, `CONNECT_WALL_TRUNK`)
- [x] `3.2` Desmontar Faceplate (`REMOVE_FACEPLATE`, solo si sus puertos están libres)
- [x] `3.3` Montar Rack vacío (`CREATE_RACK` en slots `O`)
- [x] `3.4` Desmontar Rack (`REMOVE_RACK`, solo si está vacío)
- [x] `3.5` Montar Mesa de Estación de Trabajo (`CREATE_DESK`)
- [x] `3.6` Desmontar Mesa de Trabajo (`REMOVE_DESK`, solo si está vacía)
- [x] `3.7` Montar Mesa de Ensamblaje (`CREATE_WORKBENCH`)
- [x] `3.8` Desmontar Mesa de Ensamblaje (`REMOVE_WORKBENCH`, solo si está vacía)
- [x] `3.9` Montar Gabeta / Repisa (`CREATE_SHELF` / `WAREHOUSE_SHELVES`)
- [x] `3.10` Desmontar Gabeta / Repisa (`REMOVE_SHELF`, solo si está vacía)
- [x] `3.11` Almacenar muebles en Almacén B1 (`rack-12u`, `desk-workstation`, `workbench-table`, `shelf-gabeta`, `faceplate-6p`)

### Nivel 4 · Kit de Eléctrico (`electrician-kit`)
- [x] `4.1` Interactuar con caja de luz (`BreakerBoxModal`)
- [x] `4.1.1` Prender pastillas / interruptor principal (`TOGGLE_BREAKER`, `TOGGLE_MAIN_SWITCH`)
- [x] `4.1.2` Apagar pastillas / interruptor principal (`TOGGLE_BREAKER`, `TOGGLE_MAIN_SWITCH`)

### Nivel 5 · Kit de Tallerista (`workshop-kit`)
- [x] `5.0` Agregar `workshop-kit` (Kit de Tallerista) en `GEAR_CATALOG` y `PlayerInventory.accessories`
- [x] `5.1` Ingresar a Gabeta / Repisa (`WarehouseModal`)
- [x] `5.1.1` Mochila → Almacén (`STORE_TO_WAREHOUSE`)
- [x] `5.1.2` Almacén → Mochila (`PICKUP_ASSET`)
- [x] `5.1.3` Carrito → Almacén (`TRANSFER_ASSET`)
- [x] `5.1.4` Almacén → Carrito (`TRANSFER_ASSET`)
- [x] `5.1.5` Carrito → Mochila (`TRANSFER_ASSET`)
- [x] `5.1.6` Mochila → Carrito (`TRANSFER_ASSET`)
- [x] `5.2` Ingresar a Mesa de Ensamblaje (`WorkbenchModal`)
- [x] `5.2.1` Mochila → Mesa de Ensamblaje (`STAGE_PART_BENCH` / `PLACE_ON_WORKBENCH`)
- [x] `5.2.2` Mesa de Ensamblaje → Mochila (`UNSTAGE_PART_BENCH` / `TRANSFER_ASSET`)
- [x] `5.2.3` Carrito → Mesa de Ensamblaje (`TRANSFER_ASSET`)
- [x] `5.2.4` Mesa de Ensamblaje → Carrito (`TRANSFER_ASSET`)
- [x] `5.2.5` Carrito → Mochila (desde Mesa) (`TRANSFER_ASSET`)
- [x] `5.2.6` Mochila → Carrito (desde Mesa) (`TRANSFER_ASSET`)
- [x] `5.3` Ensamblar PC (`INSTALL_WORKBENCH_PART`, `TOGGLE_INTERNAL_CABLE`)
- [x] `5.4` Desarmar PC (`REMOVE_WORKBENCH_PART`, `TOGGLE_INTERNAL_CABLE`)
- [x] `5.5` Pasar dispositivo armado completo de Mesa de Ensamblaje → Carrito / Manos (`TRANSFER_ASSET`)
- [x] `5.6` Conectar VGA de dispositivo a monitor (`PLACE_MONITOR_ON_DESK`, `TOGGLE_VGA`)
- [x] `5.7` Conectar periféricos de dispositivo (`PLACE_PERIPHERALS_ON_DESK`)
- [x] `5.8` Encender PC y formatear / usar nuevo SO (`TOGGLE_POWER`, `INSERT_USB`, `INSTALL_OS`)

---

## Orden de Refactorización
1. **Fase 1:** `workshop-kit` en catálogo/inventario + validación de kit requerido en `GameBridge`.
2. **Fase 2:** Inventario secundario **Carrito** (`cartSerials`, `cartDeviceIds`) + acción unificada **`TRANSFER_ASSET`** + UI de Carrito en `WarehouseModal` y `WorkbenchModal`.
3. **Fase 3:** Muebles como ítems en almacén (`rack-12u`, `desk-workstation`, `workbench-table`, `shelf-gabeta`, `faceplate-6p`) + acciones de montaje y desmontaje seguro (`REMOVE_FACEPLATE`, `CREATE_RACK`/`REMOVE_RACK`, `REMOVE_DESK`, `REMOVE_WORKBENCH`, `CREATE_SHELF`/`REMOVE_SHELF`).
