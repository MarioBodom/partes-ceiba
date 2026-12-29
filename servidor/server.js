'use strict';
/*
 * Partes de Mantenimiento - Servidor local
 * ----------------------------------------
 * - Sirve la web del responsable (/responsable) y la de los técnicos (/app)
 * - API REST en /api/...
 * - WebSocket en /ws para avisos en tiempo real (la app Android se conecta aquí)
 * - Avisos a iPhone por Apple (APNs, ver apns.js): lo único que sale a Internet, y es opcional
 * - Base de datos SQLite en ./datos/partes.db (copia de seguridad diaria en ./datos/copias)
 *
 * Solo funciona dentro de la red del hotel.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const Apk = require('./apk.js');
const Fotos = require('./fotos.js');
let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  console.error(`\n*** Este servidor necesita Node.js 22.13 o superior (este equipo tiene ${process.version}).`);
  console.error('*** No actualices el Node del equipo si lo usa otra aplicación: copia la carpeta "node" (node-portable.zip) dentro de esta carpeta.\n');
  process.exit(1);
}
const { WebSocketServer } = require('ws');

const BASE = __dirname;
const CONFIG_PATH = path.join(BASE, 'config.json');
const DATOS = path.join(BASE, 'datos');
const COPIAS = path.join(DATOS, 'copias');
const PUBLIC = path.join(BASE, 'public');

// Huella de las pantallas (html, js y css). Las que estén abiertas la comparan al reconectar y,
// si ha cambiado porque se ha actualizado el servidor, se recargan solas.
const VERSION_WEB = (() => {
  const h = crypto.createHash('sha1');
  const mirar = (dir) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = path.join(dir, f.name);
      if (f.isDirectory()) mirar(r);
      else if (/\.(html|js|css)$/.test(f.name)) h.update(f.name).update(fs.readFileSync(r));
    }
  };
  mirar(PUBLIC);
  return h.digest('hex').slice(0, 12);
})();

// ---------------------------------------------------------------- Configuración
function leerConfig() {
  const txt = fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^﻿/, '');
  const c = JSON.parse(txt);
  c.puerto = Number(process.env.PUERTO || c.puerto || 8085);
  if (process.env.PRUEBAS) c.nombreHotel = `${c.nombreHotel} · PRUEBAS`;  // scripts/pruebas.js
  c.tecnicos = c.tecnicos || [];
  c.responsables = c.responsables || ['Responsable'];
  c.tipologias = c.tipologias || ['Varios'];
  c.turnos = c.turnos || [];
  c.recordatorioMinutos = Number(c.recordatorioMinutos || 0);
  c.recordatorioUrgenteMinutos = Number(c.recordatorioUrgenteMinutos ?? 5);  // los de urgencia alta
  c.pinResponsable = String(c.pinResponsable == null ? '' : c.pinResponsable);
  // Administradores: responsables que además controlan la lista de trabajos predeterminados, programan las tareas recurrentes y exportan a Excel.
  // Entran con su propio PIN (pinAdministrador). Si la lista está vacía, todos los responsables pueden.
  c.administradores = (Array.isArray(c.administradores) ? c.administradores : []).filter((n) => c.responsables.includes(n));
  c.pinAdministrador = String(c.pinAdministrador == null ? '' : c.pinAdministrador);
  c.codigoTecnicos = String(c.codigoTecnicos == null ? '' : c.codigoTecnicos).trim();
  return c;
}
const config = leerConfig();

// ---------------------------------------------------------------- Utilidades
const pad = (n) => String(n).padStart(2, '0');
function fechaLocal(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function ahora(d = new Date()) {
  return `${fechaLocal(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function turnoDe(d = new Date()) {
  const turnos = config.turnos
    .map((t) => {
      const [h, m] = String(t.desde).split(':').map(Number);
      return { nombre: t.nombre, min: h * 60 + (m || 0) };
    })
    .sort((a, b) => a.min - b.min);
  if (!turnos.length) return '';
  const min = d.getHours() * 60 + d.getMinutes();
  let actual = turnos[turnos.length - 1]; // antes del primero => último turno (noche)
  for (const t of turnos) if (min >= t.min) actual = t;
  return actual.nombre;
}
function ipsLocales() {
  const res = [];
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const i of lista || []) {
      if (i.family === 'IPv4' && !i.internal) res.push(i.address);
    }
  }
  return res;
}
function log(...a) {
  console.log(`[${ahora()}]`, ...a);
}

// ---------------------------------------------------------------- Registro en fichero (datos/servidor.log)
fs.mkdirSync(COPIAS, { recursive: true });
const LOG = path.join(DATOS, 'servidor.log');
try { if (fs.statSync(LOG).size > 5e6) fs.renameSync(LOG, LOG + '.anterior'); } catch { /* no existe */ }
for (const nivel of ['log', 'error']) {
  const original = console[nivel].bind(console);
  console[nivel] = (...a) => {
    original(...a);
    try { fs.appendFileSync(LOG, a.map((x) => (typeof x === 'string' ? x : require('util').inspect(x))).join(' ') + '\n'); } catch { /* */ }
  };
}

