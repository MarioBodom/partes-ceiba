# App de iPhone (Partes Ceiba)

Es la misma idea que la app Android: una app que muestra las pantallas de técnicos del servidor del hotel (`servidor/public/app/`) y se encarga de los avisos con el móvil bloqueado. Los cambios de pantallas, textos o campos se hacen en el servidor y valen para Android e iPhone a la vez.

**No hace falta un Mac.** La app se compila en un Mac de GitHub (GitHub Actions) y se sube sola a TestFlight, desde donde la instalan los técnicos.

## Cómo llegan los avisos al iPhone

| Vía | Cuándo funciona | Qué necesita |
|---|---|---|
| **Avisos de Apple (APNs)**, la que va desde el principio | Con el iPhone bloqueado o la app cerrada, siempre que el iPhone tenga Internet (datos móviles o una WiFi con Internet). | Que el servidor 192.168.0.50 pueda **salir** a Internet hacia `api.push.apple.com` (puerto 443). No hace falta dominio, ni HTTPS, ni abrir nada hacia dentro. |
| **Avisos por la WiFi del hotel (Local Push)**, fase 2 y opcional | También sin Internet, mientras el iPhone esté conectado a la WiFi del hotel. | Un permiso especial que hay que pedir a Apple y que Apple puede tardar en conceder o denegar. |

Con la app abierta, los trabajos se ven al momento igual que en Android.

## Lista de lo que hace falta

### 1. Joaquín (titular de la cuenta de Apple Developer), desde la web, unos 30 minutos

