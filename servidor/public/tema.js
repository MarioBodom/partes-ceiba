/* Modo claro u oscuro. Se carga en el <head>, antes de pintar nada, para que no se vea un destello blanco.
   Los colores están en estilos.css: los del claro en :root y los del oscuro en [data-tema="oscuro"].
   Cada aparato recuerda el suyo; mientras no se elige nada, claro.
   Los botones llevan data-tema-boton y aquí se les pone el icono y el texto del modo al que cambian. */
'use strict';

const Tema = (() => {
  const CLAVE = 'partes_tema';
  let oscuro = false;
  try { oscuro = localStorage.getItem(CLAVE) === 'oscuro'; } catch { /* sin almacenamiento */ }

  function aplicar() { document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro'; }
  function pintarBotones() {
    const nombre = T(oscuro ? 'Modo claro' : 'Modo oscuro');
    document.querySelectorAll('[data-tema-boton]').forEach((b) => {
      b.innerHTML = `<span aria-hidden="true">${oscuro ? '☀️' : '🌙'}</span> <span class="tema-txt">${T(oscuro ? 'Claro' : 'Oscuro')}</span>`;
      b.title = nombre;
      b.setAttribute('aria-label', nombre);
    });
  }
  function cambiar() {
    oscuro = !oscuro;
    try { localStorage.setItem(CLAVE, oscuro ? 'oscuro' : 'claro'); } catch { /* sin almacenamiento */ }
    aplicar();
    pintarBotones();
  }

  aplicar();
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-tema-boton]').forEach((b) => b.addEventListener('click', cambiar));
    Idioma.alCambiar(pintarBotones);
    pintarBotones();
  });

  return { get actual() { return oscuro ? 'oscuro' : 'claro'; }, cambiar };
})();