// ---------------------------------------------------------------- Base de datos
const db = new DatabaseSync(path.join(DATOS, 'partes.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS trabajos (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    departamento   TEXT NOT NULL DEFAULT 'Mantenimiento',
    fecha          TEXT NOT NULL,              -- YYYY-MM-DD (día del parte)
    turno          TEXT,
    ubicacion      TEXT NOT NULL,
    descripcion    TEXT NOT NULL,
    tipologia      TEXT,
    estado         TEXT NOT NULL DEFAULT 'Pendiente',
    tecnico        TEXT,                       -- técnico que aceptó el trabajo
    tecnico2       TEXT,                       -- compañero (opcional)
    observaciones  TEXT,
    creado_por     TEXT,
    creado_en      TEXT NOT NULL,
    aceptado_en    TEXT,
    hora_inicio    TEXT,
    hora_fin       TEXT,
    pausado_en     TEXT,                       -- inicio de la pausa actual (si está «En pausa»)
    pausa_seg      INTEGER NOT NULL DEFAULT 0, -- segundos de las pausas ya terminadas
    pausas         INTEGER NOT NULL DEFAULT 0, -- cuántas veces se ha pausado
    fotos          TEXT,                       -- ids de las fotos separados por comas (ver fotos.js)
    fotos_obs      TEXT,                       -- fotos que añade el técnico en las observaciones
    relevos        TEXT,                       -- JSON: lo que dejó cada técnico que soltó el trabajo sin terminar (ver soltar)
    recurrente     INTEGER,                    -- id de la tarea recurrente que lo creó (si salió solo)
    urgencia       TEXT,                       -- 'Alta' | 'Media' | 'Baja' (vacía en los de antes de que existiera)
    actualizado_en TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_trabajos_estado ON trabajos(estado);
  CREATE INDEX IF NOT EXISTS idx_trabajos_fecha ON trabajos(fecha);
  CREATE TABLE IF NOT EXISTS sesiones (
    token     TEXT PRIMARY KEY,
    rol       TEXT NOT NULL,     -- 'tecnico' | 'responsable'
    nombre    TEXT NOT NULL,
    creado_en TEXT NOT NULL,
    admin     INTEGER NOT NULL DEFAULT 0  -- 1 = responsable administrador (entró con el PIN de administrador)
  );
  CREATE TABLE IF NOT EXISTS dispositivos_ios (
    apns           TEXT PRIMARY KEY,   -- token de avisos que Apple da a cada iPhone
    sesion         TEXT NOT NULL,      -- sesión del técnico en ese iPhone
    nombre         TEXT NOT NULL,
    actualizado_en TEXT NOT NULL
  );
  -- Trabajos predeterminados (plantillas): una lista común para todos los responsables
  CREATE TABLE IF NOT EXISTS predeterminados (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre         TEXT NOT NULL,
    tipologia      TEXT,
    descripcion    TEXT NOT NULL,
    usos           INTEGER NOT NULL DEFAULT 0,
    ultimo_uso     TEXT,
    creado_por     TEXT,
    creado_en      TEXT NOT NULL,
    actualizado_en TEXT NOT NULL
  );
  -- Tareas recurrentes: el servidor crea un trabajo cada vez que toca (ver public/recurrentes.js)
  CREATE TABLE IF NOT EXISTS recurrentes (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    ubicacion      TEXT NOT NULL,
    descripcion    TEXT NOT NULL,
    tipologia      TEXT,
    urgencia       TEXT,                       -- la de los trabajos que crea
    programa       TEXT NOT NULL,              -- JSON: qué días y a qué hora
    activa         INTEGER NOT NULL DEFAULT 1,
    proxima        TEXT,                       -- cuándo sale la siguiente
    ultima         TEXT,                       -- cuándo salió la última…
    ultimo_trabajo INTEGER,                    -- …y qué trabajo creó
    omitida        TEXT,                       -- la última vez no salió porque ese trabajo seguía pendiente
    creado_por     TEXT,
    creado_en      TEXT NOT NULL,
    actualizado_en TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ajustes (
    clave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
  );
`);

// Bases de datos de antes de las pausas: añadir las columnas nuevas
{
  const cols = new Set(db.prepare('PRAGMA table_info(trabajos)').all().map((c) => c.name));
  if (!cols.has('pausado_en')) db.exec('ALTER TABLE trabajos ADD COLUMN pausado_en TEXT');
  if (!cols.has('pausa_seg')) db.exec('ALTER TABLE trabajos ADD COLUMN pausa_seg INTEGER NOT NULL DEFAULT 0');
  if (!cols.has('pausas')) db.exec('ALTER TABLE trabajos ADD COLUMN pausas INTEGER NOT NULL DEFAULT 0');
  if (!cols.has('fotos')) db.exec('ALTER TABLE trabajos ADD COLUMN fotos TEXT');
  if (!cols.has('fotos_obs')) db.exec('ALTER TABLE trabajos ADD COLUMN fotos_obs TEXT');
  if (!cols.has('relevos')) db.exec('ALTER TABLE trabajos ADD COLUMN relevos TEXT');
  if (!cols.has('recurrente')) db.exec('ALTER TABLE trabajos ADD COLUMN recurrente INTEGER');
  // Los trabajos y tareas recurrentes de antes de la urgencia se quedan sin ella hasta que alguien se la ponga
  if (!cols.has('urgencia')) db.exec('ALTER TABLE trabajos ADD COLUMN urgencia TEXT');
  const colsR = new Set(db.prepare('PRAGMA table_info(recurrentes)').all().map((c) => c.name));
  if (!colsR.has('urgencia')) db.exec('ALTER TABLE recurrentes ADD COLUMN urgencia TEXT');
  // Sesiones de antes del perfil de administrador: entran como responsable normal hasta volver a iniciar sesión
  const colsS = new Set(db.prepare('PRAGMA table_info(sesiones)').all().map((c) => c.name));
  if (!colsS.has('admin')) db.exec('ALTER TABLE sesiones ADD COLUMN admin INTEGER NOT NULL DEFAULT 0');
}

// Si se quita a un técnico de config.json, su sesión deja de valer (no puede seguir usando la app)
{
  const marcas = config.tecnicos.map(() => '?').join(',');
  const r = db.prepare(`DELETE FROM sesiones WHERE rol = 'tecnico'${marcas ? ` AND nombre NOT IN (${marcas})` : ''}`).run(...config.tecnicos);
  if (r.changes) console.log(`   Sesiones cerradas de técnicos que ya no están en config.json: ${r.changes}`);
}

// Segundos de la pausa que se cierra ahora (0 si no estaba en pausa)
const PAUSA_ABIERTA = 'CASE WHEN pausado_en IS NULL THEN 0 ELSE MAX(0, CAST(ROUND((julianday(?) - julianday(pausado_en)) * 86400) AS INTEGER)) END';

const URGENCIAS = ['Baja', 'Media', 'Alta'];
// Orden de los pendientes. Delante, los que otro técnico empezó y soltó (con «pausado_en»), el último soltado el primero.
// Después por urgencia: los que no la tienen van con los de media.
const PRIORIDAD = `CASE WHEN estado = 'Pendiente' AND pausado_en IS NOT NULL THEN json_extract(relevos, '$[#-1].hora') END DESC,
  CASE WHEN estado = 'Pendiente' THEN CASE urgencia WHEN 'Alta' THEN 0 WHEN 'Baja' THEN 2 ELSE 1 END END, id DESC`;

const q = {
  insertar: db.prepare(`INSERT INTO trabajos
     (departamento, fecha, turno, ubicacion, descripcion, tipologia, estado, creado_por, creado_en, actualizado_en, fotos, recurrente, urgencia)
     VALUES (?, ?, ?, ?, ?, ?, 'Pendiente', ?, ?, ?, ?, ?, ?)`),
  porId: db.prepare('SELECT * FROM trabajos WHERE id = ?'),
  borrar: db.prepare('DELETE FROM trabajos WHERE id = ?'),
  pendientes: db.prepare(`SELECT * FROM trabajos WHERE estado = 'Pendiente' ORDER BY ${PRIORIDAD}`),
  mios: db.prepare(`SELECT * FROM trabajos
     WHERE (tecnico = ? OR tecnico2 = ?) AND (estado IN ('Aprobado','En progreso','En pausa') OR fecha >= ?)
     ORDER BY CASE estado WHEN 'En progreso' THEN 0 WHEN 'En pausa' THEN 1 WHEN 'Aprobado' THEN 2 ELSE 3 END, id DESC`),
  aceptar: db.prepare(`UPDATE trabajos SET estado='Aprobado', tecnico=?, turno=?, aceptado_en=?, actualizado_en=?
     WHERE id = ? AND estado = 'Pendiente'`),
  // Si lo empezó otro técnico y lo soltó, se conserva la hora de inicio y la espera cuenta como pausa
  iniciar: db.prepare(`UPDATE trabajos SET estado='En progreso', hora_inicio=COALESCE(hora_inicio, ?),
     pausa_seg = pausa_seg + ${PAUSA_ABIERTA}, pausado_en=NULL, actualizado_en=?
     WHERE id = ? AND estado = 'Aprobado' AND tecnico = ?`),
  completar: db.prepare(`UPDATE trabajos SET estado='Completado', hora_fin=?, observaciones=COALESCE(?, observaciones), actualizado_en=?
     WHERE id = ? AND estado = 'En progreso' AND tecnico = ?`),
  liberar: db.prepare(`UPDATE trabajos SET estado='Pendiente', tecnico=NULL, tecnico2=NULL, aceptado_en=NULL, actualizado_en=?
     WHERE id = ? AND estado = 'Aprobado' AND tecnico = ?`),
  // Soltar un trabajo empezado para que lo siga otro: vuelve a la lista con el reloj parado y lo hecho en «relevos»
  soltar: db.prepare(`UPDATE trabajos SET estado='Pendiente', tecnico=NULL, tecnico2=NULL, aceptado_en=NULL,
     pausas = pausas + (pausado_en IS NULL), pausado_en=COALESCE(pausado_en, ?), relevos=?, observaciones=NULL, fotos_obs=NULL, actualizado_en=?
     WHERE id = ? AND estado IN ('En progreso','En pausa') AND tecnico = ?`),
  fotosObs: db.prepare(`UPDATE trabajos SET fotos_obs=?, actualizado_en=?
     WHERE id = ? AND estado IN ('En progreso','En pausa') AND tecnico = ?`),
  pausar: db.prepare(`UPDATE trabajos SET estado='En pausa', pausado_en=?, pausas=pausas+1, actualizado_en=?
     WHERE id = ? AND estado = 'En progreso' AND tecnico = ?`),
  // Al reanudar se suma lo que ha durado la pausa
  reanudar: db.prepare(`UPDATE trabajos SET estado='En progreso',
     pausa_seg = pausa_seg + ${PAUSA_ABIERTA}, pausado_en=NULL, actualizado_en=?
     WHERE id = ? AND estado = 'En pausa' AND tecnico = ?`),
  enCursoDe: db.prepare(`SELECT id FROM trabajos WHERE tecnico = ? AND estado = 'En progreso' AND id <> ?`),
  sesion: db.prepare('SELECT * FROM sesiones WHERE token = ?'),
  crearSesion: db.prepare('INSERT INTO sesiones (token, rol, nombre, creado_en, admin) VALUES (?, ?, ?, ?, ?)'),
  borrarSesion: db.prepare('DELETE FROM sesiones WHERE token = ?'),
  guardarIphone: db.prepare(`INSERT INTO dispositivos_ios (apns, sesion, nombre, actualizado_en) VALUES (?, ?, ?, ?)
     ON CONFLICT(apns) DO UPDATE SET sesion = excluded.sesion, nombre = excluded.nombre, actualizado_en = excluded.actualizado_en`),
  borrarIphone: db.prepare('DELETE FROM dispositivos_ios WHERE apns = ?'),
  borrarIphonesDeSesion: db.prepare('DELETE FROM dispositivos_ios WHERE sesion = ?'),
  iphonesTecnicos: db.prepare(`SELECT d.apns, d.sesion, d.nombre FROM dispositivos_ios d
     JOIN sesiones s ON s.token = d.sesion WHERE s.rol = 'tecnico'`),
};

// ---------------------------------------------------------------- Trabajos predeterminados
const qp = {
  todos: db.prepare('SELECT * FROM predeterminados ORDER BY usos DESC, nombre COLLATE NOCASE'),
  porId: db.prepare('SELECT * FROM predeterminados WHERE id = ?'),
  insertar: db.prepare(`INSERT INTO predeterminados (nombre, tipologia, descripcion, creado_por, creado_en, actualizado_en)
    VALUES (?, ?, ?, ?, ?, ?)`),
  actualizar: db.prepare('UPDATE predeterminados SET nombre = ?, tipologia = ?, descripcion = ?, actualizado_en = ? WHERE id = ?'),
  borrar: db.prepare('DELETE FROM predeterminados WHERE id = ?'),
  usar: db.prepare('UPDATE predeterminados SET usos = usos + 1, ultimo_uso = ? WHERE id = ?'),
  sumarUsos: db.prepare(`UPDATE predeterminados SET usos = usos + ?, ultimo_uso = MAX(COALESCE(ultimo_uso, ''), COALESCE(?, '')),
    actualizado_en = ? WHERE id = ?`),
  ajuste: db.prepare('SELECT valor FROM ajustes WHERE clave = ?'),
  guardarAjuste: db.prepare('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor'),
};
const Parecidos = require('./public/parecidos.js');
// Sinónimos de la primera versión (solo español): si nadie los había cambiado, se usan los nuevos con portugués
const SINONIMOS_V1 = ['aire acondicionado = ac = a/a = aa = aire = clima = climatizacion = split',
  'revisar = comprobar = mirar = chequear = verificar = revision', 'bombilla = luz = lampara = foco = fluorescente',
  'inodoro = wc = vater = retrete', 'desague = atasco = atascado = desatascar = sumidero', 'limpiar = limpieza',
  'pintar = pintura', 'grifo = griferia'].join('\n');
function sinonimos() {
  const r = qp.ajuste.get('sinonimos');
  return r && r.valor !== SINONIMOS_V1 ? r.valor : Parecidos.SINONIMOS_DEFECTO;
}
let comparador = Parecidos.crear(sinonimos());

// ---------------------------------------------------------------- Avisos a iPhone (APNs)
const apns = require('./apns').crear(config.apns, BASE, log);
function iphonesConAvisos() {
  return apns.activo ? q.iphonesTecnicos.all() : [];
}
/** Avisa a los iPhone de los técnicos, salvo a los que ya tienen avisos por la red local (Local Push). */
function avisarIphones(trabajo, recordatorio) {
  if (!apns.activo) return;
  const conRedLocal = new Set();
  for (const c of clientes) if (c.cliente === 'servicio') conRedLocal.add(c.token);
  const lista = iphonesConAvisos().filter((d) => !conRedLocal.has(d.sesion)).map((d) => d.apns);
  apns.avisarTrabajo(lista, paraAviso(trabajo), recordatorio, (malo) => q.borrarIphone.run(malo)).catch((e) => log('APNs:', e.message));
}

const ESTADOS = ['Pendiente', 'Aprobado', 'En progreso', 'En pausa', 'Completado'];

// Segundos entre dos horas «YYYY-MM-DD HH:MM:SS» (hora local del servidor)
const msDe = (dt) => Date.parse(dt.replace(' ', 'T'));
function segundosEntre(a, b) {
  const s = Math.round((msDe(b) - msDe(a)) / 1000);
  return s > 0 ? s : 0;
}
/** Tiempo de trabajo y de pausa de un trabajo, en segundos (si no ha terminado, hasta ahora) */
function tiempos(t, ya = ahora()) {
  if (!t.hora_inicio) return { trabajo: null, pausa: 0 };
  const fin = t.hora_fin || ya;
  const pausa = (t.pausa_seg || 0) + (t.pausado_en ? segundosEntre(t.pausado_en, fin) : 0);
  return { trabajo: Math.max(0, segundosEntre(t.hora_inicio, fin) - pausa), pausa };
}

// ---------------------------------------------------------------- Fotos de los partes
const fotos = Fotos.crear(path.join(DATOS, 'fotos'));
const listaIds = (v) => (v ? v.split(',') : []);
const relevosDe = (t) => (t && t.relevos ? JSON.parse(t.relevos) : []);
/** Todas las fotos de un trabajo: las del parte, las de las observaciones y las que dejaron otros técnicos */
const fotosDe = (t) => (t ? [t.fotos, t.fotos_obs, ...relevosDe(t).map((r) => r.fotos)].flatMap(listaIds) : []);
/** Todos los técnicos que han trabajado en él, por orden */
const tecnicosDe = (t) => [...new Set([...relevosDe(t), t].flatMap((x) => [x.tecnico, x.tecnico2]).filter(Boolean))];
/** Lista de fotos que manda la web -> texto para la base de datos. Solo vale con fotos ya subidas. */
function listaFotos(v) {
  const ids = [...new Set((Array.isArray(v) ? v : []).map(String))];
  if (ids.length > Fotos.MAX_POR_TRABAJO) throw new ErrorApi(400, 'Como mucho {n} fotos por trabajo', { n: Fotos.MAX_POR_TRABAJO });
  if (ids.some((id) => !fotos.existe(id))) throw new ErrorApi(400, 'Alguna foto no se ha guardado bien. Quítala y vuelve a añadirla.');
  return ids.join(',') || null;
}
/** Borra los archivos de esas fotos, salvo las que use algún trabajo */
function borrarFotos(ids) {
  const enUso = db.prepare("SELECT 1 FROM trabajos WHERE COALESCE(fotos,'') || ',' || COALESCE(fotos_obs,'') || ',' || COALESCE(relevos,'') LIKE '%' || ? || '%' LIMIT 1");
  fotos.borrar(ids.filter((id) => !enUso.get(id)));
}
function limpiarFotos() {
  try {
    const enUso = new Set(db.prepare('SELECT fotos, fotos_obs, relevos FROM trabajos WHERE COALESCE(fotos, fotos_obs, relevos) IS NOT NULL').all().flatMap(fotosDe));
    const n = fotos.limpiar(enUso);
    if (n) log(`Fotos sin trabajo borradas: ${n}`);
  } catch (e) {
    log('Error al limpiar fotos:', e.message);
  }
}

// ---------------------------------------------------------------- Copias de seguridad
function copiaDiaria() {
  try {
    const destino = path.join(COPIAS, `partes-${fechaLocal()}.db`);
    if (!fs.existsSync(destino)) {
      db.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`);
      log('Copia de seguridad creada:', destino);
    }
    const viejas = fs.readdirSync(COPIAS).filter((f) => f.endsWith('.db')).sort();
    while (viejas.length > 60) fs.unlinkSync(path.join(COPIAS, viejas.shift()));
  } catch (e) {
    log('Error en la copia de seguridad:', e.message);
  }
}

