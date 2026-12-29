/* Funciones comunes a la web del responsable y la de los técnicos */
'use strict';

const Comun = (() => {
  const CLAVE = location.pathname.startsWith('/responsable') ? 'partes_sesion_resp' : 'partes_sesion_tec';

  function sesion() {
    try { return JSON.parse(localStorage.getItem(CLAVE)) || null; } catch { return null; }
  }
  function guardarSesion(s) {
    if (s) localStorage.setItem(CLAVE, JSON.stringify(s)); else localStorage.removeItem(CLAVE);
  }

  async function api(metodo, ruta, cuerpo) {
    const s = sesion();
    // El servidor contesta los errores en el idioma de la pantalla
    const opciones = { method: metodo, headers: { 'X-Idioma': window.Idioma ? Idioma.actual : 'es' } };
    if (s && s.token) opciones.headers.Authorization = 'Bearer ' + s.token;
    if (cuerpo instanceof Blob) {  // una foto
      opciones.headers['Content-Type'] = cuerpo.type;
      opciones.body = cuerpo;
    } else if (cuerpo !== undefined) {
      opciones.headers['Content-Type'] = 'application/json';
      opciones.body = JSON.stringify(cuerpo);
    }
    let r;
    try {
      r = await fetch(ruta, opciones);
    } catch {
      const e = new Error(T('No hay conexión con el servidor. ¿Estás conectado al WiFi del hotel?'));
      e.sinConexion = true;
      throw e;
    }
    let datos = null;
    try { datos = await r.json(); } catch { /* sin cuerpo */ }
    if (!r.ok) {
      const e = new Error((datos && datos.error) || T('Error {n}', { n: r.status }));
      e.status = r.status;
      throw e;
    }
    return datos;
  }

  // Si el servidor se ha actualizado con esta pantalla abierta, se recarga sola en cuanto no moleste
  // (sin ventanas abiertas ni nada a medio escribir)
  let version = null;
  function mirarVersion(v) {
    if (!version || version === v) { version = v; return; }
    const ocupado = () => !!document.querySelector('#modal:not(.oculto), .ventana, .foto-sube')
      || [...document.querySelectorAll('textarea, input')].some((el) =>
        el.offsetParent && (el === document.activeElement || (el.tagName === 'TEXTAREA' && el.value.trim())));
    const probar = () => { if (ocupado()) setTimeout(probar, 15000); else location.reload(); };
    probar();
  }

  /** Conexión en tiempo real con reconexión automática */
  function tiempoReal(alMensaje, alCambiarEstado) {
    let ws = null;
    let espera = 1000;
    let cerrado = false;
    let temporizador = null;
    function conectar() {
      const s = sesion();
      if (!s || cerrado) return;
      const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
      ws = new WebSocket(`${proto}${location.host}/ws?cliente=web&token=${encodeURIComponent(s.token)}`);
      ws.onopen = () => { espera = 1000; alCambiarEstado && alCambiarEstado(true); };
      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.hora) horaServidor(msg.hora);
        if (msg.tipo === 'hola' && msg.version) mirarVersion(msg.version);
        alMensaje(msg);
      };
      ws.onclose = () => {
        alCambiarEstado && alCambiarEstado(false);
        if (cerrado) return;
        clearTimeout(temporizador);
        temporizador = setTimeout(conectar, espera);
        espera = Math.min(espera * 2, 15000);
      };
      ws.onerror = () => { try { ws.close(); } catch { /* */ } };
    }
    conectar();
    // Al volver a la pantalla, reconecta enseguida
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && (!ws || ws.readyState > 1)) {
        clearTimeout(temporizador);
        espera = 1000;
        conectar();
      }
    });
    return {
      cerrar() { cerrado = true; clearTimeout(temporizador); if (ws) ws.close(); },
    };
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fecha(f) {
    if (!f) return '';
    const [a, m, d] = f.slice(0, 10).split('-');
    return `${d}/${m}/${a}`;
  }
  function hora(dt) { return dt ? dt.slice(11, 16) : ''; }
  function fechaHora(dt) { return dt ? `${fecha(dt)} ${hora(dt)}` : ''; }
  // Las horas las pone el servidor: se corrige la diferencia con el reloj de este aparato
  const msDe = (dt) => Date.parse(String(dt).replace(' ', 'T'));
  let desfase = 0;
  function horaServidor(h) {
    const v = msDe(h);
    if (v) desfase = v - Date.now();
  }
  const ahoraServidor = () => Date.now() + desfase;
  function textoMin(ms) {
    if (ms == null || !(ms >= 0)) return '';
    const min = Math.round(ms / 60000);
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
  }
  function duracion(ini, fin) {
    if (!ini || !fin) return '';
    return textoMin(msDe(fin) - msDe(ini));
  }
  /** Tiempo trabajado y en pausa de un trabajo, en ms. Si no ha terminado, hasta ahora.
      Con «tecnico», solo lo que ha trabajado él (si el trabajo ha pasado por varios). */
  function tiempos(t, tecnico) {
    if (!t.hora_inicio) return { trabajo: null, pausa: 0 };
    const fin = t.hora_fin ? msDe(t.hora_fin) : ahoraServidor();
    const pausa = (t.pausa_seg || 0) * 1000 + (t.pausado_en ? Math.max(0, fin - msDe(t.pausado_en)) : 0);
    let trabajo = Math.max(0, fin - msDe(t.hora_inicio) - pausa);
    const relevos = relevosDe(t);
    if (tecnico && relevos.length) {
      const suma = (l) => l.reduce((s, r) => s + r.seg * 1000, 0);
      const es = (x) => x.tecnico === tecnico || x.tecnico2 === tecnico;
      trabajo = suma(relevos.filter(es)) + (es(t) ? Math.max(0, trabajo - suma(relevos)) : 0);
    }
    return { trabajo, pausa };
  }
  function claseEstado(e) { return 'estado estado-' + String(e).replace(/\s+/g, '-'); }
  function hoy() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function haceDias(n) {
    const d = new Date(Date.now() - n * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  // ------------------------------------------------------------ Fotos de los trabajos
  const fotosDe = (t) => (t && t.fotos ? t.fotos.split(',') : []);
  const urlFoto = (id) => `/api/fotos/${id}.jpg?token=${encodeURIComponent((sesion() || {}).token || '')}`;
  const chipFotos = (t) => (t.fotos ? `<span class="chip-fotos">📷 ${fotosDe(t).length}</span>` : '');
  /** Miniaturas que se abren en grande al tocarlas. ids: texto separado por comas */
  const miniaturas = (ids) => `<div class="fotos">${ids.split(',').map((f, i) => `<div class="foto"><button type="button" data-ver-fotos="${esc(ids)}" data-i="${i}" aria-label="${T('Ver la foto')}"><img src="${esc(urlFoto(f))}" alt=""></button></div>`).join('')}</div>`;
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ver-fotos]');
    if (b) verFotos(b.dataset.verFotos.split(','), Number(b.dataset.i));
  });

  // ------------------------------------------------------------ Observaciones y trabajos que siguen otros
  // Lo que escribe la app (y no el técnico) se guarda en español, como los estados, y se traduce al enseñarlo
  const TODO_OK = 'Todo OK';
  const FIJOS = [TODO_OK, 'Se quedó en pausa al acabar el turno'];  // la segunda, NOTA_OLVIDADA de recurrentes.js
  const textoObs = (o) => (FIJOS.includes(o) ? T(o) : o || '');
  /** Lo que dejó cada técnico que soltó el trabajo sin terminar: [{tecnico, tecnico2, hora, nota, fotos, seg}] */
  function relevosDe(t) { try { return JSON.parse(t.relevos) || []; } catch { return []; } }
  const tecnicosDe = (t) => [...new Set([...relevosDe(t), t].flatMap((x) => [x.tecnico, x.tecnico2]).filter(Boolean))];
  /** Trabajo empezado que espera a que otro lo siga */
  const aMedias = (t) => t.estado === 'Pendiente' && !!t.pausado_en;
  const chipAMedias = (t) => (aMedias(t) ? `<span class="chip-medias">🔁 ${T('Para continuar')}</span>` : '');
  /** Trabajo que ha creado solo una tarea recurrente */
  const chipRecurrente = (t) => (t.recurrente ? `<span class="chip-rec">🗓️ ${T('Recurrente')}</span>` : '');
  /** Urgencia del trabajo. Con «larga», para donde no hay un título que diga qué es */
  const ICONO_URG = { Baja: '▼', Media: '●', Alta: '▲' };
  const textoUrgencia = (u) => `${ICONO_URG[u]} ${T(u)}`;
  const chipUrgencia = (t, larga) => (t.urgencia ? `<span class="urg urg-${t.urgencia}">${larga ? `${ICONO_URG[t.urgencia]} ${T('Urgencia ' + t.urgencia.toLowerCase())}` : textoUrgencia(t.urgencia)}</span>` : '');
  const htmlRelevos = (t) => relevosDe(t).map((r) => `<div class="relevo"><b>🔁 ${T('{t} lo dejó a medias', { t: esc([r.tecnico, r.tecnico2].filter(Boolean).join(' + ')) })}</b>
    <small>${fechaHora(r.hora)}${r.seg ? ` · ${T('trabajó {m}', { m: textoMin(r.seg * 1000) })}` : ''}</small><p>${esc(textoObs(r.nota))}</p>${r.fotos ? miniaturas(r.fotos) : ''}</div>`).join('');

  /** Reduce una foto a 1600 px como mucho (unos 300 KB) para que suba y se abra rápido.
      De una en una: varias fotos grandes a la vez pueden dejar sin memoria a un móvil. */
  let colaFotos = Promise.resolve();
  function reducirFoto(archivo) {
    const r = colaFotos.then(() => reducir(archivo));
    colaFotos = r.catch(() => {});
    return r;
  }
  async function reducir(archivo) {
    // Con <img> y no con createImageBitmap: en iPhone aguanta mejor las fotos grandes, respeta el giro y abre HEIC
    const img = new Image();
    const url = URL.createObjectURL(archivo);
    await new Promise((si, no) => { img.onload = si; img.onerror = () => { URL.revokeObjectURL(url); no(new Error('img')); }; img.src = url; });
    const [ancho, alto] = [img.naturalWidth, img.naturalHeight];
    const f = Math.min(1, 1600 / Math.max(ancho, alto));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(ancho * f));
    lienzo.height = Math.max(1, Math.round(alto * f));
    const x = lienzo.getContext('2d');
    x.fillStyle = '#fff';  // los PNG transparentes quedarían en negro
    x.fillRect(0, 0, lienzo.width, lienzo.height);
    x.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    URL.revokeObjectURL(url);
    return new Promise((si, no) => lienzo.toBlob((b) => (b ? si(b) : no(new Error('canvas'))), 'image/jpeg', 0.82));
  }

  /** Cuadro para añadir y quitar fotos. Se suben al momento; ids() da la lista para guardarla con el trabajo.
      o: { max, camara: botón aparte para la cámara, alError(texto), alCambiar(ids) } */
  function selectorFotos(inicial, o) {
    const max = o.max || 6;
    const lista = inicial.map((id) => ({ id }));
    const el = document.createElement('div');
    el.innerHTML = '<div class="fotos"></div><input type="file" accept="image/*" multiple hidden><input type="file" accept="image/*" capture="environment" hidden>';
    const [cont, galeria, camara] = el.children;
    for (const i of [galeria, camara]) i.addEventListener('change', () => anadir([...i.files]));
    const listas = () => lista.filter((f) => f.id).map((f) => f.id);
    const cambio = () => { if (o.alCambiar) o.alCambiar(listas()); };
    const mas = (de, icono, txt, nota) => `<button type="button" class="foto-mas" data-mas="${de}">${icono}<b>${txt}</b>${nota ? `<small>${nota}</small>` : ''}</button>`;

    function pintar() {
      cont.innerHTML = lista.map((f, i) => `<div class="foto">${f.id
        ? `<button type="button" data-ver="${f.id}" aria-label="${T('Ver la foto')}"><img src="${esc(urlFoto(f.id))}" alt=""></button>` : `<span class="foto-sube">${T('Subiendo…')}</span>`}
        <button type="button" class="foto-x" data-quitar="${i}" aria-label="${T('Quitar la foto')}">✕</button></div>`).join('')
        + (lista.length >= max ? '' : o.camara ? mas('camara', '📷', T('Hacer foto')) + mas('galeria', '🖼️', T('Elegir fotos')) : mas('galeria', '📷', T('Añadir fotos'), T('o arrástralas aquí')));
    }
    cont.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.mas) { const i = b.dataset.mas === 'camara' ? camara : galeria; i.value = ''; i.click(); }  // vaciarlo deja elegir otra vez la misma
      else if (b.dataset.ver) verFotos(listas(), listas().indexOf(b.dataset.ver));
      else { const [f] = lista.splice(Number(b.dataset.quitar), 1); pintar(); if (f.id) cambio(); }
    });

    async function subir(f, archivo) {
      try {
        let foto;
        try { foto = await reducirFoto(archivo); } catch { throw new Error(T('No se puede abrir «{n}». Usa una foto JPG o PNG.', { n: archivo.name || T('la foto') })); }
        f.id = (await api('POST', '/api/fotos', foto)).id;
        if (lista.includes(f)) cambio();
      } catch (e) {
        if (lista.includes(f)) lista.splice(lista.indexOf(f), 1);  // puede que ya la haya quitado
        o.alError(e.message);
      }
      pintar();
    }
    function anadir(archivos) {
      const fotos = archivos.filter((a) => /^image\//.test(a.type) || /\.(jpe?g|png|webp|heic)$/i.test(a.name));
      if (!fotos.length) return;
      o.alError('');
      if (lista.length + fotos.length > max) o.alError(T('Como mucho {n} fotos por trabajo', { n: max }));
      for (const a of fotos.slice(0, max - lista.length)) {
        const f = { id: null };
        lista.push(f);
        f.fin = subir(f, a);
      }
      pintar();
    }
    pintar();
    return {
      el,
      pintar,
      anadir,
      /** Espera a que terminen de subir y devuelve la lista de ids */
      async ids() { await Promise.all(lista.map((f) => f.fin)); return listas(); },
      subiendo: () => lista.some((f) => !f.id),
      total: () => lista.length,
      actuales: listas,
    };
  }

  // Visor a pantalla completa: pasar de foto y ampliar (dos dedos, doble toque o rueda del ratón)
  let visor = null;
  const visorAbierto = () => !!visor;
  function cerrarVisor() {
    if (!visor) return;
    document.removeEventListener('keydown', visor.teclas, true);
    visor.el.remove();
    visor = null;
  }
  function verFotos(ids, i = 0) {
    cerrarVisor();
    const el = document.createElement('div');
    el.className = 'visor';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', T('Fotos'));
    el.innerHTML = `<div class="visor-foto"><img alt=""><p class="oculto">${T('No se puede cargar la foto.')}</p></div>
      <span class="visor-n"></span><button class="visor-x" aria-label="${T('Cerrar')}">✕</button>
      <button class="visor-a" aria-label="${T('Foto anterior')}">‹</button><button class="visor-s" aria-label="${T('Foto siguiente')}">›</button>`;
    const q = (s) => el.querySelector(s);
    const img = q('img');
    let esc = 1, x = 0, y = 0;
    const colocar = () => {
      const mx = (img.offsetWidth * (esc - 1)) / 2, my = (img.offsetHeight * (esc - 1)) / 2;
      x = Math.min(mx, Math.max(-mx, x));
      y = Math.min(my, Math.max(-my, y));
      img.style.transform = `translate(${x}px, ${y}px) scale(${esc})`;
    };
    const ampliar = (e) => { esc = Math.min(5, Math.max(1, e)); colocar(); };
    function poner(n) {
      i = (n + ids.length) % ids.length;
      esc = 1; x = 0; y = 0; colocar();
      q('p').classList.add('oculto');
      img.classList.remove('oculto');
      img.src = urlFoto(ids[i]);
      q('.visor-n').textContent = ids.length > 1 ? `${i + 1} / ${ids.length}` : '';
    }
    img.onerror = () => { img.classList.add('oculto'); q('p').classList.remove('oculto'); };
    q('.visor-x').onclick = cerrarVisor;
    q('.visor-a').onclick = () => poner(i - 1);
    q('.visor-s').onclick = () => poner(i + 1);
    for (const b of [q('.visor-a'), q('.visor-s')]) b.classList.toggle('oculto', ids.length < 2);

    const zona = q('.visor-foto');
    const dedos = new Map();
    let ini = null, toque = 0;
    const separacion = () => { const [a, b] = [...dedos.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    zona.addEventListener('pointerdown', (e) => {
      zona.setPointerCapture(e.pointerId);
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      ini = dedos.size === 2 ? { d: separacion(), esc } : { x: e.clientX, y: e.clientY };
    });
    zona.addEventListener('pointermove', (e) => {
      const antes = dedos.get(e.pointerId);
      if (!antes) return;
      const dx = e.clientX - antes.x, dy = e.clientY - antes.y;
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (dedos.size === 2 && ini.d) ampliar(ini.esc * separacion() / ini.d);
      else if (dedos.size === 1 && esc > 1) { x += dx; y += dy; colocar(); }
    });
    const soltar = (e) => {
      if (!dedos.delete(e.pointerId) || dedos.size) return;
      if (ini.d || e.type === 'pointercancel') { ini = null; return; }
      const dx = e.clientX - ini.x, dy = e.clientY - ini.y;
      if (esc === 1 && ids.length > 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return poner(i + (dx < 0 ? 1 : -1));
      if (Math.hypot(dx, dy) > 10) return;
      if (e.timeStamp - toque < 350) { toque = 0; x = 0; y = 0; ampliar(esc > 1 ? 1 : 2.5); } else toque = e.timeStamp;
    };
    zona.addEventListener('pointerup', soltar);
    zona.addEventListener('pointercancel', soltar);
    zona.addEventListener('wheel', (e) => { e.preventDefault(); ampliar(esc * (e.deltaY < 0 ? 1.2 : 1 / 1.2)); }, { passive: false });

    const teclas = (e) => {
      if (e.key === 'Escape') cerrarVisor();
      else if (e.key === 'ArrowLeft') poner(i - 1);
      else if (e.key === 'ArrowRight') poner(i + 1);
      else return;
      e.preventDefault();
      e.stopPropagation();  // que Escape no cierre también la ventana de debajo
    };
    document.addEventListener('keydown', teclas, true);
    visor = { el, teclas };
    document.body.appendChild(el);
    poner(i);
    q('.visor-x').focus();
  }

  let toastT = null;
  function toast(texto, ms = 3500) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = texto;
    el.classList.remove('oculto');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.add('oculto'), ms);
  }

  return { sesion, guardarSesion, api, tiempoReal, esc, fecha, hora, fechaHora, duracion, tiempos, textoMin, horaServidor, claseEstado, hoy, haceDias, toast,
    TODO_OK, textoObs, relevosDe, tecnicosDe, aMedias, chipAMedias, chipRecurrente, textoUrgencia, chipUrgencia, htmlRelevos,
    fotosDe, urlFoto, chipFotos, miniaturas, selectorFotos, verFotos, cerrarVisor, visorAbierto };
})();
