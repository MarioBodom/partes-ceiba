# Partes de Mantenimiento · Guía de instalación y uso

Versión 1.4 (fase 1: solo Mantenimiento, solo Android). En español y portugués.

Todo funciona **dentro de la red del hotel**, sin Internet, sin dominio y sin ningún servicio de pago.

```
PC servidor (Windows 10)  ◄── WiFi del hotel ──►  Móviles Android (app)
 · guarda los partes                               · reciben el aviso aunque
 · web de Joaquín ◄── navegador de su PC             estén bloqueados
```

---

## 1. Qué hay en el paquete

| Carpeta / archivo | Para qué sirve |
|---|---|
| `servidor\` | Todo lo que se instala en el PC servidor. Usa el Node.js que ya tiene instalado el servidor. |
| `servidor\1-PROBAR-SERVIDOR.bat` | Arranca el servidor en una ventana, para probar. |
| `servidor\2-INSTALAR-INICIO-AUTOMATICO.bat` | Lo deja instalado para que arranque solo al encender el PC y abre el puerto en el Firewall. |
| `servidor\3-DESINSTALAR-INICIO-AUTOMATICO.bat` | Lo quita (los datos no se borran). |
| `servidor\REINICIAR-SERVIDOR.bat` | Reinicia el servidor después de cambiar la configuración. |
| `servidor\5-SERVIDOR-DE-PRUEBAS.bat` | Prueba una versión nueva en otro puerto, sin tocar el servidor de verdad (ver apartado 8). |
| `servidor\config.json` | Configuración: puerto, PIN, responsables, administradores, técnicos, tipologías, turnos. |
| `servidor\datos\` | Se crea sola. Aquí está la base de datos (`partes.db`), las copias diarias y el registro. |
| `PartesCeiba.apk` | La app Android (también se descarga desde el propio servidor). |
| `node-portable.zip` | Solo si el Node.js del servidor es anterior a la 22.13 (ver apartado 2). |
| `android\` | Código fuente de la app y su **firma** (`android\firma\`). Guárdala: hace falta para publicar actualizaciones. |

---

## 2. Antes de empezar

1. **El PC servidor** es el mismo Windows 10 de la app de control horario. Tiene que estar encendido siempre (también de noche, para el turno de noche).
2. **El PC servidor tiene la IP `192.168.0.50`** y tiene que conservarla siempre (IP fija o «reserva DHCP» en el router). La app de los móviles ya viene configurada con `192.168.0.50:8085`.
    **Node.js:** el servidor usa el Node.js que ya está instalado. Hace falta la versión **22.13 o superior**: abre una ventana de comandos y escribe `node -v`. Si sale una versión anterior, **no lo actualices** (lo usa la app de control horario): descomprime `node-portable.zip` dentro de `C:\PartesCeiba` (que quede `C:\PartesCeiba\node\node.exe`) y el servidor usará ese, sin tocar el otro.
3. **Los técnicos pueden seguir en el WiFi de clientes.** En la configuración del portal de esa red (apartado «Acceso de autorización»), añade **`192.168.0.50`** (la IP del PC servidor) en **«Jardín amurallado»**, junto a la que ya hay (solo la IP, sin puerto). Así los móviles llegan al servidor, hayan pasado el portal o no, y las «Restricciones posteriores a la autorización» siguen bloqueando el resto de la red interna.
    Como esa IP queda accesible para cualquiera en el WiFi de clientes (también huéspedes), la app de técnicos pide un **código del hotel** la primera vez (ver `codigoTecnicos` en el apartado 8) y conviene que el PC servidor no tenga carpetas compartidas abiertas.
4. **Puerto:** por defecto se usa el **8085**. Si la app de control horario usara ese mismo puerto, el instalador lo detecta y avisa; en ese caso cambia `"puerto"` en `config.json` (por ejemplo a `8086`).

---

## 3. Instalar el servidor (una sola vez, unos 10 minutos)

1. Copia la carpeta **`servidor`** a `C:\PartesCeiba` (que quede `C:\PartesCeiba\server.js`, `C:\PartesCeiba\config.json`, etc.).
    Es mejor no dejarla en el Escritorio ni en Descargas.
2. Abre `config.json` con el Bloc de notas y **cambia los PIN**: el de los administradores, Joaquín y Dirección (`"pinAdministrador"`), y el de los demás responsables (`"pinResponsable"`), y el **código del hotel** para los técnicos (`"codigoTecnicos": "mant2026"`). Guarda.
3. Haz doble clic en **`1-PROBAR-SERVIDOR.bat`**. Se abre una ventana negra con algo así:

        PARTES DE MANTENIMIENTO - servidor en marcha
        Web del responsable:  http://localhost:8085/responsable/
        Desde otros equipos:  http://192.168.0.50:8085/responsable/
        Dirección del servidor para la app Android:
             192.168.0.50:8085

    Si Windows pregunta por el Firewall, pulsa **Permitir acceso**.
    Abre en el navegador `http://localhost:8085/responsable/` para comprobar que funciona. **Cierra la ventana negra** cuando acabes.

