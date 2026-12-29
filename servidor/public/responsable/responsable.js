/* Web del responsable de mantenimiento */
'use strict';

const $ = (s) => document.querySelector(s);
const C = Comun;

let config = null;
let trabajos = [];
let filtroEstado = '';
let rt = null;
let resaltar = new Set();
let yo = null;            // sesión actual: { nombre, admin }

function mostrar(id) {
  for (const v of ['v-login', 'v-main']) $('#' + v).classList.toggle('oculto', v !== id);
}

async function iniciar() {
  try {
    config = await C.api('GET', '/api/config');
  } catch (e) {
    document.body.innerHTML = `<div class="login"><h1>${T('Sin conexión')}</h1><p>${C.esc(e.message)}</p>
      <button class="btn btn-primario btn-grande" onclick="location.reload()">${T('Reintentar')}</button></div>`;
    return;
  }
  pintarTitulo();
  $('#login-nombre').innerHTML = config.responsables.map((n) => `<option>${C.esc(n)}</option>`).join('');
  $('#f-tecnico').insertAdjacentHTML('beforeend', config.tecnicos.map((n) => `<option>${C.esc(n)}</option>`).join(''));
  const s = C.sesion();
  if (s && s.rol === 'responsable') {
    try {
      const info = await C.api('GET', '/api/sesion');  // trae si es administrador
      return entrar({ ...s, ...info });
    } catch (e) {
      if (!e.sinConexion) C.guardarSesion(null);
    }
  }
  mostrar('v-login');
  $('#login-pin').focus();
}

function pintarTitulo() {
  const t = T('Partes de {d} · {h}', { d: T(config.departamento), h: config.nombreHotel });
  document.title = t;
  $('#titulo').textContent = t;
}

async function login() {
  const err = $('#login-error');
  err.classList.add('oculto');
  try {
    const s = await C.api('POST', '/api/login', { rol: 'responsable', nombre: $('#login-nombre').value, pin: $('#login-pin').value });
    C.guardarSesion(s);
    entrar(s);
  } catch (e) {
    err.textContent = e.message;
    err.classList.remove('oculto');
  }
}
$('#login-entrar').addEventListener('click', login);
$('#login-pin').addEventListener('keydown', (e) => { if (e.key === 'Enter') login(); });

$('#btn-salir').addEventListener('click', async () => {
  if (!confirm(T('¿Cerrar sesión?'))) return;
  try { await C.api('POST', '/api/logout'); } catch { /* */ }
  C.guardarSesion(null);
  if (rt) rt.cerrar();
  rt = null;
  $('#login-pin').value = '';
  mostrar('v-login');
});

let enLinea = false;
function pintarConexion() {
  const el = $('#conexion');
  el.classList.toggle('mal', !enLinea);
  el.textContent = '● ' + (enLinea ? T('En línea') : T('Sin conexión con el servidor'));
}

// Nombre en la cabecera; el administrador lleva su etiqueta
function pintarQuien() {
  if (!yo) return;
  $('#quien').innerHTML = C.esc(yo.nombre) + (yo.admin ? ` <span class="chip-admin">${T('Administrador')}</span>` : '');
}

function entrar(s) {
  yo = { nombre: s.nombre, admin: !!s.admin };
  pintarQuien();
  // Exportar a Excel y programar tareas recurrentes, solo el administrador
  for (const b of ['#btn-exportar', '#btn-recurrentes']) $(b).classList.toggle('oculto', !yo.admin);
  mostrar('v-main');
  if (!rt) {
    rt = C.tiempoReal(alMensaje, (ok) => {
      enLinea = ok;
      pintarConexion();
      if (ok) { cargar(); cargarPredet(); }
    });
  }
  cargar();
  cargarPredet();
}

// ------------------------------------------------------------ Tiempo real
let tRecarga = null;
function alMensaje(msg) {
  if (msg.tipo === 'sesion_invalida' || msg.tipo === 'sesion_cerrada') {
    C.guardarSesion(null);
    if (rt) rt.cerrar();
    rt = null;
    return mostrar('v-login');
  }
  if (msg.tipo === 'hola' && msg.conectados) pintarConectados(msg.conectados);
  if (msg.tipo === 'conectados') pintarConectados(msg.lista);
  if (msg.tipo === 'predeterminados') cargarPredet();
  if (msg.tipo === 'recurrentes' && alCambiarRecur) alCambiarRecur();
  if (msg.tipo === 'actualizado') {
    const t = msg.trabajo;
    const antes = trabajos.find((x) => x.id === t.id);
    if (antes && antes.estado !== t.estado) {
      const txt = { Aprobado: '{t} ha aceptado: {u}', 'En progreso': antes.hora_inicio ? '{t} ha reanudado: {u}' : '{t} ha empezado: {u}',
        'En pausa': '{t} ha pausado: {u}', Completado: '{t} ha completado: {u}' }[t.estado];
      if (txt) C.toast(T(txt, { t: t.tecnico, u: t.ubicacion }));
    }
    resaltar.add(t.id);
  }
  if (msg.tipo === 'nuevo') {
    const t = msg.trabajo, antes = trabajos.find((x) => x.id === t.id);
    if (antes && antes.estado !== 'Pendiente' && t.pausado_en) C.toast(T('{t} lo ha dejado a medias para otro: {u}', { t: antes.tecnico, u: t.ubicacion }), 6000);
    resaltar.add(t.id);
  }
  if (['nuevo', 'actualizado', 'eliminado'].includes(msg.tipo)) {
    clearTimeout(tRecarga);
    tRecarga = setTimeout(cargar, 200);
  }
}

let ultimosConectados = [];
function pintarConectados(lista) {
  ultimosConectados = lista;
  const conAvisos = lista.filter((x) => x.avisos).length;
  $('#conectados').innerHTML = `<b>${T('Técnicos que reciben avisos ahora ({n}):', { n: conAvisos })}</b>` +
    lista.map((x) => {
      const cls = x.avisos ? 'si' : x.web ? 'web' : '';
      const tit = T(x.avisos ? 'Sesión iniciada en la app: recibe avisos' : x.web ? 'Solo en el navegador: no recibe avisos con el móvil bloqueado' : 'Sin sesión iniciada o fuera de la red');
      return `<span title="${tit}"><span class="punto ${cls}"></span>${C.esc(x.nombre)}</span>`;
    }).join('') +
    `<span style="color:var(--gris);font-size:12px;margin-left:auto">${T('🟢 app con avisos · 🟡 solo navegador · ⚪ desconectado')}</span>`;
}

// ------------------------------------------------------------ Filtros y carga
function rangoFechas() {
  const p = $('#f-periodo').value;
  const hoy = C.hoy();
  if (p === 'hoy') return { desde: hoy, hasta: hoy, abiertos: true };
  if (p === '7') return { desde: C.haceDias(6), hasta: hoy };
  if (p === '30') return { desde: C.haceDias(29), hasta: hoy };
  if (p === 'mes') return { desde: hoy.slice(0, 8) + '01', hasta: hoy };
  return { desde: $('#f-desde').value || hoy, hasta: $('#f-hasta').value || hoy };
}
$('#f-periodo').addEventListener('change', () => {
  const rango = $('#f-periodo').value === 'rango';
  $('#c-desde').classList.toggle('oculto', !rango);
  $('#c-hasta').classList.toggle('oculto', !rango);
  if (rango && !$('#f-desde').value) { $('#f-desde').value = C.haceDias(6); $('#f-hasta').value = C.hoy(); }
  cargar();
});
['#f-desde', '#f-hasta', '#f-tecnico', '#f-urgencia'].forEach((s) => $(s).addEventListener('change', cargar));

