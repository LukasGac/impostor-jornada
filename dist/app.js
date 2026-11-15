import { LEVELS, normalize, playerNames, eligibleEntries, createRound, roleFor, advanceRound, validRound, validateEntry, parseBackup, makeBackup, migrateRound, impostorLimit, scoreRound, ranking, cleanScores } from './game.js';

const CATEGORIES = [
  { id: 'bible', name: 'BÍBLIA', cardName: 'Bíblia', icon: '✦', description: 'Histórias, personagens e descobertas', faith: true },
  { id: 'saints', name: 'Santos e Santas', icon: '☀', description: 'Vidas que inspiram', faith: true },
  { id: 'mass', name: 'Missa e Sacramentos', icon: '✧', description: 'Sinais da nossa fé', faith: true },
  { id: 'mary', name: 'Maria e Devoções', icon: '❀', description: 'Caminhos de oração', faith: true },
  { id: 'community', name: 'Igreja e Comunidade', icon: '⌂', description: 'A fé que a gente vive junto', faith: true },
  { id: 'animals', name: 'Animais', icon: '♧' }, { id: 'food', name: 'Comidas', icon: '◒' },
  { id: 'objects', name: 'Objetos', icon: '◇' }, { id: 'jobs', name: 'Profissões', icon: '▣' },
  { id: 'places', name: 'Lugares', icon: '⌖' }, { id: 'screen', name: 'Filmes e Séries', icon: '▷' },
  { id: 'sports', name: 'Esportes', icon: '◎' }, { id: 'brazil', name: 'Cultura Brasileira', icon: '✺' },
];
const LABEL = { easy: 'Fácil', medium: 'Média', hard: 'Difícil' };
const KEY = 'impostor-jornada-v1';
const defaults = () => ({ version: 1, names: ['', '', ''], categories: ['bible'], levels: ['easy', 'medium'], hints: true, impostorCount: 1, scoring: false, scores: {}, usedWords: [], customCategories: [], round: null, totalRounds: 0 });
let storageWarning = false;
function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (!raw || raw.version !== 1) return defaults();
    const clean = defaults();
    if (Array.isArray(raw.names) && raw.names.length >= 3 && raw.names.length <= 15) clean.names = raw.names.map(v => String(v).slice(0, 24));
    if (Array.isArray(raw.customCategories)) {
      const verified = parseBackup(makeBackup(raw.customCategories));
      clean.customCategories = verified.map((cat, i) => {
        const original = raw.customCategories[i];
        if (!/^custom-[a-f0-9-]+$/.test(original.id)) throw new Error('Categoria inválida');
        return { ...cat, id: original.id, entries: cat.entries.map((entry, j) => ({ ...entry, categoryId: original.id, id: typeof original.entries[j].id === 'string' ? original.entries[j].id : entry.id })) };
      });
    }
    const ids = [...CATEGORIES.map(c => c.id), ...clean.customCategories.map(c => c.id)];
    if (Array.isArray(raw.categories)) clean.categories = raw.categories.filter(c => ids.includes(c));
    if (Array.isArray(raw.levels)) clean.levels = raw.levels.filter(v => LEVELS.includes(v));
    clean.hints = typeof raw.hints === 'boolean' ? raw.hints : true;
    if (Array.isArray(raw.usedWords)) clean.usedWords = raw.usedWords.filter(v => typeof v === 'string' && v.length <= 80);
    clean.totalRounds = Number.isSafeInteger(raw.totalRounds) && raw.totalRounds >= 0 ? raw.totalRounds : 0;
    clean.impostorCount = raw.impostorCount === 2 ? 2 : 1;
    clean.scoring = raw.scoring === true;
    clean.scores = cleanScores(raw.scores);
    const round = migrateRound(raw.round);
    clean.round = validRound(round) ? round : null;
    return clean;
  } catch { storageWarning = true; return defaults(); }
}
let state = loadState();
let page = state.round ? 'round' : 'home';
let previousPage = 'home';
let revealed = false;
let draft = null;
let draftIndex = -1;
let builtins = [];
let registration = null;
let updateWaiting = false;
let activatingUpdate = false;
const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const e = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const allEntries = () => [...builtins, ...state.customCategories.flatMap(c => c.entries)];
const allCategories = () => [...CATEGORIES, ...state.customCategories.map(c => ({ ...c, icon: '✎', custom: true }))];
const eligible = () => eligibleEntries(allEntries(), state.categories, state.levels);
const countFor = id => allEntries().filter(x => x.categoryId === id).length;
const wordCount = count => `${count} palavra${count === 1 ? '' : 's'}`;
const activeRound = () => state.round && state.round.phase !== 'result';
const impostorsFor = () => Math.min(state.impostorCount, impostorLimit(state.names.length));
const categoryNames = () => Object.fromEntries(allCategories().map(c => [c.id, c.cardName ?? c.name]));
const resolvedNames = () => { try { return playerNames(state.names); } catch { return []; } };
function scoreboard(names) {
  const rows = ranking(state.scores, names);
  const top = rows[0]?.points ?? 0;
  return `<ol class="score-list" aria-label="Placar">${rows.map(row => `<li class="${top > 0 && row.points === top ? 'lead' : ''}${row.points === 0 ? ' zero' : ''}"><span>${rows.findIndex(other => other.points === row.points) + 1}º</span><strong>${e(row.name)}</strong><b>${row.points} pt${row.points === 1 ? '' : 's'}</b></li>`).join('')}</ol>`;
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { storageWarning = true; toast('Não foi possível salvar neste navegador. Mantenha o jogo aberto e faça backup das suas categorias.'); }
}
let toastTimer;
function toast(message) {
  const node = document.querySelector('#toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 6000);
}
function confirmAction(title, message, label, action) {
  if (modal.open) modal.close('cancel');
  document.querySelector('#modal-content').innerHTML = `<span class="eyebrow">SÓ PARA CONFIRMAR</span><h2>${e(title)}</h2><p>${e(message)}</p>`;
  document.querySelector('#modal-confirm').textContent = label;
  modal.returnValue = 'cancel';
  modal.addEventListener('close', () => { if (modal.returnValue === 'confirm') action(); }, { once: true });
  modal.showModal();
}
function go(next) {
  revealed = false;
  page = next;
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
  app.querySelector('h1')?.focus({ preventScroll: true });
  checkOffline();
}
function home() {
  if (page === 'editor') return confirmAction('Sair da edição?', 'As alterações ainda não salvas serão descartadas.', 'Sair', () => { draft = null; go('home'); });
  if (activeRound()) return confirmAction('Encerrar esta rodada?', 'A palavra continuará no histórico. Você poderá começar outra partida com a mesma turma.', 'Encerrar', () => { state.round = null; save(); go('home'); });
  state.round = null; save(); go('home');
}
const stepHeader = (number, title, subtitle) => `<div class="step-nav"><button class="back-button" data-action="back">← Voltar</button><span>PASSO ${number} DE 3</span></div><div class="step-dots" aria-hidden="true">${[1,2,3].map(n => `<i class="${n <= number ? 'done' : ''}"></i>`).join('')}</div><h1 tabindex="-1">${title}</h1><p class="intro">${subtitle}</p>`;

function homeView() {
  return `<section class="hero"><div class="hero-copy"><span class="eyebrow"><i></i> A TURMA REUNIDA. A DESCONFIANÇA TAMBÉM.</span><h1 tabindex="-1">Uma palavra.<br>Um impostor.<br><em>Muitas suspeitas.</em></h1><p>Todo mundo sabe a palavra. Quase todo mundo.<br>Passe o celular, dê sua pista e descubra quem está disfarçando.</p><button class="primary hero-cta" data-action="prepare">Preparar partida <span>↗</span></button><div class="hero-facts"><span>3–15 amigos</span><b>·</b><span>Um só celular</span><b>·</b><span>Sem anúncios</span></div></div><div class="hero-art" aria-hidden="true"><span class="orbit orbit-one"></span><span class="orbit orbit-two"></span><span class="art-spark">✦</span><div class="sample-card word-sample"><span class="sample-label">SUA PALAVRA É</span><span class="sample-icon">✧</span><strong>Jornada</strong><small>Guarde esse segredo.</small></div><div class="sample-card impostor-sample"><span class="mask-eyes">╱ ╲</span><span>VOCÊ É O</span><strong>impostor.</strong><small>Hora de disfarçar.</small></div><span class="art-note">Quem será que está blefando?</span></div></section>
  <section class="home-categories"><div class="section-title"><div><span class="eyebrow">PARA O NOSSO ENCONTRO</span><h2>Fé, amizade e um bom blefe.</h2></div><span class="badge">${builtins.length} palavras livres</span></div><div class="faith-preview"><button class="bible-feature" data-action="bible"><span class="category-symbol">✦</span><span><small>CATEGORIA EM DESTAQUE</small><strong>BÍBLIA</strong><span>Dos personagens às grandes histórias.</span></span><b>↗</b></button><div class="small-faith"><span>☀</span><strong>Santos e Santas</strong><small>50 palavras</small></div><div class="small-faith"><span>❀</span><strong>Maria e Devoções</strong><small>50 palavras</small></div></div><p class="category-footnote">E mais 10 categorias: sacramentos, comunidade, filmes, comidas e muito mais.</p></section>
  <section class="home-bottom"><button class="utility-card" data-action="custom"><span class="utility-icon">＋</span><span><strong>Com a cara da sua turma</strong><small>Crie categorias e inclua histórias do grupo.</small></span><b>→</b></button><button class="utility-card" data-action="help"><span class="utility-icon">?</span><span><strong>Primeira vez por aqui?</strong><small>Aprenda a jogar em um minuto.</small></span><b>→</b></button></section>`;
}
function playersView() {
  return `<section class="setup narrow">${stepHeader(1, 'Quem está na roda?', 'De 3 a 15 amigos. Os nomes ajudam a passar o celular para a pessoa certa.')}<div class="panel player-panel"><div class="panel-heading"><h2>Sua turma</h2><span class="badge">${state.names.length} jogadores</span></div><div class="player-list">${state.names.map((name, index) => `<div class="player-row"><span class="avatar">${String(index + 1).padStart(2, '0')}</span><label class="sr-only" for="player-${index}">Nome do jogador ${index + 1}</label><input id="player-${index}" data-player="${index}" value="${e(name)}" placeholder="Jogador ${index + 1}" maxlength="24" autocomplete="off" enterkeyhint="next">${state.names.length > 3 ? `<button class="remove-button" data-action="remove-player" data-index="${index}" aria-label="Remover jogador ${index + 1}">×</button>` : ''}</div>`).join('')}</div><button class="add-player" data-action="add-player" ${state.names.length === 15 ? 'disabled' : ''}>＋ Adicionar jogador</button></div><p class="helper">Pode deixar em branco: usamos “Jogador 1”, “Jogador 2”…</p><button class="primary full" data-action="players-next">Escolher categorias <span>→</span></button></section>`;
}
function categoryCard(cat) {
  const selected = state.categories.includes(cat.id);
  return `<button class="category-card ${selected ? 'selected' : ''} ${cat.id === 'bible' ? 'bible' : ''}" data-action="category" data-id="${e(cat.id)}" aria-pressed="${selected}"><span class="category-icon">${cat.icon}</span><span class="category-check">${selected ? '✓' : '+'}</span><strong>${e(cat.name)}</strong><small>${wordCount(countFor(cat.id))}${cat.custom ? ' · sua categoria' : ''}</small></button>`;
}
function themesView() {
  const categories = allCategories();
  return `<section class="setup">${stepHeader(2, 'Qual é o tema de hoje?', 'Misture as categorias que quiser. Todas são livres, sempre.')}<div class="section-title compact"><h2>Fé e comunidade</h2><span class="gold-note">Pensadas para a Jornada ✦</span></div><div class="category-grid faith-grid">${categories.filter(c => c.faith).map(categoryCard).join('')}</div><div class="section-title compact"><h2>Um pouco de tudo</h2></div><div class="category-grid">${categories.filter(c => !c.faith && !c.custom).map(categoryCard).join('')}</div>${state.customCategories.length ? `<div class="section-title compact"><h2>Da sua turma</h2></div><div class="category-grid">${categories.filter(c => c.custom).map(categoryCard).join('')}</div>` : ''}<div class="panel difficulty-panel"><div><h2>Quanto desafio?</h2><p>Você pode escolher mais de um nível.</p></div><div class="chips">${LEVELS.map(level => `<button data-action="level" data-id="${level}" class="chip ${state.levels.includes(level) ? 'active' : ''}" aria-pressed="${state.levels.includes(level)}">${LABEL[level]}</button>`).join('')}</div></div><div class="sticky-action"><div><strong>${wordCount(eligible().length)}</strong><small>${state.categories.length} categoria${state.categories.length === 1 ? '' : 's'} selecionada${state.categories.length === 1 ? '' : 's'}</small></div><button class="primary" data-action="themes-next" ${!eligible().length ? 'disabled' : ''}>Continuar <span>→</span></button></div></section>`;
}
function readyView() {
  const seen = new Set(state.usedWords);
  const available = eligible().filter(entry => !seen.has(normalize(entry.word))).length;
  return `<section class="setup narrow">${stepHeader(3, 'Tudo pronto para o blefe.', 'Um impostor será sorteado. A identidade de cada um é segredo.')}<div class="panel ready-panel"><div class="ready-icon">✦</div><h2>Uma turma. Um segredo.</h2><div class="ready-summary"><span>Na roda<strong>${state.names.length} amigos</strong></span><span>No baralho<strong>${wordCount(eligible().length)}</strong></span></div><div class="selected-tags">${allCategories().filter(c => state.categories.includes(c.id)).map(c => `<span>${e(c.name)}</span>`).join('')}</div><label class="toggle-row" for="hints"><span><strong>Uma ajuda para o impostor</strong><small>Ele recebe uma dica indireta, sem ver a palavra.</small></span><input id="hints" type="checkbox" ${state.hints ? 'checked' : ''}><span class="switch" aria-hidden="true"></span></label><div class="option-row"><span><strong>Impostores na roda</strong><small>${state.names.length >= 7 ? 'Com dois, ninguém sabe quem é o parceiro.' : 'Dois impostores a partir de 7 jogadores.'}</small></span><div class="chips">${[1, 2].map(n => `<button data-action="impostors" data-id="${n}" class="chip ${impostorsFor() === n ? 'active' : ''}" aria-pressed="${impostorsFor() === n}" ${n > impostorLimit(state.names.length) ? 'disabled' : ''}>${n}</button>`).join('')}</div></div><label class="toggle-row" for="scoring"><span><strong>Placar da turma</strong><small>Turma acerta: +1 para cada um. Impostor escapa: +2 para ele.</small></span><input id="scoring" type="checkbox" ${state.scoring ? 'checked' : ''}><span class="switch" aria-hidden="true"></span></label>${state.scoring && Object.keys(state.scores).length ? `${scoreboard(resolvedNames())}<button class="text-button" data-action="reset-scores">Zerar placar</button>` : ''}<p class="deck-note">${available ? `${wordCount(available)} ainda não usada${available === 1 ? '' : 's'} nesses filtros.` : 'Vocês já viram todas essas palavras. Um novo ciclo vai começar.'}</p></div><p class="helper">Depois de começar, passe o celular sem mostrar sua carta.</p><button class="primary full" data-action="start">Começar a rodada <span>✦</span></button></section>`;
}
const categoryLine = role => (role.category ? `<span class="card-category">Categoria · ${e(role.category)}</span>` : '');
function roundView() {
  const round = state.round;
  if (!round) { page = 'home'; return homeView(); }
  if (round.phase === 'pass') {
    const role = revealed ? roleFor(round, round.cursor) : null;
    return `<section class="round-view narrow"><div class="round-top"><span class="eyebrow">RODADA ${round.number}</span><span class="badge">${round.cursor + 1} de ${round.players.length}</span></div><div class="progress-track"><i style="width:${round.cursor / round.players.length * 100}%"></i></div><h1 tabindex="-1">${revealed ? `Só você pode ver, ${e(round.players[round.cursor])}.` : `Passe para<br><em>${e(round.players[round.cursor])}.</em>`}</h1><p class="intro">${revealed ? 'Memorize sua carta. Não mostre a ninguém.' : 'Pegue o celular e confira se ninguém está olhando.'}</p><div class="secret-card ${revealed ? role.impostor ? 'impostor-card' : 'civil-card' : 'locked-card'}">${revealed ? role.impostor ? `<span class="card-kicker">HORA DE DISFARÇAR</span><span class="card-art">◈</span><h2>${role.impostorCount > 1 ? 'Você é um dos<br><em>impostores.</em>' : 'Você é o<br><em>impostor.</em>'}</h2>${categoryLine(role)}${role.impostorCount > 1 ? '<p class="impostor-note">Há outro impostor na roda. Você não sabe quem é.</p>' : ''}${role.text ? `<div class="hint-box"><small>SUA DICA</small><strong>${e(role.text)}</strong></div>` : '<p>Ouça as pistas e entre na conversa.<br>A palavra é um mistério para você.</p>'}` : `<span class="card-kicker">SUA PALAVRA SECRETA</span><span class="card-art">✦</span><h2 class="secret-word">${e(role.text)}</h2>${categoryLine(role)}<p>Dê uma pista sem entregar o jogo.</p>` : '<span class="card-kicker">UM SEGREDO SÓ SEU</span><div class="lock-art">✧</div><strong>Sua carta está escondida.</strong><p>Todo mundo pronto para disfarçar?</p>'}</div><button class="${revealed ? 'primary' : 'gold-button'} full" data-action="${revealed ? 'memorized' : 'reveal'}">${revealed ? 'Já vi. Esconder e continuar' : 'Revelar minha carta'} <span>${revealed ? '→' : '✦'}</span></button>${revealed ? '<button class="text-button under-button" data-action="hide">Esconder por enquanto</button>' : '<p class="helper">Seu segredo aparece só quando você tocar no botão.</p>'}<button class="text-button quiet" data-action="home">Encerrar rodada</button></section>`;
  }
  if (round.phase === 'discussion') return `<section class="round-view narrow discussion"><span class="eyebrow">AS CARTAS FORAM ENTREGUES</span><div class="discussion-art" aria-hidden="true">✺</div><h1 tabindex="-1">Agora é com<br><em>a turma.</em></h1><p class="intro">Cada um diz uma palavra relacionada ao segredo.<br>O impostor tenta acompanhar sem dar bandeira.</p><div class="starter-card"><small>QUEM COMEÇA É</small><strong>${e(round.players[round.starter])}</strong><span>Depois, sigam a ordem da roda.</span></div>${round.impostors.length > 1 ? '<p class="impostor-note">Nesta rodada há 2 impostores.</p>' : ''}<p class="discussion-note">Conversem, desconfiem e votem em voz alta.<br>Decidiram? Só então revelem o segredo.</p><button class="primary full" data-action="finish">Revelar o impostor <span>↗</span></button><button class="text-button under-button" data-action="home">Encerrar sem revelar</button></section>`;
  const impostorNames = round.impostors.map(i => round.players[i]);
  const plural = impostorNames.length > 1;
  const settled = !state.scoring || round.outcome;
  return `<section class="round-view narrow result"><span class="eyebrow">O SEGREDO SAIU DA RODA</span><h1 tabindex="-1">${plural ? 'E os impostores<br><em>eram…</em>' : 'E o impostor<br><em>era…</em>'}</h1><div class="${plural ? 'result-pair' : ''}">${impostorNames.map(name => `<div class="result-name"><span>◈</span><h2>${e(name)}</h2></div>`).join('')}</div><div class="answer-panel"><span>A PALAVRA ERA</span><strong>${e(round.word)}</strong>${round.hints ? `<small>Dica do impostor: ${e(round.hint)}</small>` : ''}</div>${settled ? `${state.scoring ? scoreboard(round.players) : '<p class="intro">Acertaram a suspeita ou caíram no blefe?</p>'}<button class="primary full" data-action="next">Próxima rodada <span>→</span></button><p class="helper">Entregue o celular para ${e(round.players[0])}.</p>` : `<p class="intro">Quem levou essa?</p><div class="outcome-buttons"><button class="primary" data-action="outcome" data-id="crew">A turma acertou</button><button class="gold-button" data-action="outcome" data-id="impostor">${plural ? 'Os impostores escaparam' : 'O impostor escapou'}</button></div>`}<button class="secondary full" data-action="change">Mudar categorias ou jogadores</button><button class="text-button under-button" data-action="home">Voltar ao início</button></section>`;
}
function customView() {
  return `<section class="setup narrow"><button class="back-button" data-action="home">← Início</button><span class="eyebrow section-eyebrow">HISTÓRIAS DA NOSSA TURMA</span><h1 tabindex="-1">O jogo também<br>é de <em>vocês.</em></h1><p class="intro">Lugares do retiro, memórias do grupo, aquela história que todo mundo conhece. Transforme em uma categoria.</p><button class="primary full" data-action="new-category" ${state.customCategories.length >= 30 ? 'disabled' : ''}>＋ Criar categoria</button><div class="custom-list">${state.customCategories.length ? state.customCategories.map(cat => `<div class="custom-item"><div><strong>${e(cat.name)}</strong><small>${wordCount(cat.entries.length)}</small></div><button class="secondary small" data-action="edit-category" data-id="${e(cat.id)}">Editar</button><button class="remove-button" data-action="delete-category" data-id="${e(cat.id)}" aria-label="Excluir ${e(cat.name)}">×</button></div>`).join('') : '<div class="empty-state"><span>✎</span><h2>A primeira história é sua.</h2><p>Suas categorias ficam neste aparelho e podem ser usadas em qualquer rodada.</p></div>'}</div><div class="panel backup-panel"><h2>Guarde suas criações</h2><p>Exporte um arquivo para guardar ou compartilhar. A importação substitui somente suas categorias próprias.</p><div class="button-row"><button class="secondary" data-action="export" ${!state.customCategories.length ? 'disabled' : ''}>↓ Exportar backup</button><button class="secondary" data-action="import">↑ Importar backup</button></div><small>Se os dados do navegador forem apagados, use seu backup para recuperar as categorias.</small></div></section>`;
}
function editorView() {
  return `<section class="setup narrow"><button class="back-button" data-action="editor-back">← Categorias próprias</button><h1 tabindex="-1">${draft.isNew ? 'Uma nova história.' : 'Do jeito da turma.'}</h1><p class="intro">A palavra é o segredo. A dica ajuda a disfarçar, sem entregar a resposta.</p><div class="panel editor-panel"><label for="category-name">Nome da categoria</label><input id="category-name" maxlength="60" placeholder="Ex.: Memórias da Jornada" value="${e(draft.name)}"><form id="entry-form"><h2 id="entry-heading">Adicionar palavra</h2><label for="entry-word">Palavra ou expressão</label><input id="entry-word" name="word" maxlength="80" minlength="2" required placeholder="Ex.: Acampamento" autocomplete="off"><label for="entry-hint">Dica indireta</label><input id="entry-hint" name="hint" maxlength="120" minlength="2" required placeholder="Ex.: Convivência" autocomplete="off"><label for="entry-level">Dificuldade</label><select id="entry-level" name="difficulty">${LEVELS.map(l => `<option value="${l}" ${l === 'medium' ? 'selected' : ''}>${LABEL[l]}</option>`).join('')}</select><button class="secondary full" id="entry-submit" type="submit">＋ Adicionar à lista</button><button type="button" class="text-button full" data-action="entry-cancel" id="entry-cancel" hidden>Cancelar edição da palavra</button></form></div><div class="section-title compact"><h2>Na categoria <span class="muted">(${draft.entries.length})</span></h2></div><div class="entry-list">${draft.entries.map((entry, index) => `<div class="entry-row"><div><strong>${e(entry.word)}</strong><small>${e(entry.hint)} · ${LABEL[entry.difficulty]}</small></div><button class="text-button" data-action="entry-edit" data-index="${index}" aria-label="Editar ${e(entry.word)}">Editar</button><button class="remove-button" data-action="entry-delete" data-index="${index}" aria-label="Remover ${e(entry.word)}">×</button></div>`).join('') || '<p class="helper">Adicione pelo menos uma palavra para salvar.</p>'}</div><div class="sticky-action"><span>${draft.entries.length} de 500 palavras</span><button class="primary" data-action="save-category">Salvar categoria <span>✓</span></button></div></section>`;
}
function helpView() {
  return `<section class="setup narrow prose"><button class="back-button" data-action="return">← Voltar</button><span class="eyebrow section-eyebrow">UM MINUTO E VOCÊ JÁ SABE</span><h1 tabindex="-1">Todo mundo sabe.<br><em>Será mesmo?</em></h1><p class="intro">Um jogo de palavras, observação e um pouquinho de cara de paisagem.</p><ol class="how-list"><li><strong>Juntem a turma</strong><p>Escolham de 3 a 15 jogadores, as categorias e se o impostor pode receber uma dica.</p></li><li><strong>Passem o celular</strong><p>Cada pessoa vê sua carta sozinha. Todos recebem a mesma palavra, menos um: o impostor.</p></li><li><strong>Uma pista por vez</strong><p>Na ordem da roda, cada um diz uma palavra relacionada ao segredo. Sem falar a resposta! O impostor tenta se misturar.</p></li><li><strong>Conversem e desconfiem</strong><p>Façam mais voltas se quiserem. Quando tiverem uma suspeita, votem em voz alta e revelem o impostor no celular.</p></li></ol><div class="tip-panel"><span>✦</span><p><strong>A graça está no equilíbrio.</strong><br>Uma pista óbvia ajuda o impostor. Uma pista distante demais pode fazer a turma desconfiar de você.</p></div><details><summary>Sobre as palavras e a privacidade</summary><p>As categorias religiosas consideram a tradição católica. As referências editoriais incluem a Bíblia e o Catecismo. As dicas são associações para brincar, não definições de doutrina.</p><p>Os nomes, as categorias próprias e o histórico ficam neste aparelho. Não há conta, anúncios nem envio das partidas. O jogo funciona offline depois de baixar seus arquivos.</p><p>Suas criações não sincronizam automaticamente entre aparelhos ou entre o Safari e o aplicativo instalado. Exporte um backup para levá-las com você.</p><p><a href="https://www.vatican.va/archive/index.htm" target="_blank" rel="noopener noreferrer">Referências da Santa Sé ↗</a></p></details><button class="primary full" data-action="return">Entendi. Vamos jogar <span>→</span></button></section>`;
}
function installView() {
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `<section class="setup narrow prose"><button class="back-button" data-action="return">← Voltar</button><div class="install-icon"><img src="./icon-180.png" width="88" height="88" alt="Ícone do Impostor da Jornada"></div><span class="eyebrow">SEMPRE À MÃO</span><h1 tabindex="-1">A turma cabe<br>na sua <em>tela.</em></h1><p class="intro">${installed ? 'Você já está usando a versão instalada. Bom encontro!' : 'Adicione o jogo à Tela de Início do iPhone para abrir como um aplicativo.'}</p><ol class="how-list"><li><strong>Abra este link no Safari</strong><p>Se estiver dentro de outro aplicativo, copie o link abaixo e abra no Safari.</p></li><li><strong>Toque em Compartilhar</strong><p>No menu da página, procure “Adicionar à Tela de Início”.</p></li><li><strong>Adicione o jogo</strong><p>Se aparecer “Abrir como App da Web”, deixe ativado e toque em “Adicionar”.</p></li><li><strong>Prepare para jogar offline</strong><p>Abra pelo novo ícone com internet e aguarde “Disponível offline” no topo. Depois, você pode jogar em modo avião.</p></li></ol><button class="secondary full" data-action="copy-link">Copiar link do jogo ↗</button><p class="helper">As categorias próprias ficam no aparelho. Faça um backup antes de apagar os dados do navegador.</p><button class="primary full" data-action="return">Voltar para o jogo <span>→</span></button></section>`;
}
function render() {
  const views = { home: homeView, players: playersView, themes: themesView, ready: readyView, round: roundView, custom: customView, editor: editorView, help: helpView, install: installView };
  app.className = `app page-${page}`;
  app.innerHTML = (views[page] || homeView)();
  document.querySelector('.footer').hidden = page === 'round';
  document.title = page === 'round' ? 'Sua rodada · Impostor da Jornada' : 'Impostor da Jornada';
}
function startRound() {
  try {
    const next = createRound({ entries: allEntries(), categories: state.categories, levels: state.levels, names: state.names, hints: state.hints, usedWords: state.usedWords, number: state.totalRounds + 1, impostorCount: impostorsFor(), categoryNames: categoryNames() });
    state.round = next.round; state.usedWords = next.usedWords; state.totalRounds++;
    save(); go('round');
  } catch (error) { toast(error.message); }
}
function newDraft(cat) {
  draft = cat ? { ...JSON.parse(JSON.stringify(cat)), isNew: false } : { id: `custom-${crypto.randomUUID()}`, name: '', entries: [], isNew: true };
  draftIndex = -1; go('editor');
}
function exportBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(makeBackup(state.customCategories), null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = `categorias-jornada-${new Date().toISOString().slice(0,10)}.json`;
  anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('Backup preparado. No iPhone, guarde o arquivo em Arquivos.');
}
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const { action, id, index } = button.dataset;
  const i = Number(index);
  if (action === 'home') return home();
  if (action === 'prepare') return go('players');
  if (action === 'bible') { state.categories = ['bible']; save(); return go('players'); }
  if (action === 'back') return go(page === 'players' ? 'home' : page === 'themes' ? 'players' : 'themes');
  if (action === 'help' || action === 'install') { if (!['help', 'install'].includes(page)) previousPage = page; return go(action); }
  if (action === 'return') return go(previousPage);
  if (action === 'custom') return go('custom');
  if (action === 'add-player' && state.names.length < 15) { state.names.push(''); save(); render(); app.querySelector(`#player-${state.names.length - 1}`).focus(); return; }
  if (action === 'remove-player' && state.names.length > 3) { state.names.splice(i, 1); save(); return render(); }
  if (action === 'players-next') { try { playerNames(state.names); go('themes'); } catch (error) { toast(error.message); } return; }
  if (action === 'category') { state.categories = state.categories.includes(id) ? state.categories.filter(c => c !== id) : [...state.categories, id]; save(); render(); app.querySelector(`[data-action="category"][data-id="${id}"]`)?.focus({ preventScroll: true }); return; }
  if (action === 'level') { state.levels = state.levels.includes(id) ? state.levels.filter(l => l !== id) : [...state.levels, id]; save(); render(); app.querySelector(`[data-action="level"][data-id="${id}"]`)?.focus({ preventScroll: true }); return; }
  if (action === 'themes-next' && eligible().length) return go('ready');
  if (action === 'impostors') { const n = Number(id); if (n <= impostorLimit(state.names.length)) { state.impostorCount = n; save(); render(); app.querySelector(`[data-action="impostors"][data-id="${n}"]`)?.focus({ preventScroll: true }); } return; }
  if (action === 'reset-scores') return confirmAction('Zerar o placar?', 'Os pontos de todos voltam para zero. Não dá para desfazer.', 'Zerar', () => { state.scores = {}; save(); render(); });
  if (action === 'start') return startRound();
  if (action === 'reveal' && state.round?.phase === 'pass') { revealed = true; render(); const heading = app.querySelector('.secret-card h2'); heading?.setAttribute('tabindex', '-1'); return heading?.focus({ preventScroll: true }); }
  if (action === 'hide') { revealed = false; render(); return app.querySelector('[data-action="reveal"]')?.focus({ preventScroll: true }); }
  if (action === 'memorized' && revealed && state.round?.phase === 'pass') { revealed = false; state.round = advanceRound(state.round); save(); return go('round'); }
  if (action === 'finish') return confirmAction('A turma já votou?', 'A próxima tela mostra a palavra secreta e quem era o impostor.', 'Revelar agora', () => { if (state.round?.phase === 'discussion') { state.round = { ...state.round, phase: 'result' }; save(); go('round'); } });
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
  if (action === 'change') { state.round = null; save(); return go('players'); }
  if (action === 'new-category') return newDraft();
  if (action === 'edit-category') return newDraft(state.customCategories.find(c => c.id === id));
  if (action === 'delete-category') {
    const cat = state.customCategories.find(c => c.id === id);
    return confirmAction(`Excluir ${cat.name}?`, 'As palavras dessa categoria serão removidas deste aparelho. Exporte um backup se quiser guardá-las.', 'Excluir categoria', () => { state.customCategories = state.customCategories.filter(c => c.id !== id); state.categories = state.categories.filter(c => c !== id); save(); render(); });
  }
  if (action === 'editor-back') return confirmAction('Sair da edição?', 'As alterações ainda não salvas serão descartadas.', 'Sair', () => { draft = null; go('custom'); });
  if (action === 'entry-edit') {
    const item = draft.entries[i]; draftIndex = i;
    document.querySelector('#entry-word').value = item.word; document.querySelector('#entry-hint').value = item.hint; document.querySelector('#entry-level').value = item.difficulty;
    document.querySelector('#entry-heading').textContent = 'Editar palavra'; document.querySelector('#entry-submit').textContent = 'Salvar palavra'; document.querySelector('#entry-cancel').hidden = false;
    document.querySelector('#entry-word').focus(); return;
  }
  if (action === 'entry-cancel') { draftIndex = -1; return render(); }
  if (action === 'entry-delete') { draft.entries.splice(i, 1); draftIndex = -1; return render(); }
  if (action === 'save-category') {
    if (draftIndex !== -1 || document.querySelector('#entry-word').value.trim() || document.querySelector('#entry-hint').value.trim()) return toast('Adicione ou salve a palavra no formulário antes de salvar a categoria.');
    draft.name = document.querySelector('#category-name').value.trim();
    if (draft.name.length < 2) return toast('Dê um nome de pelo menos 2 caracteres para a categoria.');
    if (!draft.entries.length) return toast('Adicione pelo menos uma palavra com dica.');
    if (state.customCategories.some(cat => cat.id !== draft.id && normalize(cat.name) === normalize(draft.name))) return toast('Já existe uma categoria própria com esse nome.');
    const { isNew, ...category } = draft;
    state.customCategories = isNew ? [...state.customCategories, category] : state.customCategories.map(c => c.id === category.id ? category : c);
    save(); draft = null; go('custom'); return toast('Categoria salva. Ela já aparece na escolha dos temas.');
  }
  if (action === 'export') return exportBackup();
  if (action === 'import') return document.querySelector('#import-file').click();
  if (action === 'copy-link') {
    const link = new URL('./', location.href).href;
    try { await navigator.clipboard.writeText(link); toast('Link copiado. Abra no Safari ou envie para sua turma.'); }
    catch { confirmAction('Link do jogo', link, 'Entendi', () => {}); }
    return;
  }
  if (action === 'update' && registration?.waiting && !activeRound()) { activatingUpdate = true; registration.waiting.postMessage({ type: 'ACTIVATE_UPDATE' }); }
});
document.addEventListener('input', event => {
  if (event.target.matches('[data-player]')) { state.names[Number(event.target.dataset.player)] = event.target.value; save(); }
  if (event.target.id === 'category-name' && draft) draft.name = event.target.value;
});
document.addEventListener('change', async event => {
  if (event.target.id === 'hints') { state.hints = event.target.checked; save(); }
  if (event.target.id === 'scoring') { state.scoring = event.target.checked; save(); render(); }
  if (event.target.id !== 'import-file' || !event.target.files[0]) return;
  const file = event.target.files[0]; event.target.value = '';
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error('Use um backup de até 2 MB.');
    const categories = parseBackup(JSON.parse(await file.text()));
    confirmAction('Importar categorias?', `Este backup contém ${categories.length} categoria(s). Suas categorias próprias atuais serão substituídas. As categorias do jogo permanecem.`, 'Importar', () => {
      state.customCategories = categories; state.categories = state.categories.filter(id => CATEGORIES.some(c => c.id === id)); save(); go('custom'); toast('Backup importado. Suas categorias estão prontas.');
    });
  } catch (error) { toast(error instanceof SyntaxError ? 'O arquivo não contém um backup JSON válido.' : error.message); }
});
document.addEventListener('submit', event => {
  if (event.target.id !== 'entry-form') return;
  event.preventDefault();
  try {
    const entry = validateEntry(Object.fromEntries(new FormData(event.target)));
    if (draft.entries.some((item, i) => i !== draftIndex && normalize(item.word) === normalize(entry.word))) throw new Error('Essa palavra já está na categoria.');
    if (draftIndex < 0 && draft.entries.length >= 500) throw new Error('O limite é de 500 palavras por categoria.');
    const record = { ...entry, id: draftIndex >= 0 ? draft.entries[draftIndex].id : `${draft.id}-${crypto.randomUUID()}`, categoryId: draft.id };
    if (draftIndex >= 0) draft.entries[draftIndex] = record; else draft.entries.push(record);
    draftIndex = -1; render(); document.querySelector('#entry-word').focus({ preventScroll: true });
  } catch (error) { toast(error.message); }
});
function conceal() {
  if (modal.open) modal.close('cancel');
  if (revealed) { revealed = false; render(); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) conceal(); else checkOffline(); });
