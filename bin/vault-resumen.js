#!/usr/bin/env node
import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { resumir, formatear } from '../src/vault.js';

const AYUDA = `vault-resumen: resumen de un vault de Obsidian (notas nuevas, enlaces rotos, tareas, huérfanas)

Uso: vault-resumen [carpeta] [--dias N] [--max N] [--json]

  carpeta   el vault (por defecto, la carpeta actual)
  --dias N  ventana de «nuevas» y «modificadas» (por defecto 7)
  --max N   elementos por sección (por defecto 15)
  --json    salida en JSON para scripts

Imprime Markdown listo para pegar en una nota. No modifica nada.`;

const MAX_BYTES = 2 * 1024 * 1024;
const IGNORADAS = new Set(['node_modules']);

function salir(msg, codigo = 2) {
  console.error(msg);
  process.exit(codigo);
}

function leerArgs(argv) {
  const o = { carpeta: '.', dias: 7, max: 15, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help' || a === '--ayuda') { console.log(AYUDA); process.exit(0); }
    else if (a === '--json') o.json = true;
    else if (a === '--dias' || a === '--max') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n <= 0) salir(`${a} necesita un número entero mayor que 0.`);
      o[a.slice(2)] = n;
    } else if (a.startsWith('-')) salir(`Opción desconocida: ${a}\n\n${AYUDA}`);
    else o.carpeta = a;
  }
  return o;
}

// Recorre el vault sin entrar en carpetas ocultas (.obsidian, .git, .trash) ni node_modules.
function recorrer(raiz) {
  const archivos = [];
  const pila = [raiz];
  while (pila.length) {
    const dir = pila.pop();
    let entradas;
    try { entradas = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entradas) {
      if (e.name.startsWith('.') || IGNORADAS.has(e.name)) continue;
      const ruta = join(dir, e.name);
      if (e.isDirectory()) { pila.push(ruta); continue; }
      if (!e.isFile()) continue;
      const rel = relative(raiz, ruta).split(sep).join('/');
      const st = statSync(ruta);
      const a = { ruta: rel, mtime: st.mtimeMs, creado: st.birthtimeMs };
      if (/\.md$/i.test(e.name) && st.size <= MAX_BYTES) a.texto = readFileSync(ruta, 'utf8');
      archivos.push(a);
    }
  }
  return archivos;
}

const o = leerArgs(process.argv.slice(2));
if (!existsSync(o.carpeta) || !statSync(o.carpeta).isDirectory()) salir(`No encuentro la carpeta «${o.carpeta}».`);
const archivos = recorrer(o.carpeta);
if (!archivos.some((a) => typeof a.texto === 'string')) salir(`«${o.carpeta}» no tiene notas .md: ¿es la carpeta del vault?`);

const r = resumir(archivos, { dias: o.dias });
const comoFecha = (k, v) => (['desde', 'hasta', 'fecha'].includes(k) ? new Date(v).toISOString() : v);
process.stdout.write(o.json ? JSON.stringify(r, comoFecha, 2) + '\n' : formatear(r, { max: o.max }));
