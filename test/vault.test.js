import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extraerEnlaces, extraerTareas, resumir, formatear } from '../src/vault.js';

const DIA = 86400000;
const AHORA = Date.UTC(2026, 11, 8);
const nota = (ruta, texto, diasAtras = 30, creadoAtras = diasAtras) =>
  ({ ruta, texto, mtime: AHORA - diasAtras * DIA, creado: AHORA - creadoAtras * DIA });

test('enlaces: alias, encabezado, bloque, incrustados y \\| de tablas', () => {
  const e = extraerEnlaces('[[A|alias]] [[B#Título]] ![[img.png#interface|600]] [[C#^b1]] [[D#Sec\\|texto]] [[#Local]] [[]]');
  assert.deepEqual(e.map((x) => x.destino), ['A', 'B', 'img.png', 'C', 'D', '', '']);
  assert.equal(e[2].incrustado, true);
});

test('enlaces y tareas dentro de código o comentarios no cuentan', () => {
  const t = '```\n[[Falso]]\n- [ ] falsa\n```\n`[[Tampoco]]` %%[[Oculto]]%%\n~~~~\n[[No]]\n```\n[[Sigue dentro]]\n~~~~\n[[Bueno]]\n- [ ] real';
  assert.deepEqual(extraerEnlaces(t).map((x) => [x.destino, x.linea]), [['Bueno', 11]]);
  assert.deepEqual(extraerTareas(t).map((x) => x.texto), ['real']);
});

test('tareas: solo «[ ]» está abierta; los casi iguales no son tareas', () => {
  const t = '- [ ] uno\n  * [x] hecha\n+ [X] hecha\n1. [ ] dos\n2) [/] a medias\n- [ ]\n-[ ] sin espacio\n- [[Enlace]]\n- [ ]pegado\n- [] vacía';
  const ts = extraerTareas(t);
  assert.deepEqual(ts.filter((x) => x.abierta).map((x) => x.texto), ['uno', 'dos', '']);
  assert.equal(ts.length, 6);
});

test('resolución como Obsidian: nombre, ruta, mayúsculas, .md, adjuntos, relativas y nombre casi igual', () => {
  const r = resumir([
    nota('Proyectos/Nota.md', '[[nota]] [[Proyectos/Nota]] [[Nota.md]] [[foto.png]] [[./Otra]] [[../Raíz]] [[Notas]] [[Nota.md.bak]] [[foto]] [[v1.2 final]]'),
    nota('Proyectos/Otra.md', ''),
    nota('Raíz.md', ''),
    nota('v1.2 final.md', ''),
    nota('Nota.md.bak', undefined),
    { ruta: 'adjuntos/foto.png', mtime: 0 },
  ], { ahora: AHORA });
  assert.deepEqual(r.rotos.map((x) => x.enlace), ['Notas', 'foto']);
  // Nota.md.bak no es una nota aunque exista
  assert.equal(r.totales.notas, 4);
});

test('nuevas, modificadas, tareas y huérfanas (caso normal)', () => {
  const r = resumir([
    nota('Inicio.md', '[[Ideas]] [[Diario/Hoy]]\n- [ ] repasar', 40),
    nota('Ideas.md', '[[Ideas#Arriba]]\n- [ ] a\n- [ ] b\n- [x] c', 2, 2),
    nota('Diario/Hoy.md', 'enlace a [[Inicio]]', 1, 20),
    nota('Suelta.md', '[[Suelta]] solo se enlaza a sí misma', 30),
  ], { ahora: AHORA, dias: 7 });
  assert.deepEqual(r.nuevas.map((x) => x.nota), ['Ideas.md']);
  assert.deepEqual(r.modificadas.map((x) => x.nota), ['Diario/Hoy.md']);
  assert.deepEqual(r.tareas.map((x) => [x.nota, x.abiertas]), [['Ideas.md', 2], ['Inicio.md', 1]]);
  assert.deepEqual(r.huerfanas, ['Suelta.md']);
  assert.equal(r.totales.enlaces, 5);
  assert.equal(r.avisoFechas, false);
});

test('límite: creación no fiable (0 o posterior a la modificación) cuenta como modificada', () => {
  const r = resumir([
    { ruta: 'a.md', texto: '', mtime: AHORA - DIA, creado: 0 },
    { ruta: 'b.md', texto: '', mtime: AHORA - DIA, creado: AHORA },
  ], { ahora: AHORA });
  assert.equal(r.nuevas.length, 0);
  assert.equal(r.modificadas.length, 2);
});

test('formato Markdown: secciones, recorte con --max y aviso de fechas iguales', () => {
  const notas = Array.from({ length: 8 }, (_, i) => nota(`n${i}.md`, '[[Falta]]', 1));
  const r = resumir(notas, { ahora: AHORA });
  assert.equal(r.avisoFechas, true);
  const md = formatear(r, { max: 3 });
  assert.match(md, /^# Resumen del vault: últimos 7 días \(2026-12-01 → 2026-12-08\)/);
  assert.match(md, /8 enlaces rotos/);
  assert.match(md, /- \[\[n0\]\], línea 1: `\[\[Falta\]\]`/);
  assert.match(md, /… y 5 más/);
  assert.match(md, /\[!warning\]/);
});

test('error: --dias inválido', () => {
  assert.throws(() => resumir([], { dias: 0 }), /--dias debe ser un número mayor que 0/);
});

test('CLI: vault real en disco, carpetas ocultas ignoradas y códigos de salida', () => {
  const bin = fileURLToPath(new URL('../bin/vault-resumen.js', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'vault-'));
  mkdirSync(join(dir, '.obsidian'));
  mkdirSync(join(dir, 'Notas'));
  writeFileSync(join(dir, '.obsidian', 'roto.md'), '[[NoExiste]]');
  writeFileSync(join(dir, 'Inicio.md'), '[[Notas/Uno]] [[Perdida]]\n- [ ] tarea');
  writeFileSync(join(dir, 'Notas', 'Uno.md'), '[[Inicio]]');
  const viejo = (Date.now() - 30 * DIA) / 1000;
  utimesSync(join(dir, 'Notas', 'Uno.md'), viejo, viejo);

  const md = execFileSync('node', [bin, dir], { encoding: 'utf8' });
  assert.match(md, /2 notas · 3 enlaces · 1 enlace roto · 1 tarea abierta · 0 notas huérfanas/);
  assert.match(md, /\[\[Inicio\]\], línea 1: `\[\[Perdida\]\]`/);
  assert.doesNotMatch(md, /NoExiste/);

  const json = JSON.parse(execFileSync('node', [bin, dir, '--json', '--dias', '3'], { encoding: 'utf8' }));
  assert.equal(json.dias, 3);
  assert.match(json.hasta, /^\d{4}-\d{2}-\d{2}T/);
  assert.ok(json.modificadas.concat(json.nuevas).every((x) => x.nota === 'Inicio.md'));

  const vacia = mkdtempSync(join(tmpdir(), 'vacia-'));
  let p = spawnSync('node', [bin, vacia], { encoding: 'utf8' });
  assert.equal(p.status, 2);
  assert.match(p.stderr, /no tiene notas \.md/);
  p = spawnSync('node', [bin, join(dir, 'no-existe')], { encoding: 'utf8' });
  assert.equal(p.status, 2);
  assert.match(p.stderr, /No encuentro la carpeta/);
  p = spawnSync('node', [bin, dir, '--dias', 'siete'], { encoding: 'utf8' });
  assert.equal(p.status, 2);
  assert.match(p.stderr, /--dias necesita un número entero/);
});