// ---------------------------------------------------------------- Tiempo real (WebSocket)
/** clientes: Set de { ws, sesion, cliente: 'servicio' | 'web' } */
const clientes = new Set();

function enviar(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}
/** El trabajo tal como va en los avisos del móvil. La app hace el título con la ubicación («Nuevo trabajo: 315»), así que
    en los de urgencia alta se marca ahí: no hace falta una APK nueva, y «urgente» se dice igual en portugués. */
const paraAviso = (t) => (t.urgencia === 'Alta' ? { ...t, ubicacion: `🔴 URGENTE · ${t.ubicacion}` } : t);
/** Al servicio de avisos de la app le llega con esa marca; a las pantallas, sin ella */
function enviarA(c, msg) {
  enviar(c.ws, c.cliente === 'servicio' && msg.trabajo ? { ...msg, trabajo: paraAviso(msg.trabajo) } : msg);
}
function difundir(msg, filtro = () => true) {
  for (const c of clientes) if (filtro(c)) enviarA(c, msg);
}
function tecnicosConectados() {
  const conAvisos = new Set(iphonesConAvisos().map((d) => d.nombre)); // iPhone con avisos de Apple
  const enWeb = new Set();
  for (const c of clientes) {
    if (c.sesion.rol !== 'tecnico') continue;
    (c.cliente === 'servicio' ? conAvisos : enWeb).add(c.sesion.nombre);
  }
  return config.tecnicos.map((n) => ({ nombre: n, avisos: conAvisos.has(n), web: enWeb.has(n) }));
}
let ultimoConectados = '';
function avisarConectados() {
  const lista = tecnicosConectados();
  const firma = JSON.stringify(lista);
  if (firma === ultimoConectados) return;
  ultimoConectados = firma;
  difundir({ tipo: 'conectados', lista }, (c) => c.sesion.rol === 'responsable');
}

/** salvo: técnico al que no se le avisa como trabajo nuevo (el que lo acaba de soltar); solo se le actualiza la lista */
function eventoTrabajo(tipo, trabajo, salvo) {
  const esEl = (c) => !!salvo && c.sesion.rol === 'tecnico' && c.sesion.nombre === salvo;
  difundir({ tipo, trabajo }, (c) => !esEl(c));
  if (salvo) difundir({ tipo: 'actualizado', trabajo }, esEl);
  if (tipo === 'nuevo') avisarIphones(trabajo, false);
}

// Recordatorio: vuelve a avisar de los trabajos que siguen pendientes (los de urgencia alta, más a menudo)
const ultimoAviso = new Map(); // id -> timestamp
function revisarRecordatorios() {
  for (const t of q.pendientes.all()) {
    const mins = t.urgencia === 'Alta' ? config.recordatorioUrgenteMinutos : config.recordatorioMinutos;
    if (!(mins > 0)) continue;
    const limite = Date.now() - mins * 60000;
    const ultimo = ultimoAviso.get(t.id) || Date.parse(t.creado_en.replace(' ', 'T'));
    if (ultimo <= limite) recordar(t);
  }
}
function recordar(t) {
  ultimoAviso.set(t.id, Date.now());
  difundir({ tipo: 'recordatorio', trabajo: t }, (c) => c.sesion.rol === 'tecnico');
  avisarIphones(t, true);
  const llega = tecnicosConectados().filter((x) => x.avisos).map((x) => x.nombre);
  log(`Recordatorio enviado: trabajo #${t.id} sigue pendiente (${llega.length ? 'a ' + llega.join(', ') : 'ningún móvil conectado'})`);
}
/** Un móvil vuelve a conectarse: se le avisa de lo que se avisó mientras no estaba. De los trabajos creados en ese
    rato no hace falta, porque la app ya avisa sola de los que no conocía. */