4. Haz **clic derecho** en **`2-INSTALAR-INICIO-AUTOMATICO.bat`** → **Ejecutar como administrador**.
    Al terminar muestra en azul y amarillo las direcciones que hay que usar. **Apúntalas.**

5. Listo. A partir de ahora el servidor arranca solo cada vez que se enciende el PC, aunque nadie inicie sesión en Windows, y se reinicia solo si falla.

> **Ojo con Windows Update:** si el PC se reinicia por una actualización, el servidor vuelve a arrancar solo. Los técnicos verán «Sin conexión» unos minutos y después se reconectan sin hacer nada.

---

## 4. Responsables (Joaquín y los departamentos) — web en el PC

1. En el PC del responsable, abre el navegador y entra en `http://IP-DEL-SERVIDOR:8085/responsable/` (la dirección azul del paso 4). **Guárdala en favoritos.**
2. Entra con su nombre (Joaquín, Governancia, Recepción, Dirección, Lavandería, F&B o Cocina) y su PIN. El idioma se cambia con los botones **ES / PT**, al entrar o arriba.
    Al lado, **🌙 Oscuro / ☀️ Claro** cambia los colores de la pantalla. Cada equipo recuerda el suyo.
    Joaquín y Dirección son **administradores** y entran con el PIN de administrador: solo ellos crean, editan y borran los trabajos predeterminados, programan las tareas recurrentes y exportan a Excel.
