/* Ayudas de la vista previa: almacenamiento seguro y diálogos (el visor no permite confirm/alert) */
var Almacen = (function () {
  try {
    var k = '__prueba__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return window.localStorage;
  } catch (e) {
    var m = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; },
    };
  }
})();

var Dialogo = (function () {
  function crear(msg, conCancelar) {
    return new Promise(function (resolve) {
      var fondo = document.createElement('div');
      fondo.className = 'dlg-fondo';
      fondo.innerHTML = '<div class="dlg" role="dialog" aria-modal="true"><p></p><div class="dlg-bot">' +
        (conCancelar ? '<button class="btn" data-r="0">Cancelar</button>' : '') +
        '<button class="btn btn-primario" data-r="1">Aceptar</button></div></div>';
      fondo.querySelector('p').textContent = msg;
      document.body.appendChild(fondo);
      fondo.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () { fondo.remove(); resolve(b.dataset.r === '1'); });
      });
      fondo.querySelector('[data-r="1"]').focus();
    });
  }
  var css = document.createElement('style');
  css.textContent = '.dlg-fondo{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:200;padding:16px}' +
    '.dlg{background:var(--superficie);color:var(--texto);border-radius:14px;max-width:360px;width:100%;padding:20px 20px 14px;box-shadow:0 12px 40px rgba(0,0,0,.3)}' +
    '.dlg p{margin:0 0 16px;font-size:16px;line-height:1.45}.dlg-bot{display:flex;gap:8px;justify-content:flex-end}';
  document.head.appendChild(css);
  return {
    confirmar: function (msg) { return crear(msg, true); },
    aviso: function (msg) { crear(msg, false); },
  };
})();