const visto = new Map(); // técnico -> última vez que su móvil dio señales
function avisarLoPerdido(c) {
  const antes = visto.get(c.sesion.nombre);
  if (!antes) return;
  for (const t of q.pendientes.all()) {
    if ((ultimoAviso.get(t.id) || 0) <= antes || Date.parse(t.creado_en.replace(' ', 'T')) > antes) continue;
    enviarA(c, { tipo: 'recordatorio', trabajo: t });
    log(`Recordatorio enviado: trabajo #${t.id} sigue pendiente (a ${c.sesion.nombre}, al volver a conectarse)`);
  }
}

/** Un técnico deja a medias un trabajo empezado: vuelve a la lista, el primero, con su nota y el tiempo que lleva */
function soltar(t, nota, ya = ahora()) {
  const antes = relevosDe(t);
  const seg = Math.max(0, tiempos(t, ya).trabajo - antes.reduce((s, x) => s + x.seg, 0));  // lo trabajado por él
  antes.push({ tecnico: t.tecnico, tecnico2: t.tecnico2, hora: ya, nota, fotos: t.fotos_obs, seg });
  return q.soltar.run(ya, JSON.stringify(antes), ya, t.id, t.tecnico);
}

/** Crea un trabajo y avisa a los técnicos. d: { ubicacion, descripcion, tipologia, urgencia, fotos, recurrente } */
function crearTrabajo(d, quien, ya = new Date()) {
  const r = q.insertar.run(config.departamento || 'Mantenimiento', fechaLocal(ya), turnoDe(ya), d.ubicacion, d.descripcion, d.tipologia || null,
    quien, ahora(ya), ahora(ya), d.fotos || null, d.recurrente || null, d.urgencia || null);
  const t = q.porId.get(r.lastInsertRowid);
  ultimoAviso.set(t.id, Date.now());
  log(`Nuevo trabajo #${t.id} (${t.ubicacion}) ${d.recurrente ? 'de una tarea recurrente' : `creado por ${quien}`}`);
  eventoTrabajo('nuevo', t);
  return t;
}

// ---------------------------------------------------------------- Tareas recurrentes
const Recurrentes = require('./public/recurrentes.js');
const qr = {
  todas: db.prepare('SELECT * FROM recurrentes ORDER BY activa DESC, proxima, id'),
  porId: db.prepare('SELECT * FROM recurrentes WHERE id = ?'),
  insertar: db.prepare(`INSERT INTO recurrentes (ubicacion, descripcion, tipologia, urgencia, programa, proxima, creado_por, creado_en, actualizado_en)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  actualizar: db.prepare('UPDATE recurrentes SET ubicacion = ?, descripcion = ?, tipologia = ?, urgencia = ?, programa = ?, proxima = ?, omitida = NULL, actualizado_en = ? WHERE id = ?'),
  activar: db.prepare('UPDATE recurrentes SET activa = ?, proxima = ?, omitida = NULL, actualizado_en = ? WHERE id = ?'),
  borrar: db.prepare('DELETE FROM recurrentes WHERE id = ?'),
  vencidas: db.prepare('SELECT * FROM recurrentes WHERE activa = 1 AND proxima <= ? ORDER BY proxima, id'),
  ponerProxima: db.prepare('UPDATE recurrentes SET proxima = ? WHERE id = ?'),
  creada: db.prepare('UPDATE recurrentes SET ultima = ?, ultimo_trabajo = ?, omitida = NULL WHERE id = ?'),
  omitir: db.prepare('UPDATE recurrentes SET omitida = ? WHERE id = ?'),
  sinCoger: db.prepare("SELECT * FROM trabajos WHERE recurrente = ? AND estado = 'Pendiente' ORDER BY id DESC LIMIT 1"),
  paradas: db.prepare("SELECT * FROM trabajos WHERE recurrente IS NOT NULL AND estado IN ('Aprobado','En pausa')"),
};
const recurrente = (r) => r && { ...r, programa: JSON.parse(r.programa) };
const proximaDe = (programa, desde) => Recurrentes.proxima(programa, config.turnos, desde);
function avisarRecurrentes() {
  difundir({ tipo: 'recurrentes' }, (c) => esAdmin(c.sesion));
}
/** Si un técnico aceptó una tarea recurrente (o la dejó en pausa) y acabó el turno sin hacerla, vuelve sola a
    la lista y se avisa a todos: si no, se quedaría a su nombre y no se enteraría nadie. */
function devolverOlvidadas(ya) {
  for (const t of qr.paradas.all()) {
    if (!Recurrentes.olvidada(t, config.turnos, ya)) continue;
    const r = t.estado === 'En pausa' ? soltar(t, Recurrentes.NOTA_OLVIDADA, ahora(ya)) : q.liberar.run(ahora(ya), t.id, t.tecnico);
    if (!r.changes) continue;
    ultimoAviso.set(t.id, Date.now());
    log(`Trabajo #${t.id}: ${t.estado} -> Pendiente (tarea recurrente que ${t.tecnico} no acabó en su turno)`);
    eventoTrabajo('nuevo', q.porId.get(t.id));
  }
}
/** Crea los trabajos de las tareas a las que les ha llegado la hora. Si el servidor estuvo apagado,
    sale uno solo por tarea en cuanto arranca, no uno por cada vez que se perdió. */
function revisarRecurrentes() {
  try {
    const ya = new Date();
    devolverOlvidadas(ya);
    const lista = qr.vencidas.all(ahora(ya)).map(recurrente);
    for (const r of lista) {
      qr.ponerProxima.run(proximaDe(r.programa, ya), r.id);  // lo primero, para que nunca salga dos veces
      const sinCoger = qr.sinCoger.get(r.id);
      if (sinCoger) {  // la anterior sigue en la lista: no se crea otra, pero a su hora se vuelve a avisar
        qr.omitir.run(r.proxima, r.id);
        if (Date.now() - (ultimoAviso.get(sinCoger.id) || 0) > 60000) recordar(sinCoger);
        log(`Tarea recurrente #${r.id} (${r.ubicacion}): no se crea otra, el trabajo #${sinCoger.id} sigue pendiente`);
        continue;
      }
      const t = crearTrabajo({ ...r, recurrente: r.id }, r.creado_por, ya);
      qr.creada.run(t.creado_en, t.id, r.id);
    }
    if (lista.length) avisarRecurrentes();
  } catch (e) {
    log('Error en las tareas recurrentes:', e.message);
  }
}
// Al arrancar se recalculan las que aún no han vencido, por si han cambiado las horas de los turnos en config.json
for (const r of qr.todas.all().map(recurrente)) {
  if (r.activa && !(r.proxima && r.proxima <= ahora())) qr.ponerProxima.run(proximaDe(r.programa), r.id);
}

// ---------------------------------------------------------------- HTTP helpers
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.apk': 'application/vnd.android.package-archive',
  '.webmanifest': 'application/manifest+json',
};

