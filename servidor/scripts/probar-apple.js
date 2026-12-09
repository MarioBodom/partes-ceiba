'use strict';
// Comprueba si este equipo puede llegar al servicio de avisos de Apple (necesario para avisar a los iPhone).
const http2 = require('http2');
const s = http2.connect('https://api.push.apple.com');
const fin = (ok, txt) => {
  console.log(ok ? `\n  OK: este equipo llega a Apple. ${txt}\n` : `\n  ERROR: no se llega a api.push.apple.com (${txt}).\n  Hay que permitir que este equipo salga a Internet por el puerto 443 hacia api.push.apple.com.\n`);
  try { s.destroy(); } catch { /* */ }
  process.exit(ok ? 0 : 1);
};
s.on('connect', () => fin(true, 'Los avisos a iPhone pueden funcionar.'));
s.on('error', (e) => fin(false, e.code || e.message));
setTimeout(() => fin(false, 'tiempo de espera agotado'), 10000);
