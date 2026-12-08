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
    const opciones = { method: metodo, headers: {} };
    if (s && s.token) opciones.headers.Authorization = 'Bearer ' + s.token;
    if (cuerpo !== undefined) {
      opciones.headers['Content-Type'] = 'application/json';
      opciones.body = JSON.stringify(cuerpo);
    }
    let r;
    try {
      r = await fetch(ruta, opciones);
    } catch {
      const e = new Error('No hay conexión con el servidor. ¿Estás conectado al WiFi del hotel?');
      e.sinConexion = true;
      throw e;
    }
    let datos = null;
    try { datos = await r.json(); } catch { /* sin cuerpo */ }
    if (!r.ok) {
      const e = new Error((datos && datos.error) || 'Error ' + r.status);
      e.status = r.status;
      throw e;
    }
    return datos;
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
  function duracion(ini, fin) {
    if (!ini || !fin) return '';
    const ms = Date.parse(fin.replace(' ', 'T')) - Date.parse(ini.replace(' ', 'T'));
    if (!(ms >= 0)) return '';
    const min = Math.round(ms / 60000);
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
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

  return { sesion, guardarSesion, api, tiempoReal, esc, fecha, hora, fechaHora, duracion, claseEstado, hoy, haceDias, toast };
})();
