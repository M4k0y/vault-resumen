// Lógica pura de vault-resumen: no toca el disco ni la red.

const DIA = 24 * 60 * 60 * 1000;

// Quita bloques de código (``` y ~~~), código en línea y comentarios %% %%
// conservando los saltos de línea para que los números de línea sigan valiendo.
export function quitarCodigo(texto) {
  const lineas = texto.split(/\r?\n/);
  let valla = null;
  const fuera = lineas.map((linea) => {
    const m = linea.match(/^\s*(`{3,}|~{3,})/);
    if (valla) {
      if (m && m[1][0] === valla[0] && m[1].length >= valla.length) valla = null;
      return '';
    }
    if (m) { valla = m[1]; return ''; }
    return linea;
  });
  return fuera.join('\n')
    .replace(/(`+)[^`\n]*?\1/g, (s) => ' '.repeat(s.length))
    .replace(/%%[\s\S]*?%%/g, (s) => s.replace(/[^\n]/g, ' '));
}

// Enlaces [[...]] y ![[...]] de una nota. Devuelve el destino ya limpio
// (sin alias, encabezado ni bloque) y la línea donde aparece.
export function extraerEnlaces(texto) {
  const limpio = quitarCodigo(texto);
  const enlaces = [];
  limpio.split('\n').forEach((linea, i) => {
    for (const m of linea.matchAll(/(!?)\[\[([^\[\]\n]*)\]\]/g)) {
      const crudo = m[2];
      // En tablas el alias se escribe con \| : la barra invertida no es parte del nombre.
      const destino = crudo.split('|')[0].replace(/\\$/, '').split('#')[0].trim();
      enlaces.push({ crudo, destino, linea: i + 1, incrustado: m[1] === '!' });
    }
  });
  return enlaces;
}

// Tareas de lista: "- [ ] texto", "* [x]", "1. [ ]". Solo "[ ]" cuenta como abierta.
export function extraerTareas(texto) {
  const limpio = quitarCodigo(texto);
  const tareas = [];
  limpio.split('\n').forEach((linea, i) => {
    const m = linea.match(/^\s*(?:[-*+]|\d+[.)])\s+\[(.)\](?:\s+(.*)|\s*$)/);
    if (m) tareas.push({ texto: (m[2] || '').trim(), linea: i + 1, abierta: m[1] === ' ' });
  });
  return tareas;
}

const sinMd = (ruta) => ruta.replace(/\.md$/i, '');
const norm = (s) => s.normalize('NFC').toLowerCase();

// Índice de archivos del vault para resolver enlaces como Obsidian:
// ruta completa, final de ruta o nombre, sin distinguir mayúsculas, con o sin .md.
const nombre = (r) => r.slice(r.lastIndexOf('/') + 1);

export function crearIndice(rutas) {
  const porNombre = new Map(); // nombre final -> rutas completas normalizadas
  const meter = (r) => {
    const k = nombre(r);
    if (!porNombre.has(k)) porNombre.set(k, new Set());
    porNombre.get(k).add(r);
  };
  for (const r of rutas) {
    meter(norm(r));
    if (/\.md$/i.test(r)) meter(norm(sinMd(r)));
  }
  return { porNombre };
}

// Rutas del índice a las que apunta un destino (vacío si el enlace está roto).
function coincidencias(d, indice) {
  const candidatas = indice.porNombre.get(nombre(d));
  if (!candidatas) return [];
  return [...candidatas].filter((r) => r === d || r.endsWith('/' + d));
}

function unirRuta(base, relativa) {
  const partes = base.split('/').slice(0, -1);
  for (const p of relativa.split('/')) {
    if (p === '..') partes.pop();
    else if (p !== '.' && p !== '') partes.push(p);
  }
  return partes.join('/');
}

// Devuelve las rutas (normalizadas) a las que resuelve el enlace; [] si está roto.
export function resolver(destino, desde, indice) {
  let d = norm(destino.replace(/^\/+/, ''));
  if (d.startsWith('./') || d.startsWith('../')) {
    const exacta = norm(unirRuta(desde, d));
    return coincidencias(exacta, indice).filter((r) => r === exacta);
  }
  return coincidencias(d, indice);
}

// archivos: [{ ruta, texto?, mtime, creado? }] (texto solo en las notas .md)
export function resumir(archivos, { ahora = Date.now(), dias = 7 } = {}) {
  if (!Number.isFinite(dias) || dias <= 0) throw new Error('--dias debe ser un número mayor que 0');
  const desde = ahora - dias * DIA;
  const notas = archivos.filter((a) => /\.md$/i.test(a.ruta) && typeof a.texto === 'string');
  const indice = crearIndice(archivos.map((a) => a.ruta));

  const nuevas = [];
  const modificadas = [];
  const rotos = [];
  const tareas = [];
  const entrantes = new Map(notas.map((n) => [norm(sinMd(n.ruta)), 0]));
  let totalEnlaces = 0;

  for (const n of notas) {
    const creado = n.creado && n.creado > 0 && n.creado <= n.mtime + 1000 ? n.creado : null;
    if (creado && creado >= desde) nuevas.push({ nota: n.ruta, fecha: creado });
    else if (n.mtime >= desde) modificadas.push({ nota: n.ruta, fecha: n.mtime });

    for (const e of extraerEnlaces(n.texto)) {
      if (!e.destino) continue;
      totalEnlaces++;
      const destinos = resolver(e.destino, n.ruta, indice);
      if (!destinos.length) {
        rotos.push({ nota: n.ruta, enlace: e.crudo, linea: e.linea });
        continue;
      }
      // Cuenta enlaces entrantes (de otra nota) para detectar huérfanas.
      const propia = norm(sinMd(n.ruta));
      for (const r of destinos) {
        const clave = r.replace(/\.md$/, '');
        if (clave !== propia && entrantes.has(clave)) entrantes.set(clave, entrantes.get(clave) + 1);
      }
    }
    const abiertas = extraerTareas(n.texto).filter((t) => t.abierta);
    if (abiertas.length) tareas.push({ nota: n.ruta, abiertas: abiertas.length, ejemplos: abiertas.slice(0, 3).map((t) => t.texto) });
  }

  const huerfanas = notas.map((n) => n.ruta).filter((r) => entrantes.get(norm(sinMd(r))) === 0);
  const porFecha = (a, b) => b.fecha - a.fecha || a.nota.localeCompare(b.nota);
  return {
    dias, desde, hasta: ahora,
    totales: {
      notas: notas.length,
      enlaces: totalEnlaces,
      rotos: rotos.length,
      tareasAbiertas: tareas.reduce((s, t) => s + t.abiertas, 0),
      huerfanas: huerfanas.length,
    },
    nuevas: nuevas.sort(porFecha),
    modificadas: modificadas.sort(porFecha),
    rotos,
    tareas: tareas.sort((a, b) => b.abiertas - a.abiertas || a.nota.localeCompare(b.nota)),
    huerfanas: huerfanas.sort(),
    avisoFechas: notas.length > 5 && notas.every((n) => Math.abs(n.mtime - notas[0].mtime) < 60 * 1000),
  };
}

const fecha = (t) => new Date(t).toISOString().slice(0, 10);
const wiki = (ruta) => `[[${sinMd(ruta)}]]`;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Resumen en Markdown, listo para pegar en una nota de Obsidian.
export function formatear(r, { max = 15 } = {}) {
  const t = r.totales;
  const out = [];
  const lista = (items, fn) => {
    items.slice(0, max).forEach((x) => out.push(fn(x)));
    if (items.length > max) out.push(`- … y ${items.length - max} más (usa \`--max\` para ver más)`);
  };
  out.push(`# Resumen del vault: últimos ${plural(r.dias, 'día', 'días')} (${fecha(r.desde)} → ${fecha(r.hasta)})`, '');
  out.push(`${plural(t.notas, 'nota', 'notas')} · ${plural(t.enlaces, 'enlace', 'enlaces')} · ${plural(t.rotos, 'enlace roto', 'enlaces rotos')} · ${plural(t.tareasAbiertas, 'tarea abierta', 'tareas abiertas')} · ${plural(t.huerfanas, 'nota huérfana', 'notas huérfanas')}`);
  if (r.avisoFechas) out.push('', '> [!warning] Todas las notas tienen la misma fecha de modificación (¿copia o clon reciente?): «nuevas» y «modificadas» no son fiables.');

  out.push('', `## Nuevas (${r.nuevas.length})`);
  if (!r.nuevas.length) out.push('- Ninguna.');
  lista(r.nuevas, (x) => `- ${wiki(x.nota)} · ${fecha(x.fecha)}`);
  out.push('', `## Modificadas (${r.modificadas.length})`);
  if (!r.modificadas.length) out.push('- Ninguna.');
  lista(r.modificadas, (x) => `- ${wiki(x.nota)} · ${fecha(x.fecha)}`);

  out.push('', `## Enlaces rotos (${r.rotos.length})`);
  if (!r.rotos.length) out.push('- Ninguno.');
  lista(r.rotos, (x) => `- ${wiki(x.nota)}, línea ${x.linea}: \`[[${x.enlace}]]\``);

  out.push('', `## Tareas abiertas (${plural(t.tareasAbiertas, 'tarea', 'tareas')} en ${plural(r.tareas.length, 'nota', 'notas')})`);
  if (!r.tareas.length) out.push('- Ninguna.');
  lista(r.tareas, (x) => `- ${wiki(x.nota)}: ${x.abiertas}${x.ejemplos[0] ? ` (p. ej. «${x.ejemplos[0].slice(0, 70)}»)` : ''}`);

  out.push('', `## Huérfanas: ninguna otra nota las enlaza (${r.huerfanas.length})`);
  if (!r.huerfanas.length) out.push('- Ninguna.');
  lista(r.huerfanas, (x) => `- ${wiki(x)}`);
  return out.join('\n') + '\n';
}
