'use strict';
/* Panel de la vista previa de la web de Joaquín: simula lo que harían los técnicos desde el móvil */
{
  const q = (s) => document.querySelector(s);
  const esc = Comun.esc;
  const panel = q('#demo-panel');
  q('#demo-abrir').addEventListener('click', () => { panel.classList.toggle('oculto'); pintar(); });
  q('#demo-cerrar').addEventListener('click', () => panel.classList.add('oculto'));
  q('#demo-reset').addEventListener('click', async () => {
    if (await Dialogo.confirmar('¿Volver a los datos de ejemplo? Se perderán los cambios hechos en esta vista previa.')) Demo.reiniciar();
  });

  // Al empezar, cuatro técnicos tienen la app con la sesión iniciada
  const conApp = new Set(['Helder', 'Nelson', 'Sene', 'Maiuca']);
  for (const n of conApp) Demo.appConectada(n, true);
  // PIN de prueba según quién entra: los administradores tienen el suyo
  const pin = q('#login-pin'), quien = q('#login-nombre');
  if (pin && quien) {
    const poner = () => { pin.value = Demo.CONFIG.administradores.includes(quien.value || 'Joaquín') ? '4321' : '1234'; };
    quien.addEventListener('change', poner);
    new MutationObserver(poner).observe(quien, { childList: true });
    poner();
  }

  function pintar() {
    if (panel.classList.contains('oculto')) return;
    const tecs = Demo.CONFIG.tecnicos;
    q('#demo-tecs').innerHTML = tecs.map((n) => `<label class="demo-tec"><input type="checkbox" data-n="${esc(n)}" ${conApp.has(n) ? 'checked' : ''}> ${esc(n)}</label>`).join('');
    q('#demo-tecs').querySelectorAll('input').forEach((c) => c.addEventListener('change', () => {
      Demo.appConectada(c.dataset.n, c.checked);
      if (c.checked) conApp.add(c.dataset.n); else conApp.delete(c.dataset.n);
    }));
    q('#demo-rec').innerHTML = Demo.recurrentes().map((r) => `<div class="demo-fila"><div><b>${esc(r.ubicacion)}</b> · ${esc(r.descripcion)}</div><div class="demo-acc"><button class="btn" data-rec="${r.id}">Como si fuera la hora</button></div></div>`).join('')
      || '<p class="demo-nota">No hay ninguna activa.</p>';
    q('#demo-rec').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const t = Demo.llegaLaHora(Number(b.dataset.rec));
      if (t) Comun.toast(`Ha salido sola: trabajo #${t.id} (${t.ubicacion})`);
      else Dialogo.aviso('No se ha creado otra porque la anterior sigue pendiente, pero se ha vuelto a avisar a los técnicos. Haz que un técnico la acepte y prueba otra vez.');
    }));
    const abiertos = Demo.trabajos().filter((t) => t.estado !== 'Completado').sort((a, b) => a.id - b.id);
    const opciones = tecs.map((n) => `<option>${esc(n)}</option>`).join('');
    const soltar = (t) => `<button class="btn" data-id="${t.id}" data-e="Pendiente" data-tec="${esc(t.tecnico)}">lo deja para otro</button>`;
    q('#demo-trab').innerHTML = abiertos.length ? abiertos.map((t) => {
      let accion = '';
      if (t.estado === 'Pendiente') accion = `<select data-sel="${t.id}" aria-label="Técnico">${opciones}</select><button class="btn" data-id="${t.id}" data-e="Aprobado">acepta</button>`;
      if (t.estado === 'Aprobado') accion = `<button class="btn" data-id="${t.id}" data-e="En progreso" data-tec="${esc(t.tecnico)}">${esc(t.tecnico)} empieza</button>`;
      if (t.estado === 'En progreso') accion = `<button class="btn" data-id="${t.id}" data-e="Completado" data-tec="${esc(t.tecnico)}">${esc(t.tecnico)} termina</button><button class="btn" data-id="${t.id}" data-e="En pausa" data-tec="${esc(t.tecnico)}">pausa</button>${soltar(t)}`;
      if (t.estado === 'En pausa') accion = `<button class="btn" data-id="${t.id}" data-e="En progreso" data-tec="${esc(t.tecnico)}">${esc(t.tecnico)} reanuda</button>${soltar(t)}`;
      return `<div class="demo-fila"><div><b>#${t.id} ${esc(t.ubicacion)}</b> <span class="${Comun.claseEstado(t.estado)}">${esc(t.estado)}</span></div><div class="demo-acc">${accion}</div></div>`;
    }).join('') : '<p class="demo-nota">No hay trabajos abiertos. Crea uno con «+ Crear nuevo trabajo».</p>';
    q('#demo-trab').querySelectorAll('button[data-id]').forEach((b) => b.addEventListener('click', () => {
      const id = Number(b.dataset.id);
      const tec = b.dataset.tec || q(`[data-sel="${id}"]`).value;
      try { Demo.comoTecnico(tec, id, b.dataset.e, { Completado: 'Todo OK', Pendiente: 'Se acaba mi turno. Falta terminarlo: he dejado las herramientas en el taller.' }[b.dataset.e]); } catch (e) { Dialogo.aviso(e.message); }
    }));
  }
  Demo.alCambiar(pintar);

  // Exportar: el visor no permite descargas, así que se enseña el contenido con un botón para copiarlo
  window.verCsv = (desde, hasta) => {
    const csv = Demo.exportarCsv(desde, hasta);
    const filas = Demo.filasCsv(desde, hasta);
    const m = q('#demo-csv');
    m.querySelector('.demo-tabla').innerHTML = `<table><thead><tr>${filas[0].map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${filas.slice(1).map((f) => `<tr>${f.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="14">Sin trabajos en el periodo</td></tr>'}</tbody></table>`;
    m.classList.remove('oculto');
    q('#demo-copiar').onclick = async () => {
      try { await navigator.clipboard.writeText(csv); Comun.toast('Copiado. Pégalo en Excel.'); } catch { Comun.toast('No se ha podido copiar'); }
    };
  };
  q('#demo-csv-cerrar').addEventListener('click', () => q('#demo-csv').classList.add('oculto'));
}