3. Qué puede hacer:
    - **+ Crear nuevo trabajo:** ubicación, tipología, urgencia y descripción. La fecha y la hora se ponen solas. Al pulsar **Guardar y avisar**, suena en los móviles de los técnicos con sesión iniciada.
    - **Urgencia:** baja, media o alta. Al crear un trabajo sale marcada **Media** y se cambia con un toque. En la lista tiene su columna, y entre los pendientes salen primero los de urgencia alta (solo van delante los que un técnico dejó a medias). Los trabajos de antes de que existiera la urgencia salen sin ella: para ponérsela se abre el trabajo, se elige y se guarda, aunque ya esté completado.
    - **Filtros:** arriba de la lista se elige el periodo, el técnico y la **urgencia**. Con «Sin clasificar» se ven los que aún no la tienen.
    - **Fotos:** al crear o corregir un trabajo se pueden añadir hasta 6 con **Añadir fotos** (en el PC también arrastrándolas o pegándolas con Ctrl+V; en el móvil, de la galería o con la cámara). En la lista sale 📷 con el número de fotos: al pulsarlo se ven en grande.
    - **Trabajos predeterminados:** arriba de la ventana de nuevo trabajo hay un buscador para elegir un trabajo que se repite (por ejemplo «Revisar aire acondicionado»). Rellena la descripción y la tipología; la ubicación se pone cada vez. La lista es la misma para todos los responsables. Solo el administrador ve **☆ Guardar como predeterminado**, que añade a la lista lo que ha escrito y avisa si ya existe uno igual o parecido, en español o en portugués (sin fijarse en tildes, mayúsculas ni sinónimos como «AC» = «ar condicionado»), y **Gestionar lista**, donde se editan, se borran, se juntan los repetidos y se cambian los sinónimos.
    - **Tareas recurrentes (solo el administrador):** el botón **🗓️ Tareas recurrentes**, al lado de **+ Crear nuevo trabajo**, sirve para programar trabajos que se repiten, como una ronda técnica en cada turno o la limpieza de la fosa los sábados. Se configuran una vez y el trabajo se crea solo y avisa a los técnicos.
        - **Frecuencia:** diaria, semanal (los días de la semana que se elijan), quincenal, mensual, trimestral, semestral o anual. En la quincenal, la trimestral, la semestral y la anual se pone la fecha de la primera vez y las demás se cuentan desde ella. Si el mes no tiene ese día, sale el último. Antes de guardar se ven las tres próximas fechas.
        - **Hora:** una vez por turno (sale al empezar cada turno elegido) o a una hora fija.
        - Se puede partir de un trabajo predeterminado. La **urgencia** que se le ponga es la que llevan los trabajos que crea. En la lista se ve cuándo sale la próxima, y cada una se edita, se desactiva (para que no salga durante un tiempo) o se borra. Los trabajos que ya creó no cambian.
        - **Si nadie ha aceptado la anterior, no se crea otra:** se vuelve a avisar de la que está pendiente, en ese momento y después cada pocos minutos, y en la lista de tareas recurrentes sale una nota.
        - **Si un técnico la acepta o la deja en pausa y no la devuelve,** al cambiar el turno vuelve sola a la lista y se avisa a todos, si llevaba más de una hora sin tocarse. Las que están en progreso no se le quitan a nadie, y los trabajos normales no cambian.
        - Esos trabajos llevan la etiqueta **🗓️ Recurrente**. Por lo demás son como los otros.
    - **Lista de trabajos** con su estado, técnico y horas de inicio, fin y duración. Se actualiza sola en cuanto un técnico acepta, empieza, pausa o termina.
    - **Duración = tiempo trabajado sin contar las pausas.** En los trabajos en marcha va contando sola (⏱ en progreso, ⏸ en pausa) y debajo sale el tiempo que estuvo en pausa. Arriba a la derecha, **Tiempo trabajado** suma lo que se ve en la lista: eligiendo un técnico o un periodo se ve el total de ese técnico o de esos días.
    - **Observaciones de los técnicos:** salen debajo de la descripción, con sus fotos (📷). Si un técnico dejó el trabajo a medias, sale su nota con 🔁 y el trabajo va el primero de los pendientes.
    - Arriba ve **qué técnicos están recibiendo avisos en ese momento** (🟢 app con avisos, 🟡 solo navegador, ⚪ desconectado).
    - Pulsando un trabajo puede **corregirlo**: cambiar el técnico, añadir un **compañero** (cuando lo hacen dos), cambiar la urgencia, el estado, el turno o las observaciones, o borrarlo.
    - **Exportar a Excel (solo el administrador):** descarga en un archivo de Excel (`.xlsx`) los trabajos creados en el periodo elegido, uno por fila, con estas columnas: **Nº de parte** (el mismo que sale en la web), **Fecha y hora de creación**, Turno, Nombre del Técnico, Área / Ubicación, Descripción del Trabajo, **Fecha y hora de inicio**, **Fecha y hora de fin**, Estado, Tipología, Urgencia, Observaciones, **Duración (min)** sin pausas y **Pausas (min)**. Inicio y fin llevan también el día, para que se vea bien cuándo acaba un trabajo que dura varios días. Los que aún no han empezado o terminado salen con esa casilla vacía.

Joaquín también puede abrir esa misma dirección desde su iPhone (dentro del WiFi del hotel) para ver y crear trabajos; lo único que no tendrá en el iPhone son los avisos con el móvil bloqueado.

---

## 5. Técnicos — instalar la app Android (una vez por móvil, 5 minutos)

1. Conecta el móvil al **WiFi del hotel**.
2. Abre Chrome en el móvil y entra en `http://IP-DEL-SERVIDOR:8085/descargar/` → **Descargar app**.
    (También se puede pasar el archivo `PartesCeiba.apk` por WhatsApp, cable o pendrive.)
3. Abre el archivo descargado. Si el móvil dice que no se permite instalar apps de esta fuente, pulsa **Ajustes** → activa **Permitir de esta fuente** → vuelve atrás → **Instalar**.
    Si aparece **Play Protect** («app desconocida»), pulsa **Más detalles → Instalar de todas formas**. Es normal: la app no está en Google Play.