async function cargar() {
  const r = rangoFechas();
  const p = new URLSearchParams({ desde: r.desde, hasta: r.hasta });
  if (r.abiertos) p.set('incluirAbiertos', '1');
  if ($('#f-tecnico').value) p.set('tecnico', $('#f-tecnico').value);
  if ($('#f-urgencia').value) p.set('urgencia', $('#f-urgencia').value);
  try {
    trabajos = await C.api('GET', '/api/trabajos?' + p);
    pintar();
  } catch (e) {
    if (e.status === 401) { C.guardarSesion(null); return mostrar('v-login'); }
    C.toast(e.message);
  }
}

// Duración = tiempo trabajado sin contar las pausas. La de los trabajos abiertos va contando sola.
function celdaDuracion(t) {
  const { trabajo, pausa } = C.tiempos(t);
  if (trabajo == null) return '';
  const icono = t.pausado_en ? '⏸️ ' : t.estado === 'En progreso' ? '⏱️ ' : '';
  return `${icono}${C.textoMin(trabajo)}${pausa >= 60000 ? `<br><small class="en-pausa">${T('+ {m} en pausa', { m: C.textoMin(pausa) })}</small>` : ''}`;
}
function pintarTiempos() {
  let total = 0, pausas = 0;
  for (const t of listaVisible()) {
    const { trabajo, pausa } = C.tiempos(t, $('#f-tecnico').value);
    total += trabajo || 0;
    pausas += pausa;
  }
  const caja = $('#caja-tiempo');
  if (caja) caja.innerHTML = `<div class="n">${C.textoMin(total).replace(' min', '<small> min</small>')}</div>
    <div class="t">${T('Tiempo trabajado')}${pausas >= 60000 ? ' · ' + T('{m} en pausa', { m: C.textoMin(pausas) }) : ''}</div>`;
  document.querySelectorAll('#tabla td[data-dur]').forEach((td) => {
    const t = trabajos.find((x) => x.id === Number(td.dataset.dur));
    if (t) td.innerHTML = celdaDuracion(t);
  });
}
setInterval(() => { if (trabajos.some((t) => t.hora_inicio && !t.hora_fin)) pintarTiempos(); }, 30000);
// Observaciones en la lista: lo que dejó cada técnico que lo soltó a medias y las finales, con sus fotos
function notas(t) {
  const linea = (quien, txt, ids) => `<br><small style="color:var(--gris)">${quien} ${C.esc(txt)}</small>${ids ? ` <button class="ver-fotos" data-fotos="${ids}" title="${T('Ver las fotos')}">${C.chipFotos({ fotos: ids })}</button>` : ''}`;
  return C.relevosDe(t).map((r) => linea(`🔁 ${C.esc(r.tecnico)}:`, C.textoObs(r.nota), r.fotos)).join('')
    + (t.observaciones || t.fotos_obs ? linea(T('Obs.:'), C.textoObs(t.observaciones), t.fotos_obs) : '');
}
function celdaTecnico(t) {
  const ahora = [t.tecnico, t.tecnico2].filter(Boolean);
  const antes = C.tecnicosDe(t).filter((n) => !ahora.includes(n));
  return C.esc(ahora.join(' / ')) + (antes.length ? `${ahora.length ? '<br>' : ''}<small style="color:var(--gris)">${T('antes: {t}', { t: C.esc(antes.join(', ')) })}</small>` : '');
}
const listaVisible = () => (filtroEstado ? trabajos.filter((t) => t.estado === filtroEstado) : trabajos);

function pintar() {
  const cuenta = { '': trabajos.length };
  for (const e of config.estados) cuenta[e] = trabajos.filter((t) => t.estado === e).length;
  $('#resumen').innerHTML = [['', 'Todos'], ...config.estados.map((e) => [e, e])]
    .map(([e, t]) => `<div class="caja ${filtroEstado === e ? 'sel' : ''}" data-e="${e}"><div class="n">${cuenta[e]}</div><div class="t">${e ? `<span class="${C.claseEstado(e)}">${T(t)}</span>` : T(t)}</div></div>`)
    .join('') + `<div class="caja caja-tiempo" id="caja-tiempo" title="${T('Suma del tiempo trabajado (sin pausas) de los trabajos de la lista')}"></div>`;
  $('#resumen').querySelectorAll('.caja[data-e]').forEach((el) => el.addEventListener('click', () => { filtroEstado = el.dataset.e; pintar(); }));

  const lista = listaVisible();
  $('#tabla').innerHTML = lista.map((t) => `
    <tr data-id="${t.id}" class="${resaltar.has(t.id) ? 'nuevo-resaltado' : ''}">
      <td class="c-id">${t.id}</td>
      <td data-l="${T('Fecha')}">${C.fecha(t.fecha)}<br><small style="color:var(--gris)">${C.hora(t.creado_en)}</small></td>
      <td data-l="${T('Turno')}">${C.esc(t.turno ? T(t.turno) : '')}</td>
      <td class="c-ubic"><b>${C.esc(t.ubicacion)}</b></td>
      <td class="desc" data-l="${T('Descripción')}">${C.esc(t.descripcion)}${t.fotos ? ` <button class="ver-fotos" data-fotos="${t.fotos}" title="${T('Ver las fotos')}">${C.chipFotos(t)}</button>` : ''}${notas(t)}</td>
      <td data-l="${T('Tipología')}">${C.esc(t.tipologia ? T(t.tipologia) : '')}</td>
      <td data-l="${T('Urgencia')}">${C.chipUrgencia(t)}</td>
      <td data-l="${T('Técnico')}">${celdaTecnico(t)}</td>
      <td class="c-estado"><span class="${C.claseEstado(t.estado)}">${C.esc(T(t.estado))}</span> ${C.chipAMedias(t)} ${C.chipRecurrente(t)}</td>
      <td data-l="${T('Inicio')}">${C.hora(t.hora_inicio)}</td>
      <td data-l="${T('Fin')}">${C.hora(t.hora_fin)}</td>
      <td data-l="${T('Duración')}" data-dur="${t.id}">${celdaDuracion(t)}</td>
    </tr>`).join('');
  resaltar = new Set();
  $('#vacio').classList.toggle('oculto', lista.length > 0);
  $('#tabla').querySelectorAll('tr').forEach((tr) => tr.addEventListener('click', (e) => {
    const f = e.target.closest('[data-fotos]');
    if (f) C.verFotos(f.dataset.fotos.split(','));
    else abrirEditar(Number(tr.dataset.id));
  }));
  pintarTiempos();
  $('#pie').textContent = T('Actualizado a las {h}. La lista se actualiza sola.', { h: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) });
}

$('#btn-exportar').addEventListener('click', () => {
  const r = rangoFechas();
  const s = C.sesion();
  location.href = `/api/exportar.xlsx?desde=${r.desde}&hasta=${r.hasta}&token=${encodeURIComponent(s.token)}`;
});

// ------------------------------------------------------------ Modales
function abrirModal(html, ancho = '') {
  $('#modal-contenido').innerHTML = html;
  $('#modal-contenido').style.maxWidth = ancho;
  $('#modal').classList.remove('oculto');
}
function cerrarModal() { $('#modal').classList.add('oculto'); }

