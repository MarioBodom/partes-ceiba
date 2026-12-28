# Partes Ceiba

Sistema de partes de trabajo del hotel (fase 1: Mantenimiento). Funciona solo en la red del hotel, sin servicios de pago.

| Carpeta | Qué es | Con qué se edita |
|---|---|---|
| `servidor/` | Servidor para el PC de BioTime (192.168.0.50): API, base de datos SQLite y avisos en tiempo real (Node.js). | VS Code |
| `servidor/public/responsable/` | Web de los responsables (lista, crear trabajo; tareas recurrentes y exportar a Excel, solo el administrador). | VS Code |
| `servidor/public/app/` | **Pantallas de los técnicos.** La app Android las carga desde el servidor. | VS Code |
| `android/` | App Android nativa: muestra esas pantallas y mantiene los avisos con el móvil bloqueado. | Android Studio |
| `ios/` | App de iPhone: igual que la Android. Se compila en GitHub (sin Mac) y se instala con TestFlight. **Ver `ios/LEEME.md`.** | VS Code / Xcode |
| `vista-previa/` | Generador de las vistas previas (artefactos) con datos de ejemplo. | VS Code |
| `INSTRUCCIONES.md` | Guía de instalación y uso para el hotel. | |

## Qué hay que tocar para cada cambio

- **Cambiar pantallas, textos, botones o campos de la app de técnicos:** `servidor/public/app/` (HTML/JS/CSS). No hace falta recompilar ni reinstalar la app: los móviles cargan las pantallas del servidor, basta con copiar los archivos al servidor y recargar.
- **Cambiar la web de Joaquín:** `servidor/public/responsable/`.
- **Colores:** `servidor/public/estilos.css`. Son variables y están dos veces: las del modo claro y las del modo oscuro. Si se cambia o se añade una, hay que hacerlo en las dos.
- **Cambiar datos o reglas (estados, quién puede qué, exportación):** `servidor/server.js`.
- **Técnicos, PIN, código del hotel, tipologías, turnos, puerto:** `servidor/config.json`. Cámbialo siempre aquí, súbelo y luego cópialo al servidor, para que el del repositorio sea siempre el bueno.
- **App de iPhone:** `ios/`. Para publicar una versión nueva: GitHub > *Actions* > *iPhone - subir a TestFlight*.
- **Avisos, notificaciones, permisos o comportamiento con el móvil bloqueado:** `android/` con Android Studio. Hay que subir `versionCode` y `versionName` en `android/app/build.gradle.kts` y reinstalar el APK en los móviles.

## Android Studio

1. Instala [Android Studio](https://developer.android.com/studio) (gratis).
2. *File > Open* y elige la carpeta **`android`** (no la raíz del repositorio).
3. *Build > Generate Signed App Bundle / APK > APK* o, con un móvil conectado por USB, el botón ▶.

## Firma de la app

`android/firma/` guarda la clave con la que se firma la app (y sus contraseñas en `firma.properties`). Está en el repositorio a propósito, como copia de seguridad: sin ella no se pueden publicar actualizaciones que se instalen encima de la app actual. Por eso **el repositorio tiene que ser siempre privado** y conviene tener activada la verificación en dos pasos en GitHub.

## Lo que NO está en GitHub

- `servidor/datos/`: la base de datos y las copias de seguridad (solo viven en el servidor).
- `servidor/node/`: Node.js portable (≈100 MB). Está en `node-portable.zip`.