4. Abre **Partes Ceiba**:
    - La dirección del servidor (`192.168.0.50:8085`) ya viene puesta. Si algún día cambia, se corrige en la pantalla de entrada → «cambiar».
    - Permite las **notificaciones**.
    - Elige tu **nombre**, escribe el **código del hotel** (solo se pide la primera vez) → **Entrar**.
    - Si sale el cuadro **«Permitir actualizaciones»**, púlsalo y activa **Permitir de esta fuente**: así la app se actualiza sola.
    - Cuando pregunte por la batería («¿Permitir que la app se ejecute siempre en segundo plano?»), pulsa **Permitir**. **Es imprescindible** para que los avisos lleguen con el móvil bloqueado.
5. Comprueba que en la barra de notificaciones aparece **«Avisos de trabajos · (tu nombre) — Conectado»**. Esa notificación fija es la que mantiene los avisos funcionando; no la quites.

### Ajustes extra según la marca del móvil

Algunas marcas cierran las apps en segundo plano aunque se haya permitido la batería. Si a alguien no le llegan los avisos con el móvil bloqueado:

- **Xiaomi / Redmi / POCO:** Ajustes → Apps → Partes Ceiba → **Inicio automático: activado** y **Ahorro de batería: Sin restricciones**. En «Apps recientes», mantén pulsada la app y pon el **candado**.
- **Samsung:** Ajustes → Batería → Límites de uso en segundo plano → quita Partes Ceiba de «Apps en suspensión» y añádela a **«Apps que nunca se suspenden»**.
- **Huawei / Honor:** Ajustes → Batería → Inicio de aplicaciones → Partes Ceiba → **Gestionar manualmente** y activa las tres opciones.
- **Oppo / Realme / OnePlus:** Ajustes → Batería → Partes Ceiba → **Permitir actividad en segundo plano** y **Permitir inicio automático**.

---

## 6. Uso diario de los técnicos

1. **Al empezar el turno:** abre la app y entra con tu nombre. Desde ese momento te llegan los avisos.
2. **Llega un aviso** (suena y vibra aunque el móvil esté bloqueado) → púlsalo → se abre el trabajo.
    En la lista y dentro del trabajo se ve la **urgencia** (▲ alta, ● media, ▼ baja); los de urgencia alta salen antes, su aviso pone **🔴 URGENTE** y se repite cada 5 minutos.
    Si lleva fotos (📷), tócalas para verlas a pantalla completa; con dos dedos se amplían.
3. **✋ Aceptar este trabajo** → pasa a **Aprobado** y queda asignado a ti. A los demás se les quita el aviso y ya no pueden cogerlo.
    Si dos lo pulsan a la vez, solo uno se lo queda; al otro le sale «Este trabajo ya lo ha cogido…».
4. Cuando vayas a empezarlo: **▶ Empezar** → **En progreso** (se guarda la **hora de inicio**).
5. Si sale algo urgente a mitad: **⏸ Pausar** → **En pausa**. Mientras está en pausa no cuenta el tiempo. Para seguir: **▶ Reanudar el trabajo**.
    Si empiezas o reanudas otro trabajo sin pausar el que tenías en marcha, ese se pone en pausa solo (nadie hace dos a la vez).
6. **Si no puedes terminarlo** (acaba tu turno, falta una pieza…): **🔁 No puedo terminarlo: dejarlo para otro** y escribe qué has hecho y qué falta. El trabajo vuelve a la lista **el primero**, marcado **Para continuar**, con tu nota y tus fotos, y se avisa a los demás. El que lo coge sigue con el tiempo donde estaba; la espera no cuenta.
7. Al acabar: escribe las **observaciones** (desperfectos, material…), añade fotos si hace falta (**📷 Hacer foto** o **Elegir fotos**, hasta 6) y pulsa **✔ Marcar como completado** (se guarda la **hora final**).
    Las observaciones son obligatorias: si no has escrito nada, la app pregunta si quieres rellenarlas o si **está todo OK**.
8. Si aceptaste uno por error y aún no lo has empezado: **Devolver**. Vuelve a Pendiente y se avisa otra vez a todos.
9. **Al terminar el turno: Salir.** Con la sesión cerrada ya no llegan avisos (por ejemplo, en los días libres).

El idioma se cambia con el botón **PT / ES** de arriba; también cambia el de los avisos del móvil.
El botón **🌙 / ☀️** pasa de modo claro a oscuro y al revés. Está al entrar y arriba en las dos listas, y el móvil lo recuerda.