// Fotos de un trabajo dentro de la ventana de crear o editar: se eligen, se arrastran o se pegan (Ctrl+V).
let selFotos = null;  // el de la ventana abierta
function selectorFotos(inicial) {
  selFotos = C.selectorFotos(inicial, { max: config.maxFotos, alError: errorModal });
  $('#m-fotos').append(selFotos.el);
}
const conFotos = () => selFotos && $('#m-fotos') && !$('#modal').classList.contains('oculto');
document.addEventListener('paste', (e) => {
  const a = conFotos() ? [...e.clipboardData.files] : [];
  if (a.length) { e.preventDefault(); selFotos.anadir(a); }
});
$('#modal').addEventListener('dragover', (e) => { if (conFotos()) { e.preventDefault(); $('#m-fotos').classList.add('soltar'); } });
$('#modal').addEventListener('dragleave', () => { if ($('#m-fotos')) $('#m-fotos').classList.remove('soltar'); });
$('#modal').addEventListener('drop', (e) => {
  if (!conFotos()) return;
  e.preventDefault();
  $('#m-fotos').classList.remove('soltar');
  selFotos.anadir([...e.dataTransfer.files]);
});
/** Lista de fotos al guardar. Si alguna no se pudo subir, no se guarda: el aviso ya está en la ventana. */
async function fotosParaGuardar(boton) {
  const txt = boton.textContent;
  const antes = selFotos.total();
  if (selFotos.subiendo()) boton.textContent = T('Subiendo las fotos…');
  const ids = await selFotos.ids();
  boton.textContent = txt;
  return ids.length < antes ? null : ids;
}
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') cerrarModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarModal(); });

// tr: traducir lo que se ve (tipologías, turnos, estados). El valor se queda en español.
const opciones = (lista, sel, vacio, tr) =>
  (vacio !== undefined ? `<option value="">${vacio}</option>` : '') +
  lista.map((x) => `<option value="${C.esc(x)}" ${x === sel ? 'selected' : ''}>${C.esc(tr ? T(x) : x)}</option>`).join('');
// Urgencia: tres botones. Sin «sel» (trabajos de antes de que existiera) no sale ninguno marcado.
const campoUrgencia = (sel) => `<fieldset class="rc-ops"><legend>${T('Urgencia')}</legend>${config.urgencias.map((u) =>
  `<label class="rc-op"><input type="radio" name="m-urg" value="${u}" ${u === sel ? 'checked' : ''}><span data-urg="${u}">${C.textoUrgencia(u)}</span></label>`).join('')}</fieldset>`;
const urgenciaElegida = () => (document.querySelector('input[name="m-urg"]:checked') || {}).value;
const URGENCIA_NUEVO = 'Media';
// Para trabajos antiguos: añade a la lista el técnico que ya tenía aunque ya no esté en config.json
const conActual = (lista, v) => (v && !lista.includes(v) ? [...lista, v] : lista);

// ------------------------------------------------------------ Trabajos predeterminados
// Lista común para todos los responsables. Se elige al crear un trabajo y rellena descripción y tipología.
let predet = [];
let sinTexto = Parecidos.SINONIMOS_DEFECTO;
let comp = Parecidos.crear(sinTexto);   // compara nombres para avisar de repetidos
let alCambiarPredet = null;             // repinta la pantalla de gestionar si está abierta
const predPorId = (id) => predet.find((p) => p.id === Number(id));
const usosTxt = (n) => (n === 1 ? T('1 uso') : T('{n} usos', { n }));
// Quién puede añadir predeterminados (para el aviso a los demás responsables)
const nombresAdmin = () => (config.administradores && config.administradores.length ? config.administradores.join(T(' o ')) : T('el administrador'));

async function cargarPredet() {
  try {
    const r = await C.api('GET', '/api/predeterminados');
    predet = r.lista;
    sinTexto = r.sinonimos;
    comp = Parecidos.crear(sinTexto);
    if (alCambiarPredet) alCambiarPredet();
  } catch { /* sin conexión: se vuelve a cargar al reconectar */ }
}

function errorModal(txt) {
  const e = $('#m-error');
  if (!e) return;
  e.textContent = txt;
  e.classList.toggle('oculto', !txt);
}
const tarjetaParecido = (p) => `<div class="pd-par"><div class="t"><b>${C.esc(p.nombre)}</b> <span class="chip">${C.esc(p.tipologia ? T(p.tipologia) : T('Sin tipología'))}</span><small>${C.esc(p.descripcion)}</small></div>
  <button class="btn" data-usar="${p.id}">${T('Usar ese')}</button></div>`;
// Aviso al guardar uno: si ya existe (mismo nombre) no deja guardar; si se parece, pregunta
function pintarAviso(caja, boton, r, textoNormal) {
  if (r.mismo) {
    caja.className = 'pd-aviso mismo';
    caja.innerHTML = `<b>${T('Ya existe: es el mismo trabajo con otro nombre.')}</b>${tarjetaParecido(r.mismo)}`;
    boton.disabled = true;
    boton.textContent = textoNormal;
  } else if (r.parecidos.length) {
    caja.className = 'pd-aviso';
    caja.innerHTML = `<b>${T('Hay predeterminados parecidos. ¿Es alguno de estos?')}</b>${r.parecidos.map(tarjetaParecido).join('')}`;
    boton.disabled = false;
    boton.textContent = T('Crear igualmente');
  } else {
    caja.className = 'pd-aviso oculto';
    caja.innerHTML = '';
    boton.disabled = false;
    boton.textContent = textoNormal;
  }
}

$('#btn-nuevo').addEventListener('click', () => ventanaNuevo());

