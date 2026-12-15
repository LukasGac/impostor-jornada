export const LEVELS = ['easy', 'medium', 'hard'];
export const OUTCOMES = ['crew', 'impostor'];
// Modos: no clássico, o impostor não sabe a palavra; em "Só um sabe", só uma
// pessoa recebe a palavra e as outras recebem a dica.
export const MODES = ['classic', 'one'];
// Voltas de pistas por rodada (a primeira e até duas extras).
export const MAX_LAPS = 3;
export const impostorLimit = playerCount => (playerCount >= 7 ? 2 : 1);

function pickDistinct(count, total, pick) {
  const pool = Array.from({ length: total }, (_, i) => i);
  const chosen = [];
  for (let n = 0; n < count; n++) chosen.push(pool.splice(pick(pool.length), 1)[0]);
  return chosen.sort((a, b) => a - b);
}
export const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
// Chute da palavra tolerante à grafia: "baisebol" e "baseball" valem por "Beisebol".
// Regras conservadoras: os testes conferem que palavras de verdade parecidas
// (cozinha × Coxinha, carteira × Carteiro, cantar × Cantor) não passam.
const lettersOf = value => normalize(String(value).replace(/ç/gi, 's')).replace(/[^a-z]/g, '');
export function soundKey(value) {
  return lettersOf(value)
    .replace(/ph/g, 'f').replace(/th/g, 't').replace(/sch|sh|ch/g, 'x').replace(/lh/g, 'li').replace(/nh/g, 'ni')
    .replace(/qu(?=[ao])/g, 'ku').replace(/qu|q/g, 'k').replace(/gu(?=[ei])/g, 'g').replace(/c(?=[ei])/g, 's').replace(/c/g, 'k')
    .replace(/y/g, 'i').replace(/w/g, 'u').replace(/z/g, 's').replace(/h/g, '')
    .replace(/([^aeiou])\1+/g, '$1').replace(/[ae]i(?=[a-z]{2})/g, 'e').replace(/ou/g, 'o');
}
// Duas letras vizinhas trocadas de lugar ("geladiera").
const oneSwap = (a, b) => {
  if (a.length !== b.length) return false;
  const diff = [...a].flatMap((letter, i) => letter === b[i] ? [] : [i]);
  return diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
};
// others: as outras palavras do baralho; um chute igual a uma delas nunca vale por esta.
const othersCache = new WeakMap();
const lettersSet = list => {
  if (!othersCache.has(list)) othersCache.set(list, new Set(list.map(lettersOf)));
  return othersCache.get(list);
};
export function sameWord(guess, word, others = []) {
  const g = lettersOf(guess), w = lettersOf(word);
  if (!g || !w || g.length > 60) return false;
  if (g === w) return true;
  if (lettersSet(others).has(g)) return false;
  const kg = soundKey(guess), kw = soundKey(word);
  if (kg === kw) return true;
  // Plural da mesma palavra: Gatos, Cruzes, Leões.
  if (kg === kw + 's' || kg === kw + 'es' || (kw.endsWith('ao') && ['oes', 'aes', 'aos'].some(end => kg === kw.slice(0, -2) + end))) return true;
  if (w.length >= 5 && (oneSwap(g, w) || oneSwap(kg, kw))) return true;
  // Só duas vogais trocadas, mesma última letra, palavra longa (baseball × beisebol).
  if (kg.length !== kw.length || kg.length < 7 || kg.at(-1) !== kw.at(-1) || kw.replace(/[aeiou]/g, '').length < 4) return false;
  let vowels = 0;
  for (let i = 0; i < kg.length; i++) {
    if (kg[i] === kw[i]) continue;
    if (!/[aeiou]/.test(kg[i]) || !/[aeiou]/.test(kw[i])) return false;
    vowels++;
  }
  return vowels === 2;
}

