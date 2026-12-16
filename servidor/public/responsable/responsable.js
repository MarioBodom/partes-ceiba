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
      if (ok) cargar();
    });
  }
  cargar();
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
  if (msg.tipo === 'actualizado') {
    const t = msg.trabajo;
    const antes = trabajos.find((x) => x.id === t.id);
    if (antes && antes.estado !== t.estado) {
      const txt = { Aprobado: `${t.tecnico} ha aceptado`, 'En progreso': `${t.tecnico} ha empezado`, Completado: `${t.tecnico} ha completado` }[t.estado];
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

function pintar() {
  const cuenta = { '': trabajos.length };
  for (const e of config.estados) cuenta[e] = trabajos.filter((t) => t.estado === e).length;
  $('#resumen').innerHTML = [['', 'Todos'], ...config.estados.map((e) => [e, e])]
    .map(([e, t]) => `<div class="caja ${filtroEstado === e ? 'sel' : ''}" data-e="${e}"><div class="n">${cuenta[e]}</div><div class="t">${e ? `<span class="${C.claseEstado(e)}">${t}</span>` : t}</div></div>`)
    .join('');
  $('#resumen').querySelectorAll('.caja').forEach((el) => el.addEventListener('click', () => { filtroEstado = el.dataset.e; pintar(); }));

  const lista = filtroEstado ? trabajos.filter((t) => t.estado === filtroEstado) : trabajos;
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
      <td data-l="Duración">${C.duracion(t.hora_inicio, t.hora_fin)}</td>
    </tr>`).join('');
  resaltar = new Set();
  $('#vacio').classList.toggle('oculto', lista.length > 0);
  $('#tabla').querySelectorAll('tr').forEach((tr) => tr.addEventListener('click', () => abrirEditar(Number(tr.dataset.id))));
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

$('#btn-nuevo').addEventListener('click', () => {
  const ahora = new Date();
  abrirModal(`
    <h2>Nuevo trabajo</h2>
    <div id="m-error" class="error oculto"></div>
    <div class="campo"><label for="m-ubic">Ubicación</label><input id="m-ubic" placeholder="Ej.: 315, Piscina, Cocina…" maxlength="200"></div>
    <div class="dos">
      <div class="campo"><label>Fecha</label><div class="fijo">${ahora.toLocaleDateString('es-ES')} ${ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} (automática)</div></div>
      <div class="campo"><label for="m-tipo">Tipología</label><select id="m-tipo">${opciones(config.tipologias, '', '— Sin indicar —')}</select></div>
    </div>
    <div class="campo"><label for="m-desc">Descripción</label><textarea id="m-desc" placeholder="¿Qué hay que hacer?"></textarea></div>
    <div class="botones">
      <button class="btn" id="m-cancelar">Cancelar</button>
      <button class="btn btn-primario" id="m-guardar">Guardar y avisar</button>
    </div>`);
  $('#m-ubic').focus();
  $('#m-cancelar').onclick = cerrarModal;
  $('#m-guardar').onclick = async () => {
    const b = $('#m-guardar');
    b.disabled = true;
    try {
      await C.api('POST', '/api/trabajos', { ubicacion: $('#m-ubic').value, descripcion: $('#m-desc').value, tipologia: $('#m-tipo').value });
      cerrarModal();
      C.toast('Trabajo creado. Se ha avisado a los técnicos con sesión iniciada.');
      cargar();
    } catch (e) {
      $('#m-error').textContent = e.message;
      $('#m-error').classList.remove('oculto');
      b.disabled = false;
    }
  };
});

function abrirEditar(id) {
  const t = trabajos.find((x) => x.id === id);
  if (!t) return;
  abrirModal(`
    <h2>Trabajo #${t.id} <span class="${C.claseEstado(t.estado)}" style="font-size:14px;vertical-align:middle">${C.esc(t.estado)}</span></h2>
    <div class="info-tiempos">
      Creado: ${C.fechaHora(t.creado_en)} por ${C.esc(t.creado_por || '')}
      ${t.aceptado_en ? `<br>Aceptado: ${C.fechaHora(t.aceptado_en)}` : ''}
      ${t.hora_inicio ? `<br>Inicio: ${C.fechaHora(t.hora_inicio)}` : ''}
      ${t.hora_fin ? `<br>Fin: ${C.fechaHora(t.hora_fin)} (${C.duracion(t.hora_inicio, t.hora_fin)})` : ''}
    </div>
    <div id="m-error" class="error oculto"></div>
    <div class="campo"><label for="m-ubic">Ubicación</label><input id="m-ubic" value="${C.esc(t.ubicacion)}" maxlength="200"></div>
    <div class="campo"><label for="m-desc">Descripción</label><textarea id="m-desc">${C.esc(t.descripcion)}</textarea></div>
    <div class="dos">
      <div class="campo"><label for="m-tipo">Tipología</label><select id="m-tipo">${opciones(config.tipologias, t.tipologia, '— Sin indicar —')}</select></div>
      <div class="campo"><label for="m-turno">Turno</label><select id="m-turno">${opciones(config.turnos, t.turno, '—')}</select></div>
      <div class="campo"><label for="m-estado">Estado</label><select id="m-estado">${opciones(config.estados, t.estado)}</select></div>
      <div class="campo"><label for="m-tec">Técnico</label><select id="m-tec">${opciones(config.tecnicos, t.tecnico, '— Sin asignar —')}</select></div>
      <div class="campo"><label for="m-tec2">Compañero (si lo hicieron dos)</label><select id="m-tec2">${opciones(config.tecnicos, t.tecnico2, '— Ninguno —')}</select></div>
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