// Ventana "Nuevo trabajo". «antes» recupera lo escrito al volver de "Gestionar lista".
function ventanaNuevo(antes) {
  const ahora = new Date();
  const admin = !!(yo && yo.admin);  // solo el administrador crea y gestiona predeterminados
  let selId = null;
  alCambiarPredet = null;
  abrirModal(`
    <h2>${T('Nuevo trabajo')}</h2>
    <div id="m-error" class="error oculto"></div>
    <div class="campo pd-pred">
      <div class="pd-fila"><label for="m-pred">${T('Trabajo predeterminado')}</label>${admin ? `<button class="pd-link" id="pd-gest">${T('Gestionar lista')}</button>` : ''}</div>
      <div class="pd-combo">
        <input id="m-pred" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="pd-lista" placeholder="${T('Ninguno (trabajo normal). Escribe para buscar…')}">
        <button class="pd-x oculto" id="pd-x" aria-label="${T('Quitar el predeterminado')}">✕</button>
        <ul id="pd-lista" class="pd-lista oculto" role="listbox"></ul>
      </div>
      <small>${T('Opcional. Al elegir uno se rellenan la descripción y la tipología.')}</small>
    </div>
    <div class="campo"><label for="m-ubic">${T('Ubicación')}</label><input id="m-ubic" placeholder="${T('Ej.: 315, Piscina, Cocina…')}" maxlength="200"></div>
    <div class="dos">
      <div class="campo"><label>${T('Fecha')}</label><div class="fijo">${ahora.toLocaleDateString('es-ES')} ${ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} ${T('(automática)')}</div></div>
      <div class="campo"><label for="m-tipo">${T('Tipología')}</label><select id="m-tipo">${opciones(config.tipologias, '', T('— Sin indicar —'), true)}</select></div>
    </div>
    ${campoUrgencia(antes ? antes.urgencia : URGENCIA_NUEVO)}
    <div class="campo"><label for="m-desc">${T('Descripción')}</label><textarea id="m-desc" placeholder="${T('¿Qué hay que hacer?')}"></textarea></div>
    <div class="campo"><label>${T('Fotos')}</label><div id="m-fotos"></div></div>
    ${admin ? `<div class="pd-guardar">
      <button class="pd-sec" id="pd-g">☆ ${T('Guardar como predeterminado')}</button>
      <div class="pd-panel oculto" id="pd-gp">
        <p>${T('Se guardan la descripción y la tipología para usarlas otras veces. La ubicación se pone en cada trabajo.')}</p>
        <div class="campo"><label for="pd-gn">${T('Nombre en la lista')}</label><input id="pd-gn" maxlength="60"></div>
        <div id="pd-par" class="pd-aviso oculto"></div>
        <div class="botones"><button class="btn" id="pd-gc">${T('Cancelar')}</button><button class="btn btn-primario" id="pd-gs">${T('Guardar predeterminado')}</button></div>
      </div>
    </div>` : `<p class="pd-nota">${T('¿Falta un trabajo en la lista de predeterminados? Pídeselo a {n}.', { n: C.esc(nombresAdmin()) })}</p>`}
    <div class="botones">
      <button class="btn" id="m-cancelar">${T('Cancelar')}</button>
      <button class="btn btn-primario" id="m-guardar">${T('Guardar y avisar')}</button>
    </div>`);
  $('#m-cancelar').onclick = cerrarModal;
  selectorFotos(antes ? antes.fotos : []);
  const q = $('#m-pred');

  const relleno = (on) => {
    for (const id of ['#m-desc', '#m-tipo']) {
      const el = $(id);
      el.classList.remove('pd-relleno');
      if (on) { void el.offsetWidth; el.classList.add('pd-relleno'); }
    }
  };
  // Elegir (o quitar) un predeterminado: rellena o borra descripción y tipología
  function elegir(id) {
    const p = id ? predPorId(id) : null;
    selId = p ? p.id : null;
    $('#m-desc').value = p ? p.descripcion : '';
    $('#m-tipo').value = p ? (p.tipologia || '') : '';
    relleno(!!p);
    errorModal('');
    q.value = p ? p.nombre : '';
    $('#pd-x').classList.toggle('oculto', !p);
    cerrarLista();
    if (p) $('#m-ubic').focus();
  }

  // ----- Buscador
  let act = -1;
  function abrirLista() {
    const p = selId && predPorId(selId);
    const filtro = p && q.value === p.nombre ? '' : q.value;  // con uno elegido, al abrir se ven todos
    const items = predet.filter((x) => comp.coincide(x, filtro));
    let html = `<li class="ninguno" data-id="" role="option">${T('Ninguno (trabajo normal)')}</li>`;
    html += items.map((x) => `<li data-id="${x.id}" role="option"><b>${C.esc(x.nombre)}</b><span class="chip">${C.esc(x.tipologia ? T(x.tipologia) : '—')}</span><small>${usosTxt(x.usos)}</small></li>`).join('');
    if (!items.length) html += `<li class="nada">${predet.length ? T('No hay ninguno con «{q}».', { q: C.esc(filtro) }) : admin ? T('Aún no hay predeterminados. Se crean con «☆ Guardar como predeterminado».') : T('Aún no hay trabajos predeterminados.')}</li>`;
    $('#pd-lista').innerHTML = html;
    $('#pd-lista').classList.remove('oculto');
    q.setAttribute('aria-expanded', 'true');
    act = -1;
  }
  function cerrarLista() {
    const ul = $('#pd-lista');
    if (!ul) return;
    ul.classList.add('oculto');
    q.setAttribute('aria-expanded', 'false');
  }
  function marcar(i) {
    const lis = [...$('#pd-lista').querySelectorAll('li[data-id]')];
    if (!lis.length) return;
    act = (i + lis.length) % lis.length;
    lis.forEach((li, k) => li.classList.toggle('act', k === act));
    lis[act].scrollIntoView({ block: 'nearest' });
  }
  q.addEventListener('click', abrirLista);
  q.addEventListener('input', () => {
    if (!q.value.trim() && selId) return elegir(null);  // borrar el texto = volver a "ninguno"
    abrirLista();
  });
  q.addEventListener('blur', () => setTimeout(() => {
    if (!$('#m-pred')) return;
    cerrarLista();
    const p = selId && predPorId(selId);
    q.value = p ? p.nombre : '';
  }, 150));
  q.addEventListener('keydown', (e) => {
    const abierta = !$('#pd-lista').classList.contains('oculto');
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!abierta) abrirLista(); marcar(act + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(act - 1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const lis = [...$('#pd-lista').querySelectorAll('li[data-id]')];
      const li = lis[act >= 0 ? act : 1];
      if (li) elegir(li.dataset.id || null);
    } else if (e.key === 'Escape' && abierta) { e.stopPropagation(); cerrarLista(); }
  });
  $('#pd-lista').addEventListener('mousedown', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    e.preventDefault();
    elegir(li.dataset.id || null);
  });
  $('#pd-x').onclick = () => elegir(null);

  // ----- Guardar como predeterminado (con aviso de parecidos). Solo el administrador.
  if (admin) {
    const revisar = () => pintarAviso($('#pd-par'), $('#pd-gs'), comp.comprobar(predet, $('#pd-gn').value, $('#m-desc').value, null), T('Guardar predeterminado'));
    const cerrarPanel = () => { $('#pd-gp').classList.add('oculto'); $('#pd-g').classList.remove('oculto'); };
    $('#pd-g').onclick = () => {
      const d = $('#m-desc').value.trim();
      if (!d) return errorModal(T('Escribe primero la descripción para poder guardarla como predeterminado.'));
      errorModal('');
      const sel = selId && predPorId(selId);
      $('#pd-gn').value = sel ? sel.nombre : d.split(/[.\n:]/)[0].slice(0, 60);
      $('#pd-gp').classList.remove('oculto');
      $('#pd-g').classList.add('oculto');
      revisar();
      $('#pd-gn').focus();
      $('#pd-gn').select();
    };
    $('#pd-gn').addEventListener('input', revisar);
    $('#pd-par').addEventListener('click', (e) => {
      const b = e.target.closest('[data-usar]');
      if (!b) return;
      const p = predPorId(b.dataset.usar);
      cerrarPanel();
      if (p) {
        elegir(p.id);
        C.toast(T('Se usa el predeterminado que ya existía: «{n}».', { n: p.nombre }));
      }
    });
    $('#pd-gc').onclick = cerrarPanel;
    $('#pd-gs').onclick = async () => {
      const nombre = $('#pd-gn').value.trim();
      if (!nombre) return errorModal(T('Ponle un nombre para la lista.'));
      if (comp.comprobar(predet, nombre, '', null).mismo) return;
      const b = $('#pd-gs');
      b.disabled = true;
      try {
        const p = await C.api('POST', '/api/predeterminados', { nombre, tipologia: $('#m-tipo').value, descripcion: $('#m-desc').value });
        await cargarPredet();
        errorModal('');
        selId = p.id;
        q.value = p.nombre;
        $('#pd-x').classList.remove('oculto');
        cerrarPanel();
        const g = $('#pd-g');
        g.disabled = true;
        g.textContent = '★ ' + T('Guardado como predeterminado');
        C.toast(T('«{n}» ya está en la lista de trabajos predeterminados.', { n: p.nombre }));
      } catch (e) {
        errorModal(e.message);
        b.disabled = false;
      }
    };

    // ----- Gestionar lista: al volver se recupera lo escrito
    $('#pd-gest').onclick = () => {
      const estado = { selId, ubic: $('#m-ubic').value, desc: $('#m-desc').value, tipo: $('#m-tipo').value, urgencia: urgenciaElegida(), fotos: selFotos.actuales() };
      gestionarPredet(() => ventanaNuevo(estado));
    };
  }
  if (antes) {
    $('#m-ubic').value = antes.ubic;
    $('#m-desc').value = antes.desc;
    $('#m-tipo').value = antes.tipo;
    const p = antes.selId && predPorId(antes.selId);
    if (p) { selId = p.id; q.value = p.nombre; $('#pd-x').classList.remove('oculto'); }
    $('#m-ubic').focus();
  } else {
    q.focus();
  }

  $('#m-guardar').onclick = async () => {
    const b = $('#m-guardar');
    b.disabled = true;
    try {
      const fotos = await fotosParaGuardar(b);
      if (!fotos) { b.disabled = false; return; }
      await C.api('POST', '/api/trabajos', {
        ubicacion: $('#m-ubic').value, descripcion: $('#m-desc').value, tipologia: $('#m-tipo').value, urgencia: urgenciaElegida(),
        predeterminado: selId || undefined, fotos,
      });
      cerrarModal();
      C.toast(T('Trabajo creado. Se ha avisado a los técnicos con sesión iniciada.'));
      cargar();
    } catch (e) {
      errorModal(e.message);
      b.disabled = false;
    }
  };
}