function responder(res, status, datos) {
  const cuerpo = JSON.stringify(datos);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(cuerpo);
}
// mensaje: en español, con {x} para los datos (vars). Se traduce al contestar (cabecera X-Idioma).
class ErrorApi extends Error {
  constructor(status, mensaje, vars) {
    super(mensaje);
    this.status = status;
    this.vars = vars;
  }
}
const Idioma = require('./public/idioma.js');
function mensajeError(req, e) {
  const idioma = req.headers['x-idioma'] === 'pt' ? 'pt' : 'es';
  const vars = e.vars ? { ...e.vars } : null;
  if (vars && vars.estado) vars.estado = Idioma.traducir(vars.estado, null, idioma);
  return Idioma.traducir(e.message, vars, idioma);
}
function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    let datos = '';
    req.on('data', (c) => {
      datos += c;
      if (datos.length > 1e6) {
        reject(new ErrorApi(413, 'Petición demasiado grande'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!datos) return resolve({});
      try {
        resolve(JSON.parse(datos));
      } catch {
        reject(new ErrorApi(400, 'JSON no válido'));
      }
    });
    req.on('error', reject);
  });
}
/** Cuerpo en bruto (una foto) */
function leerBytes(req, max) {
  return new Promise((resolve, reject) => {
    const trozos = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total <= max) trozos.push(c);  // si se pasa, se descarta pero se deja terminar para poder contestar
    });
    req.on('end', () => (total > max ? reject(new ErrorApi(413, 'La foto es demasiado grande')) : resolve(Buffer.concat(trozos))));
    req.on('error', reject);
  });
}
function tokenDe(req, url) {
  const h = req.headers['authorization'] || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  return url.searchParams.get('token') || '';
}
function sesionDe(req, url) {
  const token = tokenDe(req, url);
  return token ? q.sesion.get(token) : undefined;
}
function exigir(sesion, rol) {
  if (!sesion) throw new ErrorApi(401, 'Sesión no iniciada o caducada');
  if (rol && sesion.rol !== rol) throw new ErrorApi(403, 'No tienes permiso para esta acción');
}
// Administrador = responsable que está en "administradores" y entró con su PIN.
// Sin administradores en config.json, cualquier responsable lo es (como antes).
function esAdmin(sesion) {
  if (!sesion || sesion.rol !== 'responsable') return false;
  if (!config.administradores.length) return true;
  return sesion.admin === 1 && config.administradores.includes(sesion.nombre);
}
function exigirAdmin(sesion, mensaje = 'Solo el administrador puede crear o cambiar los trabajos predeterminados') {
  exigir(sesion, 'responsable');
  if (!esAdmin(sesion)) throw new ErrorApi(403, mensaje);
}
function texto(v, max = 2000) {
  return String(v == null ? '' : v).trim().slice(0, max);
}
const urgenciaDe = (v) => (URGENCIAS.includes(v) ? v : null);
function servirEstatico(res, rel) {
  const destino = path.normalize(path.join(PUBLIC, rel));
  if (!destino.startsWith(PUBLIC)) {
    res.writeHead(403);
    return res.end();
  }
  fs.stat(destino, (err, st) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('No encontrado');
    }
    const fichero = st.isDirectory() ? path.join(destino, 'index.html') : destino;
    fs.readFile(fichero, (err2, buf) => {
      if (err2) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('No encontrado');
      }
      const headers = { 'Content-Type': MIME[path.extname(fichero).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' };
      if (fichero.endsWith('.apk')) headers['Content-Disposition'] = 'attachment; filename="PartesCeiba.apk"';
      res.writeHead(200, headers);
      res.end(buf);
    });
  });
}

// ---------------------------------------------------------------- Exportar a Excel (.xlsx)
const Xlsx = require('./xlsx');
function hora(dt) {
  return dt ? dt.slice(11, 16) : '';
}
function fechaEs(f) {
  if (!f) return '';
  const [a, m, d] = f.split('-');
  return `${d}/${m}/${a}`;
}
const COLUMNAS_EXCEL = [
  { titulo: 'Nº de parte', ancho: 9, tipo: 'numero' },
  { titulo: 'Fecha y hora de creación', ancho: 18, tipo: 'fecha' },
  { titulo: 'Turno', ancho: 10, tipo: 'texto' },
  { titulo: 'Nombre del Técnico', ancho: 18, tipo: 'texto' },
  { titulo: 'Área / Ubicación', ancho: 22, tipo: 'texto' },
  { titulo: 'Descripción del Trabajo', ancho: 42, tipo: 'texto' },
  { titulo: 'Fecha y hora de inicio', ancho: 18, tipo: 'fecha' },
  { titulo: 'Fecha y hora de fin', ancho: 18, tipo: 'fecha' },
  { titulo: 'Estado', ancho: 13, tipo: 'texto' },
  { titulo: 'Tipología', ancho: 14, tipo: 'texto' },
  { titulo: 'Urgencia', ancho: 10, tipo: 'texto' },
  { titulo: 'Observaciones', ancho: 42, tipo: 'texto' },
  { titulo: 'Duración (min)', ancho: 12, tipo: 'numero' },
  { titulo: 'Pausas (min)', ancho: 12, tipo: 'numero' },
];
function exportarExcel(desde, hasta) {
  const filas = db
    .prepare('SELECT * FROM trabajos WHERE fecha >= ? AND fecha <= ? ORDER BY fecha, id')
    .all(desde, hasta);
  return Xlsx.crear('Partes', COLUMNAS_EXCEL, filas.map((t) => {
    // Las notas de los que lo dejaron a medias van delante de las observaciones finales
    const obs = [...relevosDe(t).map((r) => `${r.tecnico} (${fechaEs(r.hora.slice(0, 10))} ${hora(r.hora)}): ${r.nota}`), t.observaciones].filter(Boolean).join(' | ');
    // Duración = tiempo trabajado sin contar las pausas (solo de los trabajos terminados)
    const tt = tiempos(t);
    const duracion = t.hora_fin && tt.trabajo != null ? Math.round(tt.trabajo / 60) : '';
    const pausas = t.hora_inicio && tt.pausa ? Math.round(tt.pausa / 60) : '';
    // Las habitaciones (208) van como número, para que Excel las ordene bien
    const ubicacion = /^[1-9]\d{0,8}$/.test(t.ubicacion) ? Number(t.ubicacion) : t.ubicacion;
    return [t.id, t.creado_en, t.turno, tecnicosDe(t).join('/'), ubicacion, t.descripcion, t.hora_inicio, t.hora_fin, t.estado, t.tipologia, t.urgencia, obs, duracion, pausas];
  }));
}

