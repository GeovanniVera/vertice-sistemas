# Reglas de Arquitectura — Vértice Sistemas

Este proyecto sigue una arquitectura **dirigida por estado y motores de dominio (State-Driven UI)**. Todo cambio nuevo debe respetar estas reglas:

## 1. Separación entre Motores (Backend) y Vistas (Frontend)
- **Única fuente de verdad (`WorldState`):** Toda regla física, eléctrica, de red, inventario o estado de SO vive en el backend (`backend/src/main/java/com/vertice/sistemas/engine/`), nunca dentro de un componente React.
- **Vistas como traductoras de estado:** Los módulos principales del frontend (`DesktopOsModal`, `FaceplateModal`, `RackWorkspace`, `BreakerBoxModal`) y sus submódulos (`PcTowerPane`, unidades `Rack*Unit`) **solo** leen el `WorldState` y disparan acciones mediante `onAction(...)`.
- **Estado local mínimo:** Los componentes solo pueden guardar estado efímero de interfaz (pestaña activa `front`/`rear`, puerto seleccionado, campo de texto en edición).

## 2. Comunicación entre Módulos Grandes
- **Cero acoplamiento directo entre vistas:** Un modal nunca modifica ni llama directamente a otro modal (por ejemplo, `DesktopOsModal` no toca a `FaceplateModal` ni a `RackWorkspace`).
- **Coordinación por el puente:** Toda mutación del mundo pasa por `onAction` → `GameBridge.java` → Motores (`hardware`, `network`, `os`, `economy`) → nuevo `WorldState`.
- **Estado puente de interacción en mano:** Para flujos físicos en dos clics entre pantallas distintas (caminar de una vista a otra con un cable o USB), el estado temporal vive centralizado en `App.tsx` (`pendingCable`, `pendingUsb`).

## 3. Estandarización y Reutilización de Hardware (Capa 1)
- **Motores compartidos en Backend:**
  - Energía eléctrica: `HardwareEngine.java` evalúa de forma uniforme la cadena `BreakerBox → UpsUnit → PduUnit → Fuente del equipo`.
  - Cableado e inventario de 2 puntos: `PhysicalLinkService.java` y `CableInventoryHelper.java`.
- **Componentes y flujos compartidos en Frontend:**
  - Chasis y montaje en rack: usar `RackChassisFrame.tsx`.
  - Puertos y animaciones: usar `PhysicalConnectors.tsx` y `components/hardware/ports/connectorAnimations.css`.
  - Conexión de dos puntos en rack: usar `useTwoPointConnection.ts`.
- **Consistencia visual:** Si dos dispositivos tienen el mismo comportamiento físico (ej. sin luz, apagado, cable suelto, enlace activo), deben renderizar el mismo feedback visual usando los contratos compartidos en lugar de duplicar lógica por dispositivo.

## 4. Reglas Obligatorias para Código Nuevo
- **Sin nuevas dependencias circulares entre motores:** `NetworkEngine` y `EconomyEngine` se mantienen como motores hoja (sin depender de otros motores). Toda coordinación transversal nueva se hace en `GameBridge` o `RoomRegistry`, evitando que un motor llame a otro directamente salvo para logging/eventos pasivos.
- **Mutaciones controladas de `WorldState` / `DeviceModel`:** Todo cambio de dominio sobre un dispositivo pasa por su motor correspondiente; evitar mutaciones directas ad-hoc desde handlers de WebSocket.
- **Mantenimiento físico e inventario:** Todo reemplazo de componentes internos (que requiera abrir un equipo) debe pasar por la Mesa de Ensamblaje (`Workbench`) e inventario trazable (`AssetTrace`), exceptuando bahías hot-swap de discos en servidores y baterías hot-swap de UPS.
- **Cero archivos huérfanos:** Al reemplazar una vista o panel, eliminar el archivo anterior en el mismo cambio.

