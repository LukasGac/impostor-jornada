// Aplica dicas novas a partir de um TSV (linhas: id<TAB>nova dica).
// Valida tudo antes de gravar e preserva a quebra de linha original dos JSON.
// Uso: node scripts/apply-hints.mjs <arquivo.tsv>
import { readFile, writeFile } from 'node:fs/promises';

const [tsvPath] = process.argv.slice(2);
if (!tsvPath) { console.error('Uso: node scripts/apply-hints.mjs <arquivo.tsv>  (linhas: id<TAB>nova dica)'); process.exit(1); }
const updates = new Map();
for (const line of (await readFile(tsvPath, 'utf8')).split(/\r?\n/).filter(l => l.trim())) {
  const [id, hint] = line.split('\t').map(v => v?.trim());
  if (!id || !hint || hint.length < 2 || hint.length > 120) throw new Error(`Linha inválida: ${line}`);
  if (updates.has(id)) throw new Error(`ID repetido no TSV: ${id}`);
  updates.set(id, hint);
}
const catalogs = await Promise.all(['bible', 'catholic', 'general'].map(async name => {
  const url = new URL(`../dist/${name}.json`, import.meta.url);
  const text = await readFile(url, 'utf8');
  return { url, eol: text.includes('\r\n') ? '\r\n' : '\n', data: JSON.parse(text) };
}));
const known = new Set(catalogs.flatMap(c => c.data.map(entry => entry.id)));
const unknown = [...updates.keys()].filter(id => !known.has(id));
if (unknown.length) { console.error(`IDs desconhecidos, nada foi gravado: ${unknown.join(', ')}`); process.exit(1); }
for (const catalog of catalogs) {
  let changed = false;
  for (const entry of catalog.data) if (updates.has(entry.id)) { entry.hint = updates.get(entry.id); changed = true; }
  if (changed) await writeFile(catalog.url, JSON.stringify(catalog.data, null, 2).replace(/\n/g, catalog.eol) + catalog.eol);
}
console.log(`${updates.size} dicas atualizadas.`);
