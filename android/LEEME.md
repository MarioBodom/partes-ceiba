# App Android "Partes Ceiba"

Proyecto estándar de Android Studio (Gradle). Ábrelo con *File > Open > carpeta `android`*.

- `app/src/main/java/com/ceiba/partes/`
  - `MainActivity.java`: muestra la web de técnicos del servidor (`http://192.168.0.50:8085/app/`) en un WebView y expone el puente `window.AndroidApp` (sesión iniciada/cerrada, permisos, batería).
  - `AvisosService.java`: servicio en primer plano (tipo `specialUse`) con una conexión WebSocket permanente a `ws://SERVIDOR/ws?cliente=servicio&token=...`. Reconecta sola y muestra las notificaciones.
  - `Red.java`: ata la app al WiFi, para que funcione aunque el móvil no haya pasado el portal de la red de clientes.
  - `Arranque.java`: vuelve a arrancar los avisos al encender el móvil, al actualizar la app y cada ~15 min.
  - `Notifs.java`, `Prefs.java`: notificaciones y datos guardados (aquí está el servidor por defecto `192.168.0.50:8085`).
- `app/libs/`: OkHttp 3.12.13 y Okio 1.17.6.
- `app/build.gradle.kts`: paquete, versión (`versionCode`, `versionName`), SDK y firma.

## Firma

La firma está en `firma/partes-ceiba.jks` con `firma/firma.properties` (contraseñas). Está en el repositorio (privado) como copia de seguridad. Si faltara, Android Studio firmaría con su clave de pruebas y ese APK no se podría instalar encima del que ya tienen los técnicos.

## Nueva versión

1. Sube `versionCode` (número entero) y `versionName` en `app/build.gradle.kts`.
2. *Build > Generate Signed App Bundle / APK > APK > release*.
3. Copia el APK a `servidor/public/descargar/PartesCeiba.apk` en el servidor; los técnicos lo instalan desde `http://192.168.0.50:8085/descargar/`.

## Compilar sin Android Studio (Linux)

`compilar.sh` compila con aapt2 + dx + apksigner (`apt install aapt zipalign apksigner dalvik-exchange`) y un `android.jar` de API 34:

    ANDROID_JAR=/ruta/android-34.jar ./compilar.sh

- Android Studio Rabbit 3: al abrir el proyecto, elegir "Use JVM 21" (Gradle 8.11.1 no funciona con Java 25).
