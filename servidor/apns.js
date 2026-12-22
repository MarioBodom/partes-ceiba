'use strict';
/*
 * Avisos a iPhone por el servicio de notificaciones de Apple (APNs).
 *
 * El servidor del hotel no necesita dominio ni HTTPS propio: solo SALE a Internet
 * (api.push.apple.com, puerto 443) para entregar el aviso a Apple, y Apple lo hace llegar
 * al iPhone por sus datos móviles o por cualquier WiFi con Internet.
 *
 * Configuración en config.json -> "apns" (ver ios/LEEME.md). Si falta, los avisos a iPhone
 * simplemente no se envían y el resto del servidor funciona igual.
 */
const fs = require('fs');
const path = require('path');
const http2 = require('http2');
const crypto = require('crypto');

const HOSTS = {
  produccion: 'https://api.push.apple.com',
  pruebas: 'https://api.sandbox.push.apple.com',
};

function crear(cfg, base, log) {
  cfg = cfg || {};
  const fichero = cfg.fichero ? path.resolve(base, cfg.fichero) : '';
  let clave = null;
  let motivo = '';
  if (!cfg.activo) motivo = 'desactivado en config.json ("apns" > "activo")';
  else if (!cfg.keyId || !cfg.teamId || !cfg.bundleId) motivo = 'faltan keyId, teamId o bundleId en config.json';
  else {
    try {
      clave = crypto.createPrivateKey(fs.readFileSync(fichero, 'utf8'));
    } catch (e) {
      motivo = `no se puede leer la clave ${fichero} (${e.code || e.message})`;
    }
  }
  const activo = !!clave;
  const host = cfg.host || HOSTS[cfg.entorno === 'pruebas' ? 'pruebas' : 'produccion'];

  // El JWT de Apple dura 1 h; lo renovamos cada 40 min
  let jwt = '';
  let jwtHora = 0;
  function token() {
    const ahora = Math.floor(Date.now() / 1000);
    if (jwt && ahora - jwtHora < 40 * 60) return jwt;
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const datos = `${b64({ alg: 'ES256', kid: cfg.keyId })}.${b64({ iss: cfg.teamId, iat: ahora })}`;
    const firma = crypto.sign('sha256', Buffer.from(datos), { key: clave, dsaEncoding: 'ieee-p1363' });
    jwt = `${datos}.${firma.toString('base64url')}`;
    jwtHora = ahora;
    return jwt;
  }

  let sesion = null;
  function conexion() {
    if (sesion && !sesion.closed && !sesion.destroyed) return sesion;
    sesion = http2.connect(host);
    sesion.on('error', (e) => log('APNs: error de conexión:', e.message));
    sesion.on('close', () => { sesion = null; });
    sesion.setTimeout(10 * 60000, () => { try { sesion.close(); } catch { /* */ } });
    return sesion;
  }

  /**
   * Envía un aviso a un iPhone. Devuelve una promesa con { ok, status, motivo, invalido }.
   * invalido = true si Apple dice que ese token ya no sirve (app borrada, etc.).
   */
  function enviarUno(dispositivo, payload, opciones = {}) {
    return new Promise((resolve) => {
      let req;
      try {
        req = conexion().request({
          ':method': 'POST',
          ':path': `/3/device/${dispositivo}`,
          authorization: `bearer ${token()}`,
          'apns-topic': cfg.bundleId,
          'apns-push-type': 'alert',
          'apns-priority': '10',
          'apns-expiration': String(Math.floor(Date.now() / 1000) + 3600),
          ...(opciones.collapseId ? { 'apns-collapse-id': opciones.collapseId } : {}),
        });
      } catch (e) {
        return resolve({ ok: false, status: 0, motivo: e.message });
      }
      let status = 0;
      let cuerpo = '';
      req.setEncoding('utf8');
      req.setTimeout(15000, () => req.close(http2.constants.NGHTTP2_CANCEL));
      req.on('response', (h) => { status = h[':status']; });
      req.on('data', (c) => { cuerpo += c; });
      req.on('error', (e) => resolve({ ok: false, status, motivo: e.message }));
      req.on('close', () => {
        if (status === 200) return resolve({ ok: true, status });
        let motivoApple = '';
        try { motivoApple = JSON.parse(cuerpo).reason || ''; } catch { /* */ }
        const invalido = status === 410 || ['BadDeviceToken', 'DeviceTokenNotForTopic', 'Unregistered'].includes(motivoApple);
        resolve({ ok: false, status, motivo: motivoApple || `HTTP ${status}`, invalido });
      });
      req.end(JSON.stringify(payload));
    });
  }

  /** Aviso de trabajo (nuevo o recordatorio) a una lista de tokens. */
  async function avisarTrabajo(dispositivos, trabajo, recordatorio, alInvalido) {
    if (!activo || !dispositivos.length) return;
    const tipo = trabajo.tipologia ? `  (${trabajo.tipologia})` : '';
    const payload = {
      aps: {
        alert: {
          title: `${recordatorio ? 'Sigue pendiente' : trabajo.pausado_en ? 'Para continuar' : 'Nuevo trabajo'}: ${trabajo.ubicacion}`,
          body: `${trabajo.descripcion}${tipo}`,
        },
        sound: 'default',
        'interruption-level': 'time-sensitive',
        'thread-id': 'trabajos',
      },
      trabajoId: trabajo.id,
    };
    const res = await Promise.all(
      dispositivos.map((d) => enviarUno(d, payload, { collapseId: `trabajo-${trabajo.id}` }).then((r) => ({ d, r })))
    );
    for (const { d, r } of res) {
      if (r.ok) continue;
      log(`APNs: no se pudo avisar a un iPhone (${r.motivo})`);
      if (r.invalido && alInvalido) alInvalido(d);
    }
  }

  return { activo, motivo, avisarTrabajo, enviarUno };
}

module.exports = { crear };
