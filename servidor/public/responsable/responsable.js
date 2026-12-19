/* Web del responsable de mantenimiento */
'use strict';

const $ = (s) => document.querySelector(s);
const C = Comun;

let config = null;
let trabajos = [];
let filtroEstado = '';
let rt = null;
let resaltar = new Set();

function mostrar(id) {
  for (const v of ['v-login', 'v-main']) $('#' + v).classList.toggle('oculto', v !== id);
}

async function iniciar() {
  try {
    config = await C.api('GET', '/api/config');
  } catch (e) {
    document.body.innerHTML = `<div class="login"><h1>Sin conexión</h1><p>${C.esc(e.message)}</p>
      <button class="btn btn-primario btn-grande" onclick="location.reload()">Reintentar</button></div>`;
    return;
  }
  document.title = `Partes de ${config.departamento} · ${config.nombreHotel}`;
  $('#titulo').textContent = `Partes de ${config.departamento} · ${config.nombreHotel}`;
  $('#login-nombre').innerHTML = config.responsables.map((n) => `<option>${C.esc(n)}</option>`).join('');
  $('#f-tecnico').insertAdjacentHTML('beforeend', config.tecnicos.map((n) => `<option>${C.esc(n)}</option>`).join(''));
  const s = C.sesion();
  if (s && s.rol === 'responsable') {
    try {
      await C.api('GET', '/api/sesion');
      return entrar(s);
    } catch (e) {
      if (!e.sinConexion) C.guardarSesion(null);
    }
  }
  mostrar('v-login');
  $('#login-pin').focus();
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
  if (!confirm('¿Cerrar sesión?')) return;
  try { await C.api('POST', '/api/logout'); } catch { /* */ }
  C.guardarSesion(null);
  if (rt) rt.cerrar();
  rt = null;
  $('#login-pin').value = '';
  mostrar('v-login');
});