window.addEventListener('blur', conceal);
window.addEventListener('pagehide', conceal);
window.addEventListener('pageshow', () => { if (revealed) conceal(); });

async function checkOffline() {
  if (!registration) return;
  const target = registration.active;
  if (!target) return;
  const channel = new MessageChannel();
  const ready = await new Promise(resolve => {
    const timer = setTimeout(() => resolve(false), 4000);
    channel.port1.onmessage = event => { clearTimeout(timer); resolve(event.data?.ready === true); channel.port1.close(); };
    target.postMessage({ type: 'CHECK_OFFLINE' }, [channel.port2]);
  });
  const node = document.querySelector('#offline-status');
  node.classList.toggle('available', ready);
  node.innerHTML = ready ? '<i></i> Disponível offline' : 'Preparando offline…';
  if (updateWaiting && !activeRound()) node.innerHTML = '<button class="text-button" data-action="update">Atualizar jogo ↻</button>';
}
async function setupOffline() {
  if (!('serviceWorker' in navigator)) { document.querySelector('#offline-status').textContent = 'Abra no Safari para instalar'; return; }
  try {
    registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    updateWaiting = Boolean(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      installing?.addEventListener('statechange', () => { if (installing.state === 'installed') { updateWaiting = Boolean(navigator.serviceWorker.controller); setTimeout(checkOffline, 200); } });
    });
    await navigator.serviceWorker.ready;
    await checkOffline();
  } catch { document.querySelector('#offline-status').textContent = 'Conecte para preparar offline'; }
}
navigator.serviceWorker?.addEventListener('controllerchange', () => { if (activatingUpdate) location.reload(); else checkOffline(); });
window.addEventListener('online', checkOffline);

try {
  const catalogs = await Promise.all(['bible.json', 'catholic.json', 'general.json'].map(async file => {
    const response = await fetch(`./${file}`);
    if (!response.ok) throw new Error('Catálogo indisponível');
    return response.json();
  }));
  builtins = catalogs.flat();
  render(); setupOffline();
  if (storageWarning) toast('Os dados salvos não puderam ser recuperados. Você pode restaurar suas categorias por um backup.');
} catch {
  app.innerHTML = '<section class="setup narrow"><h1>Vamos tentar de novo?</h1><p class="intro">Não foi possível carregar as palavras. Conecte à internet para preparar o jogo neste aparelho.</p><button class="primary" id="retry">Tentar novamente</button></section>';
  document.querySelector('#offline-status').textContent = 'Aguardando conexão';
  document.querySelector('#retry').addEventListener('click', () => location.reload());
}
