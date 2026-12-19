/* Comparar nombres de trabajos predeterminados para evitar repetidos.
   Lo usan la web del responsable (navegador) y el servidor (Node), para que los dos decidan igual.
   Compara sin tildes ni mayúsculas, sin palabras vacías («de», «la»…), en singular y con sinónimos
   (por ejemplo «AC» = «aire acondicionado»), así «Revisar AC» y «Comprobar el aire acondicionado» son el mismo. */
(function (raiz) {
  'use strict';

  const SINONIMOS_DEFECTO = [
    'aire acondicionado = ac = a/a = aa = aire = clima = climatizacion = split',
    'revisar = comprobar = mirar = chequear = verificar = revision',
    'bombilla = luz = lampara = foco = fluorescente',
    'inodoro = wc = vater = retrete',
    'desague = atasco = atascado = desatascar = sumidero',
    'limpiar = limpieza',
    'pintar = pintura',
    'grifo = griferia',
  ].join('\n');

  const VACIAS = new Set('de del la las el los lo y e en a al por para con un una unos unas que se si su sus o'.split(' '));
  const plano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const limpio = (s) => plano(s).replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Singular sencillo: «luces» -> «luz», «grifos» -> «grifo»
  const sing = (w) => (w.length > 4 && w.endsWith('ces') ? w.slice(0, -3) + 'z' : (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));

  // texto: una línea por grupo de sinónimos, con las palabras separadas por «=»
  function crear(texto) {
    const grupos = String(texto == null ? SINONIMOS_DEFECTO : texto).split('\n')
      .map((l) => l.split('=').map(limpio).filter(Boolean))
      .filter((g) => g.length > 1);
    const mapa = new Map();
    grupos.forEach((g, i) => { for (const t of g) if (!/[ /]/.test(t)) mapa.set(sing(t), i); });

    // Convierte un texto en su conjunto de «fichas» comparables
    function fichas(txt) {
      let s = ' ' + limpio(txt) + ' ';
      grupos.forEach((g, i) => {
        for (const t of g) {
          if (!/[ /]/.test(t)) continue;  // frases y siglas con barra: «aire acondicionado», «a/a»
          while (s.includes(' ' + t + ' ')) s = s.split(' ' + t + ' ').join(' syn' + i + ' ');
        }
      });
      const r = new Set();
      for (let w of s.split(/[\s/]+/)) {
        if (!w || VACIAS.has(w)) continue;
        if (/^syn\d+$/.test(w)) { r.add(w); continue; }
        w = sing(w);
        r.add(mapa.has(w) ? 'syn' + mapa.get(w) : w);
      }
      return r;
    }
    const jacc = (a, b) => {
      if (!a.size || !b.size) return 0;
      let n = 0;
      for (const x of a) if (b.has(x)) n++;
      return n / (a.size + b.size - n);
    };
    const iguales = (a, b) => a.size > 0 && a.size === b.size && [...a].every((x) => b.has(x));
    // Parecido entre dos predeterminados (0 a 1). 1 = mismo nombre una vez normalizado.
    function parecido(a, b) {
      const fa = fichas(a.nombre), fb = fichas(b.nombre);
      if (iguales(fa, fb)) return 1;
      return Math.max(jacc(fa, fb), 0.9 * jacc(fichas(a.descripcion), fichas(b.descripcion)));
    }
    // Para uno nuevo o editado: { mismo, parecidos } frente a la lista (sin contar el de id «excluir»)
    function comprobar(lista, nombre, descripcion, excluir) {
      const fn = fichas(nombre);
      const fd = fichas(descripcion);
      let mismo = null;
      const encontrados = [];
      for (const p of lista) {
        if (p.id === excluir) continue;
        const pn = fichas(p.nombre);
        if (iguales(fn, pn)) { mismo = mismo || p; continue; }
        const s = Math.max(jacc(fn, pn), 0.9 * jacc(fd, fichas(p.descripcion)));
        if (s >= 0.5) encontrados.push({ p, s });
      }
      encontrados.sort((x, y) => y.s - x.s);
      return { mismo, parecidos: encontrados.slice(0, 3).map((x) => x.p) };
    }
    // Búsqueda: texto tal cual (sin tildes) o por palabras con sinónimos
    function coincide(p, consulta) {
      const qp = plano(consulta).trim();
      if (!qp) return true;
      if (plano(p.nombre + ' ' + p.descripcion + ' ' + (p.tipologia || '')).includes(qp)) return true;
      const fq = [...fichas(consulta)];
      const fp = [...fichas(p.nombre + ' ' + p.descripcion)];
      return fq.length > 0 && fq.every((x) => fp.some((y) => y === x || (!/^syn/.test(x) && y.startsWith(x))));
    }
    // Parejas que parecen el mismo trabajo (la lista debe venir ordenada: el primero de cada pareja es el que se queda)
    function repetidos(lista) {
      const pares = [];
      for (let i = 0; i < lista.length; i++) {
        for (let j = i + 1; j < lista.length; j++) {
          const s = parecido(lista[i], lista[j]);
          if (s >= 0.5) pares.push({ a: lista[i], b: lista[j], s });
        }
      }
      return pares.sort((x, y) => y.s - x.s);
    }
    return { fichas, parecido, comprobar, coincide, repetidos };
  }

  const api = { SINONIMOS_DEFECTO, crear };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Parecidos = api;
})(typeof window !== 'undefined' ? window : this);