function entrar(s) {
  $('#quien').textContent = s.nombre;
  mostrar('v-main');
  if (!rt) {
    rt = C.tiempoReal(alMensaje, (ok) => {
      const el = $('#conexion');
      el.classList.toggle('mal', !ok);
      el.textContent = ok ? '● En línea' : '● Sin conexión con el servidor';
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
  if (msg.tipo === 'actualizado') {
    const t = msg.trabajo;
    const antes = trabajos.find((x) => x.id === t.id);
    if (antes && antes.estado !== t.estado) {
      const txt = { Aprobado: `${t.tecnico} ha aceptado`, 'En progreso': `${t.tecnico} ha ${antes.estado === 'En pausa' ? 'reanudado' : 'empezado'}`,
        'En pausa': `${t.tecnico} ha pausado`, Completado: `${t.tecnico} ha completado` }[t.estado];
      if (txt) C.toast(`${txt}: ${t.ubicacion}`);
    }
    resaltar.add(t.id);
  }
  if (msg.tipo === 'nuevo') resaltar.add(msg.trabajo.id);
  if (['nuevo', 'actualizado', 'eliminado'].includes(msg.tipo)) {
    clearTimeout(tRecarga);
    tRecarga = setTimeout(cargar, 200);
  }
}

function pintarConectados(lista) {
  const conAvisos = lista.filter((x) => x.avisos).length;
  $('#conectados').innerHTML = `<b>Técnicos que reciben avisos ahora (${conAvisos}):</b>` +
    lista.map((x) => {
      const cls = x.avisos ? 'si' : x.web ? 'web' : '';
      const tit = x.avisos ? 'Sesión iniciada en la app: recibe avisos' : x.web ? 'Solo en el navegador: no recibe avisos con el móvil bloqueado' : 'Sin sesión iniciada o fuera de la red';
      return `<span title="${tit}"><span class="punto ${cls}"></span>${C.esc(x.nombre)}</span>`;
    }).join('') +
    `<span style="color:var(--gris);font-size:12px;margin-left:auto">🟢 app con avisos · 🟡 solo navegador · ⚪ desconectado</span>`;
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
['#f-desde', '#f-hasta', '#f-tecnico'].forEach((s) => $(s).addEventListener('change', cargar));

async function cargar() {
  const r = rangoFechas();
  const p = new URLSearchParams({ desde: r.desde, hasta: r.hasta });
  if (r.abiertos) p.set('incluirAbiertos', '1');
  if ($('#f-tecnico').value) p.set('tecnico', $('#f-tecnico').value);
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
  const icono = { 'En progreso': '⏱️ ', 'En pausa': '⏸️ ' }[t.estado] || '';
  return `${icono}${C.textoMin(trabajo)}${pausa >= 60000 ? `<br><small class="en-pausa">+ ${C.textoMin(pausa)} en pausa</small>` : ''}`;
}
function pintarTiempos() {
  let total = 0, pausas = 0;
  for (const t of listaVisible()) {
    const { trabajo, pausa } = C.tiempos(t);
    total += trabajo || 0;
    pausas += pausa;
  }
  const caja = $('#caja-tiempo');
  if (caja) caja.innerHTML = `<div class="n">${C.textoMin(total).replace(' min', '<small> min</small>')}</div>
    <div class="t">Tiempo trabajado${pausas >= 60000 ? ` · ${C.textoMin(pausas)} en pausa` : ''}</div>`;
  document.querySelectorAll('#tabla td[data-dur]').forEach((td) => {
    const t = trabajos.find((x) => x.id === Number(td.dataset.dur));
    if (t) td.innerHTML = celdaDuracion(t);
  });
}
setInterval(() => { if (trabajos.some((t) => t.estado === 'En progreso' || t.estado === 'En pausa')) pintarTiempos(); }, 30000);
const listaVisible = () => (filtroEstado ? trabajos.filter((t) => t.estado === filtroEstado) : trabajos);

function pintar() {
  const cuenta = { '': trabajos.length };
  for (const e of config.estados) cuenta[e] = trabajos.filter((t) => t.estado === e).length;
  $('#resumen').innerHTML = [['', 'Todos'], ...config.estados.map((e) => [e, e])]
    .map(([e, t]) => `<div class="caja ${filtroEstado === e ? 'sel' : ''}" data-e="${e}"><div class="n">${cuenta[e]}</div><div class="t">${e ? `<span class="${C.claseEstado(e)}">${t}</span>` : t}</div></div>`)
    .join('') + '<div class="caja caja-tiempo" id="caja-tiempo" title="Suma del tiempo trabajado (sin pausas) de los trabajos de la lista"></div>';
  $('#resumen').querySelectorAll('.caja[data-e]').forEach((el) => el.addEventListener('click', () => { filtroEstado = el.dataset.e; pintar(); }));

  const lista = listaVisible();
  $('#tabla').innerHTML = lista.map((t) => `
    <tr data-id="${t.id}" class="${resaltar.has(t.id) ? 'nuevo-resaltado' : ''}">
      <td class="c-id">${t.id}</td>
      <td data-l="Fecha">${C.fecha(t.fecha)}<br><small style="color:var(--gris)">${C.hora(t.creado_en)}</small></td>
      <td data-l="Turno">${C.esc(t.turno || '')}</td>
      <td class="c-ubic"><b>${C.esc(t.ubicacion)}</b></td>
      <td class="desc" data-l="Descripción">${C.esc(t.descripcion)}${t.observaciones ? `<br><small style="color:var(--gris)">Obs.: ${C.esc(t.observaciones)}</small>` : ''}</td>
      <td data-l="Tipología">${C.esc(t.tipologia || '')}</td>
      <td data-l="Técnico">${C.esc([t.tecnico, t.tecnico2].filter(Boolean).join(' / '))}</td>
      <td class="c-estado"><span class="${C.claseEstado(t.estado)}">${C.esc(t.estado)}</span></td>
      <td data-l="Inicio">${C.hora(t.hora_inicio)}</td>
      <td data-l="Fin">${C.hora(t.hora_fin)}</td>
      <td data-l="Duración" data-dur="${t.id}">${celdaDuracion(t)}</td>
    </tr>`).join('');
  resaltar = new Set();
  $('#vacio').classList.toggle('oculto', lista.length > 0);
  $('#tabla').querySelectorAll('tr').forEach((tr) => tr.addEventListener('click', () => abrirEditar(Number(tr.dataset.id))));
  pintarTiempos();
  $('#pie').textContent = `Actualizado a las ${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}. La lista se actualiza sola.`;
}

$('#btn-exportar').addEventListener('click', () => {
  const r = rangoFechas();
  const s = C.sesion();
  location.href = `/api/exportar.csv?desde=${r.desde}&hasta=${r.hasta}&token=${encodeURIComponent(s.token)}`;
});

// ------------------------------------------------------------ Modales
function abrirModal(html) {
  $('#modal-contenido').innerHTML = html;
  $('#modal').classList.remove('oculto');
}
function cerrarModal() { $('#modal').classList.add('oculto'); }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') cerrarModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarModal(); });

const opciones = (lista, sel, vacio) =>
  (vacio !== undefined ? `<option value="">${vacio}</option>` : '') +
  lista.map((x) => `<option ${x === sel ? 'selected' : ''}>${C.esc(x)}</option>`).join('');
// Para trabajos antiguos: añade a la lista el técnico que ya tenía aunque ya no esté en config.json
const conActual = (lista, v) => (v && !lista.includes(v) ? [...lista, v] : lista);

// ------------------------------------------------------------ Trabajos predeterminados
// Lista común para todos los responsables. Se elige al crear un trabajo y rellena descripción y tipología.
let predet = [];
let sinTexto = Parecidos.SINONIMOS_DEFECTO;
let comp = Parecidos.crear(sinTexto);   // compara nombres para avisar de repetidos
let alCambiarPredet = null;             // repinta la pantalla de gestionar si está abierta
const predPorId = (id) => predet.find((p) => p.id === Number(id));
const usosTxt = (n) => `${n} ${n === 1 ? 'uso' : 'usos'}`;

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
const tarjetaParecido = (p) => `<div class="pd-par"><div class="t"><b>${C.esc(p.nombre)}</b> <span class="chip">${C.esc(p.tipologia || 'Sin tipología')}</span><small>${C.esc(p.descripcion)}</small></div>
  <button class="btn" data-usar="${p.id}">Usar ese</button></div>`;
// Aviso al guardar uno: si ya existe (mismo nombre) no deja guardar; si se parece, pregunta
function pintarAviso(caja, boton, r, textoNormal) {
  if (r.mismo) {
    caja.className = 'pd-aviso mismo';
    caja.innerHTML = `<b>Ya existe: es el mismo trabajo con otro nombre.</b>${tarjetaParecido(r.mismo)}`;
    boton.disabled = true;
    boton.textContent = textoNormal;
  } else if (r.parecidos.length) {
    caja.className = 'pd-aviso';
    caja.innerHTML = `<b>Hay predeterminados parecidos. ¿Es alguno de estos?</b>${r.parecidos.map(tarjetaParecido).join('')}`;
    boton.disabled = false;
    boton.textContent = 'Crear igualmente';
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
  let selId = null;
  $('#modal-contenido').style.maxWidth = '';
  alCambiarPredet = null;
  abrirModal(`
    <h2>Nuevo trabajo</h2>
    <div id="m-error" class="error oculto"></div>
    <div class="campo pd-pred">
      <div class="pd-fila"><label for="m-pred">Trabajo predeterminado</label><button class="pd-link" id="pd-gest">Gestionar lista</button></div>
      <div class="pd-combo">
        <input id="m-pred" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="pd-lista" placeholder="Ninguno (trabajo normal). Escribe para buscar…">
        <button class="pd-x oculto" id="pd-x" aria-label="Quitar el predeterminado">✕</button>
        <ul id="pd-lista" class="pd-lista oculto" role="listbox"></ul>
      </div>
      <small>Opcional. Al elegir uno se rellenan la descripción y la tipología.</small>
    </div>
    <div class="campo"><label for="m-ubic">Ubicación</label><input id="m-ubic" placeholder="Ej.: 315, Piscina, Cocina…" maxlength="200"></div>
    <div class="dos">
      <div class="campo"><label>Fecha</label><div class="fijo">${ahora.toLocaleDateString('es-ES')} ${ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} (automática)</div></div>
      <div class="campo"><label for="m-tipo">Tipología</label><select id="m-tipo">${opciones(config.tipologias, '', '— Sin indicar —')}</select></div>
    </div>
    <div class="campo"><label for="m-desc">Descripción</label><textarea id="m-desc" placeholder="¿Qué hay que hacer?"></textarea></div>
    <div class="pd-guardar">
      <button class="pd-sec" id="pd-g">☆ Guardar como predeterminado</button>
      <div class="pd-panel oculto" id="pd-gp">
        <p>Se guardan la descripción y la tipología para usarlas otras veces. La ubicación se pone en cada trabajo.</p>
        <div class="campo"><label for="pd-gn">Nombre en la lista</label><input id="pd-gn" maxlength="60"></div>
        <div id="pd-par" class="pd-aviso oculto"></div>
        <div class="botones"><button class="btn" id="pd-gc">Cancelar</button><button class="btn btn-primario" id="pd-gs">Guardar predeterminado</button></div>
      </div>
    </div>
    <div class="botones">
      <button class="btn" id="m-cancelar">Cancelar</button>
      <button class="btn btn-primario" id="m-guardar">Guardar y avisar</button>
    </div>`);
  $('#m-cancelar').onclick = cerrarModal;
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
    let html = '<li class="ninguno" data-id="" role="option">Ninguno (trabajo normal)</li>';
    html += items.map((x) => `<li data-id="${x.id}" role="option"><b>${C.esc(x.nombre)}</b><span class="chip">${C.esc(x.tipologia || '—')}</span><small>${usosTxt(x.usos)}</small></li>`).join('');
    if (!items.length) html += `<li class="nada">${predet.length ? `No hay ninguno con «${C.esc(filtro)}».` : 'Aún no hay predeterminados. Se crean con «☆ Guardar como predeterminado».'}</li>`;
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

  // ----- Guardar como predeterminado (con aviso de parecidos)
  const revisar = () => pintarAviso($('#pd-par'), $('#pd-gs'), comp.comprobar(predet, $('#pd-gn').value, $('#m-desc').value, null), 'Guardar predeterminado');
  const cerrarPanel = () => { $('#pd-gp').classList.add('oculto'); $('#pd-g').classList.remove('oculto'); };
  $('#pd-g').onclick = () => {
    const d = $('#m-desc').value.trim();
    if (!d) return errorModal('Escribe primero la descripción para poder guardarla como predeterminado.');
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
      C.toast(`Se usa el predeterminado que ya existía: «${p.nombre}».`);
    }
  });
  $('#pd-gc').onclick = cerrarPanel;
  $('#pd-gs').onclick = async () => {
    const nombre = $('#pd-gn').value.trim();
    if (!nombre) return errorModal('Ponle un nombre para la lista.');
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
      g.textContent = '★ Guardado como predeterminado';
      C.toast(`«${p.nombre}» ya está en la lista de trabajos predeterminados.`);
    } catch (e) {
      errorModal(e.message);
      b.disabled = false;
    }
  };

  // ----- Gestionar lista: al volver se recupera lo escrito
  $('#pd-gest').onclick = () => {
    const estado = { selId, ubic: $('#m-ubic').value, desc: $('#m-desc').value, tipo: $('#m-tipo').value };
    gestionarPredet(() => ventanaNuevo(estado));
  };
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
      await C.api('POST', '/api/trabajos', {
        ubicacion: $('#m-ubic').value, descripcion: $('#m-desc').value, tipologia: $('#m-tipo').value,
        predeterminado: selId || undefined,
      });
      cerrarModal();
      C.toast('Trabajo creado. Se ha avisado a los técnicos con sesión iniciada.');
      cargar();
    } catch (e) {
      errorModal(e.message);
      b.disabled = false;
    }
  };
}