export function randomIndex(length) {
  if (!Number.isSafeInteger(length) || length < 1) throw new Error('Sorteio sem opções.');
  const limit = Math.floor(2 ** 32 / length) * length;
  const buffer = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
  return buffer[0] % length;
}

export function playerNames(names) {
  if (!Array.isArray(names) || names.length < 3 || names.length > 15) throw new Error('A partida precisa de 3 a 15 jogadores.');
  const typed = names.map(name => String(name).trim().slice(0, 24));
  // Nome em branco vira "Jogador N", pulando números que alguém já digitou.
  const taken = new Set(typed.filter(Boolean).map(normalize));
  const result = typed.map((name, i) => {
    if (name) return name;
    let n = i + 1;
    while (taken.has(normalize(`Jogador ${n}`))) n++;
    taken.add(normalize(`Jogador ${n}`));
    return `Jogador ${n}`;
  });
  if (new Set(result.map(normalize)).size !== result.length) throw new Error('Use nomes diferentes para identificar cada jogador.');
  return result;
}

export function eligibleEntries(entries, categories, levels, hiddenWords = []) {
  const seen = new Set();
  const hidden = new Set(hiddenWords);
  return entries.filter(entry => {
    const key = normalize(entry.word);
    if (!categories.includes(entry.categoryId) || !levels.includes(entry.difficulty) || seen.has(key) || hidden.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function createRound({ entries, categories, levels, names, hints, usedWords = [], number = 1, impostorCount = 1, mode = 'classic', categoryNames = {}, categoryMix = 'proportional', roleHistory = null, hiddenWords = [] }, pick = randomIndex) {
  const players = playerNames(names);
  if (!MODES.includes(mode)) throw new Error('Modo de jogo desconhecido.');
  if (mode === 'one') { impostorCount = 1; hints = true; }
  if (![1, 2].includes(impostorCount)) throw new Error('Escolha 1 ou 2 impostores.');
  if (impostorCount > impostorLimit(players.length)) throw new Error('Dois impostores exigem pelo menos 7 jogadores.');
  const eligible = eligibleEntries(entries, categories, levels, hiddenWords);
  if (!eligible.length) throw new Error('Nenhuma palavra nesses filtros. Escolha outra categoria ou dificuldade.');
  let history = new Set(usedWords);
  let available = eligible.filter(entry => !history.has(normalize(entry.word)));
  const restarted = available.length === 0;
  if (restarted) {
    for (const entry of eligible) history.delete(normalize(entry.word));
    available = eligible;
  }
  let pool = available;
  if (categoryMix === 'balanced') {
    const categories = [...new Set(available.map(entry => entry.categoryId))];
    const selected = categories[pick(categories.length)];
    pool = available.filter(entry => entry.categoryId === selected);
  }
  const entry = pool[pick(pool.length)];
  history.add(normalize(entry.word));
  const category = Object.hasOwn(categoryNames, entry.categoryId) ? String(categoryNames[entry.categoryId]).slice(0, 60) : '';
  return {
    round: {
      players, word: entry.word, hint: entry.hint, entryId: entry.id, category,
      impostors: roleHistory ? pickBalanced(impostorCount, players.length, roleHistory, pick) : pickDistinct(impostorCount, players.length, pick), starter: pick(players.length), hints: Boolean(hints),
      cursor: 0, phase: 'pass', number, restarted, outcome: null, mode, lap: 1,
    },
    usedWords: [...history],
  };
}

export function pickBalanced(count, total, history, pick = randomIndex) {
  const pool = Array.from({ length: total }, (_, index) => ({ index, weight: Math.max(1, Math.round(10000 / (1 + history.slice(-10).filter(list => list.includes(index)).length))) }));
  const chosen = [];
  for (let n = 0; n < count; n++) {
    let ticket = pick(pool.reduce((sum, entry) => sum + entry.weight, 0));
    let index = 0;
    while (ticket >= pool[index].weight) ticket -= pool[index++].weight;
    chosen.push(pool.splice(index, 1)[0].index);
  }
  return chosen.sort((a, b) => a - b);
}

export function roleFor(round, index) {
  if (index < 0 || index >= round.players.length) throw new Error('Jogador inválido.');
  const category = round.category || null;
  if (round.mode === 'one') {
    const knows = round.impostors.includes(index);
    return { category, mode: 'one', knows, impostor: false, text: knows ? round.word : round.hint };
  }
  return round.impostors.includes(index)
    ? { category, impostor: true, text: round.hints ? round.hint : null, impostorCount: round.impostors.length }
    : { category, impostor: false, text: round.word };
}

export function advanceRound(round) {
  if (round.phase !== 'pass') throw new Error('A distribuição já terminou.');
  const cursor = round.cursor + 1;
  return { ...round, cursor, phase: cursor === round.players.length ? 'discussion' : 'pass' };
}

const validImpostors = (list, playerCount) => Array.isArray(list) && list.length >= 1 && list.length <= impostorLimit(playerCount)
  && new Set(list).size === list.length && list.every(i => Number.isInteger(i) && i >= 0 && i < playerCount);

export function validRound(round) {
  if (!round || typeof round !== 'object') return false;
  try { playerNames(round.players); } catch { return false; }
  return typeof round.word === 'string' && round.word.length > 0 && round.word.length <= 80
    && typeof round.hint === 'string' && round.hint.length <= 120 && typeof round.hints === 'boolean'
    && typeof round.category === 'string' && round.category.length <= 60
    && validImpostors(round.impostors, round.players.length)
    && Number.isInteger(round.starter) && round.starter >= 0 && round.starter < round.players.length
    && Number.isInteger(round.cursor) && round.cursor >= 0 && round.cursor <= round.players.length
    && ['pass', 'discussion', 'result'].includes(round.phase)
    && (round.phase === 'pass' ? round.cursor < round.players.length : round.cursor === round.players.length)
    && (round.outcome === null || (round.phase === 'result' && OUTCOMES.includes(round.outcome)))
    && (round.mode === undefined || (MODES.includes(round.mode) && (round.mode === 'classic' || (round.impostors.length === 1 && round.hints))))
    && (round.lap === undefined || (Number.isInteger(round.lap) && round.lap >= 1 && round.lap <= MAX_LAPS))
    && Number.isSafeInteger(round.number) && round.number > 0;
}

/** Converte rodadas salvas pela versão anterior (um único `impostor`) para o formato atual. */
export function migrateRound(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw.impostors) || !Number.isInteger(raw.impostor)) return raw;
  const { impostor, ...rest } = raw;
  return { ...rest, impostors: [impostor], category: typeof raw.category === 'string' ? raw.category : '', outcome: null };
}

// O placar usa o nome do jogador como chave: hasOwn e Object.create(null)
// evitam que nomes como "constructor" ou "__proto__" leiam ou gravem herança.
const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : 0);

export function scoreRound(scores, round, outcome) {
  if (!round || round.phase !== 'result') throw new Error('Revele o impostor antes de pontuar.');
  if (round.outcome) throw new Error('Esta rodada já foi pontuada.');
  if (!OUTCOMES.includes(outcome)) throw new Error('Resultado inválido.');
  const next = Object.assign(Object.create(null), scores);
  round.players.forEach((name, i) => {
    const impostor = round.impostors.includes(i);
    next[name] = own(next, name) + (outcome === 'crew' ? (impostor ? 0 : 1) : (impostor ? 2 : 0));
  });
  return { scores: next, round: { ...round, outcome } };
}

export function ranking(scores, names) {
  return names.map(name => ({ name, points: own(scores, name) }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'pt-BR'));
}

export function cleanScores(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw)
    .filter(([name, points]) => name.length <= 24 && Number.isSafeInteger(points) && points >= 0)
    .slice(0, 200));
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