Pantallas: **Trabajos** (pendientes, para coger) y **Mis trabajos** (los tuyos por hacer y los completados de los últimos 7 días). El técnico solo puede cambiar el estado; el resto de datos los corrige Joaquín.

---

## 7. Cómo funcionan los avisos (y sus límites)

- La app mantiene una conexión permanente con el servidor mientras el técnico tiene la sesión iniciada. Cuando Joaquín crea un trabajo, el servidor se lo envía al instante a todos los técnicos conectados.
- **Solo funciona dentro del WiFi del hotel** (la red de clientes vale, con el jardín amurallado del apartado 2). La app habla siempre con el servidor por el WiFi, aunque el móvil no haya pasado el portal o se le haya caducado. Fuera, la notificación fija pone «Sin conexión… Reintentando» y en cuanto vuelves al WiFi se reconecta sola. Al reconectar te avisa de los trabajos pendientes que no habías visto y de los recordatorios que te perdiste mientras no había conexión.
- Si un trabajo sigue **Pendiente a los 10 minutos**, se vuelve a avisar («Sigue pendiente: …»), y así cada 10 minutos hasta que alguien lo coja. Los de **urgencia alta** avisan cada **5 minutos** y el aviso empieza por «🔴 URGENTE». Se cambia en `config.json` → `"recordatorioMinutos"` y `"recordatorioUrgenteMinutos"` (0 = desactivado).
- Las **tareas recurrentes** las crea el servidor a su hora y avisan igual que un trabajo nuevo. Si el servidor estaba apagado a esa hora, salen en cuanto arranca, una sola vez por tarea.
- Si el móvil se reinicia, la app vuelve a conectarse sola (no hace falta volver a entrar).
- Si un técnico sale de la cobertura WiFi en una zona concreta del hotel (sótanos, cuartos de máquinas), recibirá el aviso en cuanto vuelva a tener WiFi.

---

## 8. Mantenimiento