// Pantalla "Gestionar predeterminados": buscar, nuevo, editar, borrar, juntar repetidos y sinónimos
function gestionarPredet(volver) {
  abrirModal(`
    <h2>${T('Trabajos predeterminados')}</h2>
    <p class="pd-sub">${T('Los comparten todos los responsables. Editar o borrar uno no cambia los trabajos que ya se crearon con él.')}</p>
    <div id="m-error" class="error oculto"></div>
    <div id="pd-rep"></div>
    <div class="pd-gbar"><input id="pd-gq" placeholder="${T('Buscar…')}" autocomplete="off" aria-label="${T('Buscar predeterminado')}"><button class="btn btn-primario" id="pd-gnuevo">+ ${T('Nuevo')}</button></div>
    <div id="pd-gform"></div>
    <ul class="pd-glista" id="pd-glista"></ul>
    <details class="pd-sin"><summary>${T('Sinónimos para detectar parecidos')}</summary>
      <p>${T('Una línea por grupo, con las palabras separadas por «=». Así «Revisar AC» y «Comprobar aire acondicionado» se reconocen como el mismo trabajo. Sirven en español y en portugués.')}</p>
      <textarea id="pd-sint" spellcheck="false" aria-label="${T('Sinónimos')}"></textarea>
      <div class="botones"><button class="btn" id="pd-sing">${T('Guardar sinónimos')}</button></div>
    </details>
    <div class="botones"><button class="btn btn-primario" id="pd-gvolver">${T('Volver')}</button></div>`, '760px');
  $('#pd-sint').value = sinTexto;
  $('#pd-gvolver').onclick = () => { alCambiarPredet = null; volver(); };
  $('#pd-gq').addEventListener('input', pintarLista);
  $('#pd-gnuevo').onclick = () => formulario(null);
  $('#pd-sing').onclick = async () => {
    try {
      await C.api('PUT', '/api/sinonimos', { texto: $('#pd-sint').value });
      await cargarPredet();
      C.toast(T('Sinónimos guardados.'));
    } catch (e) { errorModal(e.message); }
  };
  // Si cambia la lista (aquí u otro responsable), se repinta, salvo con un formulario abierto
  alCambiarPredet = () => {
    if (!$('#pd-glista')) { alCambiarPredet = null; return; }
    if (!document.querySelector('#pd-gform .pd-panel, .pd-gextra .pd-panel')) pintarTodo();
  };
  pintarTodo();
  $('#pd-gq').focus();

  function pintarTodo() { pintarRepetidos(); pintarLista(); }
  function pintarRepetidos() {
    const pares = comp.repetidos(predet);
    $('#pd-rep').innerHTML = pares.length ? `<div class="pd-rep"><b>${T('Posibles repetidos')}</b>${pares.slice(0, 4).map((x) =>
      `<div class="pd-par"><div class="t">${T('«{b}» parece el mismo trabajo que «{a}».', { a: C.esc(x.a.nombre), b: C.esc(x.b.nombre) })}<small>${T('Al juntarlos se queda «{a}», el más usado, y se le suman los {u} del otro.', { a: C.esc(x.a.nombre), u: usosTxt(x.b.usos) })}</small></div>
      <button class="btn" data-junta="${x.a.id}|${x.b.id}">${T('Juntar')}</button></div>`).join('')}</div>` : '';
    $('#pd-rep').querySelectorAll('[data-junta]').forEach((b) => {
      b.onclick = () => { const [a, z] = b.dataset.junta.split('|'); juntar(a, z); };
    });
  }
  function pintarLista() {
    const lista = predet.filter((p) => comp.coincide(p, $('#pd-gq').value));
    $('#pd-glista').innerHTML = lista.length ? lista.map((p) => `<li class="pd-gitem" id="pd-i-${p.id}">
      <div class="pd-gcab">
        <div class="pd-gtxt"><b>${C.esc(p.nombre)}</b> <span class="chip">${C.esc(p.tipologia ? T(p.tipologia) : T('Sin tipología'))}</span>
          <div class="d">${C.esc(p.descripcion)}</div>
          <small>${usosTxt(p.usos)} · ${p.ultimo_uso ? T('último {f}', { f: C.fecha(p.ultimo_uso) }) : T('aún sin usar')}</small></div>
        <div class="pd-gacc"><button class="btn" data-ed="${p.id}">${T('Editar')}</button><button class="btn" data-fu="${p.id}">${T('Juntar con…')}</button><button class="btn btn-rojo" data-bo="${p.id}">${T('Borrar')}</button></div>
      </div>
      <div class="pd-gextra"></div></li>`).join('')
      : `<li class="pd-gitem">${predet.length ? T('No hay ninguno con ese texto.') : T('Aún no hay trabajos predeterminados. Pulsa «+ Nuevo» o guárdalos al crear un trabajo.')}</li>`;
    $('#pd-glista').querySelectorAll('[data-ed]').forEach((b) => { b.onclick = () => formulario(b.dataset.ed); });
    $('#pd-glista').querySelectorAll('[data-bo]').forEach((b) => { b.onclick = () => borrar(b.dataset.bo); });
    $('#pd-glista').querySelectorAll('[data-fu]').forEach((b) => { b.onclick = () => panelJuntar(b.dataset.fu); });
  }
  const limpiarPaneles = () => {
    $('#pd-gform').innerHTML = '';
    document.querySelectorAll('.pd-gextra').forEach((x) => { x.innerHTML = ''; });
  };
  // Nuevo (id null) o editar
  function formulario(id) {
    const p = id ? predPorId(id) : null;
    limpiarPaneles();
    errorModal('');
    const donde = p ? $(`#pd-i-${p.id} .pd-gextra`) : $('#pd-gform');
    donde.innerHTML = `<div class="pd-panel">
      <div class="campo"><label for="pd-fn">${T('Nombre en la lista')}</label><input id="pd-fn" maxlength="60" value="${p ? C.esc(p.nombre) : ''}"></div>
      <div class="campo"><label for="pd-ft">${T('Tipología')}</label><select id="pd-ft">${opciones(config.tipologias, p ? p.tipologia : '', T('— Sin indicar —'), true)}</select></div>
      <div class="campo"><label for="pd-fd">${T('Descripción')}</label><textarea id="pd-fd">${p ? C.esc(p.descripcion) : ''}</textarea></div>
      <div id="pd-fpar" class="pd-aviso oculto"></div>
      <div class="botones"><button class="btn" id="pd-fc">${T('Cancelar')}</button><button class="btn btn-primario" id="pd-fs">${T('Guardar')}</button></div></div>`;
    const revisar = () => pintarAviso($('#pd-fpar'), $('#pd-fs'), comp.comprobar(predet, $('#pd-fn').value, $('#pd-fd').value, p ? p.id : null), T('Guardar'));
    $('#pd-fn').addEventListener('input', revisar);
    $('#pd-fd').addEventListener('input', revisar);
    $('#pd-fpar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-usar]');
      if (!b) return;
      donde.innerHTML = '';
      const li = $(`#pd-i-${b.dataset.usar}`);
      if (li) { li.scrollIntoView({ block: 'nearest' }); li.classList.remove('pd-relleno'); void li.offsetWidth; li.classList.add('pd-relleno'); }
      C.toast(T('No se ha creado otro: ese predeterminado ya existe.'));
    });
    $('#pd-fc').onclick = () => { donde.innerHTML = ''; };
    $('#pd-fs').onclick = async () => {
      const datos = { nombre: $('#pd-fn').value, tipologia: $('#pd-ft').value, descripcion: $('#pd-fd').value };
      const b = $('#pd-fs');
      b.disabled = true;
      try {
        await C.api(p ? 'PUT' : 'POST', p ? '/api/predeterminados/' + p.id : '/api/predeterminados', datos);
        limpiarPaneles();
        await cargarPredet();
        C.toast(p ? T('Predeterminado guardado.') : T('«{n}» añadido a la lista.', { n: datos.nombre.trim() }));
      } catch (e) {
        errorModal(e.message);
        b.disabled = false;
      }
    };
    revisar();
    $('#pd-fn').focus();
  }
  async function borrar(id) {
    const p = predPorId(id);
    if (!p) return;
    if (!confirm(T('¿Borrar «{n}»? Los trabajos que ya se crearon con él no cambian.', { n: p.nombre }))) return;
    try {
      await C.api('DELETE', '/api/predeterminados/' + p.id);
      limpiarPaneles();
      await cargarPredet();
      C.toast(T('Predeterminado borrado.'));
    } catch (e) { errorModal(e.message); }
  }
  function panelJuntar(id) {
    const p = predPorId(id);
    limpiarPaneles();
    errorModal('');
    const otros = predet.filter((x) => x.id !== p.id);
    if (!otros.length) return errorModal(T('No hay otro predeterminado con el que juntarlo.'));
    const donde = $(`#pd-i-${p.id} .pd-gextra`);
    donde.innerHTML = `<div class="pd-panel">
      <div class="campo"><label for="pd-jo">${T('Juntar «{n}» con', { n: C.esc(p.nombre) })}</label><select id="pd-jo">${otros.map((x) => `<option value="${x.id}">${C.esc(x.nombre)}</option>`).join('')}</select></div>
      <div class="pd-radios"><label><input type="radio" name="pd-jq" value="este" checked> ${T('Se queda «{n}»', { n: C.esc(p.nombre) })}</label><label><input type="radio" name="pd-jq" value="otro"> ${T('Se queda el que elijas arriba')}</label></div>
      <p>${T('El otro se borra y sus usos se suman al que se queda.')}</p>
      <div class="botones"><button class="btn" id="pd-jc">${T('Cancelar')}</button><button class="btn btn-primario" id="pd-js">${T('Juntar')}</button></div></div>`;
    $('#pd-jc').onclick = () => { donde.innerHTML = ''; };
    $('#pd-js').onclick = () => {
      const otro = $('#pd-jo').value;
      const quedaEste = document.querySelector('input[name="pd-jq"]:checked').value === 'este';
      juntar(quedaEste ? p.id : otro, quedaEste ? otro : p.id);
    };
  }
  async function juntar(queda, sale) {
    const a = predPorId(queda), b = predPorId(sale);
    if (!a || !b) return;
    if (!confirm(T('Se queda «{a}» y se borra «{b}». Sus {u} pasan a «{a}». ¿Juntar?', { a: a.nombre, b: b.nombre, u: usosTxt(b.usos) }))) return;
    try {
      await C.api('POST', `/api/predeterminados/${a.id}/juntar`, { con: b.id });
      limpiarPaneles();
      await cargarPredet();
      C.toast(T('Juntados en «{n}».', { n: a.nombre }));
    } catch (e) { errorModal(e.message); }
  }
}

