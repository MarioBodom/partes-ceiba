/* Web de los técnicos. Funciona en el navegador y dentro de las apps Android (window.AndroidApp) e iPhone (window.PartesIOS). */
'use strict';

const $ = (s) => document.querySelector(s);
const C = Comun;
const nativo = window.AndroidApp || window.PartesIOS || null; // puente con la app nativa (si existe)

let config = null;
let pestana = 'pendientes';
let pendientes = [];
let mios = [];
let rt = null;
let detalleId = null;

function mostrar(id) {
  for (const v of ['v-login', 'v-main']) $('#' + v).classList.toggle('oculto', v !== id);
}

// ------------------------------------------------------------ Login
async function iniciar() {
  try {
    config = await C.api('GET', '/api/config');
  } catch (e) {
    document.body.innerHTML = `<div class="login"><h1>Sin conexión</h1><p>${C.esc(e.message)}</p>
      <button class="btn btn-primario btn-grande" onclick="location.reload()">Reintentar</button></div>`;
    return;
  }
  $('#login-sub').textContent = `${config.departamento} · ${config.nombreHotel}`;
  const sel = $('#login-nombre');
  for (const n of config.tecnicos) sel.insertAdjacentHTML('beforeend', `<option>${C.esc(n)}</option>`);
  if (nativo && nativo.cambiarServidor) {
    $('#v-login .login').insertAdjacentHTML('beforeend', `<p style="font-size:13px;color:var(--gris)">Servidor: ${C.esc(location.host)}
      · <a href="#" id="cambiar-servidor">cambiar</a></p>`);
    $('#cambiar-servidor').addEventListener('click', (e) => { e.preventDefault(); nativo.cambiarServidor(); });
  }

  pintarCampoCodigo();

  const s = C.sesion();
  if (s && s.rol === 'tecnico') {
    try {
      await C.api('GET', '/api/sesion');
      return entrar(s);
    } catch (e) {
      if (e.sinConexion) return entrar(s); // sin red: se mantiene la sesión
      C.guardarSesion(null);
      if (nativo) nativo.sesionCerrada();
    }
  }
  mostrar('v-login');
}

// Código del hotel: se pide solo la primera vez y se recuerda en el móvil
const CLAVE_CODIGO = 'partes_codigo';
function pintarCampoCodigo() {
  const falta = config.codigoTecnicos && !localStorage.getItem(CLAVE_CODIGO);
  $('#c-codigo').classList.toggle('oculto', !falta);
}

$('#login-entrar').addEventListener('click', async () => {
  const nombre = $('#login-nombre').value;
  const codigo = $('#login-codigo').value.trim() || localStorage.getItem(CLAVE_CODIGO) || '';
  const err = $('#login-error');
  err.classList.add('oculto');
  if (!nombre) {
    err.textContent = 'Elige tu nombre de la lista';
    return err.classList.remove('oculto');
  }
  if (config.codigoTecnicos && !codigo) {
    err.textContent = 'Escribe el código del hotel';
    return err.classList.remove('oculto');
  }
  try {
    const s = await C.api('POST', '/api/login', { rol: 'tecnico', nombre, codigo });
    if (codigo) localStorage.setItem(CLAVE_CODIGO, codigo);
    $('#login-codigo').value = '';
    pintarCampoCodigo();
    C.guardarSesion(s);
    entrar(s);
  } catch (e) {
    if (e.status === 401) { localStorage.removeItem(CLAVE_CODIGO); pintarCampoCodigo(); }
    err.textContent = e.message;
    err.classList.remove('oculto');
  }
});

$('#btn-salir').addEventListener('click', async () => {
  const s = C.sesion();
  if (!confirm(`${s ? s.nombre + ', ¿' : '¿'}cerrar sesión? Dejarás de recibir avisos de trabajos nuevos.`)) return;
  try { await C.api('POST', '/api/logout'); } catch { /* da igual */ }
  C.guardarSesion(null);
  if (nativo) nativo.sesionCerrada();
  if (rt) rt.cerrar();
  rt = null;
  location.hash = '';
  mostrar('v-login');
});

