/* Fotos de los partes: se guardan en datos/fotos, una por archivo, con un nombre imposible de adivinar.
   En la base de datos, cada trabajo lleva la lista de sus fotos (columna «fotos»: ids separados por comas). */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_BYTES = 6 * 1024 * 1024;   // la web las reduce antes de enviarlas: suelen ocupar unos 300 KB
const MAX_POR_TRABAJO = 6;
const ID = /^[0-9a-f]{24}$/;

function crear(carpeta) {
  fs.mkdirSync(carpeta, { recursive: true });
  const ruta = (id) => path.join(carpeta, `${id}.jpg`);
  const existe = (id) => ID.test(id) && fs.existsSync(ruta(id));
  return {
    existe,
    ruta,
    /** Guarda una foto JPEG y devuelve su id, o null si no es una foto JPEG */
    guardar(datos) {
      if (datos.length < 4 || datos[0] !== 0xff || datos[1] !== 0xd8 || datos[2] !== 0xff) return null;
      const id = crypto.randomBytes(12).toString('hex');
      fs.writeFileSync(ruta(id), datos);
      return id;
    },
    borrar(ids) {
      for (const id of ids) if (ID.test(id)) { try { fs.unlinkSync(ruta(id)); } catch { /* ya no estaba */ } }
    },
    /** Borra las fotos que se subieron pero no acabaron en ningún trabajo (se canceló la ventana). */
    limpiar(enUso) {
      let n = 0;
      for (const f of fs.readdirSync(carpeta)) {
        const id = f.replace(/\.jpg$/, '');
        if (!ID.test(id) || enUso.has(id)) continue;
        try {
          if (Date.now() - fs.statSync(ruta(id)).mtimeMs < 24 * 3600 * 1000) continue;
          fs.unlinkSync(ruta(id));
          n++;
        } catch { /* se reintenta en la próxima limpieza */ }
      }
      return n;
    },
  };
}

module.exports = { crear, MAX_BYTES, MAX_POR_TRABAJO };