// Pantalla "Gestionar predeterminados": buscar, nuevo, editar, borrar, juntar repetidos y sinónimos
function gestionarPredet(volver) {
  $('#modal-contenido').style.maxWidth = '760px';
  abrirModal(`
    <h2>Trabajos predeterminados</h2>
    <p class="pd-sub">Los comparten todos los responsables. Editar o borrar uno no cambia los trabajos que ya se crearon con él.</p>
    <div id="m-error" class="error oculto"></div>
    <div id="pd-rep"></div>
    <div class="pd-gbar"><input id="pd-gq" placeholder="Buscar…" autocomplete="off" aria-label="Buscar predeterminado"><button class="btn btn-primario" id="pd-gnuevo">+ Nuevo</button></div>
    <div id="pd-gform"></div>
    <ul class="pd-glista" id="pd-glista"></ul>
    <details class="pd-sin"><summary>Sinónimos para detectar parecidos</summary>
      <p>Una línea por grupo, con las palabras separadas por «=». Así «Revisar AC» y «Comprobar aire acondicionado» se reconocen como el mismo trabajo.</p>
      <textarea id="pd-sint" spellcheck="false" aria-label="Sinónimos"></textarea>
      <div class="botones"><button class="btn" id="pd-sing">Guardar sinónimos</button></div>
    </details>
    <div class="botones"><button class="btn btn-primario" id="pd-gvolver">Volver</button></div>`);
  $('#pd-sint').value = sinTexto;
  $('#pd-gvolver').onclick = () => { alCambiarPredet = null; volver(); };
  $('#pd-gq').addEventListener('input', pintarLista);
  $('#pd-gnuevo').onclick = () => formulario(null);
  $('#pd-sing').onclick = async () => {
    try {
      await C.api('PUT', '/api/sinonimos', { texto: $('#pd-sint').value });
      await cargarPredet();
      C.toast('Sinónimos guardados.');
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
    $('#pd-rep').innerHTML = pares.length ? `<div class="pd-rep"><b>Posibles repetidos</b>${pares.slice(0, 4).map((x) =>
      `<div class="pd-par"><div class="t">«${C.esc(x.b.nombre)}» parece el mismo trabajo que «${C.esc(x.a.nombre)}».<small>Al juntarlos se queda «${C.esc(x.a.nombre)}», el más usado, y se le suman los ${usosTxt(x.b.usos)} del otro.</small></div>
      <button class="btn" data-junta="${x.a.id}|${x.b.id}">Juntar</button></div>`).join('')}</div>` : '';
    $('#pd-rep').querySelectorAll('[data-junta]').forEach((b) => {
      b.onclick = () => { const [a, z] = b.dataset.junta.split('|'); juntar(a, z); };
    });
  }
  function pintarLista() {
    const lista = predet.filter((p) => comp.coincide(p, $('#pd-gq').value));
    $('#pd-glista').innerHTML = lista.length ? lista.map((p) => `<li class="pd-gitem" id="pd-i-${p.id}">
      <div class="pd-gcab">
        <div class="pd-gtxt"><b>${C.esc(p.nombre)}</b> <span class="chip">${C.esc(p.tipologia || 'Sin tipología')}</span>
          <div class="d">${C.esc(p.descripcion)}</div>
          <small>${usosTxt(p.usos)}${p.ultimo_uso ? ' · último ' + C.fecha(p.ultimo_uso) : ' · aún sin usar'}</small></div>
        <div class="pd-gacc"><button class="btn" data-ed="${p.id}">Editar</button><button class="btn" data-fu="${p.id}">Juntar con…</button><button class="btn btn-rojo" data-bo="${p.id}">Borrar</button></div>
      </div>
      <div class="pd-gextra"></div></li>`).join('')
      : `<li class="pd-gitem">${predet.length ? 'No hay ninguno con ese texto.' : 'Aún no hay trabajos predeterminados. Pulsa «+ Nuevo» o guárdalos al crear un trabajo.'}</li>`;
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
      <div class="campo"><label for="pd-fn">Nombre en la lista</label><input id="pd-fn" maxlength="60" value="${p ? C.esc(p.nombre) : ''}"></div>
      <div class="campo"><label for="pd-ft">Tipología</label><select id="pd-ft">${opciones(config.tipologias, p ? p.tipologia : '', '— Sin indicar —')}</select></div>
      <div class="campo"><label for="pd-fd">Descripción</label><textarea id="pd-fd">${p ? C.esc(p.descripcion) : ''}</textarea></div>
      <div id="pd-fpar" class="pd-aviso oculto"></div>
      <div class="botones"><button class="btn" id="pd-fc">Cancelar</button><button class="btn btn-primario" id="pd-fs">Guardar</button></div></div>`;
    const revisar = () => pintarAviso($('#pd-fpar'), $('#pd-fs'), comp.comprobar(predet, $('#pd-fn').value, $('#pd-fd').value, p ? p.id : null), 'Guardar');
    $('#pd-fn').addEventListener('input', revisar);
    $('#pd-fd').addEventListener('input', revisar);
    $('#pd-fpar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-usar]');
      if (!b) return;
      donde.innerHTML = '';
      const li = $(`#pd-i-${b.dataset.usar}`);
      if (li) { li.scrollIntoView({ block: 'nearest' }); li.classList.remove('pd-relleno'); void li.offsetWidth; li.classList.add('pd-relleno'); }
      C.toast('No se ha creado otro: ese predeterminado ya existe.');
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
        C.toast(p ? 'Predeterminado guardado.' : `«${datos.nombre.trim()}» añadido a la lista.`);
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
    if (!confirm(`¿Borrar «${p.nombre}»? Los trabajos que ya se crearon con él no cambian.`)) return;
    try {
      await C.api('DELETE', '/api/predeterminados/' + p.id);
      limpiarPaneles();
      await cargarPredet();
      C.toast('Predeterminado borrado.');
    } catch (e) { errorModal(e.message); }
  }
  function panelJuntar(id) {
    const p = predPorId(id);
    limpiarPaneles();
    errorModal('');
    const otros = predet.filter((x) => x.id !== p.id);
    if (!otros.length) return errorModal('No hay otro predeterminado con el que juntarlo.');
    const donde = $(`#pd-i-${p.id} .pd-gextra`);
    donde.innerHTML = `<div class="pd-panel">
      <div class="campo"><label for="pd-jo">Juntar «${C.esc(p.nombre)}» con</label><select id="pd-jo">${otros.map((x) => `<option value="${x.id}">${C.esc(x.nombre)}</option>`).join('')}</select></div>
      <div class="pd-radios"><label><input type="radio" name="pd-jq" value="este" checked> Se queda «${C.esc(p.nombre)}»</label><label><input type="radio" name="pd-jq" value="otro"> Se queda el que elijas arriba</label></div>
      <p>El otro se borra y sus usos se suman al que se queda.</p>
      <div class="botones"><button class="btn" id="pd-jc">Cancelar</button><button class="btn btn-primario" id="pd-js">Juntar</button></div></div>`;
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
    if (!confirm(`Se queda «${a.nombre}» y se borra «${b.nombre}». Sus ${usosTxt(b.usos)} pasan a «${a.nombre}». ¿Juntar?`)) return;
    try {
      await C.api('POST', `/api/predeterminados/${a.id}/juntar`, { con: b.id });
      limpiarPaneles();
      await cargarPredet();
      C.toast(`Juntados en «${a.nombre}».`);
    } catch (e) { errorModal(e.message); }
  }
}

function abrirEditar(id) {
  const t = trabajos.find((x) => x.id === id);
  if (!t) return;
  abrirModal(`
    <h2>Trabajo #${t.id} <span class="${C.claseEstado(t.estado)}" style="font-size:14px;vertical-align:middle">${C.esc(t.estado)}</span></h2>
    <div class="info-tiempos">
      Creado: ${C.fechaHora(t.creado_en)} por ${C.esc(t.creado_por || '')}
      ${t.aceptado_en ? `<br>Aceptado: ${C.fechaHora(t.aceptado_en)}` : ''}
      ${t.hora_inicio ? `<br>Inicio: ${C.fechaHora(t.hora_inicio)}` : ''}
      ${t.hora_fin ? `<br>Fin: ${C.fechaHora(t.hora_fin)}` : ''}
      ${t.pausado_en ? `<br>En pausa desde: ${C.fechaHora(t.pausado_en)}` : ''}
      ${t.hora_inicio ? `<br><b>Tiempo trabajado: ${C.textoMin(C.tiempos(t).trabajo)}</b>${t.pausas ? ` (sin contar ${t.pausas === 1 ? '1 pausa' : t.pausas + ' pausas'} de ${C.textoMin(C.tiempos(t).pausa)} en total)` : ''}` : ''}
    </div>
    <div id="m-error" class="error oculto"></div>
    <div class="campo"><label for="m-ubic">Ubicación</label><input id="m-ubic" value="${C.esc(t.ubicacion)}" maxlength="200"></div>
    <div class="campo"><label for="m-desc">Descripción</label><textarea id="m-desc">${C.esc(t.descripcion)}</textarea></div>
    <div class="dos">
      <div class="campo"><label for="m-tipo">Tipología</label><select id="m-tipo">${opciones(config.tipologias, t.tipologia, '— Sin indicar —')}</select></div>
      <div class="campo"><label for="m-turno">Turno</label><select id="m-turno">${opciones(config.turnos, t.turno, '—')}</select></div>
      <div class="campo"><label for="m-estado">Estado</label><select id="m-estado">${opciones(config.estados, t.estado)}</select></div>
      <div class="campo"><label for="m-tec">Técnico</label><select id="m-tec">${opciones(conActual(config.tecnicos, t.tecnico), t.tecnico, '— Sin asignar —')}</select></div>
      <div class="campo"><label for="m-tec2">Compañero (si lo hicieron dos)</label><select id="m-tec2">${opciones(conActual(config.tecnicos, t.tecnico2), t.tecnico2, '— Ninguno —')}</select></div>
    </div>
    <div class="campo"><label for="m-obs">Observaciones</label><textarea id="m-obs" style="min-height:60px">${C.esc(t.observaciones || '')}</textarea></div>
    <div class="botones">
      <button class="btn btn-rojo" id="m-borrar" style="margin-right:auto">Borrar</button>
      <button class="btn" id="m-cancelar">Cancelar</button>
      <button class="btn btn-primario" id="m-guardar">Guardar</button>
    </div>`);
  $('#m-cancelar').onclick = cerrarModal;
  $('#m-borrar').onclick = async () => {
    if (!confirm(`¿Borrar definitivamente el trabajo #${t.id}?`)) return;
    try { await C.api('DELETE', '/api/trabajos/' + t.id); cerrarModal(); cargar(); } catch (e) { C.toast(e.message); }
  };
  $('#m-guardar').onclick = async () => {
    const cambios = {
      ubicacion: $('#m-ubic').value, descripcion: $('#m-desc').value, tipologia: $('#m-tipo').value,
      turno: $('#m-turno').value, estado: $('#m-estado').value, tecnico: $('#m-tec').value,
      tecnico2: $('#m-tec2').value, observaciones: $('#m-obs').value,
    };
    if (cambios.estado === 'Pendiente' && t.estado !== 'Pendiente' &&
        !confirm('Al volver a «Pendiente» se quita el técnico y las horas, y se vuelve a avisar a todos. ¿Seguir?')) return;
    try {
      await C.api('PUT', '/api/trabajos/' + t.id, cambios);
      cerrarModal();
      cargar();
    } catch (e) {
      $('#m-error').textContent = e.message;
      $('#m-error').classList.remove('oculto');
    }
  };
}

iniciar();
