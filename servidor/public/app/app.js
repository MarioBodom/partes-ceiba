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
    document.body.innerHTML = `<div class="login"><h1>${T('Sin conexión')}</h1><p>${C.esc(e.message)}</p>
      <button class="btn btn-primario btn-grande" onclick="location.reload()">${T('Reintentar')}</button></div>`;
    return;
  }
  $('#login-sub').textContent = `${T(config.departamento)} · ${config.nombreHotel}`;
  const sel = $('#login-nombre');
  for (const n of config.tecnicos) sel.insertAdjacentHTML('beforeend', `<option>${C.esc(n)}</option>`);
  if (nativo && nativo.cambiarServidor) {
    $('#v-login .login').insertAdjacentHTML('beforeend', `<p style="font-size:13px;color:var(--gris)"><span data-t>Servidor:</span> ${C.esc(location.host)}
      · <a href="#" id="cambiar-servidor" data-t>cambiar</a></p>`);
    Idioma.aplicar();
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
    err.textContent = T('Elige tu nombre de la lista');
    return err.classList.remove('oculto');
  }
  if (config.codigoTecnicos && !codigo) {
    err.textContent = T('Escribe el código del hotel');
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
  if (!confirm(s ? T('{n}, ¿cerrar sesión? Dejarás de recibir avisos de trabajos nuevos.', { n: s.nombre })
    : T('¿Cerrar sesión? Dejarás de recibir avisos de trabajos nuevos.'))) return;
  try { await C.api('POST', '/api/logout'); } catch { /* da igual */ }
  C.guardarSesion(null);
  if (nativo) nativo.sesionCerrada();
  if (rt) rt.cerrar();
  rt = null;
  location.hash = '';
  mostrar('v-login');
});

let enLinea = false;
function pintarConexion() {
  const el = $('#conexion');
  el.classList.toggle('mal', !enLinea);
  el.textContent = '● ' + (enLinea ? T('En línea') : T('Sin conexión'));
}

// Versión de la app Android que hay en el servidor, para avisar a quien tenga una más antigua
let ultimaApp = null;
async function mirarVersionApp() {
  if (!window.AndroidApp) return;
  try { ultimaApp = await C.api('GET', '/api/app'); } catch { return; }
  pintarAvisosApp();
}
function appAntigua() {
  if (!ultimaApp || !ultimaApp.versionName || !window.AndroidApp || !nativo.version) return false;
  const n = (v) => String(v).split('.').map(Number);
  const a = n(nativo.version()), b = n(ultimaApp.versionName);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
  return false;
}
// La app 1.2 no sabe descargar archivos: el botón va a otro puerto del servidor, que la app sí abre en
// el navegador (ver puertoNavegador en server.js). Por si no se abre, también se enseña la dirección.
function descargaApp12() {
  const boton = ultimaApp.puertoNavegador
    ? `<a class="btn" style="display:inline-block;margin-top:8px;text-decoration:none" href="http://${C.esc(location.hostname)}:${ultimaApp.puertoNavegador}/">${T('Descargar la versión nueva')}</a><br>` : '';
  return `<br>${boton}<small>${T('Si no se abre, escribe en Chrome:')} <b style="user-select:all">${C.esc(location.host)}/descargar</b></small>`;
}

