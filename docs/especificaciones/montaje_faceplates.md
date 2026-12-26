# Mecánica: Montaje de Faceplates

**Objetivo del proyecto:** Simular el despliegue, cableado estructurado y configuración de infraestructura de red real en un entorno interactivo por pisos.

---

## Requisitos previos

- **Equipamiento:** Tener equipado el **Kit de construcción** en el espacio de accesorio **#2**.
- **Inventario (tamaño `MEDIUM`, cabe en Mochila hasta 4/slot, Manos o Diablito):**
  - **1 × Cable de red UTP (Cat6)** (en Mochila `bagSerials` o Manos) para tender el enlace entre entrada y salida.
  - **1 × Faceplate de entrada (6 bocas RJ45)** (en Mochila o Manos).
  - **1 × Faceplate de salida (6 bocas RJ45)** (en Mochila o Manos).

---

## Indicador en mapa

- Al equipar el **Kit de construcción** (`#2`), los tiles válidos para instalación de faceplates se resaltan en **verde** (y en amarillo una vez tendido el cable UTP).
- Sin Kit de construcción equipado, no se muestran los tiles verdes ni se habilita la interacción de montaje.

---

## Flujo de interacción por pasos (tecla `E`)

### Paso 1 — Apertura de puntos (`EMPTY_WALL` → `CUT_OPEN`)
- **Validación:** Solo requiere tener equipado el **Kit de construcción** (`#2`).
- **Acción:** Presionar `E` frente a un tile verde válido ejecuta la animación de apertura del muro/caja en el punto de entrada y en el punto de salida (`EMPTY_WALL` → `CUT_OPEN`).

### Paso 2 — Tendido del cable UTP (`CUT_OPEN` → `CABLE_PULLED`)
- **Validación:** Requiere:
  1. **Kit de construcción** (`#2`) equipado.
  2. Al menos **1 × Cable UTP Cat6** en el inventario (Mochila o Manos).
  3. Que exista al menos **otro punto abierto (`CUT_OPEN`)** de rol opuesto (Departamento ↔ IDF/MDF) en el mismo piso.
- **Acción:** El jugador toma el mazo UTP en un extremo abierto y presiona `E` en el extremo opuesto abierto para pasar el cable por el ducto, consumiendo 1 × Cat6 y dejando ambos extremos en `CABLE_PULLED`.

### Paso 3 — Minijuego de ponchado y fijación (`CABLE_PULLED` / `PUNCH_DOWN` → `INSTALLED`)
- **Validación:** Requiere **Kit de construcción** (`#2`) y **1 × Faceplate RJ45** en Mochila o Manos.
- **Acción:** Al presionar `E`, se abre la vista unificada de ponchado (**T568B** / **T568A**) con panel simétrico:
  - **Orden fijo de hilos:** Los 8 hilos del cable UTP se muestran en el panel izquierdo en orden fijo distinto a `T568B`/`T568A`.
  - **Interacción:** Se puede operar con mouse (1er clic hilo izq → 2do clic pin `P1..P8` der → 3er clic pin para soltar) o teclado (`↑`/`↓`/`←`/`→` o `WASD`, `E`/`Enter`/`Espacio`, acceso directo `1–8`, `Tab` para ir al botón, `G` para abrir la Guía como drawer lateral derecho que empuja la pantalla, `R` para reiniciar).
  - **Contexto de enlace:** El encabezado derecho muestra el faceplate par del Rack/Departamento y su estándar.
  - Al completar los 8 pines y presionar **Ponchar (Herramienta)**, si es válido se habilita **Instalar Faceplate**.
- **Validación backend y enlace:** El servidor valida el orden de los 8 pines según el estándar elegido, guarda `wiringStandard` en el faceplate (visible dentro de la interfaz del faceplate y en el prompt `[E]`) y verifica en `NetworkEngine` que **ambos extremos del enlace compartan el mismo estándar** (`T568B` ↔ `T568B` o `T568A` ↔ `T568A`) para levantar el enlace físico.
- **Confirmación y cierre:** Si el ponchado es correcto, se reproduce la animación de fijación (`instalar`), se descuenta 1 × Faceplate del inventario y el faceplate queda instalado y funcional en el mapa.

---

## Casos de error

- **Sin Kit de construcción equipado:** No se muestran los tiles verdes ni se habilita el montaje.
- **Falta de punto opuesto abierto en Paso 2:** Se indica que primero debe abrirse el muro de salida/entrada correspondiente.
- **Falta de componentes:** En Paso 2 (Cat6) o Paso 3 (Faceplate), al presionar `E` se muestra qué ítem falta en el inventario.
- **Ponchado incorrecto:** El panel **no** se cierra; se resaltan en rojo los pines erróneos para corregirlos en la misma pantalla sin perder materiales.
- **Estándar distinto entre extremos:** Si un extremo se poncha en `T568B` y el otro en `T568A`, el enlace L1 no levanta hasta que ambos coincidan.