// ---------------------------------------------------------------- API
async function api(req, res, url) {
  const ruta = url.pathname;
  const m = req.method;
  const sesion = sesionDe(req, url);

  // Versión de la app Android que hay en /descargar: la app la mira para actualizarse sola
  if (ruta === '/api/app' && m === 'GET') {
    const v = Apk.version(path.join(PUBLIC, 'descargar', 'PartesCeiba.apk'));
    return responder(res, 200, { versionCode: v ? v.versionCode : 0, versionName: v ? v.versionName : '', apk: '/descargar/PartesCeiba.apk', puertoNavegador });
  }

  if (ruta === '/api/config' && m === 'GET') {
    return responder(res, 200, {
      nombreHotel: config.nombreHotel,
      departamento: config.departamento,
      tecnicos: config.tecnicos,
      responsables: config.responsables,
      administradores: config.administradores,
      maxFotos: Fotos.MAX_POR_TRABAJO,
      tipologias: config.tipologias,
      urgencias: URGENCIAS,
      estados: ESTADOS,
      turnos: config.turnos.map((t) => t.nombre),
      horasTurnos: config.turnos,
      codigoTecnicos: !!config.codigoTecnicos,
      iosWifi: Array.isArray(config.iosWifi) ? config.iosWifi : [],
      servidor: ipsLocales().map((ip) => `http://${ip}:${config.puerto}`),
    });
  }

  if (ruta === '/api/login' && m === 'POST') {
    const b = await leerCuerpo(req);
    let rol, nombre, admin = 0;
    if (b.rol === 'responsable') {
      nombre = texto(b.nombre, 80) || config.responsables[0];
      if (!config.responsables.includes(nombre)) throw new ErrorApi(400, 'Responsable desconocido');
      admin = config.administradores.includes(nombre) ? 1 : 0;
      // El administrador tiene su propio PIN: así los demás responsables no pueden entrar con su nombre
      const pin = admin && config.pinAdministrador ? config.pinAdministrador : config.pinResponsable;
      if (pin && String(b.pin || '') !== pin) throw new ErrorApi(401, 'PIN incorrecto');
      rol = 'responsable';
    } else {
      nombre = texto(b.nombre, 80);
      if (!config.tecnicos.includes(nombre)) throw new ErrorApi(400, 'Elige tu nombre de la lista');
      if (config.codigoTecnicos && String(b.codigo || '').trim().toLowerCase() !== config.codigoTecnicos.toLowerCase()) {
        throw new ErrorApi(401, 'Código del hotel incorrecto. Pídeselo al responsable.');
      }
      rol = 'tecnico';
    }
    const token = crypto.randomBytes(24).toString('hex');
    q.crearSesion.run(token, rol, nombre, ahora(), admin);
    log(`Inicio de sesión: ${nombre} (${admin ? 'administrador' : rol})`);
    return responder(res, 200, { token, rol, nombre, admin: esAdmin({ rol, nombre, admin }) });
  }

  if (ruta === '/api/logout' && m === 'POST') {
    const token = tokenDe(req, url);
    if (sesion) {
      q.borrarSesion.run(token);
      q.borrarIphonesDeSesion.run(token);
      log(`Cierre de sesión: ${sesion.nombre} (${sesion.rol})`);
      for (const c of [...clientes]) {
        if (c.token === token) {
          enviar(c.ws, { tipo: 'sesion_cerrada' });
          c.ws.close(4001, 'logout');
        }
      }
    }
    return responder(res, 200, { ok: true });
  }

  // La app de iPhone registra aquí el token de avisos que le da Apple
  if (ruta === '/api/ios/dispositivo' && m === 'POST') {
    exigir(sesion, 'tecnico');
    const b = await leerCuerpo(req);
    const token = texto(b.apns, 200).toLowerCase();
    if (!/^[0-9a-f]{32,200}$/.test(token)) throw new ErrorApi(400, 'Token de avisos no válido');
    q.guardarIphone.run(token, tokenDe(req, url), sesion.nombre, ahora());
    log(`iPhone registrado para avisos: ${sesion.nombre}`);
    avisarConectados();
    return responder(res, 200, { ok: true, apns: apns.activo });
  }

  if (ruta === '/api/sesion' && m === 'GET') {
    exigir(sesion);
    return responder(res, 200, { rol: sesion.rol, nombre: sesion.nombre, admin: esAdmin(sesion) });
  }

  if (ruta === '/api/conectados' && m === 'GET') {
    exigir(sesion, 'responsable');
    return responder(res, 200, tecnicosConectados());
  }

  if (ruta === '/api/exportar.xlsx' && m === 'GET') {
    exigirAdmin(sesion, 'Solo el administrador puede exportar a Excel');
    const desde = url.searchParams.get('desde') || '0000-00-00';
    const hasta = url.searchParams.get('hasta') || '9999-99-99';
    res.writeHead(200, {
      'Content-Type': Xlsx.TIPO,
      'Content-Disposition': `attachment; filename="partes_mantenimiento_${desde}_a_${hasta}.xlsx"`,
    });
    return res.end(exportarExcel(desde, hasta));
  }

  if (ruta === '/api/trabajos' && m === 'GET') {
    exigir(sesion);
    const vista = url.searchParams.get('vista');
    if (sesion.rol === 'tecnico' || vista) {
      if (vista === 'mios') {
        const hace7 = fechaLocal(new Date(Date.now() - 7 * 86400000));
        return responder(res, 200, q.mios.all(sesion.nombre, sesion.nombre, hace7));
      }
      return responder(res, 200, q.pendientes.all());
    }
    // Responsable: filtros opcionales
    const cond = [];
    const args = [];
    const desde = url.searchParams.get('desde');
    const hasta = url.searchParams.get('hasta');
    const estado = url.searchParams.get('estado');
    const tecnico = url.searchParams.get('tecnico');
    const urgencia = url.searchParams.get('urgencia');
    const fechaCond = [];
    if (desde) { fechaCond.push('fecha >= ?'); args.push(desde); }
    if (hasta) { fechaCond.push('fecha <= ?'); args.push(hasta); }
    if (fechaCond.length) {
      // incluirAbiertos=1: además de los del periodo, muestra todos los que aún no están completados
      const abiertos = url.searchParams.get('incluirAbiertos') === '1' ? " OR estado <> 'Completado'" : '';
      cond.push(`((${fechaCond.join(' AND ')})${abiertos})`);
    }
    if (estado) { cond.push('estado = ?'); args.push(estado); }
    if (urgencia === 'ninguna') cond.push('urgencia IS NULL');
    else if (urgencia) { cond.push('urgencia = ?'); args.push(urgencia); }
    if (tecnico) {  // también los que empezó y siguió otro
      cond.push("(tecnico = ? OR tecnico2 = ? OR EXISTS (SELECT 1 FROM json_each(COALESCE(relevos, '[]')) r WHERE ? IN (json_extract(r.value, '$.tecnico'), json_extract(r.value, '$.tecnico2'))))");
      args.push(tecnico, tecnico, tecnico);
    }
    const sql = `SELECT * FROM trabajos ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
      ORDER BY CASE estado WHEN 'Pendiente' THEN 0 WHEN 'Aprobado' THEN 1 WHEN 'En progreso' THEN 2 WHEN 'En pausa' THEN 3 ELSE 4 END,
        ${PRIORIDAD} LIMIT 1000`;
    return responder(res, 200, db.prepare(sql).all(...args));
  }

  // --- Fotos: la web las sube en cuanto se eligen y, al guardar, manda la lista con el trabajo
  if (ruta === '/api/fotos' && m === 'POST') {
    exigir(sesion);
    const id = fotos.guardar(await leerBytes(req, Fotos.MAX_BYTES));
    if (!id) throw new ErrorApi(400, 'El archivo no es una foto válida');
    return responder(res, 201, { id });
  }
  const mF = ruta.match(/^\/api\/fotos\/([0-9a-f]{24})\.jpg$/);
  if (mF && m === 'GET') {
    exigir(sesion);
    if (!fotos.existe(mF[1])) throw new ErrorApi(404, 'Esa foto ya no existe');
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    return fs.createReadStream(fotos.ruta(mF[1])).on('error', () => res.destroy()).pipe(res);
  }

  if (ruta === '/api/trabajos' && m === 'POST') {
    exigir(sesion, 'responsable');
    const b = await leerCuerpo(req);
    const ubicacion = texto(b.ubicacion, 200);
    const descripcion = texto(b.descripcion);
    let tipologia = texto(b.tipologia, 60);
    if (!ubicacion) throw new ErrorApi(400, 'Falta la ubicación');
    if (!descripcion) throw new ErrorApi(400, 'Falta la descripción');
    if (tipologia && !config.tipologias.includes(tipologia)) tipologia = 'Varios';
    const conFotos = listaFotos(b.fotos);
    const t = crearTrabajo({ ubicacion, descripcion, tipologia, urgencia: urgenciaDe(b.urgencia), fotos: conFotos }, sesion.nombre);
    if (b.predeterminado && qp.usar.run(t.creado_en, Number(b.predeterminado)).changes) avisarPredeterminados();
    return responder(res, 201, t);
  }

  const mId = ruta.match(/^\/api\/trabajos\/(\d+)(\/estado|\/fotos)?$/);
  if (mId) {
    exigir(sesion);
    const id = Number(mId[1]);
    const actual = q.porId.get(id);
    if (!actual) throw new ErrorApi(404, 'El trabajo no existe (puede que se haya borrado)');

    if (!mId[2] && m === 'GET') return responder(res, 200, actual);

    // --- Técnico: fotos de las observaciones. Se guardan al momento, no al completar, para no perderlas
    if (mId[2] === '/fotos' && m === 'POST') {
      exigir(sesion, 'tecnico');
      const lista = listaFotos((await leerCuerpo(req)).fotos);
      if (!q.fotosObs.run(lista, ahora(), id, sesion.nombre).changes) throw new ErrorApi(409, 'Solo puedes añadir fotos a un trabajo empezado y asignado a ti');
      const t = q.porId.get(id);
      borrarFotos(listaIds(actual.fotos_obs).filter((f) => !listaIds(lista).includes(f)));
      eventoTrabajo('actualizado', t);
      return responder(res, 200, t);
    }

    // --- Técnico cambia el estado
    if (mId[2] === '/estado' && m === 'POST') {
      exigir(sesion, 'tecnico');
      const b = await leerCuerpo(req);
      const actual = q.porId.get(id);  // pudo cambiar mientras llegaba la petición
      if (!actual) throw new ErrorApi(404, 'El trabajo no existe (puede que se haya borrado)');
      const yo = sesion.nombre;
      const ya = ahora();
      let r;
      let soltado = false;
      let otros = [];  // trabajos suyos que se pausan solos al empezar o reanudar este
      switch (b.estado) {
        case 'Aprobado':
          r = q.aceptar.run(yo, turnoDe(), ya, ya, id);
          if (!r.changes) {
            const t = q.porId.get(id);
            throw t.tecnico ? new ErrorApi(409, 'Este trabajo ya lo ha cogido {t}', { t: t.tecnico }) : new ErrorApi(409, 'Este trabajo ya no está pendiente');
          }
          break;
        case 'En progreso':  // empezar (si estaba aprobado) o reanudar (si estaba en pausa)
          r = actual.estado === 'En pausa' ? q.reanudar.run(ya, ya, id, yo) : q.iniciar.run(ya, ya, ya, id, yo);
          if (!r.changes) throw new ErrorApi(409, 'Solo puedes empezar o reanudar un trabajo asignado a ti');
          // Nadie hace dos trabajos a la vez: el que tuviera en progreso pasa a «En pausa»
          otros = q.enCursoDe.all(yo, id).map((x) => x.id).filter((o) => q.pausar.run(ya, ya, o, yo).changes);
          break;
        case 'En pausa':
          r = q.pausar.run(ya, ya, id, yo);
          if (!r.changes) throw new ErrorApi(409, 'Solo puedes pausar un trabajo en progreso y asignado a ti');
          break;
        case 'Completado': {
          if (actual.estado !== 'En progreso' || actual.tecnico !== yo) throw new ErrorApi(409, 'Solo puedes completar un trabajo en progreso y asignado a ti');
          const obs = texto(b.observaciones) || null;
          if (!obs && !actual.observaciones) throw new ErrorApi(400, 'Escribe algo en las observaciones o marca que está todo OK');
          r = q.completar.run(ya, obs, ya, id, yo);
          break;
        }
        case 'Pendiente':
          if (actual.tecnico === yo && ['En progreso', 'En pausa'].includes(actual.estado)) {  // no lo puede terminar: lo sigue otro
            const nota = texto(b.observaciones);
            if (!nota) throw new ErrorApi(400, 'Escribe qué has hecho y qué falta, para quien lo siga');
            soltar(actual, nota, ya);
            soltado = true;
            ultimoAviso.set(id, Date.now());
            break;
          }
          r = q.liberar.run(ya, id, yo);  // devolver un trabajo aceptado por error
          if (!r.changes) throw new ErrorApi(409, 'Solo puedes devolver un trabajo aprobado que no hayas empezado');
          ultimoAviso.set(id, Date.now());
          break;
        default:
          throw new ErrorApi(400, 'Estado no válido');
      }
      for (const o of otros) {
        log(`Trabajo #${o}: En progreso -> En pausa (${yo}, al ponerse con el #${id})`);
        eventoTrabajo('actualizado', q.porId.get(o));
      }
      const t = q.porId.get(id);
      log(`Trabajo #${id}: ${actual.estado} -> ${t.estado} (${yo})`);
      eventoTrabajo(t.estado === 'Pendiente' ? 'nuevo' : 'actualizado', t, soltado ? yo : null);
      return responder(res, 200, { ...t, pausados: otros });
    }

    // --- Responsable edita / corrige
    if (!mId[2] && m === 'PUT') {
      exigir(sesion, 'responsable');
      const b = await leerCuerpo(req);
      const c = { ...actual };
      if (b.ubicacion !== undefined) c.ubicacion = texto(b.ubicacion, 200) || actual.ubicacion;
      if (b.descripcion !== undefined) c.descripcion = texto(b.descripcion) || actual.descripcion;
      if (b.tipologia !== undefined) c.tipologia = config.tipologias.includes(b.tipologia) ? b.tipologia : null;
      if (b.urgencia !== undefined) c.urgencia = urgenciaDe(b.urgencia);
      if (b.observaciones !== undefined) c.observaciones = texto(b.observaciones) || null;
      if (b.turno !== undefined) c.turno = texto(b.turno, 40) || null;
      if (b.fotos !== undefined) c.fotos = listaFotos(b.fotos);
      // Vale un técnico de la lista o el que ya tenía el trabajo (aunque ya no esté en config.json)
      const valido = (n, antes) => (n && (config.tecnicos.includes(n) || n === antes) ? n : null);
      if (b.tecnico !== undefined) c.tecnico = valido(b.tecnico, actual.tecnico);
      if (b.tecnico2 !== undefined) {
        const t2 = valido(b.tecnico2, actual.tecnico2);
        c.tecnico2 = t2 && t2 !== c.tecnico ? t2 : null;
      }
      if (b.estado !== undefined && ESTADOS.includes(b.estado)) c.estado = b.estado;
      const ya = ahora();
      // Un trabajo a medias que espera a que alguien lo siga conserva las horas aunque se corrija o se asigne
      const aMedias = !!actual.pausado_en && ['Pendiente', 'Aprobado'].includes(actual.estado);
      const sinHoras = () => {
        if (aMedias) return;
        Object.assign(c, { hora_inicio: null, hora_fin: null, pausado_en: null, pausa_seg: 0, pausas: 0 });
        if (c.relevos) c.relevos = JSON.stringify(relevosDe(c).map((x) => ({ ...x, seg: 0 })));  // las notas se quedan
      };
      const cerrarPausa = () => {
        if (c.pausado_en) { c.pausa_seg += segundosEntre(c.pausado_en, ya); c.pausado_en = null; }
      };
      if (c.estado === 'Pendiente') {
        c.tecnico = null; c.tecnico2 = null; c.aceptado_en = null;
        sinHoras();
      } else {
        if (!c.tecnico) throw new ErrorApi(400, 'Para poner el estado «{estado}» hay que elegir un técnico', { estado: c.estado });
        if (!c.aceptado_en) c.aceptado_en = ya;
        if (c.estado === 'Aprobado') sinHoras();
        if (c.estado === 'En progreso') { c.hora_inicio = c.hora_inicio || ya; c.hora_fin = null; cerrarPausa(); }
        if (c.estado === 'En pausa') {
          c.hora_inicio = c.hora_inicio || ya; c.hora_fin = null;
          if (!c.pausado_en) { c.pausado_en = ya; c.pausas += 1; }
        }
        if (c.estado === 'Completado') { c.hora_inicio = c.hora_inicio || ya; cerrarPausa(); c.hora_fin = c.hora_fin || ya; }
      }
      db.prepare(`UPDATE trabajos SET ubicacion=?, descripcion=?, tipologia=?, urgencia=?, observaciones=?, turno=?, tecnico=?, tecnico2=?,
          estado=?, aceptado_en=?, hora_inicio=?, hora_fin=?, pausado_en=?, pausa_seg=?, pausas=?, fotos=?, relevos=?, actualizado_en=? WHERE id=?`)
        .run(c.ubicacion, c.descripcion, c.tipologia, c.urgencia, c.observaciones, c.turno, c.tecnico, c.tecnico2, c.estado, c.aceptado_en,
          c.hora_inicio, c.hora_fin, c.pausado_en, c.pausa_seg, c.pausas, c.fotos, c.relevos, ya, id);
      const quitadas = fotosDe(actual).filter((f) => !fotosDe(c).includes(f));
      if (quitadas.length) borrarFotos(quitadas);
      const t = q.porId.get(id);
      log(`Trabajo #${id} editado por ${sesion.nombre}`);
      if (t.estado === 'Pendiente' && actual.estado !== 'Pendiente') {
        ultimoAviso.set(id, Date.now());
        eventoTrabajo('nuevo', t);
      } else {
        eventoTrabajo('actualizado', t);
      }
      return responder(res, 200, t);
    }

    if (!mId[2] && m === 'DELETE') {
      exigir(sesion, 'responsable');
      q.borrar.run(id);
      borrarFotos(fotosDe(actual));
      ultimoAviso.delete(id);
      log(`Trabajo #${id} borrado por ${sesion.nombre}`);
      difundir({ tipo: 'eliminado', id });
      return responder(res, 200, { ok: true });
    }
  }

  // --- Trabajos predeterminados: todos los responsables los ven y usan; solo el administrador los crea y cambia
  if (ruta === '/api/predeterminados' && m === 'GET') {
    exigir(sesion, 'responsable');
    return responder(res, 200, { lista: qp.todos.all(), sinonimos: sinonimos() });
  }
  if (ruta === '/api/predeterminados' && m === 'POST') {
    exigirAdmin(sesion);
    const d = datosPredeterminado(await leerCuerpo(req), null);
    const ya = ahora();
    const r = qp.insertar.run(d.nombre, d.tipologia, d.descripcion, sesion.nombre, ya, ya);
    log(`Predeterminado «${d.nombre}» creado por ${sesion.nombre}`);
    avisarPredeterminados();
    return responder(res, 201, qp.porId.get(r.lastInsertRowid));
  }
  const mP = ruta.match(/^\/api\/predeterminados\/(\d+)(\/juntar)?$/);
  if (mP) {
    exigirAdmin(sesion);
    const id = Number(mP[1]);
    const actual = qp.porId.get(id);
    if (!actual) throw new ErrorApi(404, 'Ese trabajo predeterminado ya no existe (puede que lo haya borrado otro responsable)');
    if (!mP[2] && m === 'PUT') {
      const d = datosPredeterminado(await leerCuerpo(req), id);
      qp.actualizar.run(d.nombre, d.tipologia, d.descripcion, ahora(), id);
      log(`Predeterminado #${id} «${d.nombre}» editado por ${sesion.nombre}`);
      avisarPredeterminados();
      return responder(res, 200, qp.porId.get(id));
    }
    if (!mP[2] && m === 'DELETE') {
      qp.borrar.run(id);
      log(`Predeterminado #${id} «${actual.nombre}» borrado por ${sesion.nombre}`);
      avisarPredeterminados();
      return responder(res, 200, { ok: true });
    }
    if (mP[2] && m === 'POST') {  // juntar: se queda este y se borra el otro, sumando sus usos
      const b = await leerCuerpo(req);
      const otro = qp.porId.get(Number(b.con));
      if (!otro || otro.id === id) throw new ErrorApi(400, 'Elige otro trabajo predeterminado para juntar');
      qp.sumarUsos.run(otro.usos, otro.ultimo_uso, ahora(), id);
      qp.borrar.run(otro.id);
      log(`Predeterminado «${otro.nombre}» juntado en «${actual.nombre}» por ${sesion.nombre}`);
      avisarPredeterminados();
      return responder(res, 200, qp.porId.get(id));
    }
  }
  if (ruta === '/api/sinonimos' && m === 'PUT') {
    exigirAdmin(sesion);
    const b = await leerCuerpo(req);
    const t = String(b.texto == null ? '' : b.texto).replace(/\r/g, '').slice(0, 5000).trim();
    qp.guardarAjuste.run('sinonimos', t);
    comparador = Parecidos.crear(t);
    log(`Sinónimos cambiados por ${sesion.nombre}`);
    avisarPredeterminados();
    return responder(res, 200, { ok: true });
  }

  // --- Tareas recurrentes: solo el administrador las ve, las crea y las cambia
  if (/^\/api\/recurrentes(\/|$)/.test(ruta)) exigirAdmin(sesion, 'Solo el administrador puede programar tareas recurrentes');
  if (ruta === '/api/recurrentes' && m === 'GET') return responder(res, 200, qr.todas.all().map(recurrente));
  if (ruta === '/api/recurrentes' && m === 'POST') {
    const d = datosRecurrente(await leerCuerpo(req));
    const ya = ahora();
    const r = qr.insertar.run(d.ubicacion, d.descripcion, d.tipologia, d.urgencia, JSON.stringify(d.programa), proximaDe(d.programa), sesion.nombre, ya, ya);
    log(`Tarea recurrente #${r.lastInsertRowid} (${d.ubicacion}) creada por ${sesion.nombre}`);
    avisarRecurrentes();
    return responder(res, 201, recurrente(qr.porId.get(r.lastInsertRowid)));
  }
  const mR = ruta.match(/^\/api\/recurrentes\/(\d+)(\/activa)?$/);
  if (mR) {
    const id = Number(mR[1]);
    const b = m === 'DELETE' ? null : await leerCuerpo(req);
    const actual = recurrente(qr.porId.get(id));
    if (!actual) throw new ErrorApi(404, 'Esa tarea recurrente ya no existe');
    if (!mR[2] && m === 'PUT') {
      const d = datosRecurrente(b);
      qr.actualizar.run(d.ubicacion, d.descripcion, d.tipologia, d.urgencia, JSON.stringify(d.programa), actual.activa ? proximaDe(d.programa) : null, ahora(), id);
      log(`Tarea recurrente #${id} (${d.ubicacion}) editada por ${sesion.nombre}`);
      avisarRecurrentes();
      return responder(res, 200, recurrente(qr.porId.get(id)));
    }
    if (mR[2] && m === 'PUT') {  // activar o desactivar sin borrarla
      qr.activar.run(b.activa ? 1 : 0, b.activa ? proximaDe(actual.programa) : null, ahora(), id);
      log(`Tarea recurrente #${id} (${actual.ubicacion}) ${b.activa ? 'activada' : 'desactivada'} por ${sesion.nombre}`);
      avisarRecurrentes();
      return responder(res, 200, recurrente(qr.porId.get(id)));
    }
    if (!mR[2] && m === 'DELETE') {
      qr.borrar.run(id);
      log(`Tarea recurrente #${id} (${actual.ubicacion}) borrada por ${sesion.nombre}`);
      avisarRecurrentes();
      return responder(res, 200, { ok: true });
    }
  }

  throw new ErrorApi(404, 'Ruta no encontrada');
}