function entrar(s) {
  mostrar('v-main');
  if (nativo) {
    try { nativo.sesionIniciada(s.token, s.nombre); } catch { /* */ }
  }
  pintarAvisosApp();
  if (!rt) {
    rt = C.tiempoReal(alMensaje, (ok) => {
      const el = $('#conexion');
      el.classList.toggle('mal', !ok);
      el.textContent = ok ? '● En línea' : '● Sin conexión';
      if (ok) cargar();
    });
  }
  cargar();
  router();
}

// ------------------------------------------------------------ Avisos sobre la app nativa
function pintarAvisosApp() {
  const cont = $('#avisos-app');
  let html = '';
  const esIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const enPantallaInicio = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  if (!nativo && esIOS) {
    html = `<div class="aviso"><b>Versión web.</b> Los trabajos nuevos aparecen solos mientras tengas esta pantalla abierta,
      pero <b>no llegan avisos con el iPhone bloqueado</b>: ábrela de vez en cuando para mirar.
      ${enPantallaInicio ? '' : '<br>Para tenerla como una app: pulsa <b>Compartir</b> (el cuadrado con la flecha) y luego <b>«Añadir a pantalla de inicio»</b>.'}</div>`;
  } else if (!nativo) {
    html = `<div class="aviso"><b>Estás usando el navegador.</b> Aquí solo verás los trabajos mientras tengas esta página abierta.
      Para recibir avisos con el móvil bloqueado, instala la app Android.
      <br><a class="btn" style="display:inline-block;margin-top:8px;text-decoration:none" href="/descargar/">Descargar la app</a></div>`;
  } else {
    try {
      if (!nativo.notificacionesPermitidas()) {
        html += `<div class="aviso"><b>Las notificaciones están desactivadas.</b> Sin ellas no te llegarán los trabajos nuevos.
          <br><button class="btn" data-n="notif">Activar notificaciones</button></div>`;
      }
      if (nativo.bateriaOptimizada()) {
        html += `<div class="aviso"><b>Ahorro de batería activo para esta app.</b> Puede cortar los avisos con el móvil bloqueado.
          <br><button class="btn" data-n="bateria">Permitir avisos siempre</button></div>`;
      }
    } catch { /* versión antigua de la app */ }
  }
  cont.innerHTML = html;
  cont.querySelectorAll('[data-n]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset.n === 'notif') nativo.pedirPermisoNotificaciones();
      if (b.dataset.n === 'bateria') nativo.pedirExcluirBateria();
    })
  );
}
// La app nativa llama a esto al volver a primer plano
window.alVolverALaApp = () => {
  pintarAvisosApp();
  if (C.sesion()) cargar();
};

// ------------------------------------------------------------ Datos
let cargando = false;
let recargar = false;
async function cargar() {
  if (cargando) { recargar = true; return; }
  cargando = true;
  try {
    [pendientes, mios] = await Promise.all([
      C.api('GET', '/api/trabajos?vista=pendientes'),
      C.api('GET', '/api/trabajos?vista=mios'),
    ]);
    pintarContadores();
    if (detalleId) pintarDetalle(); else pintarLista();
  } catch (e) {
    if (e.status === 401) return sesionCaducada();
    if (!detalleId) $('#v-lista').innerHTML = `<div class="vacio">${C.esc(e.message)}</div>`;
  } finally {
    cargando = false;
    if (recargar) { recargar = false; cargar(); }
  }
}
function sesionCaducada() {
  C.guardarSesion(null);
  if (nativo) nativo.sesionCerrada();
  if (rt) rt.cerrar();
  rt = null;
  alert('Tu sesión ha caducado. Vuelve a entrar.');
  mostrar('v-login');
}

