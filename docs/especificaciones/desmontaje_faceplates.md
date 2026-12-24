# Mecánica: Desmontaje de Faceplates

**Objetivo:** Permitir retirar faceplates instalados (o en progreso) y recuperar sus componentes (placas RJ45 y cable UTP Cat6) de forma inversa al montaje, asegurando que no queden enlaces activos colgantes.

---

## Requisitos previos

- **Equipamiento:** Tener equipado el **Kit de construcción** en el espacio de accesorio **#2**.
- **Inventario:** Contar con espacio disponible en **Mochila** (los faceplates son `MEDIUM` y caben hasta 4/slot), **Manos** o **Diablito accesible** para recibir los componentes recuperados.
- **Estado de puertos:** Todos los puertos frontales del faceplate (`p1..p6`) deben estar desconectados (sin equipos ni cables enchufados).

---

## Flujo de interacción por pasos

### Paso 1 — Retiro del Faceplate (`INSTALLED` → `CABLE_PULLED`)
- **Validación:**
  1. **Kit de construcción (`#2`)** equipado.
  2. Ningún puerto (`p1..p6`) conectado a un equipo o patch cord (`deviceId == null && !cableAttached`).
  3. Espacio disponible en **Mochila** (prioridad), **Diablito accesible** o **Manos** para recibir la placa.
- **Acción:** Al interactuar para desmontar, se retira la placa del muro, el faceplate pasa a `CABLE_PULLED` (manteniendo el mazo UTP tendido) y **se recupera 1 × Faceplate RJ45** en la Mochila (o Manos/Diablito si la Mochila está llena).

### Paso 2 — Retiro del cable UTP (`CABLE_PULLED` / `PUNCH_DOWN` → `CUT_OPEN`)
- **Validación:**
  1. **Kit de construcción (`#2`)** equipado.
  2. Ninguno de los dos extremos del enlace en estado `INSTALLED`.
  3. Espacio disponible en **Mochila** o **Manos** para guardar el cable.
- **Acción:** Al retirar el mazo UTP desde cualquiera de los dos extremos, se limpia el vínculo `trunkFaceplateId`/`trunkPortId` en ambos extremos, ambos pasan a `CUT_OPEN` y **se recupera 1 × Cable UTP Cat6** en la Mochila del jugador.

### Paso 3 — Cierre de muro (`CUT_OPEN` → `EMPTY_WALL`)
- **Validación:** **Kit de construcción (`#2`)** equipado y el punto sin cable tendido (`CUT_OPEN`).
- **Acción:** Sellar el muro deja la pared en `EMPTY_WALL`, sin devolver ni consumir materiales.

---

## Casos de error

- **Sin Kit de construcción equipado:** No se habilita el desmontaje.
- **Puertos ocupados:** Si algún puerto tiene una PC conectada o un cable suelto, primero debe desconectarse (desde Faceplate y luego Gabinete para guardar el cable en Mochila).
- **Inventario lleno:** Se cancela el paso sin perder el componente y se notifica falta de espacio.
- **Cable aún vinculado a un faceplate instalado:** Se bloquea el retiro del mazo UTP mientras el otro extremo siga en `INSTALLED`.