function datosRecurrente(b) {
  const ubicacion = texto(b.ubicacion, 200);
  const descripcion = texto(b.descripcion);
  if (!ubicacion) throw new ErrorApi(400, 'Falta la ubicación');
  if (!descripcion) throw new ErrorApi(400, 'Falta la descripción');
  const { programa, error } = Recurrentes.revisar(b.programa, config.turnos);
  if (error) throw new ErrorApi(400, error);
  return { ubicacion, descripcion, tipologia: config.tipologias.includes(b.tipologia) ? b.tipologia : null, urgencia: urgenciaDe(b.urgencia), programa };
}

// Valida nombre, tipología y descripción, y no deja guardar el mismo trabajo con otro nombre
function datosPredeterminado(b, id) {
  const nombre = texto(b.nombre, 60);
  const descripcion = texto(b.descripcion);
  const tipologia = config.tipologias.includes(b.tipologia) ? b.tipologia : null;
  if (!nombre) throw new ErrorApi(400, 'Ponle un nombre para la lista');
  if (!descripcion) throw new ErrorApi(400, 'Falta la descripción');
  const { mismo } = comparador.comprobar(qp.todos.all(), nombre, '', id);
  if (mismo) throw new ErrorApi(409, 'Ya existe «{n}»: es el mismo trabajo con otro nombre', { n: mismo.nombre });
  return { nombre, tipologia, descripcion };
}
function avisarPredeterminados() {
  difundir({ tipo: 'predeterminados' }, (c) => c.sesion.rol === 'responsable');
}