function alMensaje(msg) {
  if (msg.tipo === 'sesion_invalida' || msg.tipo === 'sesion_cerrada') return sesionCaducada();
  if (msg.tipo === 'nuevo' || msg.tipo === 'actualizado' || msg.tipo === 'eliminado') {
    if (msg.tipo === 'nuevo' && !nativo) C.toast(`Nuevo trabajo: ${msg.trabajo.ubicacion}`);
    if (msg.tipo === 'actualizado' && detalleId === msg.trabajo.id && msg.trabajo.tecnico !== C.sesion().nombre && msg.trabajo.estado === 'Aprobado') {
      C.toast(`Este trabajo lo ha cogido ${msg.trabajo.tecnico}`);
    }
    cargar();
  }
}

function pintarContadores() {
  const cp = $('#c-pend');
  cp.textContent = pendientes.length;
  cp.classList.toggle('oculto', !pendientes.length);
  const abiertos = mios.filter((t) => t.estado !== 'Completado').length;
  const cm = $('#c-mios');
  cm.textContent = abiertos;
  cm.classList.toggle('oculto', !abiertos);
}

// Tiempo trabajado sin contar las pausas. En los trabajos abiertos va contando solo (cada 30 s).
function textoCrono(t) {
  const { trabajo } = C.tiempos(t);
  return trabajo == null ? '' : `${t.estado === 'En pausa' ? '⏸️' : '⏱️'} ${C.textoMin(trabajo)}`;
}
const crono = (t) => (t.hora_inicio ? `<span data-crono="${t.id}">${textoCrono(t)}</span>` : '');
let detalleT = null;
setInterval(() => {
  document.querySelectorAll('[data-crono]').forEach((el) => {
    const id = Number(el.dataset.crono);
    const t = detalleT && detalleT.id === id ? detalleT : pendientes.concat(mios).find((x) => x.id === id);
    if (t) el.textContent = textoCrono(t);
  });
}, 30000);

function tarjeta(t) {
  const est = t.estado.replace(/\s+/g, '-');
  const quien = t.tecnico ? `<span>👷 ${C.esc([t.tecnico, t.tecnico2].filter(Boolean).join(' + '))}</span>` : '';
  return `<div class="tarjeta b-${est}" data-id="${t.id}">
    <div class="fila"><span class="ubic">${C.esc(t.ubicacion)}</span><span class="${C.claseEstado(t.estado)}">${C.esc(t.estado)}</span></div>
    <div class="desc">${C.esc(t.descripcion)}</div>
    <div class="meta"><span>🕒 ${C.fecha(t.fecha)} ${C.hora(t.creado_en)}</span>${t.tipologia ? `<span class="chip">${C.esc(t.tipologia)}</span>` : ''}${quien}${crono(t)}</div>
  </div>`;
}

function pintarLista() {
  const cont = $('#v-lista');
  $('#titulo').textContent = pestana === 'pendientes' ? 'Trabajos pendientes' : 'Mis trabajos';
  let html = '';
  if (pestana === 'pendientes') {
    html = pendientes.length ? pendientes.map(tarjeta).join('') : '<div class="vacio">No hay trabajos pendientes 👍<br>Te avisaremos cuando llegue uno nuevo.</div>';
  } else {
    const abiertos = mios.filter((t) => t.estado !== 'Completado');
    const hechos = mios.filter((t) => t.estado === 'Completado');
    if (!mios.length) html = '<div class="vacio">Aún no tienes trabajos asignados.<br>Acepta uno desde «Trabajos».</div>';
    if (abiertos.length) html += '<div class="seccion-titulo">Por hacer</div>' + abiertos.map(tarjeta).join('');
    if (hechos.length) html += '<div class="seccion-titulo">Completados (últimos 7 días)</div>' + hechos.map(tarjeta).join('');
  }
  cont.innerHTML = html;
  cont.querySelectorAll('.tarjeta').forEach((el) => el.addEventListener('click', () => { location.hash = '#/trabajo/' + el.dataset.id; }));
}

