# Mecánica: Desmontaje de Faceplates

**Objetivo:** Permitir retirar faceplates instalados (o en progreso) y recuperar sus componentes (placas RJ45 y cable UTP Cat6) de forma inversa al montaje, asegurando que no queden enlaces activos colgantes.

---

## Requisitos previos

- **Equipamiento:**
  - **Kit de construcción (`#2`):** Única herramienta para **montar y desmontar** faceplates. Si hay cables RJ45 conectados en los puertos frontales, primero abre el panel para **desconectarlos**; cuando los puertos frontales están libres, abre la vista de ponchado/jack IDC (`P1..P8`) para desconectar los 8 hilos del faceplate y retirarlo.
  - **Lentes de Rayos X (`#1`):** Permiten abrir el panel de puertos del faceplate para **conectar y desconectar** cables RJ45 (sin opción de desmontaje).
- **Inventario:** Contar con espacio disponible en **Mochila** (los faceplates son `MEDIUM` y caben hasta 4/slot), **Manos** o **Diablito accesible** para recibir los componentes recuperados.
- **Estado de puertos:** Todos los puertos frontales del faceplate (`p1..p6`) deben estar desconectados (sin equipos ni cables enchufados).

---

## Flujo de interacción por pasos

### Paso 1 — Retiro del Faceplate (`INSTALLED` → `CABLE_PULLED`)
- **Validación:**
  1. **Kit de construcción (`#2`)** equipado.
  2. Ningún puerto (`p1..p6`) conectado a un equipo o patch cord (`deviceId == null && !cableAttached`).
  3. Espacio disponible en **Mochila** (prioridad), **Diablito accesible** o **Manos** para recibir la placa.
- **Acción:** Al interactuar (`E`) con el **Kit de construcción (`#2`)** equipado:
  - Si hay cables RJ45 conectados en `p1..p6`, se abre el panel de puertos **solo para desconectar** (sin permitir conectar nuevos cables ni mostrar botón de desmontaje en ese panel) y verificar que queden libres.
  - Si todos los puertos frontales están libres, se abre la misma vista unificada de **Jack RJ45 / bloque IDC (`P1..P8`)** en modo desmontaje (acento terracota/rojo), mostrando los 8 hilos conectados según el estándar del faceplate (`T568B`/`T568A`) y el panel izquierdo con el orden fijo de hilos. Al desconectar los 8 hilos con mouse o teclado (`↑`/`↓`, `1–8`, `E`/`Enter`/`Espacio`) y presionar **Desmontar Faceplate (Recuperar placa)**, el faceplate pasa a `CABLE_PULLED` (manteniendo el mazo UTP tendido) y **se recupera 1 × Faceplate RJ45** en la Mochila (o Manos/Diablito si la Mochila está llena).

### Paso 2 — Retiro del cable UTP (`CABLE_PULLED` / `PUNCH_DOWN` → `CUT_OPEN`)
- **Validación:**
  1. **Kit de construcción (`#2`)** equipado.
  2. Ninguno de los dos extremos del enlace en estado `INSTALLED` (no debe existir placa instalada en ninguno de los dos lados).
  3. Espacio disponible en **Mochila** o **Manos** para guardar el cable.
- **Acción:** Frente al punto en el mapa, **`E`** abre el panel para instalar/ponchar el faceplate y **`F`** retira directamente el mazo UTP desde cualquiera de los dos extremos: limpia el vínculo `trunkFaceplateId`/`trunkPortId` en ambos extremos, ambos pasan a `CUT_OPEN` y **se recupera 1 × Cable UTP Cat6** en la Mochila del jugador.

### Paso 3 — Cierre de muro (`CUT_OPEN` → `EMPTY_WALL`)
- **Validación:** **Kit de construcción (`#2`)** equipado y el punto sin cable tendido (`CUT_OPEN`).
- **Acción:** Sellar el muro deja la pared en `EMPTY_WALL`, sin devolver ni consumir materiales.

---

## Casos de error

- **Sin Kit de construcción equipado:** No se habilita el desmontaje.
- **Puertos ocupados:** Si algún puerto tiene una PC conectada o un cable suelto, primero debe desconectarse (desde Faceplate y luego Gabinete para guardar el cable en Mochila).
- **Inventario lleno:** Se cancela el paso sin perder el componente y se notifica falta de espacio.
- **Cable aún vinculado a un faceplate instalado:** Se bloquea el retiro del mazo UTP mientras el otro extremo siga en `INSTALLED`.