1. **Invitar a Mario** en [App Store Connect](https://appstoreconnect.apple.com/) > *Usuarios y acceso* > **+**, con rol **Admin**. Así Mario puede hacer el resto.
2. **Registrar la app** en [developer.apple.com/account](https://developer.apple.com/account) > *Certificates, Identifiers & Profiles* > *Identifiers* > **+** > *App IDs* > *App*:
   - Description: `Partes Ceiba`. Bundle ID (Explicit): `com.ceiba.partes`.
   - En *Capabilities* marcar **Push Notifications** y **Time Sensitive Notifications**.
   - Si Apple dice que ese Bundle ID ya existe, usar `com.hotelceiba.partes` y avisar para cambiarlo en `ios/project.yml` y `servidor/config.json`.
3. **Crear la clave de avisos (APNs)**: mismo sitio > *Keys* > **+** > nombre `Partes Ceiba avisos` > marcar **Apple Push Notifications service (APNs)** (entorno *Sandbox & Production*). Descargar el fichero `AuthKey_XXXXXXXXXX.p8` (**solo se puede descargar una vez**) y apuntar el **Key ID**. El **Team ID** sale en *Membership details*.
4. **Crear la app en App Store Connect**: *Apps* > **+** > *Nueva app* > iOS, nombre `Partes Ceiba` (si está cogido, `Partes Ceiba Mantenimiento`), idioma Español, Bundle ID `com.ceiba.partes`, SKU `partes-ceiba`. No se publica en la App Store: solo se usa para TestFlight.
5. **Crear la clave para GitHub**: App Store Connect > *Usuarios y acceso* > *Integraciones* > *App Store Connect API* > *Team Keys* (la primera vez pide "Solicitar acceso", se concede al momento) > **Generar clave**, nombre `GitHub`, rol **Admin**. Descargar el `.p8` (una sola vez) y apuntar **Key ID** e **Issuer ID**.

Esto lo puede hacer Mario en lugar de Joaquín una vez que sea Admin, salvo los pasos 2 y 3 si la cuenta es *individual* (en las cuentas individuales solo el titular entra en *Certificates, Identifiers & Profiles*).

### 2. Mario, en GitHub (web), 5 minutos

En el repositorio > *Settings* > *Secrets and variables* > *Actions* > **New repository secret**, crear estos 4:

| Nombre | Valor |
|---|---|
| `APPLE_TEAM_ID` | Team ID (10 letras/números) |
| `ASC_KEY_ID` | Key ID de la clave **de GitHub** (paso 1.5) |
| `ASC_ISSUER_ID` | Issuer ID (paso 1.5) |
| `ASC_KEY_P8` | Abrir el `.p8` de GitHub con el Bloc de notas y pegar **todo** su contenido |

La clave de GitHub **no** se sube al repositorio (Apple lo desaconseja): solo va en estos secretos.

Para compilar y subir: *Actions* > **iPhone - subir a TestFlight** > *Run workflow* (variante `normal`). Tarda unos 10 minutos y Apple tarda otros 10-30 en procesarla.

**Coste:** GitHub Free incluye 12 $/mes de minutos de Actions y el Mac cuesta 0,062 $/min, o sea, unos 190 minutos de Mac al mes, lo que da para unas 15 subidas. Si no hay tarjeta en la cuenta de GitHub, al agotarse simplemente se para hasta el mes siguiente. Si hay tarjeta, conviene dejar el presupuesto de Actions a 0 en *Settings > Billing*.

### 3. En el servidor (PC de BioTime, 192.168.0.50)

1. Copiar la carpeta `servidor` actualizada (trae `apns.js`, `4-PROBAR-AVISOS-IPHONE.bat` y los cambios de `server.js`), **sin** pisar la carpeta `datos`.
2. Ejecutar **`4-PROBAR-AVISOS-IPHONE.bat`**. Si sale "ERROR", hay que permitir que ese PC salga a Internet hacia `api.push.apple.com` por el puerto 443 (router/cortafuegos).
3. Crear la carpeta `servidor\apns` y meter dentro la clave de avisos del paso 1.3 renombrada a `AuthKey.p8`. No está en GitHub (`servidor/apns/` está excluida), así que guarda una copia aparte.
4. En `config.json`, en el apartado `"apns"`: `"activo": true`, `"teamId": "…"`, `"keyId": "…"` (el Key ID de la clave **de avisos**, no la de GitHub).
5. `REINICIAR-SERVIDOR.bat`. En la ventana del servidor debe poner *Avisos a iPhone (Apple): activados*.

### 4. Cada técnico con iPhone

- Necesita un **iPhone con iOS 16 o superior** y un **Apple ID** (su correo de iCloud).
- Se le añade en App Store Connect > *Usuarios y acceso* > **+** con rol *Developer* y acceso solo a la app Partes Ceiba. Acepta la invitación que le llega por correo.
- Se le mete en TestFlight: *Apps* > Partes Ceiba > *TestFlight* > *Pruebas internas* > grupo `Técnicos` (se crea la primera vez) > añadirlo. Le llega otro correo.
- En el iPhone instala **TestFlight** de la App Store, abre la invitación e instala **Partes Ceiba**.
- La primera vez, en la app: pulsar **Permitir** cuando pregunte por la *red local*, dejar la dirección `192.168.0.50:8085`, elegir su nombre, poner el código del hotel y pulsar **Permitir** en las notificaciones.
- Para que le lleguen los avisos con el móvil bloqueado: **datos móviles activados** (o una WiFi con Internet).

Caben hasta 100 personas. Las versiones de TestFlight **caducan a los 90 días**: hay que lanzar el workflow otra vez antes (por ejemplo, cada 2 meses) y los iPhone se actualizan desde TestFlight.

### 5. Fase 2 (opcional): avisos sin Internet por la WiFi del hotel

Solo hace falta si algún técnico no tiene datos móviles.

1. Joaquín pide el permiso en [developer.apple.com/contact/request/local-push-connectivity](https://developer.apple.com/contact/request/local-push-connectivity). Texto que se puede usar:
   > Internal maintenance work-order app for Hotel Ceiba. Our technicians' iPhones connect to the hotel Wi-Fi, where the work-order server (a PC on the local network) has no public domain, and some staff phones have no cellular data. We need Local Push Connectivity so the app can alert technicians of new work orders over the hotel Wi-Fi while the phone is locked. Distribution is internal only (TestFlight).
2. Apple no da plazo: puede tardar semanas, o no contestar.
3. Cuando lo concedan: en `config.json` poner los nombres exactos de las WiFi en `"iosWifi": ["…"]`, y lanzar el workflow con la variante `pushlocal`. El servidor ya evita mandar el aviso dos veces.

## Para programadores

- `project.yml` / `project-pushlocal.yml`: definición del proyecto para [XcodeGen](https://github.com/yonaskolb/XcodeGen) (el `.xcodeproj` no se guarda; se genera). En un Mac: `brew install xcodegen && cd ios && xcodegen generate`.
- `PartesCeiba/PantallaWeb.swift`: WKWebView con `/app/` y el puente `window.PartesIOS` (mismos métodos que `window.AndroidApp`).
- `PartesCeiba/Avisos.swift`: permiso de notificaciones y registro del token de Apple en el servidor (`POST /api/ios/dispositivo`).
- `AvisosWifi/`: extensión Local Push (fase 2). Se conecta a `ws://servidor/ws?cliente=servicio`, igual que el servicio de Android.
- `servidor/apns.js`: envío a Apple con HTTP/2 y JWT, sin dependencias.
- `.github/workflows/ios-comprobar.yml` compila sin firmar en cada Pull Request que toca `ios/`. `ios-testflight.yml` firma con la clave de la API (firma en la nube de Xcode) y sube a TestFlight. Si la subida se queja de los permisos de avisos, hay que relanzarlo marcando *Firmar ya al compilar*, y para eso tiene que haber al menos un iPhone registrado en *Devices*.
