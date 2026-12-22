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
    if (cuerpo !== undefined) {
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
    const ocupado = () => !!document.querySelector('#modal:not(.oculto)')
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
  /** Tiempo trabajado y en pausa de un trabajo, en ms. Si no ha terminado, hasta ahora. */
  function tiempos(t) {
    if (!t.hora_inicio) return { trabajo: null, pausa: 0 };
    const fin = t.hora_fin ? msDe(t.hora_fin) : ahoraServidor();
    const pausa = (t.pausa_seg || 0) * 1000 + (t.pausado_en ? Math.max(0, fin - msDe(t.pausado_en)) : 0);
    return { trabajo: Math.max(0, fin - msDe(t.hora_inicio) - pausa), pausa };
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

  return { sesion, guardarSesion, api, tiempoReal, esc, fecha, hora, fechaHora, duracion, tiempos, textoMin, horaServidor, claseEstado, hoy, haceDias, toast };
})();