// ------------------------------------------------------------ Tareas recurrentes (solo el administrador)
// Se configuran una vez y el servidor crea el trabajo cada vez que toca (ver recurrentes.js).
let alCambiarRecur = null;  // recarga la pantalla si está abierta
const turnosConHora = () => config.horasTurnos || [];
const enLista = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + T(' y ') + l.at(-1) : l.join(''));
function textoDias(p) {
  const cada = p.cada || 1;
  const dias = enLista(p.semana.map((n) => T(Recurrentes.DIAS[n - 1]).toLowerCase()));
  if (p.dias === 'semana') return p.semana.length === 7 ? T('Todos los días') : cada === 1 ? T('Cada semana: {d}', { d: dias }) : T('Cada {n} semanas: {d}', { n: cada, d: dias });
  if (p.dias === 'mes') {
    if (cada === 12) return T('Cada año, el {f}', { f: C.fecha(p.inicio).slice(0, 5) });
    return cada === 1 ? T('Cada mes, el día {n}', { n: p.diaMes }) : T('Cada {m} meses, el día {n}', { m: cada, n: p.diaMes });
  }
  return T('Todos los días');
}
function textoHoras(p) {
  if (p.hora) return p.hora;
  const ts = turnosConHora().filter((t) => p.turnos.includes(t.nombre));
  return T(ts.length > 1 ? 'Una vez por turno: {t}' : 'Turno: {t}', { t: enLista(ts.map((t) => `${T(t.nombre).toLowerCase()} (${t.desde})`)) });
}
/** «hoy 15:00», «mañana 07:00», «sábado 02/01/2027 08:00» */
function textoCuando(dt) {
  const f = dt.slice(0, 10), h = C.hora(dt);
  if (f === C.hoy()) return T('hoy {h}', { h });
  if (f === C.haceDias(-1)) return T('mañana {h}', { h });
  const dia = Recurrentes.DIAS[(new Date(f + 'T12:00').getDay() || 7) - 1];
  return `${T(dia).toLowerCase()} ${C.fechaHora(dt)}`;
}

