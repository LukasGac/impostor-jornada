# Rodada Melhor — Plano de Implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar tarefa por tarefa. Os passos usam checkbox (`- [ ]`).

**Objetivo:** tornar a rodada mais justa e mais divertida com (1) dicas do impostor específicas, (2) categoria visível na carta, (3) aviso claro de quem recebe o celular na próxima rodada, (4) placar opcional e (5) dois impostores para turmas grandes.

**Arquitetura:** toda regra nova entra como função pura em `dist/game.js`, coberta por teste em `tests/game.test.mjs` antes da interface. `dist/app.js` só lê estado, chama essas funções e renderiza. O formato salvo da rodada muda (`impostor` → `impostors[]`), então uma função de migração preserva rodadas em andamento de quem já tem o jogo instalado. As dicas são reescritas por lotes, com um teste que impede o problema de voltar.

**Stack:** HTML/CSS/JS sem dependências, `node --test` (Node 20+), PWA com service worker.

**Correção do diagnóstico, item 3:** a análise dizia que "Próxima rodada" pula a confirmação. Não pula: a rodada nova abre na tela "Passe para *Fulano*", com a carta escondida. O que falta é avisar **antes** do toque quem deve segurar o celular. A Tarefa 6 resolve com uma linha de texto.

---

## Mapa de arquivos

| Arquivo | Responsabilidade | Muda em |
|---|---|---|
| `dist/game.js` | Regras puras: sorteio de N impostores, categoria na rodada, migração, placar | T1, T2 |
| `tests/game.test.mjs` | Testes das regras e do catálogo | T1, T2, T8 |
| `dist/app.js` | Estado, persistência, telas | T3–T6 |
| `dist/styles.css` | Estilos novos (anexados ao fim) | T7 |
| `scripts/hints-report.mjs` | Lista as dicas e acusa repetição (novo) | T8 |
| `scripts/apply-hints.mjs` | Aplica dicas reescritas de um TSV (novo) | T8 |
| `dist/bible.json`, `dist/catholic.json`, `dist/general.json` | Só o campo `hint` | T8 |
| `EDITORIAL.md`, `README.md`, `dist/sw.js` | Critérios, regras, versão do cache | T9 |

## Regras de ambiente (Windows)

- O repositório pertence a outro usuário do Windows. **Não** altere o `git config --global`. Rode todo comando git com `git -c safe.directory=C:/Users/lucas/projects/impostor/impostor-jornada ...`. Abaixo, `GIT` significa exatamente esse prefixo.
- Mensagem de commit: escreva num arquivo do scratchpad e use `GIT commit -F <arquivo>`. Nunca use heredoc inline.
- Os JSON do catálogo usam **CRLF**. Preserve isso.
- Linha de base: `npm test` → 10 testes, 10 passando.

---

### Tarefa 0: Linha de base

- [ ] **Passo 1:** `npm test` → esperado: `pass 10`, `fail 0`.
- [ ] **Passo 2:** `GIT status --short` → anote o que já está modificado e não faça commit disso junto.

---

### Tarefa 1: N impostores, categoria na rodada e migração (`game.js`)

**Arquivos:** modificar `dist/game.js:1-76` e `tests/game.test.mjs`.

- [ ] **Passo 1: ajustar os testes existentes ao novo formato e escrever os novos (devem falhar)**

Em `tests/game.test.mjs`, troque o import da linha 4 por:

```js
import { createRound, roleFor, advanceRound, eligibleEntries, normalize, validRound, parseBackup, makeBackup, playerNames, randomIndex, migrateRound, impostorLimit, scoreRound, ranking, cleanScores } from '../dist/game.js';
```

No teste `exactly one impostor...`, troque o corpo do laço para:

```js
    const picks = [0,impostor,count-1];
    const {round} = createRound({...base,names:Array.from({length:count},(_,i)=>`Pessoa ${i+1}`)}, () => picks.shift());
    assert.ok(validRound(round));
    assert.deepEqual(round.impostors,[impostor]);
    const roles = round.players.map((_,i)=>roleFor(round,i));
    assert.equal(roles.filter(r=>r.impostor).length,1);
    assert.equal(roles[impostor].text,round.hint);
    assert.ok(roles.filter(r=>!r.impostor).every(r=>r.text===round.word));
    assert.equal(round.starter,count-1);
```