function entrar(s) {
  mostrar('v-main');
  mirarVersionApp();
  if (nativo) {
    try { nativo.sesionIniciada(s.token, s.nombre); } catch { /* */ }
  }
  pintarAvisosApp();
  if (!rt) {
    rt = C.tiempoReal(alMensaje, (ok) => {
      enLinea = ok;
      pintarConexion();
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
    html = `<div class="aviso">${T('<b>Versión web.</b> Los trabajos nuevos aparecen solos mientras tengas esta pantalla abierta, pero <b>no llegan avisos con el iPhone bloqueado</b>: ábrela de vez en cuando para mirar.')}
      ${enPantallaInicio ? '' : '<br>' + T('Para tenerla como una app: pulsa <b>Compartir</b> (el cuadrado con la flecha) y luego <b>«Añadir a pantalla de inicio»</b>.')}</div>`;
  } else if (!nativo) {
    html = `<div class="aviso">${T('<b>Estás usando el navegador.</b> Aquí solo verás los trabajos mientras tengas esta página abierta. Para recibir avisos con el móvil bloqueado, instala la app Android.')}
      <br><a class="btn" style="display:inline-block;margin-top:8px;text-decoration:none" href="/descargar/">${T('Descargar la app')}</a></div>`;
  } else {
    try {
      if (appAntigua()) {
        // Desde la 1.3 se instala sola; en las anteriores hay que descargarla una vez
        html += nativo.actualizacionesPermitidas
          ? (nativo.actualizacionesPermitidas() ? `<div class="aviso">${T('<b>Hay una versión nueva de la app.</b> Se instalará sola al salir de la app. Si el móvil pregunta, pulsa «Actualizar».')}</div>` : '')
          : `<div class="aviso">${T('<b>Hay una versión nueva de la app.</b> Descárgala, abre el archivo y pulsa «Actualizar». No hace falta desinstalar nada, y las siguientes se instalarán solas.')}${descargaApp12()}
            <br><small>${T('Si la página no carga, apaga un momento los datos móviles.')}</small></div>`;
      }
      if (!nativo.notificacionesPermitidas()) {
        html += `<div class="aviso">${T('<b>Las notificaciones están desactivadas.</b> Sin ellas no te llegarán los trabajos nuevos.')}
          <br><button class="btn" data-n="notif">${T('Activar notificaciones')}</button></div>`;
      }
      if (nativo.bateriaOptimizada()) {
        html += `<div class="aviso">${T('<b>Ahorro de batería activo para esta app.</b> Puede cortar los avisos con el móvil bloqueado.')}
          <br><button class="btn" data-n="bateria">${T('Permitir avisos siempre')}</button></div>`;
      }
      // Desde la versión 1.3 la app se actualiza sola, pero Android pide permiso una vez
      if (nativo.actualizacionesPermitidas && !nativo.actualizacionesPermitidas()) {
        html += `<div class="aviso">${T('<b>Actualizaciones automáticas desactivadas.</b> Dale permiso a la app para instalar sus actualizaciones y no tendrás que volver a descargarla.')}
          <br><button class="btn" data-n="actualizar">${T('Permitir actualizaciones')}</button></div>`;
      }
    } catch { /* versión antigua de la app */ }
  }
  cont.innerHTML = html;
  cont.querySelectorAll('[data-n]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset.n === 'notif') nativo.pedirPermisoNotificaciones();
      if (b.dataset.n === 'bateria') nativo.pedirExcluirBateria();
      if (b.dataset.n === 'actualizar') nativo.pedirPermisoActualizar();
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
  alert(T('Tu sesión ha caducado. Vuelve a entrar.'));
  mostrar('v-login');
}

function alMensaje(msg) {
  if (msg.tipo === 'sesion_invalida' || msg.tipo === 'sesion_cerrada') return sesionCaducada();
  if (msg.tipo === 'nuevo' || msg.tipo === 'actualizado' || msg.tipo === 'eliminado') {
    if (msg.tipo === 'nuevo' && !nativo) C.toast(T('Nuevo trabajo: {u}', { u: msg.trabajo.ubicacion }));
    if (msg.tipo === 'actualizado' && detalleId === msg.trabajo.id && msg.trabajo.tecnico !== C.sesion().nombre && msg.trabajo.estado === 'Aprobado') {
      C.toast(T('Este trabajo lo ha cogido {t}', { t: msg.trabajo.tecnico }));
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
  return trabajo == null ? '' : `${t.pausado_en ? '⏸️' : '⏱️'} ${C.textoMin(trabajo)}`;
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
  return `<div class="tarjeta b-${est}${C.aMedias(t) ? ' a-medias' : ''}" data-id="${t.id}">
    <div class="fila"><span class="ubic">${C.esc(t.ubicacion)}</span><span class="${C.claseEstado(t.estado)}">${C.esc(T(t.estado))}</span></div>
    <div class="desc">${C.esc(t.descripcion)}</div>
    ${C.aMedias(t) ? `<div class="medias">${C.chipAMedias(t)} ${T('Lo empezó {t}', { t: C.esc(C.tecnicosDe(t).join(', ')) })}</div>` : ''}
    <div class="meta">${C.chipUrgencia(t, true)}<span>🕒 ${C.fecha(t.fecha)} ${C.hora(t.creado_en)}</span>${t.tipologia ? `<span class="chip">${C.esc(T(t.tipologia))}</span>` : ''}${C.chipRecurrente(t)}${C.chipFotos(t)}${quien}${crono(t)}</div>
  </div>`;
}

function pintarLista() {
  const cont = $('#v-lista');
  $('#titulo').textContent = pestana === 'pendientes' ? T('Trabajos pendientes') : T('Mis trabajos');
  let html = '';
  if (pestana === 'pendientes') {
    html = pendientes.length ? pendientes.map(tarjeta).join('') : `<div class="vacio">${T('No hay trabajos pendientes 👍<br>Te avisaremos cuando llegue uno nuevo.')}</div>`;
  } else {
    const abiertos = mios.filter((t) => t.estado !== 'Completado');
    const hechos = mios.filter((t) => t.estado === 'Completado');
    if (!mios.length) html = `<div class="vacio">${T('Aún no tienes trabajos asignados.<br>Acepta uno desde «Trabajos».')}</div>`;
    if (abiertos.length) html += `<div class="seccion-titulo">${T('Por hacer')}</div>` + abiertos.map(tarjeta).join('');
    if (hechos.length) html += `<div class="seccion-titulo">${T('Completados (últimos 7 días)')}</div>` + hechos.map(tarjeta).join('');
  }
  cont.innerHTML = html;
  cont.querySelectorAll('.tarjeta').forEach((el) => el.addEventListener('click', () => { location.hash = '#/trabajo/' + el.dataset.id; }));
}

// ------------------------------------------------------------ Observaciones (texto y fotos)
// El texto a medio escribir se guarda en el móvil: no se pierde al pausar, al llegar otro trabajo o al abrir la cámara.
const claveObs = (id) => 'partes_obs_' + id;
const borradorObs = (t) => { const b = localStorage.getItem(claveObs(t.id)); return b == null ? (t.observaciones || '') : b; };
let obsFotos = null;    // { id, sel, guardado } fotos del trabajo abierto
let pintado = '';       // lo que hay en pantalla, para no repintar mientras se escribe
const errorDetalle = (txt) => {
  const err = $('#det-error');
  if (!err) return;
  err.textContent = txt;
  err.classList.toggle('oculto', !txt);
  if (txt) err.scrollIntoView({ block: 'center' });
};
function fotosObs(t) {
  if (obsFotos && obsFotos.id === t.id) return obsFotos;
  const yo = { id: t.id, guardado: Promise.resolve() };
  yo.sel = C.selectorFotos(t.fotos_obs ? t.fotos_obs.split(',') : [], {
    max: config.maxFotos, camara: true, alError: errorDetalle,
    // Cada cambio se guarda ya en el trabajo, de uno en uno
    alCambiar() {
      yo.guardado = yo.guardado.then(() => C.api('POST', `/api/trabajos/${t.id}/fotos`, { fotos: yo.sel.actuales() })).then(() => true, (e) => { errorDetalle(e.message); return false; });
    },
  });
  obsFotos = yo;
  return yo;
}
/** Espera a que las fotos estén subidas y guardadas. false = alguna ha fallado (el aviso ya se ve). */
async function fotosListas(boton) {
  if (!obsFotos) return true;
  const { sel } = obsFotos, antes = sel.total(), txt = boton.innerHTML;
  if (sel.subiendo()) boton.textContent = T('Subiendo las fotos…');
  const ids = await sel.ids();
  const guardadas = await obsFotos.guardado;
  boton.innerHTML = txt;
  return ids.length === antes && guardadas !== false;
}
// La app Android anterior a la 1.4 no sabe elegir archivos
const puedeFotos = () => !window.AndroidApp || !!nativo.fotos;

// Ventana sobre la pantalla. alPulsar(valor del botón, ventana) puede devolver false para no cerrarla.
let cerrarVentana = null;
function ventana(titulo, html, botones, alPulsar) {
  if (cerrarVentana) cerrarVentana();
  const el = document.createElement('div');
  el.className = 'ventana';
  el.innerHTML = `<div class="ventana-caja" role="dialog" aria-modal="true" aria-label="${titulo}"><h2>${titulo}</h2>${html}<div class="acciones">${botones
    .map(([v, txt, cls]) => `<button class="btn ${cls}" data-v="${v}">${txt}</button>`).join('')}</div></div>`;
  cerrarVentana = () => { el.remove(); cerrarVentana = null; };
  el.addEventListener('click', (e) => {
    if (e.target === el) return cerrarVentana();
    const b = e.target.closest('[data-v]');
    if (b && alPulsar(b.dataset.v, el) !== false && el.isConnected) cerrarVentana();
  });
  document.body.appendChild(el);
  return el;
}

/** Observaciones obligatorias: sin nada escrito, se pregunta si se rellenan o está todo OK */
function completar(t, boton) {
  const obs = $('#obs').value.trim();
  if (obs) return cambiarEstado(t, 'Completado', boton, obs);
  ventana(T('No has escrito observaciones'), `<p>${T('¿Hay algún desperfecto o algo que contar de este trabajo?')}</p>`, [
    ['ok', `👍 ${T('Está todo OK')}`, 'btn-verde btn-grande'],
    ['escribir', `✏️ ${T('Escribir observaciones')}`, 'btn-grande'],
  ], (v) => {
    if (v === 'ok') { cambiarEstado(t, 'Completado', boton, C.TODO_OK); return; }
    cerrarVentana();
    $('#obs').focus();  // dentro del toque, para que salga el teclado
    $('#obs').scrollIntoView({ block: 'center' });
  });
}
/** No se puede terminar: vuelve el primero de la lista para que lo siga otro, con una nota de lo que falta */
function soltar(t, boton) {
  const el = ventana(T('Dejarlo para otro técnico'), `<p>${T('El trabajo vuelve el primero de la lista, con tu nota y tus fotos, para que otro lo termine.')}</p>
    <div class="campo"><label for="nota">${T('¿Qué has hecho y qué falta?')}</label><textarea id="nota" maxlength="2000">${C.esc($('#obs').value)}</textarea></div>
    <div class="error oculto">${T('Escribe qué has hecho y qué falta, para quien lo siga')}</div>`, [
    ['si', `🔁 ${T('Dejarlo en la lista')}`, 'btn-pausa btn-grande'],
    ['no', T('Cancelar'), ''],
  ], (v, caja) => {
    if (v !== 'si') return;
    const nota = caja.querySelector('#nota').value.trim();
    if (!nota) { caja.querySelector('.error').classList.remove('oculto'); caja.querySelector('#nota').focus(); return false; }
    localStorage.setItem(claveObs(t.id), nota);  // por si falla el envío
    $('#obs').value = nota;
    cambiarEstado(t, 'Pendiente', boton, nota);
  });
  el.querySelector('#nota').focus();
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
  if (detalleId !== t.id) return;  // ya se ha abierto otro
  detalleT = t;
  const yo = C.sesion().nombre;
  const esMio = t.tecnico === yo;
  const empezado = esMio && (t.estado === 'En progreso' || t.estado === 'En pausa');
  const firma = JSON.stringify([t, yo, Idioma.actual]);
  if (empezado && firma === pintado && $('#obs')) return;
  pintado = firma;
  if (!empezado) obsFotos = null;
  $('#titulo').textContent = T('Trabajo #{id}', { id: t.id });
  const tecnico = t.tecnico ? [t.tecnico, t.tecnico2].filter(Boolean).join(' + ') : T('Sin asignar');
  let acciones = '';
  const bloqueObs = empezado ? `<div class="campo"><label for="obs">${T('Observaciones')}</label>
      <textarea id="obs" maxlength="2000" placeholder="${T('Desperfectos, material usado, incidencias…')}">${C.esc(borradorObs(t))}</textarea>
      ${puedeFotos() ? '<div id="obs-fotos"></div>' : `<p class="nota-pausa">${T('Para añadir fotos hace falta la versión nueva de la app.')}</p>`}</div>` : '';
  const botonSoltar = `<button class="btn btn-naranja" data-soltar>🔁 ${T('No puedo terminarlo: dejarlo para otro')}</button>`;
  if (t.estado === 'Pendiente') {
    acciones = `<button class="btn btn-primario btn-grande" data-estado="Aprobado">✋ ${C.aMedias(t) ? T('Aceptar y continuarlo') : T('Aceptar este trabajo')}</button>`;
  } else if (esMio && t.estado === 'Aprobado') {
    acciones = `<button class="btn btn-azul btn-grande" data-estado="En progreso">▶ ${t.hora_inicio ? T('Continuar el trabajo') : T('Empezar (En progreso)')}</button>
      <button class="btn btn-rojo" data-estado="Pendiente">${T('Devolver (no puedo hacerlo)')}</button>`;
  } else if (esMio && t.estado === 'En progreso') {
    acciones = `${bloqueObs}
      <button class="btn btn-verde btn-grande" data-completar>✔ ${T('Marcar como completado')}</button>
      <button class="btn btn-naranja" data-estado="En pausa">⏸️ ${T('Pausar (sale algo urgente)')}</button>
      ${botonSoltar}
      <p class="nota-pausa">${T('Mientras está en pausa no cuenta el tiempo.')}</p>`;
  } else if (esMio && t.estado === 'En pausa') {
    acciones = `<button class="btn btn-azul btn-grande" data-estado="En progreso">▶ ${T('Reanudar el trabajo')}</button>
      <p class="nota-pausa">${T('En pausa desde las {h}. El tiempo no cuenta hasta que lo reanudes.', { h: C.hora(t.pausado_en) })}</p>
      ${bloqueObs}${botonSoltar}`;
  } else if (!esMio && t.estado !== 'Completado') {
    acciones = `<div class="vacio" style="padding:8px">${T('Este trabajo lo tiene {t}.', { t: C.esc(t.tecnico) })}</div>`;
  }
  const turno = t.turno ? T(' · turno de {t}', { t: C.esc(T(t.turno)) }) : '';
  const datos = [
    ['Ubicación', `<div class="val grande">${C.esc(t.ubicacion)}</div>`],
    ['Fecha', `<div class="val">${T('{f} · creado a las {h}', { f: C.fecha(t.fecha), h: C.hora(t.creado_en) })}${turno}</div>`],
    ['Técnico', `<div class="val">${C.esc(tecnico)}</div>`],
    ['Estado', `<div class="val"><span class="${C.claseEstado(t.estado)}">${C.esc(T(t.estado))}</span> ${C.chipAMedias(t)} ${C.chipRecurrente(t)}</div>`],
    ...(t.urgencia ? [['Urgencia', `<div class="val">${C.chipUrgencia(t)}</div>`]] : []),
    ['Descripción', `<div class="val">${C.esc(t.descripcion)}</div>`],
  ];
  if (t.fotos) datos.push(['Fotos', C.miniaturas(t.fotos)]);
  if (t.tipologia) datos.push(['Tipología', `<div class="val">${C.esc(T(t.tipologia))}</div>`]);
  if (t.hora_inicio) datos.push(['Hora inicio', `<div class="val">${C.fechaHora(t.hora_inicio)}</div>`]);
  if (t.hora_fin) datos.push(['Hora final', `<div class="val">${C.fechaHora(t.hora_fin)}</div>`]);
  if (t.hora_inicio) {
    const { pausa } = C.tiempos(t);
    const pausas = t.pausas ? ` · ${t.pausas === 1 ? T('1 pausa') : T('{n} pausas', { n: t.pausas })} (${C.textoMin(pausa)})` : '';
    datos.push(['Tiempo trabajado', `<div class="val"><b data-crono="${t.id}">${textoCrono(t)}</b>${pausas}</div>`]);
  }
  if ((t.observaciones || t.fotos_obs) && !empezado) {
    datos.push(['Observaciones', `<div class="val">${C.esc(C.textoObs(t.observaciones))}</div>${t.fotos_obs ? C.miniaturas(t.fotos_obs) : ''}`]);
  }

  const escribiendo = document.activeElement && document.activeElement.id === 'obs' ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  cont.innerHTML = `${C.htmlRelevos(t)}<div class="bloque">${datos.map(([e, v]) => `<div class="dato"><div class="etq">${T(e)}</div>${v}</div>`).join('')}</div>
    <div id="det-error" class="error oculto"></div>
    <div class="acciones">${acciones}</div>`;
  const obs = $('#obs');
  if (obs) {
    obs.addEventListener('input', () => localStorage.setItem(claveObs(t.id), obs.value));
    if (escribiendo) { obs.focus({ preventScroll: true }); obs.setSelectionRange(...escribiendo); }
    if ($('#obs-fotos')) { const { sel } = fotosObs(t); sel.pintar(); $('#obs-fotos').append(sel.el); }
  }
  cont.querySelectorAll('[data-completar]').forEach((b) => b.addEventListener('click', () => completar(t, b)));
  cont.querySelectorAll('[data-soltar]').forEach((b) => b.addEventListener('click', () => soltar(t, b)));
  cont.querySelectorAll('[data-estado]').forEach((b) => b.addEventListener('click', () => cambiarEstado(t, b.dataset.estado, b)));
}

async function cambiarEstado(t, estado, boton, observaciones) {
  if (estado === 'Pendiente' && !observaciones && !confirm(T('¿Devolver el trabajo? Volverá a avisarse a todos los técnicos.'))) return;
  const cuerpo = { estado };
  if (observaciones) cuerpo.observaciones = observaciones;
  boton.disabled = true;
  try {
    if (observaciones && !await fotosListas(boton)) { boton.disabled = false; return; }
    const r = await C.api('POST', `/api/trabajos/${t.id}/estado`, cuerpo);
    if (nativo) try { nativo.quitarAviso(t.id); } catch { /* */ }
    const textos = { Aprobado: 'Trabajo aceptado. Lo tienes en «Mis trabajos».', 'En progreso': 'Trabajo empezado. Hora de inicio guardada.',
      'En pausa': 'Trabajo en pausa. El tiempo no cuenta hasta que lo reanudes.', Completado: 'Trabajo completado. ¡Gracias!', Pendiente: 'Trabajo devuelto.' };
    if (observaciones) localStorage.removeItem(claveObs(t.id));
    let txt = T(estado === 'En progreso' && t.hora_inicio ? 'Trabajo reanudado.'
      : estado === 'Pendiente' && observaciones ? 'Trabajo dejado en la lista, el primero, para que otro lo termine.' : textos[estado]);
    // Si tenía otro trabajo en progreso, el servidor lo ha puesto en pausa
    const pausados = ((r && r.pausados) || []).map((id) => mios.find((x) => x.id === id)).filter(Boolean);
    if (pausados.length) txt += ' ' + T('«{u}» queda en pausa.', { u: pausados.map((x) => x.ubicacion).join('», «') });
    C.toast(txt, pausados.length ? 6000 : 3500);
    if (estado === 'Aprobado') pestana = 'mios';
    if (estado === 'Completado' || estado === 'Pendiente') { location.hash = ''; }
    await cargar();
    marcarPestana();
  } catch (e) {
    errorDetalle(e.message);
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
  C.cerrarVisor();
  if (cerrarVentana) cerrarVentana();
  pintado = '';
  const m = location.hash.match(/^#\/trabajo\/(\d+)/);
  detalleId = m ? Number(m[1]) : null;
  $('#v-lista').classList.toggle('oculto', !!detalleId);
  $('#v-detalle').classList.toggle('oculto', !detalleId);
  $('#btn-volver').classList.toggle('oculto', !detalleId);
  window.scrollTo(0, 0);
  if (detalleId) {
    $('#v-detalle').innerHTML = `<div class="vacio">${T('Cargando…')}</div>`;
    pintarDetalle();
  } else pintarLista();
}
window.addEventListener('hashchange', () => { if (C.sesion()) router(); });

// ------------------------------------------------------------ Idioma (español / portugués)
function avisarIdiomaNativo() {
  if (nativo && nativo.cambiarIdioma) try { nativo.cambiarIdioma(Idioma.actual); } catch { /* app antigua */ }
}
function pintarBotonesIdioma() {
  const otro = Idioma.actual === 'pt' ? 'es' : 'pt';
  $('#btn-idioma').textContent = otro.toUpperCase();
  $('#btn-idioma').title = otro === 'pt' ? 'Mudar para português' : 'Cambiar a español';
  document.querySelectorAll('[data-idioma]').forEach((b) => b.classList.toggle('activa', b.dataset.idioma === Idioma.actual));
}
$('#btn-idioma').addEventListener('click', () => Idioma.cambiar(Idioma.actual === 'pt' ? 'es' : 'pt'));
document.querySelectorAll('[data-idioma]').forEach((b) => b.addEventListener('click', () => Idioma.cambiar(b.dataset.idioma)));
Idioma.alCambiar(() => {
  pintarBotonesIdioma();
  avisarIdiomaNativo();
  if (config) $('#login-sub').textContent = `${T(config.departamento)} · ${config.nombreHotel}`;
  if (!$('#v-main').classList.contains('oculto')) { pintarConexion(); pintarAvisosApp(); router(); }
});
Idioma.aplicar();
pintarBotonesIdioma();
avisarIdiomaNativo();

// La app nativa usa esto para saber si puede manejar el botón "atrás"
window.puedeVolver = () => C.visorAbierto() || !!cerrarVentana || !!detalleId;
window.volver = () => { if (C.visorAbierto()) C.cerrarVisor(); else if (cerrarVentana) cerrarVentana(); else location.hash = ''; };

iniciar();