$('#btn-recurrentes').addEventListener('click', gestionarRecurrentes);
function gestionarRecurrentes() {
  let recur = [];
  abrirModal(`
    <h2 id="rc-titulo"></h2>
    <div id="m-error" class="error oculto"></div>
    <div id="rc-form"></div>
    <div id="rc-ver">
      <p class="pd-sub">${T('Cada una crea sola su trabajo el día y a la hora que pongas, y avisa a los técnicos como cualquier trabajo nuevo.')}</p>
      <div class="pd-gbar"><button class="btn btn-primario" id="rc-nueva">+ ${T('Nueva tarea recurrente')}</button></div>
      <ul class="pd-glista" id="rc-lista"></ul>
      <div class="botones"><button class="btn" id="rc-cerrar">${T('Cerrar')}</button></div>
    </div>`, '760px');
  // El formulario ocupa el sitio de la lista: solo se ve uno de los dos
  const ver = (titulo, form = '') => {
    $('#rc-titulo').textContent = titulo;
    $('#rc-form').innerHTML = form;
    $('#rc-ver').classList.toggle('oculto', !!form);
  };
  ver(T('Tareas recurrentes'));
  $('#rc-cerrar').onclick = cerrarModal;
  $('#rc-nueva').onclick = () => formulario(null);
  alCambiarRecur = () => {
    if (!$('#rc-lista')) { alCambiarRecur = null; return; }
    cargarLista();
  };
  cargarLista();

  async function cargarLista() {
    try { recur = await C.api('GET', '/api/recurrentes'); } catch (e) { return errorModal(e.message); }
    if ($('#rc-lista')) pintarLista();
  }
  function pintarLista() {
    $('#rc-lista').innerHTML = recur.length ? recur.map((r) => `<li class="pd-gitem ${r.activa ? '' : 'rc-inactiva'}" data-id="${r.id}">
      <div class="pd-gcab">
        <div class="pd-gtxt"><b>${C.esc(r.ubicacion)}</b> <span class="chip">${C.esc(r.tipologia ? T(r.tipologia) : T('Sin tipología'))}</span> ${C.chipUrgencia(r)}
          <div class="d">${C.esc(r.descripcion)}</div>
          <div class="rc-cuando">🗓️ ${textoDias(r.programa)} · 🕒 ${C.esc(textoHoras(r.programa))}</div>
          <small>${r.activa ? (r.proxima ? T('Próxima: {c}', { c: textoCuando(r.proxima) }) : T('Sin próxima fecha: revisa los turnos')) : `⏸️ ${T('Desactivada: no sale hasta que la actives')}`}${r.ultima ? ` · ${T('Última: {c} (#{id})', { c: C.fechaHora(r.ultima), id: r.ultimo_trabajo })}` : ''}</small>
          ${r.omitida ? `<div class="rc-omitida">${T('La de {c} no se ha creado porque la anterior sigue pendiente. Se ha vuelto a avisar.', { c: C.fechaHora(r.omitida) })}</div>` : ''}</div>
        <div class="pd-gacc"><button class="btn" data-ed>${T('Editar')}</button><button class="btn" data-ac>${r.activa ? T('Desactivar') : T('Activar')}</button><button class="btn btn-rojo" data-bo>${T('Borrar')}</button></div>
      </div></li>`).join('') : `<li class="pd-gitem">${T('Aún no hay tareas recurrentes. Pulsa «+ Nueva tarea recurrente».')}</li>`;
  }
  $('#rc-lista').addEventListener('click', (e) => {
    const b = e.target.closest('.pd-gacc button');
    const r = b && recur.find((x) => x.id === Number(b.closest('[data-id]').dataset.id));
    if (!r) return;
    if ('ed' in b.dataset) formulario(r);
    else if ('ac' in b.dataset) activar(r);
    else borrar(r);
  });
  const cerrarFormulario = () => { errorModal(''); ver(T('Tareas recurrentes')); };

  async function activar(r) {
    try {
      await C.api('PUT', `/api/recurrentes/${r.id}/activa`, { activa: !r.activa });
      await cargarLista();
      C.toast(r.activa ? T('Tarea desactivada: no saldrá hasta que la actives.') : T('Tarea activada.'));
    } catch (e) { errorModal(e.message); }
  }
  async function borrar(r) {
    if (!confirm(T('¿Borrar la tarea recurrente de «{u}»? No saldrá más. Los trabajos que ya creó no cambian.', { u: r.ubicacion }))) return;
    try {
      await C.api('DELETE', '/api/recurrentes/' + r.id);
      await cargarLista();
      C.toast(T('Tarea recurrente borrada.'));
    } catch (e) { errorModal(e.message); }
  }

  // Nueva (r null) o editar
  function formulario(r) {
    errorModal('');
    const hayTurnos = turnosConHora().length > 0;
    const p = r ? r.programa : { dias: 'todos', cada: 1, semana: [], diaMes: 1, hora: hayTurnos ? null : '08:00', turnos: turnosConHora().map((t) => t.nombre) };
    const frec = `${p.dias}-${p.cada || 1}`;
    const op = (nombre, valor, txt, on) => `<label class="rc-op"><input type="checkbox" name="${nombre}" value="${C.esc(valor)}" ${on ? 'checked' : ''}><span>${txt}</span></label>`;
    ver(r ? T('Editar tarea recurrente') : T('Nueva tarea recurrente'), `
      ${predet.length ? `<div class="campo"><label for="rc-pred">${T('Rellenar con un predeterminado (opcional)')}</label>
        <select id="rc-pred"><option value="">${T('— Ninguno —')}</option>${predet.map((x) => `<option value="${x.id}">${C.esc(x.nombre)}</option>`).join('')}</select></div>` : ''}
      <div class="dos">
        <div class="campo"><label for="rc-ubic">${T('Ubicación')}</label><input id="rc-ubic" maxlength="200" placeholder="${T('Ej.: 315, Piscina, Cocina…')}" value="${r ? C.esc(r.ubicacion) : ''}"></div>
        <div class="campo"><label for="rc-tipo">${T('Tipología')}</label><select id="rc-tipo">${opciones(config.tipologias, r ? r.tipologia : '', T('— Sin indicar —'), true)}</select></div>
      </div>
      ${campoUrgencia(r ? r.urgencia : URGENCIA_NUEVO)}
      <div class="campo"><label for="rc-desc">${T('Descripción')}</label><textarea id="rc-desc" placeholder="${T('¿Qué hay que hacer?')}">${r ? C.esc(r.descripcion) : ''}</textarea></div>
      <div class="dos">
        <div class="campo"><label for="rc-frec">${T('Frecuencia')}</label><select id="rc-frec">${Recurrentes.FRECUENCIAS.map((f) => `<option value="${f.id}" ${f.id === frec ? 'selected' : ''}>${T(f.nombre)}</option>`).join('')}</select></div>
        <fieldset class="rc-ops" id="rc-semana"><legend>${T('Días de la semana')}</legend>${Recurrentes.DIAS.map((d, i) => op('rc-sem', i + 1, `<abbr title="${T(d)}">${T(d).slice(0, 3)}</abbr>`, p.semana.includes(i + 1))).join('')}</fieldset>
        <div class="campo" id="rc-mes"><label for="rc-dm">${T('Día del mes')}</label><input id="rc-dm" type="number" min="1" max="31" value="${p.diaMes || 1}"></div>
        <div class="campo" id="rc-inicio"><label for="rc-ini">${T('Primera vez')}</label><input id="rc-ini" type="date" value="${p.inicio || C.haceDias(-1)}"></div>
      </div>
      <div class="dos">
        <div class="campo"><label for="rc-modo">${T('Hora')}</label><select id="rc-modo">${hayTurnos ? `<option value="turnos">${T('Una vez por turno')}</option>` : ''}<option value="hora" ${p.hora ? 'selected' : ''}>${T('A una hora fija')}</option></select></div>
        <fieldset class="rc-ops" id="rc-turnos"><legend>${T('Turnos')}</legend>${turnosConHora().map((t) => op('rc-tur', t.nombre, `${C.esc(T(t.nombre))} <small>${C.esc(t.desde)}</small>`, p.hora || p.turnos.includes(t.nombre))).join('')}</fieldset>
        <div class="campo" id="rc-hora"><label for="rc-h">${T('Sale a las')}</label><input id="rc-h" type="time" value="${p.hora || '08:00'}"></div>
      </div>
      <div class="rc-resumen" id="rc-resumen" aria-live="polite"></div>
      <div class="botones"><button class="btn" id="rc-cancelar">${T('Cancelar')}</button><button class="btn btn-primario" id="rc-guardar">${T('Guardar')}</button></div>`);
    const panel = $('#rc-form');
    const marcados = (n) => [...panel.querySelectorAll(`input[name="${n}"]:checked`)].map((x) => x.value);
    const programa = () => {
      const [dias, cada] = $('#rc-frec').value.split('-');
      return { dias, cada: Number(cada), semana: marcados('rc-sem'), diaMes: $('#rc-dm').value, inicio: $('#rc-ini').value,
        hora: $('#rc-modo').value === 'hora' ? $('#rc-h').value : null, turnos: marcados('rc-tur') };
    };
    // Enseña solo lo que hace falta y cuándo saldría
    function actualizar() {
      const f = Recurrentes.FRECUENCIAS.find((x) => x.id === $('#rc-frec').value);
      $('#rc-semana').classList.toggle('oculto', f.id !== 'semana-1');
      $('#rc-mes').classList.toggle('oculto', f.id !== 'mes-1');
      $('#rc-inicio').classList.toggle('oculto', !f.inicio);
      $('#rc-turnos').classList.toggle('oculto', $('#rc-modo').value !== 'turnos');
      $('#rc-hora').classList.toggle('oculto', $('#rc-modo').value !== 'hora');
      const { programa: x, error } = Recurrentes.revisar(programa(), turnosConHora());
      $('#rc-resumen').innerHTML = error ? T(error) : `<b>${textoDias(x)} · ${C.esc(textoHoras(x))}</b>${T('Próximas: {c}', { c: Recurrentes.proximas(x, turnosConHora(), 3).map(textoCuando).join(' · ') })}`;
    }
    panel.oninput = actualizar;
    actualizar();
    if ($('#rc-pred')) $('#rc-pred').onchange = () => {
      const x = predPorId($('#rc-pred').value);
      if (!x) return;
      $('#rc-desc').value = x.descripcion;
      $('#rc-tipo').value = x.tipologia || '';
      $('#rc-ubic').focus();
    };
    $('#rc-cancelar').onclick = cerrarFormulario;
    $('#rc-guardar').onclick = async () => {
      const b = $('#rc-guardar');
      b.disabled = true;
      try {
        const g = await C.api(r ? 'PUT' : 'POST', '/api/recurrentes' + (r ? '/' + r.id : ''),
          { ubicacion: $('#rc-ubic').value, descripcion: $('#rc-desc').value, tipologia: $('#rc-tipo').value, urgencia: urgenciaElegida(), programa: programa() });
        cerrarFormulario();
        await cargarLista();
        C.toast(g.activa ? T('Guardada. Próxima: {c}', { c: textoCuando(g.proxima) }) : T('Guardada. Está desactivada.'));
      } catch (e) {
        errorModal(e.message);
        $('#m-error').scrollIntoView({ block: 'nearest' });
        b.disabled = false;
      }
    };
    $('#rc-ubic').focus();
  }
}