// ------------------------------------------------------------ Detalle
async function pintarDetalle() {
  const cont = $('#v-detalle');
  let t = pendientes.concat(mios).find((x) => x.id === detalleId);
  if (!t) {
    try { t = await C.api('GET', '/api/trabajos/' + detalleId); } catch (e) {
      cont.innerHTML = `<div class="vacio">${C.esc(e.message)}</div>`;
      return;
    }
  }
  detalleT = t;
  const yo = C.sesion().nombre;
  const esMio = t.tecnico === yo;
  $('#titulo').textContent = 'Trabajo #' + t.id;
  const tecnico = t.tecnico ? [t.tecnico, t.tecnico2].filter(Boolean).join(' + ') : 'Sin asignar';
  let acciones = '';
  if (t.estado === 'Pendiente') {
    acciones = `<button class="btn btn-primario btn-grande" data-estado="Aprobado">✋ Aceptar este trabajo</button>`;
  } else if (esMio && t.estado === 'Aprobado') {
    acciones = `<button class="btn btn-azul btn-grande" data-estado="En progreso">▶ Empezar (En progreso)</button>
      <button class="btn btn-rojo" data-estado="Pendiente">Devolver (no puedo hacerlo)</button>`;
  } else if (esMio && t.estado === 'En progreso') {
    acciones = `<div class="campo"><label for="obs">Observaciones (opcional)</label>
      <textarea id="obs" placeholder="Material usado, incidencias…">${C.esc(t.observaciones || '')}</textarea></div>
      <button class="btn btn-verde btn-grande" data-estado="Completado">✔ Marcar como completado</button>
      <button class="btn btn-naranja" data-estado="En pausa">⏸️ Pausar (sale algo urgente)</button>
      <p class="nota-pausa">Mientras está en pausa no cuenta el tiempo.</p>`;
  } else if (esMio && t.estado === 'En pausa') {
    acciones = `<button class="btn btn-azul btn-grande" data-estado="En progreso">▶ Reanudar el trabajo</button>
      <p class="nota-pausa">En pausa desde las ${C.hora(t.pausado_en)}. El tiempo no cuenta hasta que lo reanudes.</p>`;
  } else if (!esMio && t.estado !== 'Completado') {
    acciones = `<div class="vacio" style="padding:8px">Este trabajo lo tiene ${C.esc(t.tecnico)}.</div>`;
  }
  const datos = [
    ['Ubicación', `<div class="val grande">${C.esc(t.ubicacion)}</div>`],
    ['Fecha', `<div class="val">${C.fecha(t.fecha)} · creado a las ${C.hora(t.creado_en)}${t.turno ? ' · turno de ' + C.esc(t.turno) : ''}</div>`],
    ['Técnico', `<div class="val">${C.esc(tecnico)}</div>`],
    ['Estado', `<div class="val"><span class="${C.claseEstado(t.estado)}">${C.esc(t.estado)}</span></div>`],
    ['Descripción', `<div class="val">${C.esc(t.descripcion)}</div>`],
  ];
  if (t.tipologia) datos.push(['Tipología', `<div class="val">${C.esc(t.tipologia)}</div>`]);
  if (t.hora_inicio) datos.push(['Hora inicio', `<div class="val">${C.fechaHora(t.hora_inicio)}</div>`]);
  if (t.hora_fin) datos.push(['Hora final', `<div class="val">${C.fechaHora(t.hora_fin)}</div>`]);
  if (t.hora_inicio) {
    const { pausa } = C.tiempos(t);
    const pausas = t.pausas ? ` · ${t.pausas === 1 ? '1 pausa' : t.pausas + ' pausas'} (${C.textoMin(pausa)})` : '';
    datos.push(['Tiempo trabajado', `<div class="val"><b data-crono="${t.id}">${textoCrono(t)}</b>${pausas}</div>`]);
  }
  if (t.observaciones && !(esMio && t.estado === 'En progreso')) datos.push(['Observaciones', `<div class="val">${C.esc(t.observaciones)}</div>`]);

  cont.innerHTML = `<div class="bloque">${datos.map(([e, v]) => `<div class="dato"><div class="etq">${e}</div>${v}</div>`).join('')}</div>
    <div id="det-error" class="error oculto"></div>
    <div class="acciones">${acciones}</div>`;
  cont.querySelectorAll('[data-estado]').forEach((b) => b.addEventListener('click', () => cambiarEstado(t, b.dataset.estado, b)));
}