No teste `without hints...`:

```js
  const {round}=createRound({...base,hints:false},()=>0);
  assert.deepEqual(roleFor(round,round.impostors[0]),{category:null,impostor:true,text:null,impostorCount:1});
```

No teste `each player must see a card...`, troque `assert.equal(validRound({...round,impostor:15}),false);` por:

```js
  assert.equal(validRound({...round,impostors:[15]}),false);
```

Acrescente ao fim do arquivo:

```js
test('two impostors are distinct, share the hint, and require at least 7 players', () => {
  const names = Array.from({length:7},(_,i)=>`P${i+1}`);
  const picks = [0,6,0,3];
  const {round} = createRound({...base,names,impostorCount:2},()=>picks.shift());
  assert.deepEqual(round.impostors,[0,6]);
  assert.equal(round.starter,3);
  assert.ok(validRound(round));
  const roles = round.players.map((_,i)=>roleFor(round,i));
  assert.equal(roles.filter(r=>r.impostor).length,2);
  assert.ok(roles.filter(r=>r.impostor).every(r=>r.text===round.hint && r.impostorCount===2));
  assert.equal(impostorLimit(6),1);
  assert.equal(impostorLimit(7),2);
  assert.throws(()=>createRound({...base,impostorCount:2}),/7 jogadores/);
  assert.throws(()=>createRound({...base,impostorCount:3}),/1 ou 2/);
  assert.equal(validRound({...round,impostors:[2,2]}),false);
  assert.equal(validRound({...round,players:round.players.slice(0,6),impostors:[0,1]}),false);
});
test('every card carries the category name stored when the round is created', () => {
  const {round} = createRound({...base,categoryNames:{bible:'Bíblia'}},()=>0);
  assert.equal(round.category,'Bíblia');
  for (let i=0;i<3;i++) assert.equal(roleFor(round,i).category,'Bíblia');
  const {round:unnamed} = createRound(base,()=>0);
  assert.equal(roleFor(unnamed,0).category,null);
  assert.equal(validRound({...round,category:'x'.repeat(61)}),false);
});
test('rounds saved by the previous version are migrated instead of discarded', () => {
  const {round} = createRound(base,()=>0);
  const {impostors,category,outcome,...rest} = round;
  const legacy = {...rest,impostor:impostors[0]};
  assert.equal(validRound(legacy),false);
  const migrated = migrateRound(legacy);
  assert.ok(validRound(migrated));
  assert.deepEqual(migrated.impostors,[impostors[0]]);
  assert.equal(migrated.impostor,undefined);
  assert.equal(migrated.outcome,null);
  assert.equal(migrateRound(round),round);
  assert.equal(migrateRound(null),null);
});
```

- [ ] **Passo 2:** `npm test` → esperado: FALHA (`migrateRound`/`impostorLimit` não exportados).

- [ ] **Passo 3: implementar em `dist/game.js`**

Logo após `export const LEVELS = ...` (linha 1), acrescente:

```js
export const OUTCOMES = ['crew', 'impostor'];
export const impostorLimit = playerCount => (playerCount >= 7 ? 2 : 1);

function pickDistinct(count, total, pick) {
  const pool = Array.from({ length: total }, (_, i) => i);
  const chosen = [];
  for (let n = 0; n < count; n++) chosen.push(pool.splice(pick(pool.length), 1)[0]);
  return chosen.sort((a, b) => a - b);
}
```

Substitua `createRound` inteira (linhas 29-50) por:

```js
export function createRound({ entries, categories, levels, names, hints, usedWords = [], number = 1, impostorCount = 1, categoryNames = {} }, pick = randomIndex) {
  const players = playerNames(names);
  if (![1, 2].includes(impostorCount)) throw new Error('Escolha 1 ou 2 impostores.');
  if (impostorCount > impostorLimit(players.length)) throw new Error('Dois impostores exigem pelo menos 7 jogadores.');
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
  const category = Object.hasOwn(categoryNames, entry.categoryId) ? String(categoryNames[entry.categoryId]).slice(0, 60) : '';
  return {
    round: {
      players, word: entry.word, hint: entry.hint, entryId: entry.id, category,
      impostors: pickDistinct(impostorCount, players.length, pick), starter: pick(players.length), hints: Boolean(hints),
      cursor: 0, phase: 'pass', number, restarted, outcome: null,
    },
    usedWords: [...history],
  };
}
```