// ---------------------------------------------------------------- Servidor
const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (url.pathname === '/') {
      res.writeHead(302, { Location: '/responsable/' });
      return res.end();
    }
    if (url.pathname === '/app' || url.pathname === '/responsable') {
      res.writeHead(301, { Location: url.pathname + '/' });
      return res.end();
    }
    return servirEstatico(res, decodeURIComponent(url.pathname));
  } catch (e) {
    if (e instanceof ErrorApi) return responder(res, e.status, { error: mensajeError(req, e) });
    log('Error:', e);
    return responder(res, 500, { error: mensajeError(req, new ErrorApi(500, 'Error interno del servidor')) });
  }
});

// La app 1.2 no sabe descargar archivos y solo abre en el navegador del móvil las direcciones que no son
// la del servidor (IP:puerto). Este segundo puerto existe solo para eso: lleva a la página de descarga.
let puertoNavegador = 0;  // 0 = no disponible (puerto ocupado); la app enseña entonces la dirección escrita
const aDescarga = http.createServer((req, res) => {
  const host = String(req.headers.host || '').split(':')[0];
  const ip = /^[\w.-]+$/.test(host) ? host : req.socket.localAddress;
  res.writeHead(302, { Location: `http://${ip}:${config.puerto}/descargar/`, 'Cache-Control': 'no-store' });
  res.end();
});
aDescarga.on('error', (e) => log(`No se puede usar el puerto ${config.puerto + 2} para la descarga de la app: ${e.message}`));
aDescarga.listen(config.puerto + 2, '0.0.0.0', () => { puertoNavegador = config.puerto + 2; });

const wss = new WebSocketServer({ noServer: true });
servidor.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/ws') return socket.destroy();
  const token = url.searchParams.get('token') || '';
  const sesion = token ? q.sesion.get(token) : undefined;
  wss.handleUpgrade(req, socket, head, (ws) => {
    if (!sesion) {
      enviar(ws, { tipo: 'sesion_invalida' });
      return ws.close(4001, 'sesion');
    }
    const c = { ws, sesion, token, cliente: url.searchParams.get('cliente') === 'servicio' ? 'servicio' : 'web', vivo: true };
    clientes.add(c);
    const esMovil = c.cliente === 'servicio' && sesion.rol === 'tecnico';
    const senal = () => { if (esMovil) visto.set(sesion.nombre, Date.now()); };
    ws.on('pong', () => { c.vivo = true; senal(); });
    ws.on('message', (data) => {
      // El cliente puede mandar {"tipo":"ping"}: respondemos para que sepa que la conexión sigue viva
      try {
        const msg = JSON.parse(String(data));
        if (msg.tipo === 'ping') enviar(ws, { tipo: 'pong', hora: ahora() });
      } catch { /* ignorar */ }
    });
    ws.on('close', () => {
      clientes.delete(c);
      if (c.cliente === 'servicio') log(`Avisos desconectados: ${sesion.nombre}`);
      avisarConectados();
    });
    ws.on('error', () => {});
    if (c.cliente === 'servicio') log(`Avisos conectados: ${sesion.nombre}`);
    const hola = { tipo: 'hola', nombre: sesion.nombre, rol: sesion.rol, hora: ahora(), version: VERSION_WEB };
    if (sesion.rol === 'tecnico') hola.pendientes = c.cliente === 'servicio' ? q.pendientes.all().map(paraAviso) : q.pendientes.all();
    if (sesion.rol === 'responsable') hola.conectados = tecnicosConectados();
    enviar(ws, hola);
    if (esMovil) avisarLoPerdido(c);
    senal();
    avisarConectados();
  });
});

// Latido: detecta móviles que han perdido la conexión sin avisar (p. ej. salen del WiFi)
setInterval(() => {
  for (const c of clientes) {
    if (!c.vivo) {
      c.ws.terminate();
      continue;
    }
    c.vivo = false;
    try { c.ws.ping(); } catch { /* ignorar */ }
  }
}, 25000);

setInterval(revisarRecordatorios, 30000);
setInterval(revisarRecurrentes, 10000);
setInterval(copiaDiaria, 60 * 60000);
setInterval(limpiarFotos, 24 * 3600 * 1000);

servidor.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\n*** El puerto ${config.puerto} ya está en uso (¿otra aplicación, o el servidor ya está abierto?).`);
    console.error('*** Cambia "puerto" en config.json y vuelve a arrancar.\n');
  } else {
    console.error(e);
  }
  process.exit(1);
});

servidor.listen(config.puerto, '0.0.0.0', () => {
  copiaDiaria();
  limpiarFotos();
  revisarRecurrentes();
  const ips = ipsLocales();
  console.log('');
  console.log('  =====================================================');
  console.log('   PARTES DE MANTENIMIENTO - servidor en marcha');
  console.log('  =====================================================');
  console.log(`   Web del responsable:  http://localhost:${config.puerto}/responsable/`);
  for (const ip of ips) console.log(`   Desde otros equipos:  http://${ip}:${config.puerto}/responsable/`);
  console.log('');
  console.log('   Dirección del servidor para la app (Android e iPhone):');
  for (const ip of ips) console.log(`        ${ip}:${config.puerto}`);
  console.log('');
  console.log(apns.activo ? '   Avisos a iPhone (Apple): activados' : `   Avisos a iPhone (Apple): no activos, ${apns.motivo}`);
  console.log('');
  console.log('   No cierres esta ventana (o instálalo como tarea de inicio).');
  console.log('  =====================================================');
  console.log('');
});

function salir() {
  log('Cerrando servidor...');
  try { db.close(); } catch { /* ignorar */ }
  process.exit(0);
}
process.on('SIGINT', salir);
process.on('SIGTERM', salir);
