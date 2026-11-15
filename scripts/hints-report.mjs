// Lista as dicas do catálogo em TSV (id, dificuldade, palavra, dica, usos no catálogo).
// Uso: node scripts/hints-report.mjs [categoryId]
import { readFile } from 'node:fs/promises';
import { normalize } from '../dist/game.js';

const files = ['bible', 'catholic', 'general'];
const entries = (await Promise.all(files.map(f => readFile(new URL(`../dist/${f}.json`, import.meta.url), 'utf8').then(JSON.parse)))).flat();
const only = process.argv[2];
const uses = new Map();
for (const entry of entries) uses.set(normalize(entry.hint), (uses.get(normalize(entry.hint)) ?? 0) + 1);
const rows = entries.filter(entry => !only || entry.categoryId === only);
for (const entry of rows) process.stdout.write(`${entry.id}\t${entry.difficulty}\t${entry.word}\t${entry.hint}\t${uses.get(normalize(entry.hint))}\n`);
const overused = [...uses].filter(([, n]) => n > 2).length;
console.error(`${rows.length} entradas · ${uses.size} dicas distintas no catálogo · ${overused} usadas mais de 2 vezes`);
