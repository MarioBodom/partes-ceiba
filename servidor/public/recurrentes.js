/* Cuándo sale cada tarea recurrente. Lo usan el servidor (para crearlas) y la web (para enseñar cuándo
   toca la próxima mientras se configura), igual que parecidos.js.
   programa: { dias: 'todos' | 'semana' | 'mes',
               semana: [1..7],        días de la semana si dias = 'semana' (1 = lunes)
               diaMes: 1..31,         si dias = 'mes' (en los meses más cortos, el último día)
               hora: 'HH:MM' | null,  una hora fija, o null para «una vez por turno»
               turnos: ['Mañana'] }   si hora = null, en qué turnos: sale al empezar cada uno
   turnos: los de config.json, [{ nombre, desde: 'HH:MM' }] */
(function (raiz) {
  'use strict';
  const pad = (n) => String(n).padStart(2, '0');
  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  const horaValida = (h) => {
    const m = String(h == null ? '' : h).match(/^(\d{1,2}):(\d{2})$/);
    return m && m[1] < 24 && m[2] < 60 ? `${pad(Number(m[1]))}:${m[2]}` : null;
  };
  /** Horas a las que sale en un día que toca, por orden */
  function horas(p, turnos) {
    const l = p.hora ? [p.hora] : turnos.filter((t) => p.turnos.includes(t.nombre)).map((t) => horaValida(t.desde)).filter(Boolean);
    return [...new Set(l)].sort();
  }
  function toca(p, d) {
    if (p.dias === 'semana') return p.semana.includes(d.getDay() || 7);
    if (p.dias === 'mes') return d.getDate() === Math.min(p.diaMes, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
    return true;
  }
  /** La primera vez que sale después de «desde»: «YYYY-MM-DD HH:MM:00», o null si no sale nunca */
  function proxima(p, turnos, desde = new Date()) {
    const hs = horas(p, turnos);
    const dia = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const ya = `${dia(desde)} ${pad(desde.getHours())}:${pad(desde.getMinutes())}:${pad(desde.getSeconds())}`;
    for (let i = 0; i <= 62; i++) {
      const d = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate() + i);
      if (!toca(p, d)) continue;
      const h = hs.find((x) => `${dia(d)} ${x}:00` > ya);
      if (h) return `${dia(d)} ${h}:00`;
    }
    return null;
  }
  /** Revisa lo que llega de la web. Devuelve { programa } o { error } (texto en español, para traducir). */
  function revisar(b, turnos) {
    const p = b || {};
    const dias = ['todos', 'semana', 'mes'].includes(p.dias) ? p.dias : 'todos';
    const lista = (v) => (Array.isArray(v) ? v : []);
    const programa = { dias, semana: [], diaMes: null, hora: null, turnos: [] };
    if (dias === 'semana') {
      programa.semana = [1, 2, 3, 4, 5, 6, 7].filter((n) => lista(p.semana).map(Number).includes(n));
      if (!programa.semana.length) return { error: 'Elige al menos un día de la semana' };
    }
    if (dias === 'mes') {
      programa.diaMes = Number(p.diaMes);
      if (!Number.isInteger(programa.diaMes) || programa.diaMes < 1 || programa.diaMes > 31) return { error: 'Elige un día del mes, del 1 al 31' };
    }
    if (p.hora != null) {
      programa.hora = horaValida(p.hora);
      if (!programa.hora) return { error: 'Pon la hora a la que tiene que salir' };
    } else {
      programa.turnos = turnos.map((t) => t.nombre).filter((n) => lista(p.turnos).includes(n));
      if (!programa.turnos.length) return { error: 'Elige al menos un turno' };
    }
    return { programa };
  }

  const api = { DIAS, horas, proxima, revisar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Recurrentes = api;
})(typeof window !== 'undefined' ? window : this);