Substitua `roleFor` (linhas 52-57) por:

```js
export function roleFor(round, index) {
  if (index < 0 || index >= round.players.length) throw new Error('Jogador inválido.');
  const category = round.category || null;
  return round.impostors.includes(index)
    ? { category, impostor: true, text: round.hints ? round.hint : null, impostorCount: round.impostors.length }
    : { category, impostor: false, text: round.word };
}
```

Substitua `validRound` (linhas 65-76) por:

```js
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
    && Number.isSafeInteger(round.number) && round.number > 0;
}

export function migrateRound(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw.impostors) || !Number.isInteger(raw.impostor)) return raw;
  const { impostor, ...rest } = raw;
  return { ...rest, impostors: [impostor], category: typeof raw.category === 'string' ? raw.category : '', outcome: null };
}
```

Ainda no Passo 3: o import do teste já pede `scoreRound`, `ranking` e `cleanScores`. Em ESM, um import nomeado que não existe derruba o arquivo inteiro. Por isso, acrescente ao fim de `game.js` estes stubs, que a Tarefa 2 substitui:

```js
export function scoreRound() { throw new Error('não implementado'); }
export function ranking() { return []; }
export function cleanScores() { return {}; }
```

- [ ] **Passo 4:** `npm test` → esperado: 13 testes, todos passando.
- [ ] **Passo 5: commit.** Mensagem: `feat(regras): sorteio de 1 ou 2 impostores, categoria na rodada e migração do formato salvo`.

---

### Tarefa 2: Placar puro (`game.js`)

**Arquivos:** modificar `dist/game.js` (substituir os stubs da T1) e `tests/game.test.mjs`.

- [ ] **Passo 1: testes (devem falhar)**

```js
test('scoring: crew win gives 1 to each civilian, impostor escape gives 2 to each impostor, once per round', () => {
  let {round} = createRound(base,()=>0);
  round = {...round,cursor:3,phase:'result'};
  const crew = scoreRound({},round,'crew');
  assert.equal(crew.scores.Ana,0);
  assert.equal(crew.scores.Bia,1);
  assert.equal(crew.scores.Caio,1);
  assert.equal(crew.round.outcome,'crew');
  assert.ok(validRound(crew.round));
  assert.throws(()=>scoreRound(crew.scores,crew.round,'impostor'),/já foi pontuada/);
  const escaped = scoreRound({Bia:5},round,'impostor');
  assert.equal(escaped.scores.Ana,2);
  assert.equal(escaped.scores.Bia,5);
  assert.throws(()=>scoreRound({},{...round,phase:'discussion'},'crew'),/Revele/);
  assert.throws(()=>scoreRound({},round,'empate'),/inválido/);
});
test('ranking sorts by points then name, ignores inherited keys; corrupted scores are dropped', () => {
  assert.deepEqual(ranking({Bia:2,Ana:2,Caio:5},['Ana','Bia','Caio','constructor']).map(r=>`${r.name}:${r.points}`),['Caio:5','Ana:2','Bia:2','constructor:0']);
  assert.deepEqual(cleanScores({Ana:3,Bia:-1,Caio:1.5,Dani:'9'}),{Ana:3});
  assert.deepEqual(cleanScores([1,2]),{});
  assert.deepEqual(cleanScores(null),{});
});
```

- [ ] **Passo 2:** `npm test` → esperado: FALHA nos dois testes novos.

- [ ] **Passo 3: implementar** (substitui os três stubs)

```js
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
```

Por que `Object.create(null)` e `Object.hasOwn`: o placar usa o nome do jogador como chave. Um jogador chamado "constructor" ou "__proto__" quebraria um objeto comum, devolvendo uma função no lugar de pontos ou perdendo a atribuição.

- [ ] **Passo 4:** `npm test` → esperado: 15 testes, todos passando.
- [ ] **Passo 5: commit.** `feat(regras): placar da turma com pontuação única por rodada`.

---

### Tarefa 3: Estado novo e carga segura (`app.js`)

**Arquivo:** `dist/app.js:1-41`.