async function cambiarEstado(t, estado, boton) {
  if (estado === 'Pendiente' && !confirm('¿Devolver el trabajo? Volverá a avisarse a todos los técnicos.')) return;
  const cuerpo = { estado };
  const obs = $('#obs');
  if (estado === 'Completado' && obs) cuerpo.observaciones = obs.value;
  boton.disabled = true;
  try {
    const r = await C.api('POST', `/api/trabajos/${t.id}/estado`, cuerpo);
    if (nativo) try { nativo.quitarAviso(t.id); } catch { /* */ }
    const textos = { Aprobado: 'Trabajo aceptado. Lo tienes en «Mis trabajos».', 'En progreso': 'Trabajo empezado. Hora de inicio guardada.',
      'En pausa': 'Trabajo en pausa. El tiempo no cuenta hasta que lo reanudes.', Completado: 'Trabajo completado. ¡Gracias!', Pendiente: 'Trabajo devuelto.' };
    let txt = estado === 'En progreso' && t.estado === 'En pausa' ? 'Trabajo reanudado.' : textos[estado];
    // Si tenía otro trabajo en progreso, el servidor lo ha puesto en pausa
    const pausados = ((r && r.pausados) || []).map((id) => mios.find((x) => x.id === id)).filter(Boolean);
    if (pausados.length) txt += ` «${pausados.map((x) => x.ubicacion).join('», «')}» queda en pausa.`;
    C.toast(txt, pausados.length ? 6000 : 3500);
    if (estado === 'Aprobado') pestana = 'mios';
    if (estado === 'Completado' || estado === 'Pendiente') { location.hash = ''; }
    await cargar();
    marcarPestana();
  } catch (e) {
    const err = $('#det-error');
    err.textContent = e.message;
    err.classList.remove('oculto');
    boton.disabled = false;
    cargar();
  }
}

// ------------------------------------------------------------ Navegación
function marcarPestana() {
  document.querySelectorAll('#pestanas button').forEach((b) => b.classList.toggle('activa', b.dataset.tab === pestana));
}
document.querySelectorAll('#pestanas button').forEach((b) =>
  b.addEventListener('click', () => {
    pestana = b.dataset.tab;
    marcarPestana();
    if (location.hash) location.hash = ''; else router();
  })
);
$('#btn-volver').addEventListener('click', () => history.length > 1 ? history.back() : (location.hash = ''));

function router() {
  const m = location.hash.match(/^#\/trabajo\/(\d+)/);
  detalleId = m ? Number(m[1]) : null;
  $('#v-lista').classList.toggle('oculto', !!detalleId);
  $('#v-detalle').classList.toggle('oculto', !detalleId);
  $('#btn-volver').classList.toggle('oculto', !detalleId);
  window.scrollTo(0, 0);
  if (detalleId) {
    $('#v-detalle').innerHTML = '<div class="vacio">Cargando…</div>';
    pintarDetalle();
  } else pintarLista();
}
window.addEventListener('hashchange', () => { if (C.sesion()) router(); });

// La app nativa usa esto para saber si puede manejar el botón "atrás"
window.puedeVolver = () => !!detalleId;
window.volver = () => { location.hash = ''; };

iniciar();
