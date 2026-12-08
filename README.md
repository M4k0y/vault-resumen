# vault-resumen

Resumen semanal de un vault de Obsidian en un comando: notas nuevas y modificadas, enlaces `[[...]]` rotos, tareas abiertas y notas huérfanas. Imprime Markdown listo para pegar en una nota. Sin dependencias, Node 18 o superior.

Dentro de la carpeta del vault:

```bash
npx github:M4k0y/vault-resumen
```

Ejemplo de salida (recortada) con la [ayuda oficial de Obsidian en español](https://github.com/obsidianmd/obsidian-help) como vault:

```markdown
# Resumen del vault: últimos 7 días (2026-12-01 → 2026-12-08)

181 notas · 1852 enlaces · 9 enlaces rotos · 5 tareas abiertas · 9 notas huérfanas

## Enlaces rotos (9)
- [[Primeros pasos/Aplicación móvil]], línea 36: `[[Ajustes]]`
- [[Obsidian Web Clipper/Intérprete]], línea 34: `[[Interpretar páginas web#Modelos|modelos]]`

## Tareas abiertas (5 tareas en 1 nota)
- [[Edición y formato/Sintaxis de formato básico]]: 5 (p. ej. «Esta es una tarea incompleta.»)
```

Para guardarlo como nota: `npx github:M4k0y/vault-resumen > "Resumen semanal.md"`.

## Opciones

| Opción | Qué hace |
|---|---|
| `carpeta` | el vault (por defecto, la carpeta actual) |
| `--dias N` | ventana de «nuevas» y «modificadas» (por defecto 7) |
| `--max N` | elementos por sección (por defecto 15) |
| `--json` | salida en JSON para scripts |

Códigos de salida: `0` resumen hecho, `2` error de uso (carpeta inexistente, sin notas `.md`, opción mal escrita).

## Qué cuenta

- **Enlaces:** `[[Nota]]`, `[[Nota|alias]]`, `[[Nota#Encabezado]]`, `[[Nota#^bloque]]`, `![[imagen.png]]` y el `\|` de las tablas. Los resuelve como Obsidian: por nombre o por ruta, sin distinguir mayúsculas, con o sin `.md`, adjuntos de cualquier tipo y rutas relativas (`./`, `../`). Ignora lo que hay en bloques de código, código en línea y comentarios `%% %%`.
- **Tareas abiertas:** líneas de lista con `[ ]` (`- [ ]`, `* [ ]`, `1. [ ]`). `[x]` y estados como `[/]` cuentan como no abiertas.
- **Nuevas / modificadas:** por la fecha de creación y de modificación del archivo. Si la creación no es fiable (algunos Linux), la nota sale como modificada.
- **Huérfanas:** notas a las que no enlaza ninguna otra nota.

No entra en carpetas ocultas (`.obsidian`, `.git`, `.trash`) ni en `node_modules`, y no lee notas de más de 2 MB.

## Límites

- No comprueba que el encabezado o el bloque (`#Sección`, `#^id`) exista: solo la nota o el archivo.
- No lee enlaces Markdown (`[texto](nota.md)`); para eso está [enlaces-rotos](https://github.com/M4k0y/enlaces-rotos).
- Un enlace a una nota que aún no existe sale como roto aunque lo hayas creado a propósito (por ejemplo, categorías en el frontmatter).
- Las fechas son las del sistema de archivos: tras copiar o clonar el vault todas coinciden, y el resumen lo avisa.
- No modifica nada ni usa la red (`npx` sí la usa para descargar la herramienta).

Tests: `npm test`. Licencia: MIT.