function abrirEditar(id) {
  const t = trabajos.find((x) => x.id === id);
  if (!t) return;
  abrirModal(`
    <h2>${T('Trabajo #{id}', { id: t.id })} <span class="${C.claseEstado(t.estado)}" style="font-size:14px;vertical-align:middle">${C.esc(T(t.estado))}</span></h2>
    <div class="info-tiempos">
      ${T('Creado: {f} por {q}', { f: C.fechaHora(t.creado_en), q: C.esc(t.creado_por || '') })} ${C.chipRecurrente(t)}
      ${t.aceptado_en ? `<br>${T('Aceptado:')} ${C.fechaHora(t.aceptado_en)}` : ''}
      ${t.hora_inicio ? `<br>${T('Inicio:')} ${C.fechaHora(t.hora_inicio)}` : ''}
      ${t.hora_fin ? `<br>${T('Fin:')} ${C.fechaHora(t.hora_fin)}` : ''}
      ${t.pausado_en ? `<br>${T('En pausa desde:')} ${C.fechaHora(t.pausado_en)}` : ''}
      ${t.hora_inicio ? `<br><b>${T('Tiempo trabajado:')} ${C.textoMin(C.tiempos(t).trabajo)}</b>${t.pausas ? ' ' + T('(sin contar {p} de {m} en total)', { p: t.pausas === 1 ? T('1 pausa') : T('{n} pausas', { n: t.pausas }), m: C.textoMin(C.tiempos(t).pausa) }) : ''}` : ''}
    </div>
    <div id="m-error" class="error oculto"></div>
    <div class="campo"><label for="m-ubic">${T('Ubicación')}</label><input id="m-ubic" value="${C.esc(t.ubicacion)}" maxlength="200"></div>
    <div class="campo"><label for="m-desc">${T('Descripción')}</label><textarea id="m-desc">${C.esc(t.descripcion)}</textarea></div>
    <div class="campo"><label>${T('Fotos')}</label><div id="m-fotos"></div></div>
    <div class="dos">
      <div class="campo"><label for="m-tipo">${T('Tipología')}</label><select id="m-tipo">${opciones(config.tipologias, t.tipologia, T('— Sin indicar —'), true)}</select></div>
      ${campoUrgencia(t.urgencia)}
      <div class="campo"><label for="m-turno">${T('Turno')}</label><select id="m-turno">${opciones(config.turnos, t.turno, '—', true)}</select></div>
      <div class="campo"><label for="m-estado">${T('Estado')}</label><select id="m-estado">${opciones(config.estados, t.estado, undefined, true)}</select></div>
      <div class="campo"><label for="m-tec">${T('Técnico')}</label><select id="m-tec">${opciones(conActual(config.tecnicos, t.tecnico), t.tecnico, T('— Sin asignar —'))}</select></div>
      <div class="campo"><label for="m-tec2">${T('Compañero (si lo hicieron dos)')}</label><select id="m-tec2">${opciones(conActual(config.tecnicos, t.tecnico2), t.tecnico2, T('— Ninguno —'))}</select></div>
    </div>
    ${C.htmlRelevos(t)}
    <div class="campo"><label for="m-obs">${T('Observaciones')}</label><textarea id="m-obs" style="min-height:60px">${C.esc(t.observaciones || '')}</textarea>${t.fotos_obs ? C.miniaturas(t.fotos_obs) : ''}</div>
    <div class="botones">
      <button class="btn btn-rojo" id="m-borrar" style="margin-right:auto">${T('Borrar')}</button>
      <button class="btn" id="m-cancelar">${T('Cancelar')}</button>
      <button class="btn btn-primario" id="m-guardar">${T('Guardar')}</button>
    </div>`);
  $('#m-cancelar').onclick = cerrarModal;
  selectorFotos(C.fotosDe(t));
  $('#m-borrar').onclick = async () => {
    if (!confirm(T('¿Borrar definitivamente el trabajo #{id}?', { id: t.id }))) return;
    try { await C.api('DELETE', '/api/trabajos/' + t.id); cerrarModal(); cargar(); } catch (e) { C.toast(e.message); }
  };
  $('#m-guardar').onclick = async () => {
    const cambios = {
      ubicacion: $('#m-ubic').value, descripcion: $('#m-desc').value, tipologia: $('#m-tipo').value, urgencia: urgenciaElegida(),
      turno: $('#m-turno').value, estado: $('#m-estado').value, tecnico: $('#m-tec').value,
      tecnico2: $('#m-tec2').value, observaciones: $('#m-obs').value,
    };
    if (cambios.estado === 'Pendiente' && t.estado !== 'Pendiente' &&
        !confirm(T('Al volver a «Pendiente» se quita el técnico y las horas, y se vuelve a avisar a todos. ¿Seguir?'))) return;
    const b = $('#m-guardar');
    b.disabled = true;
    try {
      cambios.fotos = await fotosParaGuardar(b);
      if (!cambios.fotos) { b.disabled = false; return; }
      await C.api('PUT', '/api/trabajos/' + t.id, cambios);
      cerrarModal();
      cargar();
    } catch (e) {
      b.disabled = false;
      $('#m-error').textContent = e.message;
      $('#m-error').classList.remove('oculto');
    }
  };
}

// ------------------------------------------------------------ Idioma (español / portugués)
function pintarBotonesIdioma() {
  document.querySelectorAll('[data-idioma]').forEach((b) => b.classList.toggle('activa', b.dataset.idioma === Idioma.actual));
}
document.querySelectorAll('[data-idioma]').forEach((b) => b.addEventListener('click', () => Idioma.cambiar(b.dataset.idioma)));
Idioma.alCambiar(() => {
  pintarBotonesIdioma();
  if (!config) return;
  pintarTitulo();
  pintarQuien();
  pintarConexion();
  pintarConectados(ultimosConectados);
  cerrarModal();
  if (!$('#v-main').classList.contains('oculto')) pintar();
});
Idioma.aplicar();
pintarBotonesIdioma();

iniciar();