- **Copias de seguridad:** el servidor hace una copia diaria automática en `datos\copias\` (guarda las últimas 60). Esa copia guarda los trabajos, pero **no las fotos**, que están en `datos\fotos\`. Conviene copiar de vez en cuando la carpeta `datos` entera a un pendrive o a otro PC.
- **Fotos:** se reducen antes de enviarse para que ocupen poco. Se borran al borrar el trabajo o al quitarlas de él; las demás se guardan siempre.
- **Código del hotel para los técnicos:** `"codigoTecnicos"` en `config.json` (por defecto `mant2026`; da igual mayúsculas o minúsculas). Cámbialo por uno vuestro antes de repartirlo. Si se cambia, a cada móvil se le pedirá el nuevo la próxima vez que entre. Si lo dejas vacío (`""`), no se pide código.
- **Cambiar técnicos, PIN, tipologías o turnos:** edita `config.json` con el Bloc de notas, guarda y ejecuta **`REINICIAR-SERVIDOR.bat`** como administrador.
  Al quitar a un técnico se le cierra la sesión en su móvil; sus trabajos antiguos conservan su nombre.
  Los nombres de los técnicos deben ir entre comillas y separados por comas, por ejemplo: `"tecnicos": ["Eusebio", "Helder", "Lionel", "Maiuca", "Nelson", "Sana", "Sene"]`.
- **Responsables y administrador:** `"responsables"` es la lista de quienes entran en la web y `"administradores"` la de quienes, además, controlan los trabajos predeterminados, programan las tareas recurrentes y exportan a Excel. Un administrador tiene que estar en las dos listas.
- **Horas de los turnos:** las de `"turnos"` son también las horas a las que salen las tareas recurrentes puestas «una vez por turno». Si se cambian, las tareas se ajustan solas al reiniciar el servidor.
- **Registro:** `datos\servidor.log` guarda quién entra, quién acepta cada trabajo, a qué técnicos ha llegado cada recordatorio (o si no había ningún móvil conectado), etc. Sirve para revisar problemas.
- **Mover el servidor a otro PC:** copia toda la carpeta `C:\PartesCeiba` (con `datos`), ejecuta allí el instalador y cambia la dirección del servidor en cada móvil (en la pantalla de entrada de la app → «cambiar»).
- **Actualizar el servidor:** copia la carpeta `servidor` nueva encima de `C:\PartesCeiba` (sin borrar `datos` ni `node`) y ejecuta **`REINICIAR-SERVIDOR.bat`** como administrador. Los trabajos y las sesiones se conservan y los móviles se reconectan solos en unos segundos.
- **Probar una versión antes de ponerla:** copia la carpeta `servidor` nueva a otro sitio, por ejemplo `C:\PartesCeiba-pruebas`, y ejecuta allí **`5-SERVIDOR-DE-PRUEBAS.bat`** como administrador. Usa el puerto **8086** y una copia de los datos. En el móvil, en la pantalla de entrada → «cambiar», pon `192.168.0.50:8086`; al terminar, vuelve a poner `192.168.0.50:8085`.
- **Actualizar la app de los móviles:** desde la versión 1.3 la app se actualiza sola. Coge la versión nueva del propio servidor (`public\descargar\PartesCeiba.apk`) y la instala cuando el técnico sale de la app; en Android 11 o anterior hay que confirmar con un toque. Para poner fotos en las observaciones desde la app hace falta la 1.4. Quien tenga una versión anterior a la 1.3 verá en la app un cuadro amarillo con el botón para descargarla: abre el archivo, pulsa **Actualizar** y ya está (sin desinstalar).
- **Firma de la app:** cada versión nueva debe firmarse con la misma firma que está en `android\firma\` (contraseña `partesceiba`). **No pierdas esa carpeta**; sin ella habría que desinstalar y reinstalar la app en todos los móviles.

---

## 9. Problemas frecuentes

| Problema | Solución |
|---|---|
| La app dice «Sin conexión» | ¿Está el móvil en el WiFi del hotel? ¿Está encendido el PC servidor? Prueba a abrir `http://IP:8085/app/` en Chrome del móvil. Si tampoco carga, revisa el servidor y el Firewall (vuelve a ejecutar el instalador como administrador). |
| No llegan avisos con el móvil bloqueado | En la app, ¿sale algún cuadro amarillo (notificaciones o batería)? Púlsalo. Revisa los ajustes de la marca (apartado 5). Comprueba que la notificación fija dice «Conectado». En la web de Joaquín ese técnico debe salir en 🟢. |
| El instalador dice que el puerto está ocupado | Cierra la ventana de prueba si sigue abierta. Si es otra aplicación, cambia `"puerto"` en `config.json`, vuelve a instalar y cambia la dirección en los móviles. |
| Ha cambiado la IP del servidor | Pon una IP fija o una reserva DHCP en el router. Después cambia la dirección en cada móvil (pantalla de entrada → «cambiar»). |
| «Código del hotel incorrecto» | El código está en `config.json` → `"codigoTecnicos"`. |
| Olvidaron el PIN | Está en `config.json`: `"pinAdministrador"` es el de Joaquín y Dirección y `"pinResponsable"` el de los demás. |

---

## 10. Decisiones que he tomado (se pueden cambiar)

- **Dos técnicos en el mismo trabajo:** el trabajo lo acepta uno (queda asignado a él) y Joaquín puede añadir un **compañero** desde su web. En el Excel exportado salen como `Nelson/Eusebio`, igual que ahora.
- **Turno:** se calcula solo con la hora en que se acepta el trabajo (Mañana desde 07:00, Tarde desde 15:00, Noche desde 23:00). Si los horarios son otros, cámbialos en `config.json`.
- **Tipología:** la elige Joaquín al crear el trabajo (opcional). He añadido **Albañilería** porque aparece en el Excel actual.
- **Urgencia:** los trabajos nuevos empiezan en «Media» para que ninguno se quede sin clasificar.
- **Observaciones:** son obligatorias al completar (o «Todo OK»); Joaquín también puede editarlas.
- **Trabajos que pasan de un técnico a otro:** en el Excel salen todos los técnicos, y las notas de cada uno delante de las observaciones finales. Al elegir un técnico en la web, el tiempo trabajado suma solo su parte.
- **Acceso de Joaquín con PIN,** para que un técnico no pueda crear ni borrar trabajos desde la web.
- **Técnicos: nombre + código del hotel** (el código solo la primera vez en cada móvil), para que un huésped del WiFi de clientes no pueda entrar como técnico.
- **iPhone:** queda para una fase posterior. Los técnicos con iPhone pueden usar la web `http://IP:8085/app/` en Safari mientras está abierta, pero sin avisos con el móvil bloqueado.