- [ ] **Passo 1:** troque o import da linha 1 por:

```js
import { LEVELS, normalize, playerNames, eligibleEntries, createRound, roleFor, advanceRound, validRound, validateEntry, parseBackup, makeBackup, migrateRound, impostorLimit, scoreRound, ranking, cleanScores } from './game.js';
```

- [ ] **Passo 2:** na entrada da Bíblia em `CATEGORIES` (linha 4), acrescente `cardName: 'Bíblia'` para a carta não gritar em maiúsculas:

```js
  { id: 'bible', name: 'BÍBLIA', cardName: 'Bíblia', icon: '✦', description: 'Histórias, personagens e descobertas', faith: true },
```

- [ ] **Passo 3:** substitua `defaults` (linha 16) por:

```js
const defaults = () => ({ version: 1, names: ['', '', ''], categories: ['bible'], levels: ['easy', 'medium'], hints: true, impostorCount: 1, scoring: false, scores: {}, usedWords: [], customCategories: [], round: null, totalRounds: 0 });
```

- [ ] **Passo 4:** em `loadState`, troque a linha `clean.round = validRound(raw.round) ? raw.round : null;` por:

```js
    clean.impostorCount = raw.impostorCount === 2 ? 2 : 1;
    clean.scoring = raw.scoring === true;
    clean.scores = cleanScores(raw.scores);
    const round = migrateRound(raw.round);
    clean.round = validRound(round) ? round : null;
```

`version` continua 1: os campos novos são opcionais e têm padrão, então um estado antigo carrega sem perda.

- [ ] **Passo 5:** depois de `const activeRound = ...` (linha 60), acrescente:

```js
const impostorsFor = () => Math.min(state.impostorCount, impostorLimit(state.names.length));
const categoryNames = () => Object.fromEntries(allCategories().map(c => [c.id, c.cardName ?? c.name]));
const resolvedNames = () => { try { return playerNames(state.names); } catch { return []; } };
function scoreboard(names) {
  return `<ol class="score-list" aria-label="Placar">${ranking(state.scores, names).map((row, i) => `<li><span>${i + 1}</span><strong>${e(row.name)}</strong><b>${row.points} pt${row.points === 1 ? '' : 's'}</b></li>`).join('')}</ol>`;
}
```

- [ ] **Passo 6:** em `startRound`, passe as opções novas:

```js
    const next = createRound({ entries: allEntries(), categories: state.categories, levels: state.levels, names: state.names, hints: state.hints, usedWords: state.usedWords, number: state.totalRounds + 1, impostorCount: impostorsFor(), categoryNames: categoryNames() });
```

- [ ] **Passo 7:** `npm test` (deve continuar verde) e `npm start` → abrir http://127.0.0.1:4173 e iniciar uma rodada com 3 jogadores. Esperado: funciona como antes.
- [ ] **Passo 8: commit.** `feat(app): estado de impostores, placar e categoria com migração do salvo`.

---

### Tarefa 4: Tela "Tudo pronto" — impostores e placar

**Arquivo:** `dist/app.js`, `readyView` e handlers.

- [ ] **Passo 1:** em `readyView`, logo **depois** do `</label>` do toggle `#hints` e **antes** de `<p class="deck-note">`, insira:

```js
<div class="option-row"><span><strong>Impostores na roda</strong><small>${state.names.length >= 7 ? 'Com dois, ninguém sabe quem é o parceiro.' : 'Dois impostores a partir de 7 jogadores.'}</small></span><div class="chips">${[1, 2].map(n => `<button data-action="impostors" data-id="${n}" class="chip ${impostorsFor() === n ? 'active' : ''}" aria-pressed="${impostorsFor() === n}" ${n > impostorLimit(state.names.length) ? 'disabled' : ''}>${n}</button>`).join('')}</div></div><label class="toggle-row" for="scoring"><span><strong>Placar da turma</strong><small>Turma acerta: +1 para cada um. Impostor escapa: +2 para ele.</small></span><input id="scoring" type="checkbox" ${state.scoring ? 'checked' : ''}><span class="switch" aria-hidden="true"></span></label>${state.scoring && Object.keys(state.scores).length ? `${scoreboard(resolvedNames())}<button class="text-button" data-action="reset-scores">Zerar placar</button>` : ''}
```

