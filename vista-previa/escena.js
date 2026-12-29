'use strict';
/* Escena de la vista previa de la app: simula el móvil Android (servicio de avisos, notificaciones,
   pantalla de bloqueo y diálogos del sistema) alrededor de la web real de los técnicos. */
{
  const q = (s) => document.querySelector(s);
  const esc = Comun.esc;
  window.Demo = crearServidorDemo('demo_partes_app_v7');
  const marco = q('#app');
  const tel = q('#telefono');

  const M = (window.Movil = {
    sesion: null, ws: null, notifPermitidas: null, bateriaOptimizada: true, instalarPermitido: false,
    avisados: new Set(), notifs: new Map(), estadoTxt: '', bloqueado: false,
  });
  const appWin = () => { try { return marco.contentWindow; } catch { return null; } };
  M.alVolver = () => { const w = appWin(); if (w && w.alVolverALaApp) w.alVolverALaApp(); };

  // ---------------------------------------------------------------- Reloj
  const pad = (n) => String(n).padStart(2, '0');
  function reloj() {
    const d = new Date();
    const h = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    q('#reloj').textContent = h;
    q('#bl-hora').textContent = h;
    q('#cortina-hora').textContent = h;
    q('#bl-fecha').textContent = d.toLocaleDateString(Idioma.actual === 'pt' ? 'pt-PT' : 'es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    q('#bl-abrir').textContent = T('Desbloquear');
  }
  reloj();
  setInterval(reloj, 15000);

  // ---------------------------------------------------------------- Diálogos del sistema Android
  function dialogo(titulo, texto, no, si) {
    return new Promise((resolve) => {
      const d = q('#dlg-android');
      d.querySelector('h4').textContent = titulo;
      d.querySelector('p').textContent = texto;
      const [bNo, bSi] = d.querySelectorAll('button');
      bNo.textContent = no;
      bSi.textContent = si;
      d.classList.remove('oculto');
      bNo.onclick = () => { d.classList.add('oculto'); resolve(false); };
      bSi.onclick = () => { d.classList.add('oculto'); resolve(true); };
    });
  }
  M.pedirNotif = async () => {
    M.notifPermitidas = await dialogo(T('¿Permitir que Partes Ceiba te envíe notificaciones?'), T('Sin notificaciones no te llegarán los avisos de trabajos nuevos.'), T('No permitir'), T('Permitir'));
    M.alVolver();
  };
  M.pedirBateria = async () => {
    const ok = await dialogo(T('¿Dejar que la aplicación se ejecute siempre en segundo plano?'),
      T('Si permites que Partes Ceiba se ejecute siempre en segundo plano, puede aumentar el uso de la batería. Puedes cambiarlo más tarde en Ajustes > Aplicaciones.'), T('Denegar'), T('Permitir'));
    M.bateriaOptimizada = !ok;
    M.alVolver();
  };
  // Ajustes > Instalar apps desconocidas (para que la app se actualice sola)
  M.pedirActualizar = async () => {
    M.instalarPermitido = await dialogo(T('Instalar aplicaciones desconocidas'),
      T('Permite que Partes Ceiba instale sus actualizaciones. Solo hace falta una vez.'), T('Ahora no'), T('Permitir'));
    M.alVolver();
  };
  // La app avisa del idioma elegido (la app Android lo usa para sus notificaciones)
  M.cambiarIdioma = (id) => { Idioma.cambiar(id); reloj(); pintar(); };
  marco.addEventListener('load', () => { if (M.notifPermitidas === null) setTimeout(M.pedirNotif, 400); });

  // ---------------------------------------------------------------- Servicio de avisos (igual que AvisosService.java)
  M.sesionIniciada = (token, nombre) => {
    const nueva = !M.sesion || M.sesion.token !== token;
    M.sesion = { token, nombre };
    if (nueva || !M.ws) conectar();
    if (nueva && M.bateriaOptimizada) setTimeout(M.pedirBateria, 700);
    pintar();
  };
  M.sesionCerrada = () => {
    M.sesion = null;
    if (M.ws) { const w = M.ws; M.ws = null; w.close(); }
    M.notifs.clear();
    M.avisados.clear();
    pintar();
  };
  function conectar() {
    if (M.ws) { const w = M.ws; M.ws = null; w.close(); }
    const ws = new Demo.WS(`/ws?cliente=servicio&token=${encodeURIComponent(M.sesion.token)}`);
    M.ws = ws;
    M.estadoTxt = 'Conectando con el servidor…';
    ws.onopen = () => { if (M.ws === ws) { M.estadoTxt = 'Conectado. Recibirás los trabajos nuevos.'; pintar(); } };
    ws.onmessage = (e) => { if (M.ws === ws) procesar(JSON.parse(e.data)); };
    ws.onclose = (e) => { if (M.ws === ws && e.code === 4001) M.sesionCerrada(); };
  }
  function procesar(msg) {
    if (msg.tipo === 'hola') {
      const pend = new Set();
      for (const t of msg.pendientes || []) { pend.add(t.id); if (!M.avisados.has(t.id)) notificar(t, false); }
      for (const id of [...M.avisados]) if (!pend.has(id)) M.notifs.delete(id);
      M.avisados = pend;
      pintar();
    } else if (msg.tipo === 'nuevo' || msg.tipo === 'recordatorio') {
      notificar(msg.trabajo, msg.tipo === 'recordatorio');
      M.avisados.add(msg.trabajo.id);
    } else if (msg.tipo === 'actualizado') {
      if (msg.trabajo.estado !== 'Pendiente') { M.quitar(msg.trabajo.id); M.avisados.delete(msg.trabajo.id); }
    } else if (msg.tipo === 'eliminado') {
      M.quitar(msg.id);
      M.avisados.delete(msg.id);
    } else if (msg.tipo === 'sesion_invalida' || msg.tipo === 'sesion_cerrada') {
      M.sesionCerrada();
    }
  }

  // ---------------------------------------------------------------- Notificaciones
  const textoNotif = (n) => ({
    tit: T(n.rec ? 'Sigue pendiente: {u}' : n.t.pausado_en ? 'Para continuar: {u}' : 'Nuevo trabajo: {u}', { u: n.t.ubicacion }),
    txt: n.t.descripcion + (n.t.tipologia ? `  (${T(n.t.tipologia)})` : ''),
  });
  const htmlNotif = (n) => {
    const x = textoNotif(n);
    return `<div class="notif-app"><i></i>Partes Ceiba · ${pad(n.hora.getHours())}:${pad(n.hora.getMinutes())}</div><div class="notif-tit">${esc(x.tit)}</div><div class="notif-txt">${esc(x.txt)}</div>`;
  };
  let tHeads = null;
  function notificar(t, rec) {
    if (M.notifPermitidas === false) return;
    const n = { t, rec, hora: new Date() };
    M.notifs.set(t.id, n);
    tel.classList.remove('vibra');
    void tel.offsetWidth;
    tel.classList.add('vibra');
    if (!M.bloqueado) {
      const h = q('#heads');
      h.innerHTML = htmlNotif(n);
      h.dataset.id = t.id;
      h.classList.remove('oculto');
      clearTimeout(tHeads);
      tHeads = setTimeout(() => h.classList.add('oculto'), 5000);
    }
    pintar();
  }
  M.quitar = (id) => {
    M.notifs.delete(id);
    const h = q('#heads');
    if (Number(h.dataset.id) === id) h.classList.add('oculto');
    pintar();
  };
  function abrirTrabajo(id) {
    q('#cortina').classList.add('oculto');
    q('#heads').classList.add('oculto');
    desbloquear();
    M.quitar(id);
    const w = appWin();
    if (w) w.location.hash = '#/trabajo/' + id;
    M.alVolver();
  }

  function pintar() {
    const lista = [...M.notifs.values()].sort((a, b) => b.hora - a.hora);
    q('#campana').classList.toggle('oculto', !lista.length);
    q('#n-notif').textContent = lista.length || '';
    let html = '';
    if (M.sesion) html += `<div class="n fija"><div class="notif-app"><i></i>Partes Ceiba</div><div class="notif-tit">${esc(T('Avisos de trabajos · {n}', { n: M.sesion.nombre }))}</div><div class="notif-txt">${esc(T(M.estadoTxt))}</div></div>`;
    html += lista.map((n) => `<div class="n" data-id="${n.t.id}">${htmlNotif(n)}</div>`).join('');
    q('#cortina-lista').innerHTML = html || `<div class="vacia">${T('No hay notificaciones')}</div>`;
    q('#bl-lista').innerHTML = lista.map((n) => `<div class="n" data-id="${n.t.id}">${htmlNotif(n)}</div>`).join('');
    document.querySelectorAll('.n[data-id]').forEach((el) => el.addEventListener('click', () => abrirTrabajo(Number(el.dataset.id))));
    q('#b-bloquear').textContent = M.bloqueado ? 'Desbloquear el móvil' : 'Bloquear el móvil';
  }
  q('#heads').addEventListener('click', () => abrirTrabajo(Number(q('#heads').dataset.id)));
  const abrirCortina = () => { q('#cortina').classList.toggle('oculto'); pintar(); };
  q('#barra-sis').addEventListener('click', abrirCortina);
  q('#barra-sis').addEventListener('keydown', (e) => { if (e.key === 'Enter') abrirCortina(); });
  q('#cortina-cerrar').addEventListener('click', () => q('#cortina').classList.add('oculto'));
  q('#b-cortina').addEventListener('click', abrirCortina);
  q('#nav-rec').addEventListener('click', abrirCortina);
  q('#nav-atras').addEventListener('click', () => {
    const w = appWin();
    if (w && w.puedeVolver && w.puedeVolver()) w.volver();
  });
  q('#nav-inicio').addEventListener('click', () => Comun.toast('En el móvil real la app queda en segundo plano y los avisos siguen llegando.'));

  function desbloquear() { M.bloqueado = false; q('#bloqueo').classList.add('oculto'); pintar(); M.alVolver(); }
  q('#b-bloquear').addEventListener('click', () => {
    if (M.bloqueado) return desbloquear();
    M.bloqueado = true;
    q('#cortina').classList.add('oculto');
    q('#heads').classList.add('oculto');
    q('#bloqueo').classList.remove('oculto');
    pintar();
  });
  q('#bl-abrir').addEventListener('click', desbloquear);

  // ---------------------------------------------------------------- Panel: Joaquín y otros técnicos
  q('#n-tipo').innerHTML = '<option value="">— Sin indicar —</option>' + Demo.CONFIG.tipologias.map((t) => `<option>${esc(t)}</option>`).join('');
  q('#o-tec').innerHTML = Demo.CONFIG.tecnicos.map((t) => `<option>${esc(t)}</option>`).join('');
  q('#f-nuevo').addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      Demo.crearTrabajoComoJoaquin({ ubicacion: q('#n-ubic').value, descripcion: q('#n-desc').value, tipologia: q('#n-tipo').value, urgencia: q('#n-urg').value, fotos: q('#n-foto').checked ? ['ej-puerta'] : [] });
      q('#n-ubic').value = '';
      q('#n-desc').value = '';
      q('#n-foto').checked = false;
      Comun.toast(M.sesion ? 'Trabajo creado: mira el móvil' : 'Trabajo creado. Entra en la app para recibir los avisos.');
    } catch (err) { Comun.toast(err.message); }
  });
  function pintarRecurrentes() {
    q('#r-lista').innerHTML = Demo.recurrentes().map((r) => `<div class="o-fila"><span><b>${esc(r.ubicacion)}</b> · ${esc(r.descripcion)}</span><button class="btn" data-id="${r.id}">Es la hora</button></div>`).join('');
    q('#r-lista').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const t = Demo.llegaLaHora(Number(b.dataset.id));
      Comun.toast(!t ? 'No se crea otra, pero se vuelve a avisar: mira el móvil' : M.sesion ? 'Ha salido sola: mira el móvil' : 'Ha salido sola. Entra en la app para recibir los avisos.');
    }));
  }
  Demo.alCambiar(pintarRecurrentes);
  pintarRecurrentes();
  function pintarOtros() {
    const pend = Demo.pendientes();
    q('#o-lista').innerHTML = pend.length
      ? pend.map((t) => `<div class="o-fila"><span><b>#${t.id} ${esc(t.ubicacion)}</b> · ${esc(t.descripcion)}</span><button class="btn" data-id="${t.id}">Lo coge</button></div>`).join('')
      : '<p class="nota">No hay trabajos pendientes.</p>';
    q('#o-lista').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      try { Demo.comoTecnico(q('#o-tec').value, Number(b.dataset.id), 'Aprobado'); } catch (e) { Comun.toast(e.message); }
    }));
  }
  Demo.alCambiar(pintarOtros);
  pintarOtros();
  q('#b-reset').addEventListener('click', async () => {
    if (await Dialogo.confirmar('¿Volver a los datos de ejemplo? Se perderán los cambios hechos en esta vista previa.')) {
      try { Almacen.removeItem('demo_partes_tec'); Almacen.removeItem('demo_partes_codigo'); } catch { /* */ }
      Demo.reiniciar();
    }
  });
  pintar();
}
