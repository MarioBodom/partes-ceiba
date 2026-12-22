'use strict';
/* Arranca esta carpeta como servidor DE PRUEBAS, a la vez que el de verdad y sin tocarlo:
   otro puerto (8086) y una copia de los datos. Lo usa 5-SERVIDOR-DE-PRUEBAS.bat.
     node scripts/pruebas.js [carpeta del servidor real]     (por defecto C:\PartesCeiba) */
const fs = require('fs');
const path = require('path');
const aqui = path.resolve(__dirname, '..');
const real = path.resolve(process.argv[2] || 'C:\\PartesCeiba');
const salir = (txt) => { console.error(`\n  *** ${txt}\n`); process.exit(1); };

if (aqui.toLowerCase() === real.toLowerCase()) {
  salir(`Esta es la carpeta del servidor de verdad (${real}).\n  *** Copia la carpeta servidor de la rama de pruebas a otro sitio, por ejemplo C:\\PartesCeiba-pruebas, y ejecuta esto alli.`);
}

const datos = path.join(aqui, 'datos');
const copia = path.join(datos, 'partes.db');
const original = path.join(real, 'datos', 'partes.db');
if (fs.existsSync(copia)) {
  console.log(`  Se sigue con los datos de prueba que ya habia. Para empezar de cero, borra la carpeta ${datos}`);
} else if (fs.existsSync(original)) {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(datos, { recursive: true });
  // Copia limpia aunque el servidor de verdad este funcionando; el original solo se lee
  const db = new DatabaseSync(original, { readOnly: true });
  db.exec(`VACUUM INTO '${copia.replace(/'/g, "''")}'`);
  db.close();
  // En la copia no hay nadie con la sesion iniciada
  const c = new DatabaseSync(copia);
  for (const t of ['sesiones', 'dispositivos_ios']) { try { c.exec(`DELETE FROM ${t}`); } catch { /* tabla que no existe */ } }
  c.close();
  const fotos = path.join(real, 'datos', 'fotos');
  if (fs.existsSync(fotos)) fs.cpSync(fotos, path.join(datos, 'fotos'), { recursive: true });
  console.log(`  Copiados los datos de ${original}`);
} else {
  console.log(`  No hay datos en ${original}: se empieza con la lista vacia.`);
}

process.env.PUERTO = process.env.PUERTO || '8086';
process.env.PRUEBAS = '1';
require('../server.js');
