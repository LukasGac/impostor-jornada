export const LEVELS = ['easy', 'medium', 'hard'];
export const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

export function randomIndex(length) {
  if (!Number.isSafeInteger(length) || length < 1) throw new Error('Sorteio sem opções.');
  const limit = Math.floor(2 ** 32 / length) * length;
  const buffer = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
  return buffer[0] % length;
}

export function playerNames(names) {
  if (!Array.isArray(names) || names.length < 3 || names.length > 15) throw new Error('A partida precisa de 3 a 15 jogadores.');
  const result = names.map((name, i) => String(name).trim().slice(0, 24) || `Jogador ${i + 1}`);
  if (new Set(result.map(normalize)).size !== result.length) throw new Error('Use nomes diferentes para identificar cada jogador.');
  return result;
}

export function eligibleEntries(entries, categories, levels) {
  const seen = new Set();
  return entries.filter(entry => {
    const key = normalize(entry.word);
    if (!categories.includes(entry.categoryId) || !levels.includes(entry.difficulty) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function createRound({ entries, categories, levels, names, hints, usedWords = [], number = 1 }, pick = randomIndex) {
  const players = playerNames(names);
  const eligible = eligibleEntries(entries, categories, levels);
  if (!eligible.length) throw new Error('Nenhuma palavra nesses filtros. Escolha outra categoria ou dificuldade.');
  let history = new Set(usedWords);
  let available = eligible.filter(entry => !history.has(normalize(entry.word)));
  const restarted = available.length === 0;
  if (restarted) {
    for (const entry of eligible) history.delete(normalize(entry.word));
    available = eligible;
  }
  const entry = available[pick(available.length)];
  history.add(normalize(entry.word));
  return {
    round: {
      players, word: entry.word, hint: entry.hint, entryId: entry.id,
      impostor: pick(players.length), starter: pick(players.length), hints: Boolean(hints),
      cursor: 0, phase: 'pass', number, restarted,
    },
    usedWords: [...history],
  };
}

export function roleFor(round, index) {
  if (index < 0 || index >= round.players.length) throw new Error('Jogador inválido.');
  return index === round.impostor
    ? { impostor: true, text: round.hints ? round.hint : null }
    : { impostor: false, text: round.word };
}

export function advanceRound(round) {
  if (round.phase !== 'pass') throw new Error('A distribuição já terminou.');
  const cursor = round.cursor + 1;
  return { ...round, cursor, phase: cursor === round.players.length ? 'discussion' : 'pass' };
}

export function validRound(round) {
  if (!round || typeof round !== 'object') return false;
  try { playerNames(round.players); } catch { return false; }
  return typeof round.word === 'string' && round.word.length > 0 && round.word.length <= 80
    && typeof round.hint === 'string' && round.hint.length <= 120 && typeof round.hints === 'boolean'
    && Number.isInteger(round.impostor) && round.impostor >= 0 && round.impostor < round.players.length
    && Number.isInteger(round.starter) && round.starter >= 0 && round.starter < round.players.length
    && Number.isInteger(round.cursor) && round.cursor >= 0 && round.cursor <= round.players.length
    && ['pass', 'discussion', 'result'].includes(round.phase)
    && (round.phase === 'pass' ? round.cursor < round.players.length : round.cursor === round.players.length)
    && Number.isSafeInteger(round.number) && round.number > 0;
}

const cleanText = (value, min, max, label) => {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) throw new Error(`${label}: use de ${min} a ${max} caracteres.`);
  return value.trim();
};

export function validateEntry(raw) {
  const word = cleanText(raw?.word, 2, 80, 'Palavra');
  const hint = cleanText(raw?.hint, 2, 120, 'Dica');
  if (!LEVELS.includes(raw.difficulty)) throw new Error('Escolha uma dificuldade válida.');
  if (normalize(hint).includes(normalize(word)) || normalize(word).includes(normalize(hint))) throw new Error('A dica precisa ser diferente da palavra e não pode conter a resposta.');
  return { word, hint, difficulty: raw.difficulty };
}

export function parseBackup(data, makeId = () => crypto.randomUUID()) {
  if (!data || data.format !== 'impostor-da-jornada' || data.version !== 1 || !Array.isArray(data.categories) || data.categories.length > 30) throw new Error('Este arquivo não é um backup válido do jogo.');
  const names = new Set();
  return data.categories.map(raw => {
    const name = cleanText(raw?.name, 2, 60, 'Nome da categoria');
    if (names.has(normalize(name))) throw new Error('O backup contém categorias com nomes repetidos.');
    names.add(normalize(name));
    if (!Array.isArray(raw.entries) || !raw.entries.length || raw.entries.length > 500) throw new Error('Cada categoria deve ter de 1 a 500 palavras.');
    const id = `custom-${makeId()}`;
    const words = new Set();
    const entries = raw.entries.map(item => {
      const entry = validateEntry(item);
      if (words.has(normalize(entry.word))) throw new Error(`Há palavras repetidas em ${name}.`);
      words.add(normalize(entry.word));
      return { ...entry, categoryId: id, id: `${id}-${makeId()}` };
    });
    return { id, name, entries };
  });
}

export function makeBackup(categories) {
  return { format: 'impostor-da-jornada', version: 1, categories: categories.map(({ name, entries }) => ({
    name, entries: entries.map(({ word, hint, difficulty }) => ({ word, hint, difficulty })),
  })) };
}