- [ ] **Passo 2:** no listener de `click`, antes de `if (action === 'start')`, acrescente:

```js
  if (action === 'impostors') { const n = Number(id); if (n <= impostorLimit(state.names.length)) { state.impostorCount = n; save(); render(); app.querySelector(`[data-action="impostors"][data-id="${n}"]`)?.focus({ preventScroll: true }); } return; }
  if (action === 'reset-scores') return confirmAction('Zerar o placar?', 'Os pontos de todos voltam para zero. Não dá para desfazer.', 'Zerar', () => { state.scores = {}; save(); render(); });
```

- [ ] **Passo 3:** no listener de `change`, depois da linha do `#hints`, acrescente:

```js
  if (event.target.id === 'scoring') { state.scoring = event.target.checked; save(); render(); }
```

- [ ] **Passo 4: verificação manual.** Com 3 jogadores, o botão "2" aparece desabilitado e o texto diz "a partir de 7". Com 7 jogadores, "2" fica ativo e selecionável. Volte para 6 jogadores: a tela mostra "1" ativo (`impostorsFor` limita) mesmo com `impostorCount: 2` salvo.
- [ ] **Passo 5: commit.** `feat(app): escolha de impostores e placar na preparação`.

---

### Tarefa 5: Carta com categoria e aviso de dois impostores

**Arquivo:** `dist/app.js`, `roundView` (fase `pass` e `discussion`).

- [ ] **Passo 1:** antes de `function roundView()`, acrescente:

```js
const categoryLine = role => (role.category ? `<span class="card-category">Categoria · ${e(role.category)}</span>` : '');
```

- [ ] **Passo 2:** no template da fase `pass`, troque o bloco da carta do impostor:

de

