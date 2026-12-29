/* Cuándo sale cada tarea recurrente. Lo usan el servidor (para crearlas) y la web (para enseñar cuándo
   toca la próxima mientras se configura), igual que parecidos.js.
   programa: { dias: 'todos' | 'semana' | 'mes',
               cada: 1,               cada cuántas semanas o meses (ver FRECUENCIAS)
               semana: [1..7],        días de la semana si dias = 'semana' (1 = lunes)
               diaMes: 1..31,         si dias = 'mes' (en los meses más cortos, el último día)
               inicio: 'YYYY-MM-DD',  la primera vez, si cada > 1: desde ahí se cuentan las semanas o los meses
               hora: 'HH:MM' | null,  una hora fija, o null para «una vez por turno»
               turnos: ['Mañana'] }   si hora = null, en qué turnos: sale al empezar cada uno
   turnos: los de config.json, [{ nombre, desde: 'HH:MM' }] */
(function (raiz) {
  'use strict';
  const pad = (n) => String(n).padStart(2, '0');
  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  // Las que se pueden elegir. Con «inicio» se pide la fecha de la primera vez; sin él, qué días.
  const FRECUENCIAS = [
    { id: 'todos-1', nombre: 'Diaria (todos los días)' },
    { id: 'semana-1', nombre: 'Semanal' },
    { id: 'semana-2', nombre: 'Quincenal (cada 2 semanas)', inicio: true },
    { id: 'mes-1', nombre: 'Mensual' },
    { id: 'mes-3', nombre: 'Trimestral (cada 3 meses)', inicio: true },
    { id: 'mes-6', nombre: 'Semestral (cada 6 meses)', inicio: true },
    { id: 'mes-12', nombre: 'Anual (una vez al año)', inicio: true },
  ];
  // Lo que se apunta cuando una tarea en pausa vuelve sola a la lista (se traduce al enseñarlo, como «Todo OK»)
  const NOTA_OLVIDADA = 'Se quedó en pausa al acabar el turno';

  const textoFecha = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  /** «YYYY-MM-DD» -> Date a las 00:00, o null si no es una fecha */
  function fechaValida(f) {
    const m = String(f == null ? '' : f).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const d = m && new Date(Number(m[1]), m[2] - 1, Number(m[3]));
    return d && textoFecha(d) === f ? d : null;
  }
  const lunesDe = (d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) - ((d.getDay() || 7) - 1);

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
    const cada = p.cada || 1;
    const ini = cada > 1 ? fechaValida(p.inicio) : null;
    if (p.dias === 'semana') return p.semana.includes(d.getDay() || 7) && (!ini || ((lunesDe(d) - lunesDe(ini)) / 7) % cada === 0);
    if (p.dias === 'mes') {
      return d.getDate() === Math.min(p.diaMes, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())
        && (!ini || ((d.getFullYear() - ini.getFullYear()) * 12 + d.getMonth() - ini.getMonth()) % cada === 0);
    }
    return true;
  }
  /** Las «n» primeras veces que sale después de «desde», como «YYYY-MM-DD HH:MM:00» */
  function proximas(p, turnos, n, desde = new Date()) {
    const hs = horas(p, turnos);
    const ya = `${textoFecha(desde)} ${pad(desde.getHours())}:${pad(desde.getMinutes())}:${pad(desde.getSeconds())}`;
    const ini = (p.cada || 1) > 1 ? fechaValida(p.inicio) : null;
    const d0 = ini && ini > desde ? ini : desde;
    const res = [];
    for (let i = 0; hs.length && res.length < n && i <= 380 * n; i++) {
      const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i);
      if (toca(p, d)) res.push(...hs.map((h) => `${textoFecha(d)} ${h}:00`).filter((x) => x > ya));
    }
    return res.slice(0, n);
  }
  /** La primera vez que sale después de «desde», o null si no sale nunca */
  const proxima = (p, turnos, desde) => proximas(p, turnos, 1, desde)[0] || null;

  /** ¿Aceptada o en pausa desde un turno anterior? Una hora de margen para quien la coge justo antes del cambio. */
  function olvidada(t, turnos, ya = new Date()) {
    const mov = new Date(t.actualizado_en.replace(' ', 'T'));
    if (ya - mov < 3600e3) return false;
    const hs = turnos.map((x) => horaValida(x.desde)).filter(Boolean);
    const cambios = [0, 1].flatMap((n) => (hs.length ? hs : ['00:00']).map((h) => new Date(ya.getFullYear(), ya.getMonth(), ya.getDate() - n, ...h.split(':').map(Number))));
    return mov < Math.max(...cambios.filter((c) => c <= ya));
  }
  /** Revisa lo que llega de la web. Devuelve { programa } o { error } (texto en español, para traducir). */
  function revisar(b, turnos) {
    const p = b || {};
    const dias = ['todos', 'semana', 'mes'].includes(p.dias) ? p.dias : 'todos';
    const lista = (v) => (Array.isArray(v) ? v : []);
    const cada = Number(p.cada) || 1;
    if (!FRECUENCIAS.some((f) => f.id === `${dias}-${cada}`)) return { error: 'Elige cada cuánto se repite' };
    const programa = { dias, cada, semana: [], diaMes: null, inicio: null, hora: null, turnos: [] };
    if (cada > 1) {  // el día sale de la fecha de la primera vez
      const ini = fechaValida(p.inicio);
      if (!ini) return { error: 'Pon la fecha de la primera vez' };
      programa.inicio = p.inicio;
      if (dias === 'semana') programa.semana = [ini.getDay() || 7]; else programa.diaMes = ini.getDate();
    } else if (dias === 'semana') {
      programa.semana = [1, 2, 3, 4, 5, 6, 7].filter((n) => lista(p.semana).map(Number).includes(n));
      if (!programa.semana.length) return { error: 'Elige al menos un día de la semana' };
    }
    if (dias === 'mes' && cada === 1) {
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

  const api = { DIAS, FRECUENCIAS, NOTA_OLVIDADA, horas, proxima, proximas, olvidada, revisar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Recurrentes = api;
})(typeof window !== 'undefined' ? window : this);
