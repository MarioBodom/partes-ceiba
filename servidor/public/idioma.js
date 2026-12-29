/* Idiomas de la app: español (el del código) y portugués.
   Lo usan las pantallas (navegador y apps) y el servidor (mensajes de error), igual que parecidos.js.
   Cada texto se escribe en español dentro de T('…'); aquí está su traducción al portugués.
   {x} dentro de un texto se sustituye por el valor que se le pasa: T('Trabajo #{id}', { id: 5 }). */
(function (raiz) {
  'use strict';

  const PT = require_pt();

  const normal = (s) => String(s).replace(/\s+/g, ' ').trim();
  const PT_NORMAL = {};
  for (const k of Object.keys(PT)) PT_NORMAL[normal(k)] = PT[k];

  function formatear(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
  }
  /** Devuelve el texto en el idioma pedido ('es' o 'pt'). Si no hay traducción, lo deja en español. */
  function traducir(texto, vars, idioma) {
    const s = texto == null ? '' : String(texto);
    let t = s;
    if (idioma === 'pt') {
      if (Object.prototype.hasOwnProperty.call(PT, s)) t = PT[s];
      else if (Object.prototype.hasOwnProperty.call(PT_NORMAL, normal(s))) t = PT_NORMAL[normal(s)];
    }
    return formatear(t, vars);
  }

  const base = { PT, traducir, IDIOMAS: ['es', 'pt'] };
  if (typeof module === 'object' && module.exports) { module.exports = base; return; }

  // ------------------------------------------------------------ En el navegador
  const CLAVE = 'partes_idioma';
  const nav = String((raiz.navigator && navigator.language) || '').toLowerCase();
  // Por defecto: los técnicos en portugués (salvo móvil en español); los responsables en español (salvo PC en portugués)
  const defecto = raiz.IDIOMA_DEFECTO || (String(location.pathname).startsWith('/responsable')
    ? (nav.startsWith('pt') ? 'pt' : 'es')
    : (nav.startsWith('es') ? 'es' : 'pt'));
  let idioma = null;
  try { idioma = localStorage.getItem(CLAVE); } catch { /* sin almacenamiento */ }
  if (!base.IDIOMAS.includes(idioma)) idioma = defecto;
  const oyentes = [];

  const faltan = new Set();  // textos sin traducción vistos en esta pantalla (Idioma.faltan, para revisar)
  const T = (texto, vars) => {
    if (idioma === 'pt' && texto && !Object.prototype.hasOwnProperty.call(PT, texto) && !Object.prototype.hasOwnProperty.call(PT_NORMAL, normal(texto))) faltan.add(texto);
    return traducir(texto, vars, idioma);
  };

  // Traduce los textos fijos del HTML marcados con data-t (contenido), data-t-ph (placeholder),
  // data-t-title (title) y data-t-aria (aria-label). Se guarda el original para poder volver al español.
  function aplicar(dentro) {
    const r = dentro || document;
    document.documentElement.lang = idioma;
    r.querySelectorAll('[data-t]').forEach((el) => {
      if (!el.dataset.t) el.dataset.t = normal(el.innerHTML);
      el.innerHTML = T(el.dataset.t);
    });
    for (const [marca, atributo] of [['tPh', 'placeholder'], ['tTitle', 'title'], ['tAria', 'aria-label']]) {
      const sel = '[data-' + marca.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()) + ']';
      r.querySelectorAll(sel).forEach((el) => {
        if (!el.dataset[marca]) el.dataset[marca] = el.getAttribute(atributo) || '';
        el.setAttribute(atributo, T(el.dataset[marca]));
      });
    }
  }
  function cambiar(nuevo) {
    if (!base.IDIOMAS.includes(nuevo) || nuevo === idioma) return;
    idioma = nuevo;
    try { localStorage.setItem(CLAVE, nuevo); } catch { /* sin almacenamiento */ }
    aplicar();
    for (const f of oyentes) f(nuevo);
  }

  raiz.T = T;
  raiz.Idioma = {
    get actual() { return idioma; },
    cambiar,
    aplicar,
    alCambiar(f) { oyentes.push(f); },
    traducir,
    faltan,
  };

  // ------------------------------------------------------------ Traducciones al portugués
  function require_pt() {
    return {
      // Valores (estados, tipologías, turnos, departamento)
      "Pendiente": "Pendente",
      "Aprobado": "Aprovado",
      "En progreso": "Em curso",
      "En pausa": "Em pausa",
      "Completado": "Concluído",
      "Todos": "Todos",
      "Electricidad": "Eletricidade",
      "Fontanería": "Canalização",
      "Carpintería": "Carpintaria",
      "Pintura": "Pintura",
      "Albañilería": "Alvenaria",
      "Varios": "Vários",
      "Mañana": "Manhã",
      "Tarde": "Tarde",
      "Noche": "Noite",
      "Mantenimiento": "Manutenção",
      // App de técnicos: entrada
      "Partes de trabajo": "Ordens de trabalho",
      "¿Quién eres?": "Quem és?",
      "Elige tu nombre…": "Escolhe o teu nome…",
      "Código del hotel": "Código do hotel",
      "Te lo da el responsable": "É o responsável que to dá",
      "Entrar": "Entrar",
      "Al entrar empezarás a recibir los avisos de trabajos nuevos. Cierra sesión al terminar tu turno.": "Ao entrar começas a receber os avisos de trabalhos novos. Termina a sessão no fim do teu turno.",
      "Servidor:": "Servidor:",
      "cambiar": "mudar",
      "Elige tu nombre de la lista": "Escolhe o teu nome da lista",
      "Escribe el código del hotel": "Escreve o código do hotel",
      "Sin conexión": "Sem ligação",
      "Reintentar": "Tentar de novo",
      "Volver": "Voltar",
      "Salir": "Sair",
      "En línea": "Ligado",
      "{n}, ¿cerrar sesión? Dejarás de recibir avisos de trabajos nuevos.": "{n}, terminar a sessão? Deixas de receber avisos de trabalhos novos.",
      "¿Cerrar sesión? Dejarás de recibir avisos de trabajos nuevos.": "Terminar a sessão? Deixas de receber avisos de trabalhos novos.",
      "Tu sesión ha caducado. Vuelve a entrar.": "A tua sessão expirou. Volta a entrar.",
      // App: avisos sobre la app
      "<b>Versión web.</b> Los trabajos nuevos aparecen solos mientras tengas esta pantalla abierta, pero <b>no llegan avisos con el iPhone bloqueado</b>: ábrela de vez en cuando para mirar.": "<b>Versão web.</b> Os trabalhos novos aparecem sozinhos enquanto tiveres este ecrã aberto, mas <b>não chegam avisos com o iPhone bloqueado</b>: abre-o de vez em quando para ver.",
      "Para tenerla como una app: pulsa <b>Compartir</b> (el cuadrado con la flecha) y luego <b>«Añadir a pantalla de inicio»</b>.": "Para a teres como uma app: carrega em <b>Partilhar</b> (o quadrado com a seta) e depois em <b>«Adicionar ao ecrã principal»</b>.",
      "<b>Estás usando el navegador.</b> Aquí solo verás los trabajos mientras tengas esta página abierta. Para recibir avisos con el móvil bloqueado, instala la app Android.": "<b>Estás a usar o navegador.</b> Aqui só vês os trabalhos enquanto tiveres esta página aberta. Para receber avisos com o telemóvel bloqueado, instala a app Android.",
      "Descargar la app": "Descarregar a app",
      "<b>Las notificaciones están desactivadas.</b> Sin ellas no te llegarán los trabajos nuevos.": "<b>As notificações estão desativadas.</b> Sem elas não te chegam os trabalhos novos.",
      "Activar notificaciones": "Ativar notificações",
      "<b>Ahorro de batería activo para esta app.</b> Puede cortar los avisos con el móvil bloqueado.": "<b>Poupança de bateria ativa para esta app.</b> Pode cortar os avisos com o telemóvel bloqueado.",
      "Permitir avisos siempre": "Permitir avisos sempre",
      // App: listas
      "Trabajos": "Trabalhos",
      "Mis trabajos": "Os meus trabalhos",
      "Trabajos pendientes": "Trabalhos pendentes",
      "Nuevo trabajo: {u}": "Trabalho novo: {u}",
      "Este trabajo lo ha cogido {t}": "Este trabalho foi aceite por {t}",
      "No hay trabajos pendientes 👍<br>Te avisaremos cuando llegue uno nuevo.": "Não há trabalhos pendentes 👍<br>Avisamos-te quando chegar um novo.",
      "Aún no tienes trabajos asignados.<br>Acepta uno desde «Trabajos».": "Ainda não tens trabalhos atribuídos.<br>Aceita um em «Trabalhos».",
      "Por hacer": "Por fazer",
      "Completados (últimos 7 días)": "Concluídos (últimos 7 dias)",
      "Cargando…": "A carregar…",
      // App: detalle
      "Trabajo #{id}": "Trabalho n.º {id}",
      "Sin asignar": "Sem atribuir",
      "Aceptar este trabajo": "Aceitar este trabalho",
      "Empezar (En progreso)": "Começar (Em curso)",
      "Devolver (no puedo hacerlo)": "Devolver (não posso fazê-lo)",
      "Marcar como completado": "Marcar como concluído",
      "Pausar (sale algo urgente)": "Pausar (surgiu algo urgente)",
      "Mientras está en pausa no cuenta el tiempo.": "Enquanto está em pausa, o tempo não conta.",
      "Reanudar el trabajo": "Retomar o trabalho",
      "En pausa desde las {h}. El tiempo no cuenta hasta que lo reanudes.": "Em pausa desde as {h}. O tempo não conta até o retomares.",
      "Este trabajo lo tiene {t}.": "Este trabalho está com {t}.",
      " · turno de {t}": " · turno da {t}",
      "{f} · creado a las {h}": "{f} · criado às {h}",
      "Ubicación": "Local",
      "Fecha": "Data",
      "Técnico": "Técnico",
      "Estado": "Estado",
      "Descripción": "Descrição",
      "Tipología": "Tipologia",
      "Urgencia": "Urgência",
      "Baja": "Baixa",
      "Media": "Média",
      "Alta": "Alta",
      "Urgencia baja": "Urgência baixa",
      "Urgencia media": "Urgência média",
      "Urgencia alta": "Urgência alta",
      "Todas": "Todas",
      "Sin clasificar": "Sem classificar",
      "Hora inicio": "Hora de início",
      "Hora final": "Hora de fim",
      "Tiempo trabajado": "Tempo trabalhado",
      "Observaciones": "Observações",
      "1 pausa": "1 pausa",
      "{n} pausas": "{n} pausas",
      "¿Devolver el trabajo? Volverá a avisarse a todos los técnicos.": "Devolver o trabalho? Todos os técnicos voltam a ser avisados.",
      "Trabajo aceptado. Lo tienes en «Mis trabajos».": "Trabalho aceite. Está em «Os meus trabalhos».",
      "Trabajo empezado. Hora de inicio guardada.": "Trabalho começado. Hora de início guardada.",
      "Trabajo en pausa. El tiempo no cuenta hasta que lo reanudes.": "Trabalho em pausa. O tempo não conta até o retomares.",
      "Trabajo completado. ¡Gracias!": "Trabalho concluído. Obrigado!",
      "Trabajo devuelto.": "Trabalho devolvido.",
      "Trabajo reanudado.": "Trabalho retomado.",
      "«{u}» queda en pausa.": "«{u}» fica em pausa.",
      // Observaciones obligatorias con fotos y trabajos que se dejan a medias para otro
      "No has escrito observaciones": "Não escreveste observações",
      "¿Hay algún desperfecto o algo que contar de este trabajo?": "Há algum estrago ou algo a dizer sobre este trabalho?",
      "Está todo OK": "Está tudo OK",
      "Todo OK": "Tudo OK",
      "Escribir observaciones": "Escrever observações",
      "Escribe algo en las observaciones o marca que está todo OK": "Escreve algo nas observações ou marca que está tudo OK",
      "Desperfectos, material usado, incidencias…": "Estragos, material usado, incidências…",
      "Para añadir fotos hace falta la versión nueva de la app.": "Para adicionar fotos é precisa a versão nova da app.",
      "Solo puedes añadir fotos a un trabajo empezado y asignado a ti": "Só podes adicionar fotos a um trabalho começado e atribuído a ti",
      "Hacer foto": "Tirar foto",
      "Elegir fotos": "Escolher fotos",
      "No puedo terminarlo: dejarlo para otro": "Não consigo terminá-lo: deixar para outro",
      "Dejarlo para otro técnico": "Deixar para outro técnico",
      "El trabajo vuelve el primero de la lista, con tu nota y tus fotos, para que otro lo termine.": "O trabalho volta ao topo da lista, com a tua nota e as tuas fotos, para que outro o termine.",
      "¿Qué has hecho y qué falta?": "O que fizeste e o que falta?",
      "Escribe qué has hecho y qué falta, para quien lo siga": "Escreve o que fizeste e o que falta, para quem o continuar",
      "Dejarlo en la lista": "Deixar na lista",
      "Trabajo dejado en la lista, el primero, para que otro lo termine.": "Trabalho deixado no topo da lista para que outro o termine.",
      "Para continuar": "Para continuar",
      "Para continuar: {u}": "Para continuar: {u}",
      "Lo empezó {t}": "Começado por {t}",
      "{t} lo dejó a medias": "{t} deixou-o a meio",
      "trabajó {m}": "trabalhou {m}",
      "{t} lo ha dejado a medias para otro: {u}": "{t} deixou a meio para outro: {u}",
      "antes: {t}": "antes: {t}",
      "Aceptar y continuarlo": "Aceitar e continuar",
      "Continuar el trabajo": "Continuar o trabalho",
      // Comunes
      "No hay conexión con el servidor. ¿Estás conectado al WiFi del hotel?": "Não há ligação ao servidor. Estás ligado ao Wi-Fi do hotel?",
      "Error {n}": "Erro {n}",
      // Web responsables: entrada y cabecera
      "Partes de Mantenimiento": "Trabalhos de Manutenção",
      "Partes de {d} · {h}": "Trabalhos de {d} · {h}",
      "Acceso del responsable": "Acesso do responsável",
      "Responsable": "Responsável",
      "¿Eres técnico? Usa la app del móvil o entra en <a href=\"/app/\">/app</a>.": "És técnico? Usa a app do telemóvel ou entra em <a href=\"/app/\">/app</a>.",
      "Cerrar sesión": "Terminar sessão",
      "¿Cerrar sesión?": "Terminar a sessão?",
      "Sin conexión con el servidor": "Sem ligação ao servidor",
      // Web: técnicos conectados
      "Técnicos que reciben avisos ahora ({n}):": "Técnicos que recebem avisos agora ({n}):",
      "Sesión iniciada en la app: recibe avisos": "Sessão iniciada na app: recebe avisos",
      "Solo en el navegador: no recibe avisos con el móvil bloqueado": "Só no navegador: não recebe avisos com o telemóvel bloqueado",
      "Sin sesión iniciada o fuera de la red": "Sem sessão iniciada ou fora da rede",
      "🟢 app con avisos · 🟡 solo navegador · ⚪ desconectado": "🟢 app com avisos · 🟡 só navegador · ⚪ desligado",
      "{t} ha aceptado: {u}": "{t} aceitou: {u}",
      "{t} ha empezado: {u}": "{t} começou: {u}",
      "{t} ha reanudado: {u}": "{t} retomou: {u}",
      "{t} ha pausado: {u}": "{t} pausou: {u}",
      "{t} ha completado: {u}": "{t} concluiu: {u}",
      // Web: barra, filtros y lista
      "+ Crear nuevo trabajo": "+ Criar trabalho novo",
      "Periodo": "Período",
      "Hoy (+ los abiertos)": "Hoje (+ os abertos)",
      "Últimos 7 días": "Últimos 7 dias",
      "Últimos 30 días": "Últimos 30 dias",
      "Este mes": "Este mês",
      "Elegir fechas…": "Escolher datas…",
      "Desde": "De",
      "Hasta": "Até",
      "Exportar a Excel": "Exportar para Excel",
      "Descarga los trabajos del periodo en un archivo que abre Excel": "Descarrega os trabalhos do período num ficheiro que abre no Excel",
      "Turno": "Turno",
      "Inicio": "Início",
      "Fin": "Fim",
      "Duración": "Duração",
      "Obs.:": "Obs.:",
      "No hay trabajos en este periodo.": "Não há trabalhos neste período.",
      "Actualizado a las {h}. La lista se actualiza sola.": "Atualizado às {h}. A lista atualiza-se sozinha.",
      "+ {m} en pausa": "+ {m} em pausa",
      "{m} en pausa": "{m} em pausa",
      "Suma del tiempo trabajado (sin pausas) de los trabajos de la lista": "Soma do tempo trabalhado (sem pausas) dos trabalhos da lista",
      // Web: nuevo trabajo y predeterminados
      "Nuevo trabajo": "Trabalho novo",
      "Trabajo predeterminado": "Trabalho predefinido",
      "Gestionar lista": "Gerir lista",
      "Ninguno (trabajo normal). Escribe para buscar…": "Nenhum (trabalho normal). Escreve para procurar…",
      "Ninguno (trabajo normal)": "Nenhum (trabalho normal)",
      "Quitar el predeterminado": "Tirar o predefinido",
      "Opcional. Al elegir uno se rellenan la descripción y la tipología.": "Opcional. Ao escolher um, preenchem-se a descrição e a tipologia.",
      "Ej.: 315, Piscina, Cocina…": "Ex.: 315, Piscina, Cozinha…",
      "(automática)": "(automática)",
      "— Sin indicar —": "— Sem indicar —",
      "— Sin asignar —": "— Sem atribuir —",
      "— Ninguno —": "— Nenhum —",
      "¿Qué hay que hacer?": "O que é preciso fazer?",
      "Guardar como predeterminado": "Guardar como predefinido",
      "Guardado como predeterminado": "Guardado como predefinido",
      "Se guardan la descripción y la tipología para usarlas otras veces. La ubicación se pone en cada trabajo.": "Guardam-se a descrição e a tipologia para as usar outras vezes. O local põe-se em cada trabalho.",
      "Nombre en la lista": "Nome na lista",
      "Cancelar": "Cancelar",
      "Guardar predeterminado": "Guardar predefinido",
      "Guardar y avisar": "Guardar e avisar",
      "Guardar": "Guardar",
      "1 uso": "1 uso",
      "{n} usos": "{n} usos",
      "Sin tipología": "Sem tipologia",
      "Usar ese": "Usar esse",
      "Ya existe: es el mismo trabajo con otro nombre.": "Já existe: é o mesmo trabalho com outro nome.",
      "Hay predeterminados parecidos. ¿Es alguno de estos?": "Há predefinidos parecidos. É algum destes?",
      "Crear igualmente": "Criar mesmo assim",
      "No hay ninguno con «{q}».": "Não há nenhum com «{q}».",
      "Aún no hay predeterminados. Se crean con «☆ Guardar como predeterminado».": "Ainda não há predefinidos. Criam-se com «☆ Guardar como predefinido».",
      "Escribe primero la descripción para poder guardarla como predeterminado.": "Escreve primeiro a descrição para a poderes guardar como predefinido.",
      "Se usa el predeterminado que ya existía: «{n}».": "Usa-se o predefinido que já existia: «{n}».",
      "Ponle un nombre para la lista.": "Dá-lhe um nome para a lista.",
      "«{n}» ya está en la lista de trabajos predeterminados.": "«{n}» já está na lista de trabalhos predefinidos.",
      "Trabajo creado. Se ha avisado a los técnicos con sesión iniciada.": "Trabalho criado. Os técnicos com sessão iniciada foram avisados.",
      // Web: gestionar predeterminados
      "Trabajos predeterminados": "Trabalhos predefinidos",
      "Los comparten todos los responsables. Editar o borrar uno no cambia los trabajos que ya se crearon con él.": "São partilhados por todos os responsáveis. Editar ou apagar um não altera os trabalhos já criados com ele.",
      "Buscar…": "Procurar…",
      "Buscar predeterminado": "Procurar predefinido",
      "Nuevo": "Novo",
      "Sinónimos para detectar parecidos": "Sinónimos para detetar parecidos",
      "Una línea por grupo, con las palabras separadas por «=». Así «Revisar AC» y «Comprobar aire acondicionado» se reconocen como el mismo trabajo. Sirven en español y en portugués.": "Uma linha por grupo, com as palavras separadas por «=». Assim «Revisar AC» e «Verificar ar condicionado» são reconhecidos como o mesmo trabalho. Servem em espanhol e em português.",
      "Sinónimos": "Sinónimos",
      "Guardar sinónimos": "Guardar sinónimos",
      "Sinónimos guardados.": "Sinónimos guardados.",
      "Posibles repetidos": "Possíveis repetidos",
      "«{b}» parece el mismo trabajo que «{a}».": "«{b}» parece o mesmo trabalho que «{a}».",
      "Al juntarlos se queda «{a}», el más usado, y se le suman los {u} del otro.": "Ao juntá-los fica «{a}», o mais usado, e somam-se-lhe os {u} do outro.",
      "Juntar": "Juntar",
      "Juntar con…": "Juntar com…",
      "Editar": "Editar",
      "Borrar": "Apagar",
      "último {f}": "último {f}",
      "aún sin usar": "ainda sem usar",
      "No hay ninguno con ese texto.": "Não há nenhum com esse texto.",
      "Aún no hay trabajos predeterminados. Pulsa «+ Nuevo» o guárdalos al crear un trabajo.": "Ainda não há trabalhos predefinidos. Carrega em «+ Novo» ou guarda-os ao criar um trabalho.",
      "No se ha creado otro: ese predeterminado ya existe.": "Não se criou outro: esse predefinido já existe.",
      "Predeterminado guardado.": "Predefinido guardado.",
      "«{n}» añadido a la lista.": "«{n}» adicionado à lista.",
      "¿Borrar «{n}»? Los trabajos que ya se crearon con él no cambian.": "Apagar «{n}»? Os trabalhos já criados com ele não mudam.",
      "Predeterminado borrado.": "Predefinido apagado.",
      "No hay otro predeterminado con el que juntarlo.": "Não há outro predefinido com que o juntar.",
      "Juntar «{n}» con": "Juntar «{n}» com",
      "Se queda «{n}»": "Fica «{n}»",
      "Se queda el que elijas arriba": "Fica o que escolheres acima",
      "El otro se borra y sus usos se suman al que se queda.": "O outro é apagado e os seus usos somam-se ao que fica.",
      "Se queda «{a}» y se borra «{b}». Sus {u} pasan a «{a}». ¿Juntar?": "Fica «{a}» e apaga-se «{b}». Os seus {u} passam para «{a}». Juntar?",
      "Juntados en «{n}».": "Juntados em «{n}».",
      // Web: tareas recurrentes
      "Tareas recurrentes": "Tarefas recorrentes",
      "Recurrente": "Recorrente",
      "Cada una crea sola su trabajo el día y a la hora que pongas, y avisa a los técnicos como cualquier trabajo nuevo.": "Cada uma cria sozinha o seu trabalho no dia e à hora que definires, e avisa os técnicos como qualquer trabalho novo.",
      "Nueva tarea recurrente": "Nova tarefa recorrente",
      "Aún no hay tareas recurrentes. Pulsa «+ Nueva tarea recurrente».": "Ainda não há tarefas recorrentes. Carrega em «+ Nova tarefa recorrente».",
      "Rellenar con un predeterminado (opcional)": "Preencher com um predefinido (opcional)",
      "La de {c} no se ha creado porque la anterior sigue pendiente. Se ha vuelto a avisar.": "A de {c} não foi criada porque a anterior continua pendente. Avisou-se outra vez.",
      "Se quedó en pausa al acabar el turno": "Ficou em pausa no fim do turno",
      "Editar tarea recurrente": "Editar tarefa recorrente",
      "Frecuencia": "Frequência",
      "Diaria (todos los días)": "Diária (todos os dias)",
      "Semanal": "Semanal",
      "Quincenal (cada 2 semanas)": "Quinzenal (a cada 2 semanas)",
      "Mensual": "Mensal",
      "Trimestral (cada 3 meses)": "Trimestral (a cada 3 meses)",
      "Semestral (cada 6 meses)": "Semestral (a cada 6 meses)",
      "Anual (una vez al año)": "Anual (uma vez por ano)",
      "Primera vez": "Primeira vez",
      "Sale a las": "Sai às",
      "Próximas: {c}": "Próximas: {c}",
      "Cada {n} semanas: {d}": "A cada {n} semanas: {d}",
      "Cada {m} meses, el día {n}": "A cada {m} meses, no dia {n}",
      "Cada año, el {f}": "Todos os anos, a {f}",
      "Elige cada cuánto se repite": "Escolhe de quanto em quanto tempo se repete",
      "Pon la fecha de la primera vez": "Indica a data da primeira vez",
      "Todos los días": "Todos os dias",
      "Días de la semana": "Dias da semana",
      "Día del mes": "Dia do mês",
      "Una vez por turno": "Uma vez por turno",
      "A una hora fija": "A uma hora fixa",
      "Turnos": "Turnos",
      "Hora": "Hora",
      "Lunes": "Segunda",
      "Martes": "Terça",
      "Miércoles": "Quarta",
      "Jueves": "Quinta",
      "Viernes": "Sexta",
      "Sábado": "Sábado",
      "Domingo": "Domingo",
      " y ": " e ",
      "Cada semana: {d}": "Todas as semanas: {d}",
      "Cada mes, el día {n}": "Todos os meses, no dia {n}",
      "Una vez por turno: {t}": "Uma vez por turno: {t}",
      "Turno: {t}": "Turno: {t}",
      "hoy {h}": "hoje {h}",
      "mañana {h}": "amanhã {h}",
      "Próxima: {c}": "Próxima: {c}",
      "Última: {c} (#{id})": "Última: {c} (n.º {id})",
      "Sin próxima fecha: revisa los turnos": "Sem próxima data: verifica os turnos",
      "Desactivada: no sale hasta que la actives": "Desativada: não sai até a ativares",
      "Activar": "Ativar",
      "Desactivar": "Desativar",
      "Tarea activada.": "Tarefa ativada.",
      "Tarea desactivada: no saldrá hasta que la actives.": "Tarefa desativada: não sai até a ativares.",
      "¿Borrar la tarea recurrente de «{u}»? No saldrá más. Los trabajos que ya creó no cambian.": "Apagar a tarefa recorrente de «{u}»? Não volta a sair. Os trabalhos que já criou não mudam.",
      "Tarea recurrente borrada.": "Tarefa recorrente apagada.",
      "Guardada. Próxima: {c}": "Guardada. Próxima: {c}",
      "Guardada. Está desactivada.": "Guardada. Está desativada.",
      "Elige al menos un día de la semana": "Escolhe pelo menos um dia da semana",
      "Elige un día del mes, del 1 al 31": "Escolhe um dia do mês, de 1 a 31",
      "Pon la hora a la que tiene que salir": "Indica a hora a que tem de sair",
      "Elige al menos un turno": "Escolhe pelo menos um turno",
      "Solo el administrador puede programar tareas recurrentes": "Só o administrador pode programar tarefas recorrentes",
      "Esa tarea recurrente ya no existe": "Essa tarefa recorrente já não existe",
      // Web: corregir un trabajo
      "Creado: {f} por {q}": "Criado: {f} por {q}",
      "Aceptado:": "Aceite:",
      "Inicio:": "Início:",
      "Fin:": "Fim:",
      "En pausa desde:": "Em pausa desde:",
      "Tiempo trabajado:": "Tempo trabalhado:",
      "(sin contar {p} de {m} en total)": "(sem contar {p} de {m} no total)",
      "Compañero (si lo hicieron dos)": "Colega (se o fizeram dois)",
      "¿Borrar definitivamente el trabajo #{id}?": "Apagar definitivamente o trabalho n.º {id}?",
      "Al volver a «Pendiente» se quita el técnico y las horas, y se vuelve a avisar a todos. ¿Seguir?": "Ao voltar a «Pendente» tira-se o técnico e as horas, e volta-se a avisar todos. Continuar?",
      // Página de descarga
      "App de partes (Android)": "App de ordens de trabalho (Android)",
      "Instálala una sola vez. Después recibirás los avisos de trabajos nuevos aunque tengas el móvil bloqueado.": "Instala-a uma só vez. Depois recebes os avisos de trabalhos novos mesmo com o telemóvel bloqueado.",
      "Descargar app": "Descarregar app",
      "Pulsa <b>Descargar app</b> y abre el archivo descargado.": "Carrega em <b>Descarregar app</b> e abre o ficheiro descarregado.",
      "Si el móvil pregunta, permite <b>«Instalar apps desconocidas»</b> para el navegador y vuelve atrás.": "Se o telemóvel perguntar, permite <b>«Instalar apps desconhecidas»</b> para o navegador e volta atrás.",
      "Pulsa <b>Instalar</b> (o <b>Actualizar</b>, si ya la tenías: no hace falta desinstalarla). Si aparece un aviso de Play Protect, pulsa <b>«Más detalles» → «Instalar de todas formas»</b>.": "Carrega em <b>Instalar</b> (ou <b>Atualizar</b>, se já a tinhas: não é preciso desinstalá-la). Se aparecer um aviso do Play Protect, carrega em <b>«Mais detalhes» → «Instalar mesmo assim»</b>.",
      "Abre la app. Ya viene configurada con el servidor del hotel. Si alguna vez te pide la dirección, escribe:": "Abre a app. Já vem configurada com o servidor do hotel. Se alguma vez te pedir o endereço, escreve:",
      "Elige tu nombre, escribe el código del hotel (te lo da el responsable) y acepta los permisos de <b>notificaciones</b> y de <b>batería</b>.": "Escolhe o teu nome, escreve o código do hotel (é o responsável que to dá) e aceita as permissões de <b>notificações</b> e de <b>bateria</b>.",
      // Vista previa del móvil y app Android (notificaciones y diálogos del sistema)
      "¿Permitir que Partes Ceiba te envíe notificaciones?": "Permitir que a app Partes Ceiba envie notificações?",
      "Sin notificaciones no te llegarán los avisos de trabajos nuevos.": "Sem notificações não te chegam os avisos de trabalhos novos.",
      "No permitir": "Não permitir",
      "Permitir": "Permitir",
      "¿Dejar que la aplicación se ejecute siempre en segundo plano?": "Permitir que a app seja sempre executada em segundo plano?",
      "Si permites que Partes Ceiba se ejecute siempre en segundo plano, puede aumentar el uso de la batería. Puedes cambiarlo más tarde en Ajustes > Aplicaciones.": "Se permitir que a Partes Ceiba seja sempre executada em segundo plano, o consumo de bateria pode aumentar. Pode alterar isto mais tarde em Definições > Apps.",
      "Denegar": "Recusar",
      "Conectando con el servidor…": "A ligar ao servidor…",
      "Conectado. Recibirás los trabajos nuevos.": "Ligado. Vais receber os trabalhos novos.",
      "Sin conexión con el servidor. ¿Estás en el WiFi del hotel? Reintentando…": "Sem ligação ao servidor. Estás no Wi-Fi do hotel? A tentar de novo…",
      "Sigue pendiente: {u}": "Ainda pendente: {u}",
      "Pulsa para verlo y aceptarlo.": "Carrega para o ver e aceitar.",
      "Avisos de trabajos · {n}": "Avisos de trabalhos · {n}",
      "No hay notificaciones": "Sem notificações",
      "Desbloquear": "Desbloquear",
      // Errores del servidor
      "Petición demasiado grande": "Pedido demasiado grande",
      "JSON no válido": "JSON inválido",
      "Sesión no iniciada o caducada": "Sessão não iniciada ou expirada",
      "No tienes permiso para esta acción": "Não tens permissão para esta ação",
      "Responsable desconocido": "Responsável desconhecido",
      "PIN incorrecto": "PIN incorreto",
      "<b>Actualizaciones automáticas desactivadas.</b> Dale permiso a la app para instalar sus actualizaciones y no tendrás que volver a descargarla.": "<b>Atualizações automáticas desativadas.</b> Dá permissão à app para instalar as suas atualizações e não terás de a descarregar outra vez.",
      "Permitir actualizaciones": "Permitir atualizações",
      "Fotos": "Fotos",
      "Cerrar": "Fechar",
      "Modo oscuro": "Modo escuro",
      "Modo claro": "Modo claro",
      "Oscuro": "Escuro",
      "Claro": "Claro",
      "Añadir fotos": "Adicionar fotos",
      "o arrástralas aquí": "ou arrasta-as para aqui",
      "Subiendo…": "A enviar…",
      "Subiendo las fotos…": "A enviar as fotos…",
      "Ver la foto": "Ver a foto",
      "Ver las fotos": "Ver as fotos",
      "Quitar la foto": "Tirar a foto",
      "Foto anterior": "Foto anterior",
      "Foto siguiente": "Foto seguinte",
      "la foto": "a foto",
      "No se puede cargar la foto.": "Não é possível carregar a foto.",
      "No se puede abrir «{n}». Usa una foto JPG o PNG.": "Não é possível abrir «{n}». Usa uma foto JPG ou PNG.",
      "Como mucho {n} fotos por trabajo": "No máximo {n} fotos por trabalho",
      "Alguna foto no se ha guardado bien. Quítala y vuelve a añadirla.": "Alguma foto não ficou bem guardada. Tira-a e volta a adicioná-la.",
      "La foto es demasiado grande": "A foto é demasiado grande",
      "El archivo no es una foto válida": "O ficheiro não é uma foto válida",
      "Esa foto ya no existe": "Essa foto já não existe",
      "<b>Hay una versión nueva de la app.</b> Se instalará sola al salir de la app. Si el móvil pregunta, pulsa «Actualizar».": "<b>Há uma versão nova da app.</b> Instala-se sozinha ao saíres da app. Se o telemóvel perguntar, carrega em «Atualizar».",
      "<b>Hay una versión nueva de la app.</b> Descárgala, abre el archivo y pulsa «Actualizar». No hace falta desinstalar nada, y las siguientes se instalarán solas.": "<b>Há uma versão nova da app.</b> Descarrega-a, abre o ficheiro e carrega em «Atualizar». Não é preciso desinstalar nada, e as próximas instalam-se sozinhas.",
      "Descargar la versión nueva": "Descarregar a versão nova",
      "Si no se abre, escribe en Chrome:": "Se não abrir, escreve no Chrome:",
      "Volver a la app": "Voltar à app",
      "Si la página no carga, apaga un momento los datos móviles.": "Se a página não abrir, desliga por um momento os dados móveis.",
      "Instalar aplicaciones desconocidas": "Instalar apps desconhecidas",
      "Permite que Partes Ceiba instale sus actualizaciones. Solo hace falta una vez.": "Permite que a Partes Ceiba instale as suas atualizações. Só é preciso uma vez.",
      "Ahora no": "Agora não",
      "Administrador": "Administrador",
      "Solo el administrador puede crear o cambiar los trabajos predeterminados": "Só o administrador pode criar ou alterar os trabalhos predefinidos",
      "Solo el administrador puede exportar a Excel": "Só o administrador pode exportar para Excel",
      "¿Falta un trabajo en la lista de predeterminados? Pídeselo a {n}.": "Falta algum trabalho na lista de predefinidos? Peça a {n}.",
      "Aún no hay trabajos predeterminados.": "Ainda não há trabalhos predefinidos.",
      " o ": " ou ",
      "el administrador": "o administrador",
      "Código del hotel incorrecto. Pídeselo al responsable.": "Código do hotel incorreto. Pede-o ao responsável.",
      "Token de avisos no válido": "Token de avisos inválido",
      "Falta la ubicación": "Falta o local",
      "Falta la descripción": "Falta a descrição",
      "El trabajo no existe (puede que se haya borrado)": "O trabalho não existe (pode ter sido apagado)",
      "Este trabajo ya lo ha cogido {t}": "Este trabalho já foi aceite por {t}",
      "Este trabajo ya no está pendiente": "Este trabalho já não está pendente",
      "Solo puedes empezar o reanudar un trabajo asignado a ti": "Só podes começar ou retomar um trabalho atribuído a ti",
      "Solo puedes pausar un trabajo en progreso y asignado a ti": "Só podes pausar um trabalho em curso e atribuído a ti",
      "Solo puedes completar un trabajo en progreso y asignado a ti": "Só podes concluir um trabalho em curso e atribuído a ti",
      "Solo puedes devolver un trabajo aprobado que no hayas empezado": "Só podes devolver um trabalho aprovado que ainda não tenhas começado",
      "Estado no válido": "Estado inválido",
      "Para poner el estado «{estado}» hay que elegir un técnico": "Para pôr o estado «{estado}» é preciso escolher um técnico",
      "Ese trabajo predeterminado ya no existe (puede que lo haya borrado otro responsable)": "Esse trabalho predefinido já não existe (pode ter sido apagado por outro responsável)",
      "Elige otro trabajo predeterminado para juntar": "Escolhe outro trabalho predefinido para juntar",
      "Ruta no encontrada": "Rota não encontrada",
      "Ponle un nombre para la lista": "Dá-lhe um nome para a lista",
      "Ya existe «{n}»: es el mismo trabajo con otro nombre": "Já existe «{n}»: é o mesmo trabalho com outro nome",
      "Error interno del servidor": "Erro interno do servidor",
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