```js
`<span class="card-kicker">HORA DE DISFARÇAR</span><span class="card-art">◈</span><h2>Você é o<br><em>impostor.</em></h2>${role.text ? ...
```

para

```js
`<span class="card-kicker">HORA DE DISFARÇAR</span><span class="card-art">◈</span><h2>${role.impostorCount > 1 ? 'Você é um dos<br><em>impostores.</em>' : 'Você é o<br><em>impostor.</em>'}</h2>${categoryLine(role)}${role.impostorCount > 1 ? '<p class="impostor-note">Há outro impostor na roda. Você não sabe quem é.</p>' : ''}${role.text ? ...
```

(o resto da expressão, de `${role.text ? ` em diante, fica igual.)

E a carta da turma, de

```js
`<span class="card-kicker">SUA PALAVRA SECRETA</span><span class="card-art">✦</span><h2 class="secret-word">${e(role.text)}</h2><p>Dê uma pista sem entregar o jogo.</p>`
```

para

```js
`<span class="card-kicker">SUA PALAVRA SECRETA</span><span class="card-art">✦</span><h2 class="secret-word">${e(role.text)}</h2>${categoryLine(role)}<p>Dê uma pista sem entregar o jogo.</p>`
```

A categoria aparece nas duas cartas. Se aparecesse só na do impostor, quem estivesse espiando saberia quem é o impostor pelo formato da carta.

- [ ] **Passo 3:** na fase `discussion`, depois do `</div>` do `starter-card`, insira:

```js
${round.impostors.length > 1 ? '<p class="impostor-note">Nesta rodada há 2 impostores.</p>' : ''}
```

- [ ] **Passo 4: verificação manual.** Rodada com 7 jogadores e 2 impostores, só Bíblia: as cartas da turma mostram "Categoria · Bíblia"; as dos dois impostores mostram "Você é um dos impostores", a categoria e o aviso. Numa rodada com categoria própria, aparece o nome dela.
- [ ] **Passo 5: commit.** `feat(app): categoria na carta e aviso de dois impostores`.

---

### Tarefa 6: Resultado — vários impostores, registro do vencedor e próxima pessoa

**Arquivo:** `dist/app.js`, último `return` de `roundView` e handlers.

- [ ] **Passo 1:** substitua o `return` da fase `result` por:

```js
  const impostorNames = round.impostors.map(i => round.players[i]);
  const plural = impostorNames.length > 1;
  const settled = !state.scoring || round.outcome;
  return `<section class="round-view narrow result"><span class="eyebrow">O SEGREDO SAIU DA RODA</span><h1 tabindex="-1">${plural ? 'E os impostores<br><em>eram…</em>' : 'E o impostor<br><em>era…</em>'}</h1>${impostorNames.map(name => `<div class="result-name"><span>◈</span><h2>${e(name)}</h2></div>`).join('')}<div class="answer-panel"><span>A PALAVRA ERA</span><strong>${e(round.word)}</strong>${round.hints ? `<small>Dica do impostor: ${e(round.hint)}</small>` : ''}</div>${settled ? `${state.scoring ? scoreboard(round.players) : '<p class="intro">Acertaram a suspeita ou caíram no blefe?</p>'}<button class="primary full" data-action="next">Próxima rodada <span>→</span></button><p class="helper">Entregue o celular para ${e(round.players[0])}.</p>` : `<p class="intro">Quem levou essa?</p><div class="outcome-buttons"><button class="primary" data-action="outcome" data-id="crew">A turma acertou</button><button class="gold-button" data-action="outcome" data-id="impostor">${plural ? 'Os impostores escaparam' : 'O impostor escapou'}</button></div>`}<button class="secondary full" data-action="change">Mudar categorias ou jogadores</button><button class="text-button under-button" data-action="home">Voltar ao início</button></section>`;
```

- [ ] **Passo 2:** no listener de `click`, troque `if (action === 'next') return startRound();` por:

```js
  if (action === 'outcome' && state.round?.phase === 'result' && !state.round.outcome) {
    const label = id === 'crew' ? 'A turma acertou' : state.round.impostors.length > 1 ? 'Os impostores escaparam' : 'O impostor escapou';
    return confirmAction(`${label}?`, 'Os pontos desta rodada serão somados ao placar.', 'Registrar', () => {
      try { const result = scoreRound(state.scores, state.round, id); state.scores = { ...result.scores }; state.round = result.round; save(); render(); }
      catch (error) { toast(error.message); }
    });
  }
  if (action === 'next') {
    if (state.scoring && state.round?.phase === 'result' && !state.round.outcome) return toast('Registre quem levou a rodada antes de continuar.');
    return startRound();
  }
```

- [ ] **Passo 3: verificação manual.**
  - Placar desligado: o resultado mostra "Próxima rodada" e "Entregue o celular para *primeiro nome*".
  - Placar ligado: aparecem os dois botões de vencedor e nenhum "Próxima rodada". Registre a vitória → confirmação → o placar aparece em ordem → surge "Próxima rodada". Recarregue a página: o placar continua e não é possível pontuar de novo.
  - Com 2 impostores: dois nomes, título no plural, botão "Os impostores escaparam" dá +2 a cada um.
- [ ] **Passo 4: commit.** `feat(app): resultado com placar, vários impostores e aviso de quem recebe o celular`.

---

### Tarefa 7: Estilos

**Arquivo:** `dist/styles.css` (anexar ao fim; usa as variáveis `--gold`, `--line`, `--muted`, `--panel-2`, `--text` que já existem).

- [ ] **Passo 1:** anexe:

```css
.card-category{display:inline-block;margin-top:14px;padding:6px 12px;border:1px solid var(--line);border-radius:999px;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:var(--gold)}
.impostor-note{margin-top:12px;font-size:14px;line-height:1.4;color:var(--text)}
.option-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 0;border-top:1px solid var(--line)}
.option-row small{display:block;color:var(--muted);margin-top:4px}
.score-list{list-style:none;margin:18px 0 0;padding:0;display:grid;gap:8px;width:100%}
.score-list li{display:grid;grid-template-columns:28px 1fr auto;align-items:center;gap:12px;padding:12px 16px;background:var(--panel-2);border:1px solid var(--line);border-radius:14px;text-align:left}
.score-list li:first-child{border-color:var(--gold)}
.score-list span{color:var(--muted);font-variant-numeric:tabular-nums}
.score-list b{color:var(--gold);font-variant-numeric:tabular-nums}
.outcome-buttons{display:grid;grid-template-columns:1fr 1fr;gap:10px;width:100%}
@media (max-width:420px){.outcome-buttons{grid-template-columns:1fr}}
```

- [ ] **Passo 2: verificação visual** em 320, 390 e 1280 px: carta com categoria sem estourar, placar legível, botões de vencedor empilhados no celular estreito.
- [ ] **Passo 3: commit.** `style: categoria na carta, placar e escolha de impostores`.

---

### Tarefa 8: Dicas específicas (catálogo)

**Problema medido:** 720 palavras com só 390 dicas distintas. "Encontro" aparece em 11 palavras (de *Monte Sinai* a *Pizza*), "Memória" em 10, "Confiança" em 9. O impostor recebe uma virtude abstrata e não tem como participar da conversa.

**Critérios da nova dica** (vão também para o EDITORIAL.md):
1. **Concreta e do mundo da palavra:** objeto, lugar, ação, cena ou característica que alguém que *conhece* a palavra diria como pista. Nada de virtude abstrata ("Confiança", "Esperança", "Encontro").
2. **Teste das 3 a 5:** sabendo só a categoria e a dica, dá para pensar em 3 a 5 palavras plausíveis. Se só cabe uma, é óbvia demais; se cabe qualquer uma, é vaga demais.
3. **Única dentro da categoria** e usada **no máximo 2 vezes** no catálogo inteiro.
4. Continua valendo: não contém a palavra, não é contida nela, 2 a 120 caracteres, sem citar versículo de tradução comercial.
5. Dificuldade "difícil" pode ter dica um pouco mais próxima, porque a palavra é menos conhecida.

Exemplos de calibragem:

| Palavra | Antes | Depois | Candidatas que a dica sugere |
|---|---|---|---|
| Paulo | Conversão | Cartas | Paulo, Pedro, João, Tiago |
| Moisés | Travessia | Deserto | Moisés, Elias, João Batista |
| Noé | Recomeço | Animais | Noé, Jonas, Daniel |
| Pizza | Encontro | Forno | pizza, pão, bolo, lasanha |
| Elefante | Memória | Savana | elefante, leão, girafa, zebra |
| Frozen | Distância | Irmãs | Frozen, Encanto, Valente |

**Arquivos:** criar `scripts/hints-report.mjs` e `scripts/apply-hints.mjs`; modificar `tests/game.test.mjs` e os três JSON.

- [ ] **Passo 1: teste que trava o problema (deve falhar)**

```js
test('impostor hints are specific: unique per category and used at most twice in the catalog', () => {
  const perCategory = new Map(), global = new Map();
  for (const entry of entries) {
    const key = normalize(entry.hint);
    const inCategory = perCategory.get(entry.categoryId) ?? new Map();
    perCategory.set(entry.categoryId, inCategory);
    inCategory.set(key, [...(inCategory.get(key) ?? []), entry.word]);
    global.set(key, [...(global.get(key) ?? []), entry.word]);
  }
  const repeated = [...perCategory].flatMap(([category, hints]) => [...hints].filter(([, words]) => words.length > 1).map(([hint, words]) => `${category}: ${hint} <- ${words.join(', ')}`));
  assert.deepEqual(repeated, []);
  assert.deepEqual([...global].filter(([, words]) => words.length > 2).map(([hint, words]) => `${hint} (${words.length})`), []);
});
```

Rode `npm test` → esperado: FALHA listando as repetições.

- [ ] **Passo 2: script de relatório** `scripts/hints-report.mjs`

```js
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
```

Uso: `node scripts/hints-report.mjs saints` → TSV `id, dificuldade, palavra, dica atual, usos`.

- [ ] **Passo 3: script de aplicação** `scripts/apply-hints.mjs` (valida tudo antes de gravar; preserva CRLF)

```js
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
```

- [ ] **Passo 4: reescrita em lotes.** Para cada lote: gere o relatório, escreva **todas** as dicas do lote num TSV no scratchpad (`id<TAB>dica`) seguindo os critérios acima, aplique e confira. Reescreva todas as dicas, não só as repetidas: a vagueza é sistemática.

| Lote | Comando de relatório | Entradas |
|---|---|---|
| 8a | `node scripts/hints-report.mjs bible` (ids 001–100) | 100 |
| 8b | idem (ids 101–200) | 100 |
| 8c | `saints` e `mass` | 100 |
| 8d | `mary` e `community` | 100 |
| 8e | `animals`, `food`, `objects`, `jobs` | 160 |
| 8f | `places`, `screen`, `sports`, `brazil` | 160 |

Depois de cada lote: `node scripts/apply-hints.mjs <tsv>` → `npm test`. O teste do Passo 1 só passa no fim; o teste `720 distinct...` precisa passar **em todo lote** (garante que nenhuma dica contém a palavra).

Para Bíblia e categorias católicas, confira a dica contra o campo `reference` do próprio registro. A dica precisa ser fiel ao texto ou à biografia citada.

- [ ] **Passo 5: revisão às cegas.** Sorteie 40 entradas (`node scripts/hints-report.mjs | shuf -n 40`). Para cada uma, olhando só categoria e dica, escreva 3 a 5 candidatas. Se a palavra real não estiver entre elas, a dica está vaga; se for a única candidata possível, está óbvia. Corrija e reaplique.
- [ ] **Passo 6:** `npm test` → todos verdes, inclusive o de dicas.
- [ ] **Passo 7: commit** (um por lote é aceitável). `content(dicas): dicas concretas e únicas — lote <x>`.

---

### Tarefa 9: Documentação, cache e verificação final

- [ ] **Passo 1:** `dist/sw.js` linha 1 → `const CACHE = 'jornada-v3';` (sem isso, quem já instalou continua com a versão antiga).
- [ ] **Passo 2:** `README.md`, seção "Regras e dados": troque "Um impostor por rodada." por "Um impostor por rodada, ou dois a partir de 7 jogadores; com dois, nenhum sabe quem é o outro." Troque "o jogo não atribui pontos nem decide vencedores" por "o placar é opcional: a turma registra quem venceu (turma +1 para cada um, impostor +2) e o placar fica no aparelho até ser zerado." Acrescente: "A carta de todos mostra a categoria da palavra sorteada." Atualize "10 testes automatizados" para o número real.
- [ ] **Passo 3:** `EDITORIAL.md`, seção "Critérios": substitua o item das dicas pelos 5 critérios da Tarefa 8 e pela tabela de calibragem.
- [ ] **Passo 4:** `npm test` → todos verdes.
- [ ] **Passo 5: roteiro de verificação no navegador** (`npm start`, http://127.0.0.1:4173), em 390 px:
  1. Partida de 3, Bíblia, com dica e sem placar: categoria nas cartas, aviso de quem recebe o celular no resultado.
  2. Partida de 7 com 2 impostores e placar ligado: dois impostores distintos, aviso nas cartas e na discussão, registro do vencedor, +2 para cada impostor.
  3. Recarregar no meio da distribuição: a carta se esconde e o cursor é mantido.
  4. **Migração:** com o jogo fechado, grave no `localStorage` um estado com `round` no formato antigo (`impostor: 0`, sem `impostors`/`category`/`outcome`, fase `discussion`). Abra: a rodada continua e o resultado mostra o impostor certo.
  5. Offline: derrube o servidor e recarregue. O jogo abre pelo cache `jornada-v3`.
- [ ] **Passo 6: commit.** `docs: regras de placar e impostores, critérios de dica, cache v3`.
- [ ] **Passo 7: publicação.** Republicar `dist/` no **mesmo** projeto Sites (`.openai/hosting.json`), como na publicação anterior. Não criar outro Site. Depois de publicar, abrir o link no iPhone pelo ícone instalado, tocar em "Atualizar jogo ↻" entre partidas e repetir o cenário 2.

---

## Autorrevisão

- **Cobertura:** 1 → T8 · 2 → T1 + T5 · 3 → T6 (com a correção do diagnóstico) · 4 → T2 + T4 + T6 · 5 → T1 + T4 + T5 + T6. Migração do salvo → T1 + T3 + T9.5.4.
- **Nomes consistentes:** `impostors`, `category`, `outcome`, `impostorCount`, `impostorLimit`, `migrateRound`, `scoreRound`, `ranking`, `cleanScores`, `OUTCOMES`, `categoryNames()`, `impostorsFor()`, `resolvedNames()`, `scoreboard()`, `categoryLine()` são os mesmos em todas as tarefas.
- **Fora do escopo, de propósito:** cronômetro (6), última chance do impostor (7), contraste e maiúsculas (8, 9). O `cardName` da Bíblia aparece só na carta; a grade de temas não muda.
