/* Lee la versión (versionCode y versionName) de una APK de Android.
   La app pregunta al servidor qué versión hay en /descargar para actualizarse sola: así basta con
   poner la APK nueva en public/descargar/PartesCeiba.apk, sin apuntar la versión en ningún otro sitio. */
'use strict';
const fs = require('fs');
const zlib = require('zlib');

// Busca un fichero dentro del zip (la APK es un zip) y devuelve su contenido
function ficheroDelZip(zip, nombre) {
  let fin = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error('no es un zip');
  const total = zip.readUInt16LE(fin + 10);
  let p = zip.readUInt32LE(fin + 16);
  for (let n = 0; n < total; n++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error('zip dañado');
    const metodo = zip.readUInt16LE(p + 10);
    const comprimido = zip.readUInt32LE(p + 20);
    const lNombre = zip.readUInt16LE(p + 28), lExtra = zip.readUInt16LE(p + 30), lComent = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    if (zip.toString('utf8', p + 46, p + 46 + lNombre) === nombre) {
      const ini = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const datos = zip.subarray(ini, ini + comprimido);
      return metodo === 8 ? zlib.inflateRawSync(datos) : Buffer.from(datos);
    }
    p += 46 + lNombre + lExtra + lComent;
  }
  throw new Error(`${nombre} no está en la APK`);
}

// AndroidManifest.xml va en formato binario (AXML): se buscan los atributos de <manifest>
function versionDelManifiesto(b) {
  let cadenas = [], recursos = [];
  let p = b.readUInt16LE(2);  // salta la cabecera del documento
  while (p + 8 <= b.length) {
    const tipo = b.readUInt16LE(p), cab = b.readUInt16LE(p + 2), tam = b.readUInt32LE(p + 4);
    if (tam < 8) break;
    if (tipo === 0x0001) cadenas = leerCadenas(b, p);
    else if (tipo === 0x0180) for (let i = p + cab; i < p + tam; i += 4) recursos.push(b.readUInt32LE(i));
    else if (tipo === 0x0102) {  // primer elemento = <manifest>
      const ext = p + cab;
      const inicioAttr = b.readUInt16LE(ext + 8), tamAttr = b.readUInt16LE(ext + 10), num = b.readUInt16LE(ext + 12);
      const r = {};
      for (let k = 0; k < num; k++) {
        const a = ext + inicioAttr + k * tamAttr;
        const nombre = b.readUInt32LE(a + 4), crudo = b.readUInt32LE(a + 8), tipoDato = b.readUInt8(a + 15), dato = b.readUInt32LE(a + 16);
        const id = recursos[nombre];
        const n = cadenas[nombre];
        if (id === 0x0101021b || n === 'versionCode') r.versionCode = dato;
        if (id === 0x0101021c || n === 'versionName') r.versionName = tipoDato === 0x03 ? cadenas[dato] : cadenas[crudo];
        if (n === 'package') r.paquete = cadenas[crudo];
      }
      return r;
    }
    p += tam;
  }
  throw new Error('manifiesto sin <manifest>');
}

function leerCadenas(b, p) {
  const cab = b.readUInt16LE(p + 2);
  const num = b.readUInt32LE(p + 8), flags = b.readUInt32LE(p + 16), inicio = b.readUInt32LE(p + 20);
  const utf8 = (flags & 0x100) !== 0;
  const out = [];
  for (let i = 0; i < num; i++) {
    let s = p + inicio + b.readUInt32LE(p + cab + i * 4);
    if (utf8) {
      if (b[s] & 0x80) s += 2; else s += 1;            // longitud en caracteres
      let len = b[s];
      if (len & 0x80) { len = ((len & 0x7f) << 8) | b[s + 1]; s += 2; } else s += 1;  // longitud en bytes
      out.push(b.toString('utf8', s, s + len));
    } else {
      let len = b.readUInt16LE(s);
      if (len & 0x8000) { len = ((len & 0x7fff) << 16) | b.readUInt16LE(s + 2); s += 4; } else s += 2;
      out.push(b.toString('utf16le', s, s + len * 2));
    }
  }
  return out;
}

let cache = { fichero: '', mtime: 0, info: null };
/** { versionCode, versionName } de la APK, o null si no hay APK o no se puede leer. Se recuerda hasta que cambie el fichero. */
function version(fichero) {
  let st;
  try { st = fs.statSync(fichero); } catch { return null; }
  if (cache.fichero === fichero && cache.mtime === st.mtimeMs) return cache.info;
  let info = null;
  try {
    const r = versionDelManifiesto(ficheroDelZip(fs.readFileSync(fichero), 'AndroidManifest.xml'));
    if (Number.isInteger(r.versionCode) && r.versionCode > 0 && r.versionCode < 1e9) info = { versionCode: r.versionCode, versionName: r.versionName || '' };
  } catch (e) {
    console.error(`No se pudo leer la versión de ${fichero}: ${e.message}`);
  }
  cache = { fichero, mtime: st.mtimeMs, info };
  return info;
}

module.exports = { version };
