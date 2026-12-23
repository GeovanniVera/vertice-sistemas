# Plan de Diseño: Sprites 2D Animados para Hardware Interno (Mesa de Ensamblaje)

## 1. Objetivo
Reemplazar las figuras geométricas planas del SVG en `WorkbenchAssemblyCanvas.tsx` por **sprites 2D pixel-art detallados y animados** por capas, manteniendo exactamente el mismo sistema de coordenadas, sockets interactivos, cables internos y validación dirigida por `WorldState`.

---

## 2. Arquitectura Híbrida: Sprites 2D + Capas Interactivas SVG/Canvas
- **Capa visual (Sprites PNG transparentes):** cada pieza (`gabinete`, `motherboard`, `cpu`, `ram`, `gpu`, `psu`, `coolingFan`, `disk`, etc.) se dibuja como imagen pixel-art (`image-rendering: pixelated`) posicionada en coordenadas fijas `(x, y, w, h)` dentro del lienzo `800×620`.
- **Capa de sockets y cables (SVG encima):** los anclajes vacíos (`dashed`), el resaltado al pasar el cursor desde la bandeja, los LEDs de estado y los cables flexibles (`atx24`, `sata`, `pwrDisk`) siguen siendo SVG interactivo encima de los sprites.
- **Ventaja clave:** puedes cambiar o mejorar cualquier sprite PNG en `frontend/public/sprites/hardware/` sin tocar la lógica del backend ni las coordenadas de validación.

---

## 3. Catálogo de Sprites 2D Necesarios (por Nivel)

Carpeta sugerida: `frontend/public/sprites/hardware/`

| Nivel | Pieza / Slot | Archivo sugerido | Tamaño / Frames | Detalle visual y animación |
| :---: | :--- | :--- | :--- | :--- |
| **0** | Gabinete PC (Frente) | `case_pc_front.png` | `780×600` (1 frame) | Chasis metálico cepillado, tornillos, pasacables de goma, bahía PSU vacía |
| **0** | Gabinete PC (Reverso) | `case_pc_back.png` | `780×600` (1 frame) | Bandeja trasera metálica, cortes de ventilación, soporte SATA vacío |
| **1** | Placa Base ATX | `mobo_atx.png` | `552×532` (1 frame) | PCB verde/negro con pistas de cobre, disipadores VRM, panel I/O trasero, zócalos y puertos SATA |
| **1** | Fuente PSU 500W / 750W | `psu_atx_sheet.png` | `300×148` (2 frames `150×148`) | Rejilla metálica + aspas girando al estar `powered = true` |
| **1** | Fuente PSU Redundante (Srv/NAS) | `psu_hotswap_sheet.png` | `300×120` (2 frames `150×120`) | Módulo hot-swap con asa, LED verde/ámbar y ventilador |
| **1** | Disco HDD/SSD SATA | `disk_sata.png` | `216×268` (1 frame) | Carcasa metálica con etiqueta técnica y conectores L-shape SATA + PWR |
| **2/3** | Procesador CPU | `cpu_chip.png` | `132×132` (1 frame) | IHS metálico cepillado con serigrafía y esquina dorada de alineación |
| **2/3** | Módulo RAM DDR4 | `ram_ddr4.png` | `24×228` (1 frame × 4 slots) | Disipador oscuro con chips y pines dorados inferiores |
| **2/3** | SSD M.2 NVMe | `ssd_nvme.png` | `180×24` (1 frame) | PCB negro con controlador, memorias NAND y disipador térmico |
| **2/3** | Pila CMOS CR2032 | `cmos_cr2032.png` | `52×52` (1 frame) | Batería botón plateada dentro de portapilas negro |
| **2/3** | Tarjeta Video GPU | `gpu_pcie_sheet.png` | `740×62` (2 frames `370×62`) | Backplate, heatpipes y doble ventilador animado al encender |
| **2/3** | Tarjeta Red NIC 1GbE | `nic_1gbe.png` | `196×42` (1 frame) | PCB verde, chip Realtek/Intel y puerto RJ45 metálico |
| **2/3** | Tarjeta Wi-Fi PCIe AX | `wifi_ax.png` | `196×42` (1 frame) | Disipador azul/plata con 2 conectores SMA dorados y antenas |
| **4** | Ventilador CPU Cooler | `cooler_fan_sheet.png` | `656×164` (4 frames `164×164`) | Marco con tornillos + aspas con rotación suave y aro LED cian al encender |

---

## 4. Plano de Coordenadas sobre el Lienzo (`800×620`)

```text
+-------------------------------------------------------------------+
|  (10,10) Chasis Nivel 0 [780x600]                                 |
|  +-----------------------------------+  +----------------------+  |
|  | (42,42) Placa Base ATX [552x532]  |  | (616,48) Bahía PSU   |  |
|  |                                   |  | [150x148]            |  |
|  |   (198,104) CPU [132x132]         |  +----------------------+  |
|  |   (182,88)  Fan [164x164] (N4)    |                            |
|  |   (376..460,70) RAM 1..4 [20x228] |         (700,340)          |
|  |   (192,300) M.2 NVMe [180x24]     |        PASACABLES          |
|  |   (112,342) GPU PCIe [370x62]     |                            |
|  |   (122,422) NIC [196x42]          |  Reverso (Lado Trasero):   |
|  |   (122,480) Wi-Fi [196x42]        |  (210,170) Disco SATA      |
|  |   (366,436) CMOS [52x52]          |            [216x268]       |
|  +-----------------------------------+                            |
+-------------------------------------------------------------------+
```

---

## 5. Animaciones Previstas
1. **Al instalar pieza (`mount`):** breve escala (`1.08 → 1.0`) + destello verde en el contorno del socket (`250ms`).
2. **Al encender equipo (`device.powered === true`):**
   - `cooler_fan_sheet.png`, `gpu_pcie_sheet.png` y `psu_atx_sheet.png` ciclan sus frames de rotación.
   - LEDs de diagnóstico en `mobo_atx.png` (`PWR`, `CPU`, `RAM`, `BOOT`) encienden según el resultado real del POST en `device.bios`.
3. **Al retirar o desconectar cable:** animación inversa rápida hacia la bandeja.

---

## 6. Fases de Implementación Recomendadas
1. **Fase A:** Generar y limpiar (fondo transparente) los sprites base de **Nivel 0 y Nivel 1** (`case_pc_front`, `case_pc_back`, `mobo_atx`, `psu_atx_sheet`, `disk_sata`).
2. **Fase B:** Generar los sprites de **Nivel 2/3 y Nivel 4** (`cpu_chip`, `ram_ddr4`, `ssd_nvme`, `gpu_pcie_sheet`, `nic_1gbe`, `wifi_ax`, `cmos_cr2032`, `cooler_fan_sheet`).
3. **Fase C:** Conectar las `<image href="/sprites/hardware/..." />` dentro de `WorkbenchAssemblyCanvas.tsx` manteniendo los mismos `renderSocketFrame(...)` y `renderInternalCablesAndPorts()`.
4. **Fase D (Opcional):** Extender con `case_server_front.png` (bahías hot-swap frontales y doble `psu_hotswap_sheet.png`) para ensamblar servidores de rack.
