'use strict';
/* Crea un archivo de Excel (.xlsx) con una sola hoja, sin librerías. Un .xlsx es un zip con varios XML dentro.
   Las fechas van como fechas de verdad (se ordenan, se filtran y se restan) y se ven siempre como
   dd/mm/aaaa hh:mm, sea cual sea el idioma de Excel o de Windows. */
const zlib = require('zlib');

const xml = (s) => String(s)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')  // caracteres que Excel no admite
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** «YYYY-MM-DD HH:MM:SS» -> número de fecha de Excel (días desde el 30/12/1899) */
function fechaExcel(dt) {
  const [a, m, d, h = 0, min = 0, s = 0] = dt.split(/[- :]/).map(Number);
  return (Date.UTC(a, m - 1, d, h, min, s) - Date.UTC(1899, 11, 30)) / 86400000;
}
/** 0 -> A, 25 -> Z, 26 -> AA */
function letra(i) {
  return (i > 25 ? letra(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
}

// ---------------------------------------------------------------- Zip
function zip(archivos) {
  const partes = [];
  const indice = [];
  let pos = 0;
  for (const [nombre, contenido] of archivos) {
    const n = Buffer.from(nombre);
    const datos = Buffer.from(contenido);
    const comp = zlib.deflateRawSync(datos);
    const cab = Buffer.alloc(26);  // campos comunes a la cabecera del archivo y a la del índice
    cab.writeUInt16LE(20, 0);      // versión necesaria
    cab.writeUInt16LE(0x0800, 2);  // nombres en UTF-8
    cab.writeUInt16LE(8, 4);       // deflate
    cab.writeUInt16LE(0x21, 8);    // fecha 01/01/1980 (no se usa)
    cab.writeUInt32LE(zlib.crc32(datos), 10);
    cab.writeUInt32LE(comp.length, 14);
    cab.writeUInt32LE(datos.length, 18);
    cab.writeUInt16LE(n.length, 22);
    const fin = Buffer.alloc(14);
    fin.writeUInt32LE(pos, 10);
    partes.push(Buffer.from('PK\x03\x04', 'latin1'), cab, n, comp);
    indice.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), cab, fin, n);
    pos += 30 + n.length + comp.length;
  }
  const ind = Buffer.concat(indice);
  const cierre = Buffer.alloc(22);
  cierre.write('PK\x05\x06', 'latin1');
  cierre.writeUInt16LE(archivos.length, 8);
  cierre.writeUInt16LE(archivos.length, 10);
  cierre.writeUInt32LE(ind.length, 12);
  cierre.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, ind, cierre]);
}

// ---------------------------------------------------------------- Hoja
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
// Estilos de celda (posición en cellXfs): 1 cabecera, 2 texto, 3 fecha y hora, 4 número
const ESTILOS = `${CAB}<styleSheet xmlns="${NS}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map((l) => `<${l} style="thin"><color rgb="FFB9C6D3"/></${l}>`).join('')}<diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** columnas: [{ titulo, ancho, tipo: 'texto' | 'fecha' | 'numero' }]. filas: listas de valores en el mismo orden (vacío = null o '').
    En las de texto, un valor que sea de tipo número se guarda como número (habitación 208). */
function crear(hoja, columnas, filas) {
  const ESTILO = { texto: 2, fecha: 3, numero: 4 };
  const deTexto = (ref, s, v) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  const celda = (v, i, n) => {
    const ref = letra(i) + n;
    const { tipo } = columnas[i];
    const s = ESTILO[tipo];
    if (v == null || v === '') return `<c r="${ref}" s="${s}"/>`;
    if (tipo === 'fecha') return `<c r="${ref}" s="${s}"><v>${fechaExcel(v)}</v></c>`;
    return typeof v === 'number' ? `<c r="${ref}" s="${s}"><v>${v}</v></c>` : deTexto(ref, s, v);
  };
  const todo = `A1:${letra(columnas.length - 1)}${filas.length + 1}`;
  const cuerpo = filas.map((f, k) => `<row r="${k + 2}">${f.map((v, i) => celda(v, i, k + 2)).join('')}</row>`).join('\n');
  const rangos = todo.replace(/[A-Z]+|\d+/g, '$$$&');  // $A$1:$M$20
  return zip([
    ['[Content_Types].xml', `${CAB}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TIPO}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TIPO}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TIPO}.styles+xml"/></Types>`],
    ['_rels/.rels', `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${CAB}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets><sheet name="${xml(hoja)}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xml(hoja)}'!${rangos}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'${xml(hoja)}'!$1:$1</definedName></definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', ESTILOS],
    ['xl/worksheets/sheet1.xml', `${CAB}<worksheet xmlns="${NS}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="${todo}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho}" customWidth="1"/>`).join('')}</cols>
<sheetData><row r="1" ht="32" customHeight="1">${columnas.map((c, i) => deTexto(`${letra(i)}1`, 1, c.titulo)).join('')}</row>
${cuerpo}</sheetData>
<autoFilter ref="${todo}"/>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`],
  ]);
}

module.exports = { crear, TIPO: `${TIPO}.sheet` };
