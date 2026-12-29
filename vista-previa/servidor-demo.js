/* Servidor de demostración: imita en el navegador la API y los avisos del servidor real
   (server.js) con datos de ejemplo. Solo para las vistas previas. */
(function () {
  'use strict';
  const pad = (n) => String(n).padStart(2, '0');
  const fechaLocal = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const ahora = (d = new Date()) => `${fechaLocal(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

  const CONFIG = {
    nombreHotel: 'Hotel Ceiba',
    departamento: 'Mantenimiento',
    pinResponsable: '1234',
    pinAdministrador: '4321',
    administradores: ['Joaquín', 'Dirección'],
    codigoTecnicos: 'mant2026',
    responsables: ['Joaquín', 'Governancia', 'Recepción', 'Dirección', 'Lavandería', 'F&B', 'Cocina'],
    tecnicos: ['Eusebio', 'Helder', 'Lionel', 'Maiuca', 'Nelson', 'Sana', 'Sene'],
    tipologias: ['Electricidad', 'Fontanería', 'Carpintería', 'Pintura', 'Albañilería', 'Varios'],
    turnos: [{ nombre: 'Mañana', desde: '07:00' }, { nombre: 'Tarde', desde: '15:00' }, { nombre: 'Noche', desde: '23:00' }],
    recordatorioMinutos: 10,
    recordatorioUrgenteMinutos: 5,
  };
  const URGENCIAS = ['Baja', 'Media', 'Alta'];
  const urgenciaDe = (v) => (URGENCIAS.includes(v) ? v : null);
  const ESTADOS = ['Pendiente', 'Aprobado', 'En progreso', 'En pausa', 'Completado'];
  const segundosEntre = (a, b) => Math.max(0, Math.round((Date.parse(b.replace(' ', 'T')) - Date.parse(a.replace(' ', 'T'))) / 1000));
  function tiempos(t) {
    if (!t.hora_inicio) return { trabajo: null, pausa: 0 };
    const fin = t.hora_fin || ahora();
    const pausa = (t.pausa_seg || 0) + (t.pausado_en ? segundosEntre(t.pausado_en, fin) : 0);
    return { trabajo: Math.max(0, segundosEntre(t.hora_inicio, fin) - pausa), pausa };
  }

  function turnoDe(d = new Date()) {
    const ts = CONFIG.turnos.map((t) => { const [h, m] = t.desde.split(':').map(Number); return { nombre: t.nombre, min: h * 60 + m }; }).sort((a, b) => a.min - b.min);
    const min = d.getHours() * 60 + d.getMinutes();
    let actual = ts[ts.length - 1];
    for (const t of ts) if (min >= t.min) actual = t;
    return actual.nombre;
  }

  // Dibujos que hacen de foto en los datos de ejemplo
  const dibujo = (cuerpo, pie) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">${cuerpo}
    <rect y="552" width="800" height="48" fill="#000" opacity=".55"/><text x="24" y="584" font-family="sans-serif" font-size="24" fill="#fff">${pie}</text></svg>`);
  const PARED = '<rect width="800" height="600" fill="#e4ddcf"/><rect y="500" width="800" height="100" fill="#b9a68c"/>';
  const FOTOS = {
    'ej-valvula': dibujo('<rect width="800" height="600" fill="#dfe6e8"/><g stroke="#c3cfd3" stroke-width="3"><path d="M0 150h800M0 300h800M0 450h800M200 0v600M400 0v600M600 0v600"/></g><path d="M0 270h330v70H0zM470 270h330v70H470z" fill="#b87941"/><rect x="320" y="240" width="160" height="130" rx="14" fill="#9aa4a8"/><rect x="385" y="150" width="30" height="95" fill="#7c868a"/><rect x="310" y="130" width="180" height="32" rx="16" fill="#c0392b"/><g fill="#4d97bf"><path d="M330 380q-20 40 0 50 20-10 0-50zM350 440q-18 36 0 46 18-10 0-46zM320 480q-16 32 0 42 16-10 0-42z"/></g><circle cx="330" cy="365" r="50" fill="none" stroke="#d8261c" stroke-width="8"/>', 'Foto de ejemplo: válvula que gotea'),
    'ej-puerta': dibujo(PARED + '<rect x="230" y="20" width="350" height="500" fill="#6b4a2f"/><path d="M250 40h310v410l-22 8-12 20-26 6-14 18-30 0H250z" fill="#a9764a"/><path d="M560 450l-22 8-12 20-26 6-14 18h74z" fill="#3a2716"/><path d="M538 458l-40-34M526 478l-52-18M500 484l-30 4" stroke="#6b4a2f" stroke-width="4"/><path d="M590 508l26-8 14 12-20 10zM548 516l16-7 10 9z" fill="#a9764a"/><rect x="285" y="80" width="240" height="140" fill="none" stroke="#7d5433" stroke-width="7"/><circle cx="282" cy="285" r="13" fill="#d8c27a"/><ellipse cx="520" cy="478" rx="105" ry="62" fill="none" stroke="#d8261c" stroke-width="8"/>', 'Foto de ejemplo: esquina de la puerta'),
    'ej-puerta2': dibujo('<rect width="800" height="600" fill="#a9764a"/><path d="M0 0h800v180H0z" fill="#b5814f"/><path d="M800 170l-90 40-40 80-110 30-50 90-120 30-60 160h470z" fill="#3a2716"/><path d="M710 210l-150-110M670 290l-210-60M560 320l-190-20M510 410l-170 10" stroke="#6b4a2f" stroke-width="9" fill="none"/><path d="M330 600l60-160 120-30 50-90 110-30 40-80 90-40" stroke="#e0b98c" stroke-width="12" fill="none"/>', 'Foto de ejemplo: detalle del golpe'),
    'ej-techo': dibujo('<rect width="800" height="600" fill="#eef0ee"/><path d="M0 380l800-60v280H0z" fill="#cfe0e4"/><g stroke="#b4c9ce" stroke-width="3"><path d="M0 460l800-50M0 530l800-45M160 372v220M330 358v240M500 345v250M670 330v260"/></g><path d="M250 150c40-70 180-80 260-30s60 130-40 150-250 0-220-120z" fill="#d9c79c"/><path d="M300 165c40-40 120-45 170-10s30 75-30 85-160-10-140-75z" fill="#bfa56c"/><g fill="#6fa8c4"><path d="M380 280q-14 26 0 32 14-6 0-32zM430 300q-14 26 0 32 14-6 0-32zM350 330q-12 22 0 28 12-6 0-28z"/></g>', 'Foto de ejemplo: techo del baño'),
  };

  // ------------------------------------------------------------ Datos de ejemplo (parecidos al Excel)
  const RONDA = 'Ronda técnica: cuadros eléctricos, bombas de agua, ascensores y piscina.';
  function ejemplo() {
    const ya = Date.now();
    const hace = (min) => new Date(ya - min * 60000);
    const lista = [];
    let id = 0;
    function t(o) {
      id++;
      const creado = hace(o.creado);
      const tr = {
        id, departamento: 'Mantenimiento', fecha: fechaLocal(creado), turno: turnoDe(creado), ubicacion: o.ubic, descripcion: o.desc,
        tipologia: o.tipo || null, urgencia: o.urg || null, estado: o.estado || 'Pendiente', tecnico: o.tec || null, tecnico2: o.tec2 || null,
        observaciones: o.obs || null, creado_por: o.por || 'Joaquín', creado_en: ahora(creado), aceptado_en: null, hora_inicio: null, hora_fin: null,
        pausado_en: null, pausa_seg: (o.pausaMin || 0) * 60, pausas: o.pausas || 0, fotos: o.fotos || null, fotos_obs: o.fotosObs || null, relevos: null, recurrente: o.recurrente || null, actualizado_en: ahora(creado),
      };
      if (tr.estado !== 'Pendiente') { const a = hace(o.creado - (o.acepta || 3)); tr.aceptado_en = ahora(a); tr.turno = turnoDe(a); }
      if (o.inicio != null) tr.hora_inicio = ahora(hace(o.inicio));
      if (o.fin != null) tr.hora_fin = ahora(hace(o.fin));
      if (o.pausadoHace != null) tr.pausado_en = ahora(hace(o.pausadoHace));
      if (o.relevo) tr.relevos = JSON.stringify([{ tecnico: o.relevo[0], tecnico2: null, hora: tr.pausado_en, nota: o.relevo[1], fotos: o.relevo[2] || null, seg: (o.inicio - o.pausadoHace) * 60 }]);
      tr.actualizado_en = tr.hora_fin || tr.hora_inicio || tr.aceptado_en || tr.creado_en;
      lista.push(tr);
    }
    const D = 1440;
    t({ ubic: 'Cocina', desc: 'Revisar campana extractora, hace ruido', tipo: 'Varios', estado: 'Completado', tec: 'Nelson', creado: 2 * D + 300, inicio: 2 * D + 280, fin: 2 * D + 240 });
    t({ ubic: '402', desc: 'Sellar plato de ducha', tipo: 'Albañilería', estado: 'Completado', tec: 'Eusebio', creado: 2 * D + 200, inicio: 2 * D + 190, fin: 2 * D + 120, obs: 'Silicona blanca, dejar secar 24 h antes de usar' });
    t({ ubic: 'Economato', desc: 'Sustituir 1 luz', tipo: 'Electricidad', estado: 'Completado', tec: 'Helder', creado: D + 420, inicio: D + 410, fin: D + 395 });
    t({ ubic: '125', desc: 'Colocar argollas de perchas', tipo: 'Carpintería', estado: 'Completado', tec: 'Maiuca', creado: D + 380, inicio: D + 360, fin: D + 330 });
    t({ ubic: '311', desc: 'Cambio de dos luces', tipo: 'Electricidad', estado: 'Completado', tec: 'Lionel', creado: D + 300, inicio: D + 290, fin: D + 270 });
    t({ ubic: 'Bioko', desc: 'Llevar rollo de impresora', tipo: 'Varios', estado: 'Completado', tec: 'Sene', creado: D + 250, inicio: D + 245, fin: D + 238 });
    t({ ubic: '208', desc: 'Pintar marco de la puerta', tipo: 'Pintura', estado: 'Completado', tec: 'Maiuca', creado: D + 200, inicio: D + 150, fin: D + 60, pausaMin: 20, pausas: 1, obs: 'Pausado para atender una fuga en la 305' });
    // Ronda del turno anterior, que salió sola al empezar ese turno
    const min = new Date(ya).getHours() * 60 + new Date(ya).getMinutes();
    const turnoAnterior = CONFIG.turnos.map((x) => { const [h, m] = x.desde.split(':').map(Number); return (min - h * 60 - m + D) % D; }).sort((a, b) => a - b)[1];
    t({ ubic: 'Todo el hotel', desc: RONDA, tipo: 'Varios', estado: 'Completado', tec: 'Helder', creado: turnoAnterior, inicio: turnoAnterior - 10, fin: turnoAnterior - 55, obs: 'Todo OK', urg: 'Media', recurrente: 1 });
    const ronda = lista[lista.length - 1];
    t({ ubic: 'Escalera de clientes', desc: 'Sustituir 6 luces', tipo: 'Electricidad', estado: 'Completado', tec: 'Sana', creado: 200, inicio: 190, fin: 120 });
    t({ ubic: 'Piscina', desc: 'Reparar cama de piscina', tipo: 'Carpintería', urg: 'Baja', estado: 'Completado', tec: 'Nelson', creado: 170, inicio: 160, fin: 110, obs: 'Todo OK' });
    t({ ubic: '113', desc: 'Limpiar rejilla del aire acondicionado', tipo: 'Varios', urg: 'Media', estado: 'Completado', tec: 'Sene', creado: 150, inicio: 140, fin: 125 });
    t({ ubic: 'Ascensores clientes', desc: 'Cambiar tapete completo', tipo: 'Varios', urg: 'Baja', estado: 'Completado', tec: 'Eusebio', tec2: 'Nelson', creado: 130, inicio: 120, fin: 70 });
    t({ ubic: '208', desc: 'Cambiar mecanismo de la cisterna', tipo: 'Fontanería', urg: 'Media', estado: 'En pausa', tec: 'Eusebio', creado: 95, inicio: 85, pausadoHace: 45, pausas: 1 });
    t({ ubic: '315', desc: 'Limpiar agua del techo del baño', tipo: 'Fontanería', urg: 'Alta', estado: 'En progreso', tec: 'Eusebio', creado: 55, inicio: 40, fotos: 'ej-techo' });
    t({ ubic: 'Cocina', desc: 'Desatascar desagüe del fregadero', tipo: 'Fontanería', urg: 'Alta', estado: 'Aprobado', tec: 'Lionel', creado: 20, acepta: 5 });
    t({ ubic: '221', desc: 'Fuga de agua debajo del lavabo', tipo: 'Fontanería', urg: 'Alta', creado: 110, inicio: 100, pausadoHace: 35, pausas: 1,
      relevo: ['Sana', 'Cambiado el sifón. Falta cambiar la válvula, que sigue goteando: la pieza está pedida en Economato.', 'ej-valvula'] });
    t({ ubic: 'Lavandería', desc: 'Subir térmico de planchas', tipo: 'Electricidad', urg: 'Media', creado: 12 });
    t({ ubic: '410', desc: 'Esquina de la puerta rota, roza al cerrar', tipo: 'Carpintería', urg: 'Baja', creado: 7, por: 'Governancia', fotos: 'ej-puerta,ej-puerta2' });
    t({ ubic: '507', desc: 'Puerta de entrada bloqueada, el cliente no puede entrar', tipo: 'Carpintería', urg: 'Alta', creado: 4 });
    t({ ubic: 'Quarto 204', desc: 'O cliente diz que a televisão não liga', tipo: 'Electricidad', urg: 'Media', creado: 2, por: 'Recepción' });
    // Trabajos predeterminados de ejemplo (los dos del aire acondicionado salen como posibles repetidos)
    const dia = (n) => ahora(new Date(ya - n * D * 60000));
    let pid = 0;
    const pred = [
      ['Revisar aire acondicionado', 'Electricidad', 'Revisar el aire acondicionado: que enfríe bien, mando, ruidos y goteo. Limpiar filtros si están sucios.', 14, 2],
      ['Cambiar bombillas fundidas', 'Electricidad', 'Revisar todas las luces y cambiar las bombillas fundidas.', 9, 1],
      ['Revisar grifos y desagües', 'Fontanería', 'Comprobar que no gotean grifos, ducha ni cisterna y que los desagües tragan bien.', 7, 3],
      ['Revisar cerradura de la puerta', 'Carpintería', 'Comprobar que la puerta cierra bien y que la cerradura abre con la tarjeta.', 4, 4],
      ['Repasar pintura', 'Pintura', 'Repasar con pintura golpes y marcas en paredes y puertas.', 3, 8],
      ['Mirar el A/A', 'Varios', 'El cliente dice que el aire no enfría.', 2, 5],
      ['Verificar a televisão', 'Electricidad', 'Verificar se a televisão liga, o comando e os canais.', 1, 1, 'Recepción'],
    ].map(([nombre, tipologia, descripcion, usos, hace, por]) => ({ id: ++pid, nombre, tipologia, descripcion, usos, ultimo_uso: dia(hace),
      creado_por: por || 'Joaquín', creado_en: dia(20), actualizado_en: dia(20) }));
    // Tareas recurrentes de ejemplo: los dos casos que pidió Joaquín y uno trimestral
    let rid = 0;
    const recur = [
      ['Todo el hotel', RONDA, 'Varios', 'Media', { dias: 'todos', turnos: CONFIG.turnos.map((x) => x.nombre) }, ronda],
      ['Fosa', 'Limpieza de la fosa.', 'Fontanería', 'Baja', { dias: 'semana', semana: [6], hora: '08:00' }],
      ['Sala del generador', 'Revisar el generador: nivel de aceite, combustible y batería.', 'Electricidad', 'Media', { dias: 'mes', cada: 3, inicio: fechaLocal(new Date(ya + 9 * D * 60000)), hora: '09:00' }],
    ].map(([ubicacion, descripcion, tipologia, urgencia, prog, ultimo]) => {
      const { programa } = Recurrentes.revisar(prog, CONFIG.turnos);
      return { id: ++rid, ubicacion, descripcion, tipologia, urgencia, programa, activa: 1, proxima: Recurrentes.proxima(programa, CONFIG.turnos), ultima: ultimo ? ultimo.creado_en : null,
        ultimo_trabajo: ultimo ? ultimo.id : null, omitida: null, creado_por: 'Joaquín', creado_en: dia(5), actualizado_en: dia(5) };
    });
    return { trabajos: lista, seq: id, sesiones: {}, predeterminados: pred, seqPred: pid, sinonimos: null, recurrentes: recur, seqRec: rid };
  }

  class ErrorApi extends Error { constructor(status, m, vars) { super(m); this.status = status; this.vars = vars; } }
  // Igual que el servidor: el error se contesta en el idioma de la pantalla (cabecera X-Idioma)
  function mensajeError(e, idioma) {
    if (!window.Idioma) return e.message;
    const vars = e.vars ? { ...e.vars } : null;
    if (vars && vars.estado) vars.estado = Idioma.traducir(vars.estado, null, idioma);
    return Idioma.traducir(e.message, vars, idioma);
  }
  const texto = (v, max = 2000) => String(v == null ? '' : v).trim().slice(0, max);

  window.crearServidorDemo = function (clave) {
    let datos;
    try { datos = JSON.parse(Almacen.getItem(clave)); } catch { datos = null; }
    if (!datos || !Array.isArray(datos.trabajos)) datos = ejemplo();
    if (!Array.isArray(datos.predeterminados)) { const e = ejemplo(); Object.assign(datos, { predeterminados: e.predeterminados, seqPred: e.seqPred, sinonimos: null }); }
    datos.fotos = datos.fotos || {};  // las que se añaden en la vista previa
    const guardar = () => {
      try { Almacen.setItem(clave, JSON.stringify(datos)); } catch {  // no caben: se guarda todo menos las fotos
        try { Almacen.setItem(clave, JSON.stringify({ ...datos, fotos: {} })); } catch { /* sin almacenamiento */ }
      }
    };
    const urlFoto = (id) => FOTOS[id] || datos.fotos[id] || '';
    function listaFotos(v) {
      const ids = [...new Set(Array.isArray(v) ? v : [])];
      if (ids.length > 6) throw new ErrorApi(400, 'Como mucho {n} fotos por trabajo', { n: 6 });
      if (ids.some((id) => !urlFoto(id))) throw new ErrorApi(400, 'Alguna foto no se ha guardado bien. Quítala y vuelve a añadirla.');
      return ids.join(',') || null;
    }
    guardar();

    const oyentes = [];
    const cambio = () => { guardar(); for (const f of oyentes) setTimeout(f, 0); };
    const porId = (id) => datos.trabajos.find((t) => t.id === id);
    const copia = (t) => (t ? JSON.parse(JSON.stringify(t)) : t);
    // Primero los que otro técnico dejó a medias (pendientes con «pausado_en»)
    const soltadoEn = (t) => (t.estado === 'Pendiente' && t.pausado_en ? relevosDe(t).at(-1).hora : '');
    const ordenUrgencia = (t) => (t.estado !== 'Pendiente' ? 0 : { Alta: 0, Baja: 2 }[t.urgencia] ?? 1);  // y después, por urgencia
    const porPrioridad = (a, b) => soltadoEn(b).localeCompare(soltadoEn(a)) || ordenUrgencia(a) - ordenUrgencia(b) || b.id - a.id;
    const pendientes = () => datos.trabajos.filter((t) => t.estado === 'Pendiente').sort(porPrioridad).map(copia);
    const relevosDe = (t) => (t.relevos ? JSON.parse(t.relevos) : []);
    const tecnicosDe = (t) => [...new Set([...relevosDe(t), t].flatMap((x) => [x.tecnico, x.tecnico2]).filter(Boolean))];
    const ordenEstado = { Pendiente: 0, Aprobado: 1, 'En progreso': 2, 'En pausa': 3, Completado: 4 };

    // ---------------------------------------------------------- Tiempo real
    const clientes = new Set();
    function enviar(c, msg) { setTimeout(() => c.ws._recibir(msg), 40); }
    // En los avisos del móvil, los de urgencia alta van marcados (igual que server.js)
    const paraAviso = (t) => (t.urgencia === 'Alta' ? { ...t, ubicacion: `🔴 URGENTE · ${t.ubicacion}` } : t);
    function difundir(msg, filtro = () => true) {
      for (const c of clientes) if (filtro(c)) enviar(c, c.cliente === 'servicio' && msg.trabajo ? { ...msg, trabajo: paraAviso(msg.trabajo) } : msg);
    }
    function conectados() {
      const app = new Set(), web = new Set();
      for (const c of clientes) if (c.sesion.rol === 'tecnico') (c.cliente === 'servicio' ? app : web).add(c.sesion.nombre);
      return CONFIG.tecnicos.map((n) => ({ nombre: n, avisos: app.has(n), web: web.has(n) }));
    }
    let firmaCon = '';
    function avisarConectados() {
      const lista = conectados();
      const f = JSON.stringify(lista);
      if (f === firmaCon) return;
      firmaCon = f;
      difundir({ tipo: 'conectados', lista }, (c) => c.sesion.rol === 'responsable');
      cambio();
    }
    const evento = (tipo, t, salvo) => {
      const esEl = (c) => !!salvo && c.sesion.rol === 'tecnico' && c.sesion.nombre === salvo;
      difundir({ tipo, trabajo: copia(t) }, (c) => !esEl(c));
      if (salvo) difundir({ tipo: 'actualizado', trabajo: copia(t) }, esEl);
      cambio();
    };

    const ultimoAviso = new Map();
    for (const t of datos.trabajos) if (t.estado === 'Pendiente') ultimoAviso.set(t.id, Date.now());
    setInterval(() => {
      for (const t of pendientes()) {
        const limite = Date.now() - (t.urgencia === 'Alta' ? CONFIG.recordatorioUrgenteMinutos : CONFIG.recordatorioMinutos) * 60000;
        if ((ultimoAviso.get(t.id) || 0) <= limite) recordar(t);
      }
    }, 30000);
    function recordar(t) {
      ultimoAviso.set(t.id, Date.now());
      difundir({ tipo: 'recordatorio', trabajo: copia(t) }, (c) => c.sesion.rol === 'tecnico');
    }

    class WS {
      constructor(url) {
        this.readyState = 0;
        this.onopen = this.onmessage = this.onclose = this.onerror = null;
        const u = new URL(url, 'http://demo');
        this._token = u.searchParams.get('token') || '';
        this._cliente = u.searchParams.get('cliente') === 'servicio' ? 'servicio' : 'web';
        setTimeout(() => conectar(this), 80);
      }
      send(d) { try { const m = JSON.parse(d); if (m.tipo === 'ping') this._recibir({ tipo: 'pong', hora: ahora() }); } catch { /* */ } }
      close(code = 1000) {
        if (this.readyState >= 2) return;
        this.readyState = 3;
        for (const c of [...clientes]) if (c.ws === this) clientes.delete(c);
        avisarConectados();
        setTimeout(() => this.onclose && this.onclose({ code }), 0);
      }
      _recibir(msg) { if (this.readyState === 1 && this.onmessage) this.onmessage({ data: JSON.stringify(msg) }); }
    }
    function conectar(ws) {
      if (ws.readyState !== 0) return;
      ws.readyState = 1;
      const sesion = datos.sesiones[ws._token];
      if (ws.onopen) ws.onopen({});
      if (!sesion) { ws._recibir({ tipo: 'sesion_invalida' }); ws.close(4001); return; }
      clientes.add({ ws, sesion, token: ws._token, cliente: ws._cliente });
      const hola = { tipo: 'hola', nombre: sesion.nombre, rol: sesion.rol, hora: ahora() };
      if (sesion.rol === 'tecnico') hola.pendientes = ws._cliente === 'servicio' ? pendientes().map(paraAviso) : pendientes();
      if (sesion.rol === 'responsable') hola.conectados = conectados();
      enviar({ ws }, hola);
      avisarConectados();
    }

    // ---------------------------------------------------------- API (igual que server.js)
    function crearSesion(rol, nombre, admin) {
      const token = Math.random().toString(16).slice(2) + Date.now().toString(16);
      datos.sesiones[token] = { rol, nombre, admin: admin ? 1 : 0 };
      guardar();
      return token;
    }
    function exigir(s, rol) {
      if (!s) throw new ErrorApi(401, 'Sesión no iniciada o caducada');
      if (rol && s.rol !== rol) throw new ErrorApi(403, 'No tienes permiso para esta acción');
    }
    const esAdmin = (s) => !!s && s.rol === 'responsable' && (!CONFIG.administradores.length || (s.admin === 1 && CONFIG.administradores.includes(s.nombre)));
    function exigirAdmin(s, mensaje = 'Solo el administrador puede crear o cambiar los trabajos predeterminados') {
      exigir(s, 'responsable');
      if (!esAdmin(s)) throw new ErrorApi(403, mensaje);
    }
    function crearTrabajo(b, quien, recurrente) {
      const ubicacion = texto(b.ubicacion, 200), descripcion = texto(b.descripcion);
      let tipologia = texto(b.tipologia, 60);
      if (!ubicacion) throw new ErrorApi(400, 'Falta la ubicación');
      if (!descripcion) throw new ErrorApi(400, 'Falta la descripción');
      if (tipologia && !CONFIG.tipologias.includes(tipologia)) tipologia = 'Varios';
      const d = new Date();
      const t = { id: ++datos.seq, departamento: 'Mantenimiento', fecha: fechaLocal(d), turno: turnoDe(d), ubicacion, descripcion, tipologia: tipologia || null, urgencia: urgenciaDe(b.urgencia),
        estado: 'Pendiente', tecnico: null, tecnico2: null, observaciones: null, creado_por: quien, creado_en: ahora(d), aceptado_en: null, hora_inicio: null, hora_fin: null,
        pausado_en: null, pausa_seg: 0, pausas: 0, fotos: listaFotos(b.fotos), fotos_obs: null, relevos: null, recurrente: recurrente || null, actualizado_en: ahora(d) };
      datos.trabajos.push(t);
      ultimoAviso.set(t.id, Date.now());
      const p = b.predeterminado && datos.predeterminados.find((x) => x.id === Number(b.predeterminado));
      if (p) { p.usos++; p.ultimo_uso = ahora(d); avisarPredeterminados(); }
      evento('nuevo', t);
      return copia(t);
    }
    function soltar(t, nota, ya) {
      const antes = relevosDe(t);
      const seg = Math.max(0, tiempos(t).trabajo - antes.reduce((s, x) => s + x.seg, 0));
      antes.push({ tecnico: t.tecnico, tecnico2: t.tecnico2, hora: ya, nota, fotos: t.fotos_obs || null, seg });
      Object.assign(t, { estado: 'Pendiente', tecnico: null, tecnico2: null, aceptado_en: null, pausas: (t.pausas || 0) + (t.pausado_en ? 0 : 1),
        pausado_en: t.pausado_en || ya, relevos: JSON.stringify(antes), observaciones: null, fotos_obs: null });
    }
    function cambiarEstado(id, yo, b) {
      const t = porId(id);
      if (!t) throw new ErrorApi(404, 'El trabajo no existe (puede que se haya borrado)');
      const ya = ahora();
      let otros = [], soltado = false;
      const pausar = (x) => Object.assign(x, { estado: 'En pausa', pausado_en: ya, pausas: (x.pausas || 0) + 1, actualizado_en: ya });
      switch (b.estado) {
        case 'Aprobado':
          if (t.estado !== 'Pendiente') throw t.tecnico ? new ErrorApi(409, 'Este trabajo ya lo ha cogido {t}', { t: t.tecnico }) : new ErrorApi(409, 'Este trabajo ya no está pendiente');
          Object.assign(t, { estado: 'Aprobado', tecnico: yo, turno: turnoDe(), aceptado_en: ya });
          break;
        case 'En progreso':
          if (!['Aprobado', 'En pausa'].includes(t.estado) || t.tecnico !== yo) throw new ErrorApi(409, 'Solo puedes empezar o reanudar un trabajo asignado a ti');
          if (t.pausado_en) Object.assign(t, { pausa_seg: (t.pausa_seg || 0) + segundosEntre(t.pausado_en, ya), pausado_en: null });
          Object.assign(t, { estado: 'En progreso', hora_inicio: t.hora_inicio || ya });
          otros = datos.trabajos.filter((x) => x.id !== id && x.tecnico === yo && x.estado === 'En progreso');
          otros.forEach(pausar);
          break;
        case 'En pausa':
          if (t.estado !== 'En progreso' || t.tecnico !== yo) throw new ErrorApi(409, 'Solo puedes pausar un trabajo en progreso y asignado a ti');
          pausar(t);
          break;
        case 'Completado':
          if (t.estado !== 'En progreso' || t.tecnico !== yo) throw new ErrorApi(409, 'Solo puedes completar un trabajo en progreso y asignado a ti');
          if (!texto(b.observaciones) && !t.observaciones) throw new ErrorApi(400, 'Escribe algo en las observaciones o marca que está todo OK');
          Object.assign(t, { estado: 'Completado', hora_fin: ya, observaciones: texto(b.observaciones) || t.observaciones });
          break;
        case 'Pendiente':
          if (t.tecnico === yo && ['En progreso', 'En pausa'].includes(t.estado)) {
            const nota = texto(b.observaciones);
            if (!nota) throw new ErrorApi(400, 'Escribe qué has hecho y qué falta, para quien lo siga');
            soltar(t, nota, ya);
            soltado = true;
            ultimoAviso.set(id, Date.now());
            break;
          }
          if (t.estado !== 'Aprobado' || t.tecnico !== yo) throw new ErrorApi(409, 'Solo puedes devolver un trabajo aprobado que no hayas empezado');
          Object.assign(t, { estado: 'Pendiente', tecnico: null, tecnico2: null, aceptado_en: null });
          ultimoAviso.set(id, Date.now());
          break;
        default:
          throw new ErrorApi(400, 'Estado no válido');
      }
      t.actualizado_en = ya;
      for (const x of otros) evento('actualizado', x);
      evento(t.estado === 'Pendiente' ? 'nuevo' : 'actualizado', t, soltado ? yo : null);
      return { ...copia(t), pausados: otros.map((x) => x.id) };
    }

    // Tareas recurrentes (igual que server.js; usa recurrentes.js, que la vista previa carga antes)
    const proximaDe = (programa) => Recurrentes.proxima(programa, CONFIG.turnos);
    const recurOrdenadas = () => datos.recurrentes.slice().sort((a, b) => b.activa - a.activa || String(a.proxima).localeCompare(String(b.proxima)) || a.id - b.id).map(copia);
    function avisarRecurrentes() { difundir({ tipo: 'recurrentes' }, (c) => esAdmin(c.sesion)); cambio(); }
    function datosRecurrente(b) {
      const ubicacion = texto(b.ubicacion, 200), descripcion = texto(b.descripcion);
      if (!ubicacion) throw new ErrorApi(400, 'Falta la ubicación');
      if (!descripcion) throw new ErrorApi(400, 'Falta la descripción');
      const { programa, error } = Recurrentes.revisar(b.programa, CONFIG.turnos);
      if (error) throw new ErrorApi(400, error);
      return { ubicacion, descripcion, tipologia: CONFIG.tipologias.includes(b.tipologia) ? b.tipologia : null, urgencia: urgenciaDe(b.urgencia), programa };
    }
    /** Le ha llegado la hora. Devuelve el trabajo creado, o null si la anterior sigue pendiente. */
    function sale(r) {
      const cuando = r.proxima;
      r.proxima = proximaDe(r.programa);
      const sinCoger = datos.trabajos.find((t) => t.recurrente === r.id && t.estado === 'Pendiente');
      if (sinCoger) { r.omitida = cuando; recordar(sinCoger); avisarRecurrentes(); return null; }
      const t = crearTrabajo(r, r.creado_por, r.id);
      Object.assign(r, { ultima: t.creado_en, ultimo_trabajo: t.id, omitida: null });
      avisarRecurrentes();
      return t;
    }
    /** Las que un técnico aceptó o dejó en pausa y no acabó en su turno vuelven solas a la lista */
    function devolverOlvidadas() {
      for (const t of datos.trabajos.filter((x) => x.recurrente && ['Aprobado', 'En pausa'].includes(x.estado) && Recurrentes.olvidada(x, CONFIG.turnos))) {
        const ya = ahora();
        if (t.estado === 'En pausa') soltar(t, Recurrentes.NOTA_OLVIDADA, ya); else Object.assign(t, { estado: 'Pendiente', tecnico: null, tecnico2: null, aceptado_en: null });
        t.actualizado_en = ya;
        ultimoAviso.set(t.id, Date.now());
        evento('nuevo', t);
      }
    }
    const revisarRecurrentes = () => { devolverOlvidadas(); datos.recurrentes.filter((r) => r.activa && r.proxima && r.proxima <= ahora()).forEach(sale); };
    setInterval(revisarRecurrentes, 5000);
    setTimeout(revisarRecurrentes, 1500);

    // Trabajos predeterminados (igual que server.js; usa parecidos.js, que la vista previa carga antes)
    const sinonimos = () => (datos.sinonimos == null ? Parecidos.SINONIMOS_DEFECTO : datos.sinonimos);
    const predOrdenados = () => datos.predeterminados.slice().sort((a, b) => b.usos - a.usos || a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })).map(copia);
    function avisarPredeterminados() { difundir({ tipo: 'predeterminados' }, (c) => c.sesion.rol === 'responsable'); cambio(); }
    function datosPredeterminado(b, id) {
      const nombre = texto(b.nombre, 60), descripcion = texto(b.descripcion);
      const tipologia = CONFIG.tipologias.includes(b.tipologia) ? b.tipologia : null;
      if (!nombre) throw new ErrorApi(400, 'Ponle un nombre para la lista');
      if (!descripcion) throw new ErrorApi(400, 'Falta la descripción');
      const { mismo } = Parecidos.crear(sinonimos()).comprobar(predOrdenados(), nombre, '', id);
      if (mismo) throw new ErrorApi(409, 'Ya existe «{n}»: es el mismo trabajo con otro nombre', { n: mismo.nombre });
      return { nombre, tipologia, descripcion };
    }

    function api(m, ruta, q, b, token) {
      const s = token ? datos.sesiones[token] : undefined;
      if (ruta === '/api/config' && m === 'GET') {
        return { nombreHotel: CONFIG.nombreHotel, departamento: CONFIG.departamento, tecnicos: CONFIG.tecnicos, responsables: CONFIG.responsables,
          administradores: CONFIG.administradores, maxFotos: 6, tipologias: CONFIG.tipologias, urgencias: URGENCIAS, estados: ESTADOS, turnos: CONFIG.turnos.map((t) => t.nombre), horasTurnos: CONFIG.turnos, codigoTecnicos: true, servidor: ['http://192.168.0.50:8085'] };
      }
      if (ruta === '/api/login' && m === 'POST') {
        if (b.rol === 'responsable') {
          const nombre = texto(b.nombre, 80) || CONFIG.responsables[0];
          if (!CONFIG.responsables.includes(nombre)) throw new ErrorApi(400, 'Responsable desconocido');
          const admin = CONFIG.administradores.includes(nombre);
          if (String(b.pin || '') !== (admin ? CONFIG.pinAdministrador : CONFIG.pinResponsable)) throw new ErrorApi(401, 'PIN incorrecto');
          const token = crearSesion('responsable', nombre, admin);
          return { token, rol: 'responsable', nombre, admin: esAdmin(datos.sesiones[token]) };
        }
        const nombre = texto(b.nombre, 80);
        if (!CONFIG.tecnicos.includes(nombre)) throw new ErrorApi(400, 'Elige tu nombre de la lista');
        if (String(b.codigo || '').trim().toLowerCase() !== CONFIG.codigoTecnicos) throw new ErrorApi(401, 'Código del hotel incorrecto. Pídeselo al responsable.');
        return { token: crearSesion('tecnico', nombre), rol: 'tecnico', nombre };
      }
      if (ruta === '/api/logout' && m === 'POST') {
        if (s) {
          delete datos.sesiones[token];
          guardar();
          for (const c of [...clientes]) if (c.token === token) { c.ws._recibir({ tipo: 'sesion_cerrada' }); c.ws.close(4001); }
        }
        return { ok: true };
      }
      if (ruta === '/api/sesion' && m === 'GET') { exigir(s); return { rol: s.rol, nombre: s.nombre, admin: esAdmin(s) }; }
      if (ruta === '/api/conectados' && m === 'GET') { exigir(s, 'responsable'); return conectados(); }
      if (ruta === '/api/trabajos' && m === 'GET') {
        exigir(s);
        const vista = q.get('vista');
        if (s.rol === 'tecnico' || vista) {
          if (vista === 'mios') {
            const hace7 = fechaLocal(new Date(Date.now() - 7 * 86400000));
            return datos.trabajos
              .filter((t) => (t.tecnico === s.nombre || t.tecnico2 === s.nombre) && (['Aprobado', 'En progreso', 'En pausa'].includes(t.estado) || t.fecha >= hace7))
              .sort((a, b) => ({ 'En progreso': 0, 'En pausa': 1, Aprobado: 2 }[a.estado] ?? 3) - ({ 'En progreso': 0, 'En pausa': 1, Aprobado: 2 }[b.estado] ?? 3) || b.id - a.id)
              .map(copia);
          }
          return pendientes();
        }
        const desde = q.get('desde'), hasta = q.get('hasta'), estado = q.get('estado'), tecnico = q.get('tecnico'), urgencia = q.get('urgencia'), abiertos = q.get('incluirAbiertos') === '1';
        return datos.trabajos
          .filter((t) => {
            const enFechas = (!desde || t.fecha >= desde) && (!hasta || t.fecha <= hasta);
            if ((desde || hasta) && !(enFechas || (abiertos && t.estado !== 'Completado'))) return false;
            if (estado && t.estado !== estado) return false;
            if (tecnico && !tecnicosDe(t).includes(tecnico)) return false;
            if (urgencia && (t.urgencia || 'ninguna') !== urgencia) return false;
            return true;
          })
          .sort((a, b) => ordenEstado[a.estado] - ordenEstado[b.estado] || porPrioridad(a, b))
          .map(copia);
      }
      if (ruta === '/api/fotos' && m === 'POST') {
        exigir(s);
        const id = 'f' + Math.random().toString(16).slice(2);
        datos.fotos[id] = b.foto;
        return { id };
      }
      if (ruta === '/api/trabajos' && m === 'POST') { exigir(s, 'responsable'); return crearTrabajo(b, s.nombre); }
      const mId = ruta.match(/^\/api\/trabajos\/(\d+)(\/estado|\/fotos)?$/);
      if (mId) {
        exigir(s);
        const id = Number(mId[1]);
        const t = porId(id);
        if (!t) throw new ErrorApi(404, 'El trabajo no existe (puede que se haya borrado)');
        if (!mId[2] && m === 'GET') return copia(t);
        if (mId[2] === '/fotos' && m === 'POST') {
          exigir(s, 'tecnico');
          if (t.tecnico !== s.nombre || !['En progreso', 'En pausa'].includes(t.estado)) throw new ErrorApi(409, 'Solo puedes añadir fotos a un trabajo empezado y asignado a ti');
          t.fotos_obs = listaFotos(b.fotos);
          evento('actualizado', t);
          return copia(t);
        }
        if (mId[2] === '/estado' && m === 'POST') { exigir(s, 'tecnico'); return cambiarEstado(id, s.nombre, b); }
        if (!mId[2] && m === 'PUT') {
          exigir(s, 'responsable');
          const antes = t.estado;
          const c = { ...t };
          if (b.ubicacion !== undefined) c.ubicacion = texto(b.ubicacion, 200) || t.ubicacion;
          if (b.descripcion !== undefined) c.descripcion = texto(b.descripcion) || t.descripcion;
          if (b.tipologia !== undefined) c.tipologia = CONFIG.tipologias.includes(b.tipologia) ? b.tipologia : null;
          if (b.urgencia !== undefined) c.urgencia = urgenciaDe(b.urgencia);
          if (b.observaciones !== undefined) c.observaciones = texto(b.observaciones) || null;
          if (b.turno !== undefined) c.turno = texto(b.turno, 40) || null;
          if (b.fotos !== undefined) c.fotos = listaFotos(b.fotos);
          const valido = (n, antes) => (n && (CONFIG.tecnicos.includes(n) || n === antes) ? n : null);
          if (b.tecnico !== undefined) c.tecnico = valido(b.tecnico, t.tecnico);
          if (b.tecnico2 !== undefined) { const t2 = valido(b.tecnico2, t.tecnico2); c.tecnico2 = t2 && t2 !== c.tecnico ? t2 : null; }
          if (b.estado !== undefined && ESTADOS.includes(b.estado)) c.estado = b.estado;
          const ya = ahora();
          const aMedias = !!t.pausado_en && ['Pendiente', 'Aprobado'].includes(t.estado);
          const sinHoras = () => {
            if (aMedias) return;
            Object.assign(c, { hora_inicio: null, hora_fin: null, pausado_en: null, pausa_seg: 0, pausas: 0 });
            if (c.relevos) c.relevos = JSON.stringify(relevosDe(c).map((x) => ({ ...x, seg: 0 })));
          };
          const cerrarPausa = () => { if (c.pausado_en) { c.pausa_seg = (c.pausa_seg || 0) + segundosEntre(c.pausado_en, ya); c.pausado_en = null; } };
          if (c.estado === 'Pendiente') { Object.assign(c, { tecnico: null, tecnico2: null, aceptado_en: null }); sinHoras(); }
          else {
            if (!c.tecnico) throw new ErrorApi(400, 'Para poner el estado «{estado}» hay que elegir un técnico', { estado: c.estado });
            if (!c.aceptado_en) c.aceptado_en = ya;
            if (c.estado === 'Aprobado') sinHoras();
            if (c.estado === 'En progreso') { c.hora_inicio = c.hora_inicio || ya; c.hora_fin = null; cerrarPausa(); }
            if (c.estado === 'En pausa') { c.hora_inicio = c.hora_inicio || ya; c.hora_fin = null; if (!c.pausado_en) { c.pausado_en = ya; c.pausas = (c.pausas || 0) + 1; } }
            if (c.estado === 'Completado') { c.hora_inicio = c.hora_inicio || ya; cerrarPausa(); c.hora_fin = c.hora_fin || ya; }
          }
          c.actualizado_en = ya;
          Object.assign(t, c);
          if (t.estado === 'Pendiente' && antes !== 'Pendiente') { ultimoAviso.set(id, Date.now()); evento('nuevo', t); } else evento('actualizado', t);
          return copia(t);
        }
        if (!mId[2] && m === 'DELETE') {
          exigir(s, 'responsable');
          datos.trabajos = datos.trabajos.filter((x) => x.id !== id);
          difundir({ tipo: 'eliminado', id });
          cambio();
          return { ok: true };
        }
      }
      if (ruta === '/api/predeterminados' && m === 'GET') { exigir(s, 'responsable'); return { lista: predOrdenados(), sinonimos: sinonimos() }; }
      if (ruta === '/api/predeterminados' && m === 'POST') {
        exigirAdmin(s);
        const d = datosPredeterminado(b, null);
        const ya = ahora();
        const p = { id: ++datos.seqPred, ...d, usos: 0, ultimo_uso: null, creado_por: s.nombre, creado_en: ya, actualizado_en: ya };
        datos.predeterminados.push(p);
        avisarPredeterminados();
        return copia(p);
      }
      const mP = ruta.match(/^\/api\/predeterminados\/(\d+)(\/juntar)?$/);
      if (mP) {
        exigirAdmin(s);
        const id = Number(mP[1]);
        const p = datos.predeterminados.find((x) => x.id === id);
        if (!p) throw new ErrorApi(404, 'Ese trabajo predeterminado ya no existe (puede que lo haya borrado otro responsable)');
        if (!mP[2] && m === 'PUT') { Object.assign(p, datosPredeterminado(b, id), { actualizado_en: ahora() }); avisarPredeterminados(); return copia(p); }
        if (!mP[2] && m === 'DELETE') { datos.predeterminados = datos.predeterminados.filter((x) => x.id !== id); avisarPredeterminados(); return { ok: true }; }
        if (mP[2] && m === 'POST') {
          const otro = datos.predeterminados.find((x) => x.id === Number(b.con));
          if (!otro || otro.id === id) throw new ErrorApi(400, 'Elige otro trabajo predeterminado para juntar');
          p.usos += otro.usos;
          if ((otro.ultimo_uso || '') > (p.ultimo_uso || '')) p.ultimo_uso = otro.ultimo_uso;
          p.actualizado_en = ahora();
          datos.predeterminados = datos.predeterminados.filter((x) => x.id !== otro.id);
          avisarPredeterminados();
          return copia(p);
        }
      }
      if (ruta === '/api/sinonimos' && m === 'PUT') {
        exigirAdmin(s);
        datos.sinonimos = String(b.texto == null ? '' : b.texto).replace(/\r/g, '').slice(0, 5000).trim();
        avisarPredeterminados();
        return { ok: true };
      }
      if (/^\/api\/recurrentes(\/|$)/.test(ruta)) exigirAdmin(s, 'Solo el administrador puede programar tareas recurrentes');
      if (ruta === '/api/recurrentes' && m === 'GET') return recurOrdenadas();
      if (ruta === '/api/recurrentes' && m === 'POST') {
        const d = datosRecurrente(b), ya = ahora();
        const r = { id: ++datos.seqRec, ...d, activa: 1, proxima: proximaDe(d.programa), ultima: null, ultimo_trabajo: null, omitida: null, creado_por: s.nombre, creado_en: ya, actualizado_en: ya };
        datos.recurrentes.push(r);
        avisarRecurrentes();
        return copia(r);
      }
      const mR = ruta.match(/^\/api\/recurrentes\/(\d+)(\/activa)?$/);
      if (mR) {
        const r = datos.recurrentes.find((x) => x.id === Number(mR[1]));
        if (!r) throw new ErrorApi(404, 'Esa tarea recurrente ya no existe');
        if (m === 'DELETE') { datos.recurrentes = datos.recurrentes.filter((x) => x !== r); avisarRecurrentes(); return { ok: true }; }
        if (mR[2]) r.activa = b.activa ? 1 : 0; else Object.assign(r, datosRecurrente(b));
        Object.assign(r, { proxima: r.activa ? proximaDe(r.programa) : null, omitida: null, actualizado_en: ahora() });
        avisarRecurrentes();
        return copia(r);
      }
      throw new ErrorApi(404, 'Ruta no encontrada');
    }

    function filasCsv(desde, hasta) {
      const f = (x) => { if (!x) return ''; const [a, m, d] = x.split('-'); return `${d}/${m}/${a}`; };
      const h = (x) => (x ? x.slice(11, 16) : '');
      const fh = (x) => (x ? `${f(x.slice(0, 10))} ${h(x)}` : '');
      const filas = datos.trabajos.filter((t) => t.fecha >= desde && t.fecha <= hasta).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.id - b.id));
      return [['Nº de parte', 'Fecha y hora de creación', 'Turno', 'Nombre del Técnico', 'Área / Ubicación', 'Descripción del Trabajo', 'Fecha y hora de inicio', 'Fecha y hora de fin', 'Estado', 'Tipología', 'Urgencia', 'Observaciones', 'Duración (min)', 'Pausas (min)']]
        .concat(filas.map((t) => {
          const tt = tiempos(t);
          const dur = t.hora_fin && tt.trabajo != null ? Math.round(tt.trabajo / 60) : '';
          const pau = t.hora_inicio && tt.pausa ? Math.round(tt.pausa / 60) : '';
          const obs = [...relevosDe(t).map((r) => `${r.tecnico} (${fh(r.hora)}): ${r.nota}`), t.observaciones].filter(Boolean).join(' | ');
          return [t.id, fh(t.creado_en), t.turno, tecnicosDe(t).join('/'), t.ubicacion, t.descripcion, fh(t.hora_inicio), fh(t.hora_fin), t.estado, t.tipologia, t.urgencia, obs, dur, pau]
            .map((v) => (v == null ? '' : String(v)));
        }));
    }
    function exportarCsv(desde, hasta) {
      const celda = (s) => (/[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
      return filasCsv(desde, hasta).map((f) => f.map(celda).join(';')).join('\n');
    }

    // ---------------------------------------------------------- Lo que usan las páginas
    const sesionTecnico = {};
    const appsConectadas = {};
    return {
      CONFIG,
      WS,
      urlFoto,
      fetch(url, init = {}) {
        const u = new URL(url, 'http://demo');
        const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : u.searchParams.get('token') || '';
        let cuerpo = {};
        const esFoto = !!init.body && typeof init.body.arrayBuffer === 'function';  // «instanceof Blob» no vale: viene de otro marco
        try { if (init.body && !esFoto) cuerpo = JSON.parse(init.body); } catch { /* */ }
        return new Promise((resolve) => {
          const lector = esFoto && new FileReader();
          if (lector) { lector.onload = () => { cuerpo = { foto: lector.result }; setTimeout(contestar, 500); }; lector.readAsDataURL(init.body); } else setTimeout(contestar, 60);
          function contestar() {
            let status = 200, out;
            try { out = api((init.method || 'GET').toUpperCase(), u.pathname, u.searchParams, cuerpo, token); }
            catch (e) { status = e.status || 500; out = { error: mensajeError(e, (init.headers && init.headers['X-Idioma']) || 'es') }; }
            resolve({ ok: status < 400, status, json: async () => JSON.parse(JSON.stringify(out)) });
          }
        });
      },
      exportarCsv,
      filasCsv,
      trabajos: () => datos.trabajos.map(copia),
      pendientes,
      conectados,
      alCambiar(f) { oyentes.push(f); },
      /** Tareas recurrentes activas, y hacer como si a una le hubiera llegado la hora */
      recurrentes: () => recurOrdenadas().filter((r) => r.activa),
      llegaLaHora(id) { return copia(sale(datos.recurrentes.find((r) => r.id === id))); },
      crearTrabajoComoJoaquin(b) { return crearTrabajo(b, 'Joaquín'); },
      /** Hace una acción como si la hiciera ese técnico desde su móvil */
      comoTecnico(nombre, id, estado, observaciones) { return cambiarEstado(id, nombre, { estado, observaciones }); },
      /** Simula que ese técnico tiene (o no) la app con sesión iniciada */
      appConectada(nombre, si) {
        if (si && !appsConectadas[nombre]) {
          sesionTecnico[nombre] = sesionTecnico[nombre] || crearSesion('tecnico', nombre);
          appsConectadas[nombre] = new WS(`/ws?cliente=servicio&token=${sesionTecnico[nombre]}`);
        } else if (!si && appsConectadas[nombre]) {
          appsConectadas[nombre].close();
          delete appsConectadas[nombre];
        }
      },
      reiniciar() { try { Almacen.removeItem(clave); } catch { /* */ } location.reload(); },
    };
  };
})();
