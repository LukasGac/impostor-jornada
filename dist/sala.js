import {CATEGORIES} from './categories.js';
import {STICKERS} from './stickers.js';
import {qrSvg} from './qr.js';
import {createPip, pipSupported} from './pip.js';
const el = id => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
function sticker(id) {
  const info = STICKERS.find(item => item.id === id);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'sticker'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Figurinha: ' + (info?.label || id));
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', './figurinhas.svg#' + id);
  svg.append(use);
  return svg;
}
el('sticker-grid').replaceChildren(...STICKERS.map(({id, label}) => {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'sticker-button'; button.title = label;
  button.setAttribute('aria-label', 'Enviar figurinha ' + label);
  button.append(sticker(id));
  button.onclick = async () => {
    el('sticker-picker').hidden = true; el('show-stickers').setAttribute('aria-expanded', 'false');
    await run('chat', {sticker:id});
  };
  return button;
}));
el('show-stickers').onclick = () => {
  const open = el('sticker-picker').hidden;
  el('sticker-picker').hidden = !open; el('show-stickers').setAttribute('aria-expanded', String(open));
};
function avatar(name) {
  const span = document.createElement('span');
  span.className = 'avatar';
  span.setAttribute('aria-hidden', 'true');
  span.textContent = [...String(name).trim()].slice(0, 2).join('').toUpperCase();
  return span;
}
// Conversa: coluna fixa no desktop, folha que sobe no celular.
let unread = 0;
const wide = matchMedia('(min-width: 960px)');
const chatVisible = () => wide.matches || el('talk').classList.contains('open');
function setChat(open) {
  el('talk').classList.toggle('open', open);
  el('scrim').hidden = !open;
  el('open-chat').setAttribute('aria-expanded', String(open));
  if (open) { unread = 0; el('unread').hidden = true; el('talk-text').focus({preventScroll:true}); }
}
el('open-chat').onclick = () => setChat(!el('talk').classList.contains('open'));
el('close-chat').onclick = el('scrim').onclick = () => setChat(false);
document.addEventListener('keydown', event => { if (event.key === 'Escape') { setChat(false); closeHostMenu(); } });
// Menu do anfitrião
function closeHostMenu() { el('host-sheet').hidden = true; el('host-button').setAttribute('aria-expanded', 'false'); }
el('host-button').onclick = () => {
  const open = el('host-sheet').hidden;
  el('host-sheet').hidden = !open; el('host-button').setAttribute('aria-expanded', String(open));
};
el('host-sheet').addEventListener('click', event => { if (event.target.closest('button')) closeHostMenu(); });
document.addEventListener('click', event => { if (!event.target.closest('#host-menu')) closeHostMenu(); });
const LEVEL_NAMES = {easy:'Fácil', medium:'Média', hard:'Difícil'};
function checkbox(name, value, text) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox'; input.name = name; input.value = value; input.checked = true;
  label.append(input, ' ' + text);
  return label;
}
el('room-categories').replaceChildren(...CATEGORIES.map(c => checkbox('category', c.id, c.cardName || c.name)));
el('room-levels').replaceChildren(...Object.entries(LEVEL_NAMES).map(([id, text]) => checkbox('level', id, text)));
const PRESETS = {
  classic: {categories: CATEGORIES.map(c => c.id), levels: Object.keys(LEVEL_NAMES), hints: true, turnSeconds: 0, voteSeconds: 0, mode: 'classic'},
  quick: {categories: CATEGORIES.map(c => c.id), levels: Object.keys(LEVEL_NAMES), hints: true, turnSeconds: 30, voteSeconds: 60, mode: 'classic'},
  bible: {categories: ['bible'], levels: ['easy','medium'], hints: true, turnSeconds: 0, voteSeconds: 0, mode: 'classic'},
  one: {categories: CATEGORIES.map(c => c.id), levels: Object.keys(LEVEL_NAMES), hints: true, turnSeconds: 0, voteSeconds: 0, mode: 'one'},
};
// Em "Só um sabe" a dica é obrigatória, há um só e não existe última chance.
function syncModeControls() {
  const one = el('room-mode').value === 'one';
  el('hints').disabled = el('last-chance-setting').disabled = one;
  if (one) el('hints').checked = true;
  el('two').disabled = one || activePlayers < 7;
  if (el('two').disabled) el('two').checked = false;
}
let activePlayers = 0;
function markPreset() {
  const current = {categories: checked('category'), levels: checked('level'), hints: el('hints').checked, turnSeconds: Number(el('turn-seconds').value), voteSeconds: Number(el('vote-seconds').value), mode: el('room-mode').value};
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  for (const button of el('settings').querySelectorAll('[data-preset]')) {
    const preset = PRESETS[button.dataset.preset];
    button.setAttribute('aria-pressed', String(same(preset.categories, current.categories) && same(preset.levels, current.levels) && preset.hints === current.hints && preset.turnSeconds === current.turnSeconds && preset.voteSeconds === current.voteSeconds && preset.mode === current.mode));
  }
}
el('settings').addEventListener('click', event => {
  const button = event.target.closest('[data-preset]');
  if (!button) return;
  const preset = PRESETS[button.dataset.preset];
  applySettings({...preset, impostorCount: el('two').checked ? 2 : 1, lastChance: el('last-chance-setting').checked});
});
el('settings').addEventListener('change', () => { syncModeControls(); markPreset(); });
const checked = name => [...el('settings').querySelectorAll('input[name=' + name + ']:checked')].map(input => input.value);
markPreset();
function applySettings(settings) {
  if (!settings) return;
  for (const input of el('settings').querySelectorAll('input[name=category]')) input.checked = settings.categories.includes(input.value);
  for (const input of el('settings').querySelectorAll('input[name=level]')) input.checked = settings.levels.includes(input.value);
  el('hints').checked = settings.hints;
  el('turn-seconds').value = String(settings.turnSeconds || 0);
  el('vote-seconds').value = String(settings.voteSeconds || 0);
  el('two').checked = settings.impostorCount === 2;
  el('last-chance-setting').checked = settings.lastChance !== false;
  el('room-mode').value = settings.mode === 'one' ? 'one' : 'classic';
  syncModeControls();
  markPreset();
}
const form = el('entry');
let code = (new URLSearchParams(location.search).get('sala') || '').toUpperCase();
// localStorage mantém a identidade ao fechar a aba ou o navegador; sair da sala apaga.
const saved = c => localStorage.getItem('sala-' + c) || sessionStorage.getItem('sala-' + c);
let token = saved(code);
let state, busy = false;
let pendingPoll;
form.elements.code.value = code;
function setEntryMode(mode) {
  const invite = Boolean(code) && mode === 'join';
  for (const button of el('entry-mode').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  el('entry-mode').hidden = invite;
  el('code-field').hidden = mode === 'create' || invite;
  el('entry-submit').value = mode;
  el('entry-submit').textContent = mode === 'create' ? 'Criar sala' : invite ? 'Entrar na sala ' + code : 'Entrar na sala';
  el('entry-switch').hidden = !invite;
  el('entry-title').textContent = invite ? 'Entre na roda' : 'Cada um no seu celular';
  el('entry-intro').textContent = invite ? 'Você recebeu o convite para a sala ' + code + '. Escolha como a turma vai te chamar.' :
    'Crie uma sala e mande o código, ou entre com o código que alguém te passou.';
}
el('entry-mode').onclick = event => { const mode = event.target.closest('[data-mode]')?.dataset.mode; if (mode) setEntryMode(mode); };
el('entry-switch').onclick = () => { code = ''; form.elements.code.value = ''; setEntryMode('create'); };
setEntryMode('join');
function notice(message) { el('notice').textContent = message; if (state) renderPip(state); }
function hideCard() {
  const card = el('toggle');
  card.classList.remove('open', 'impostor');
  card.setAttribute('aria-pressed', 'false');
  card.setAttribute('aria-label', 'Toque para ver sua carta');
  for (const id of ['word','role','category']) el(id).textContent = '';
}
function renderClues(next) {
  const list = el('clues');
  if (state?.number !== next.number || state?.code !== next.code) {
    list.replaceChildren();
    delete list.dataset.lap;
    el('clue-form').reset();
  } else if ((state?.lap || 1) !== (next.lap || 1)) el('clue-form').reset();
  const clues = next.clues || [];
  for (const clue of clues.slice(list.querySelectorAll('li:not(.lap)').length)) {
    const lap = clue.lap || 1;
    if (lap > Number(list.dataset.lap || 1)) {
      const divider = document.createElement('li');
      divider.className = 'lap';
      divider.textContent = lap + 'ª volta';
      list.append(divider);
      list.dataset.lap = lap;
    }
    const item = document.createElement('li');
    const author = document.createElement('small');
    author.textContent = clue.author;
    const text = document.createElement('strong');
    text.textContent = clue.timeout ? 'tempo esgotado' : clue.skipped ? 'passou a vez' : clue.text;
    if (clue.skipped) item.className = 'skipped';
    const body = document.createElement('span');
    body.append(author, text);
    item.append(avatar(clue.author), body);
    list.append(item);
  }
  el('chat').hidden = !next.number;
  el('empty-clues').hidden = clues.length > 0;
  const playing = next.phase === 'playing', myTurn = playing && next.names[next.turn] === next.me;
  el('clue-form').hidden = !myTurn;
  el('turn-info').hidden = !playing || myTurn;
  const lapLabel = (next.lap || 1) > 1 ? next.lap + 'ª volta · ' : '';
  el('turn-info').textContent = !playing ? '' : next.turn < 0 ? ((next.lap || 1) >= (next.maxLaps || 3) ? 'Todo mundo já escreveu. Hora de votar.' : next.host ? 'Todo mundo já escreveu. Votar agora ou mais uma volta?' : 'Todo mundo já escreveu. O anfitrião decide se vota ou faz mais uma volta.') :
    lapLabel + (myTurn ? 'Sua vez de escrever a pista.' : 'Vez de ' + next.names[next.turn] + ' escrever.');
  el('more-clues').hidden = !playing || !next.host || next.turn >= 0 || (next.lap || 1) >= (next.maxLaps || 3);
  el('skip-turn').hidden = !playing || !next.host || next.turn < 0;
  el('skip-turn').textContent = next.turn >= 0 ? 'Pular a vez de ' + next.names[next.turn] : 'Pular a vez';
  if (myTurn && state?.turn !== next.turn) el('clue-text').focus();
}
function selectedCandidates() {
  return [...el('candidates').querySelectorAll('input:checked')].map(input => Number(input.value));
}
function renderVoting(next) {
  const vote = next.voting;
  el('open-vote').hidden = next.phase !== 'playing' || !next.host || next.turn >= 0;
  el('open-vote-menu').hidden = next.phase !== 'playing' || !next.host || next.turn < 0;
  el('voting').hidden = !vote;
  if (!vote) el('submit-vote').hidden = true;
  if (vote) {
    if (state?.phase !== 'voting' || state.number !== next.number || state.code !== next.code || state.voting.pass !== vote.pass) {
      el('voting-title').textContent = vote.pass ? 'Desempate ' + vote.pass : 'Votação da rodada';
      el('runoff-info').hidden = !vote.pass;
      if (vote.pass) {
        const tied = vote.candidates.map(i => next.names[i]).join(', ');
        const fixed = vote.fixed.map(i => next.names[i]).join(', ');
        el('runoff-info').textContent = 'Empate entre ' + tied + '. Todo mundo vota outra vez.' +
          (fixed ? ' A turma já escolheu ' + fixed + ' para a primeira vaga.' : '') +
          (vote.last ? ' Último desempate: se empatar de novo, ' + (next.mode === 'one' ? 'quem sabia escapa.' : 'o impostor escapa.') : '');
      }
      el('vote-prompt').textContent = next.mode === 'one' ? 'Quem você acha que sabe a palavra?' : vote.choices === 1 ? 'Quem você acha que é o impostor?' : 'Quem são os dois suspeitos? Escolha duas pessoas.';
      const options = next.names.flatMap((name,index) => {
        if (name === next.me || (vote.candidates && !vote.candidates.includes(index))) return [];
        const label = document.createElement('label');
        label.className = 'suspect';
        const input = document.createElement('input');
        input.type = vote.choices === 1 ? 'radio' : 'checkbox';
        input.name = 'suspect';
        input.value = String(index);
        const text = document.createElement('span');
        text.textContent = name;
        label.append(input, avatar(name), text);
        return [label];
      });
      el('candidates').replaceChildren(...options);
      el('submit-vote').disabled = true;
    }
    el('vote-form').hidden = Boolean(vote.mine);
    el('submit-vote').hidden = Boolean(vote.mine);
    el('my-vote').hidden = !vote.mine;
    el('my-vote').textContent = !vote.mine ? '' : vote.mine.length ? 'Você votou em ' + vote.mine.map(i => next.names[i]).join(' e ') + '.' : 'O tempo acabou antes do seu voto.';
    el('vote-progress').textContent = vote.submitted + ' de ' + (vote.voters ?? next.names.length) + ' participantes votaram.';
  }
  const election = next.result?.election;
  el('tally').hidden = !election;
  if (next.result && !election) el('outcome').textContent = 'Revelado sem votação';
  if (election && (state?.code !== next.code || state.number !== next.number || !state.result?.election)) {
    el('outcome').textContent = {crew:'A turma acertou!', impostors:'O impostor escapou!', tie:'Empate sem decisão: o impostor escapou!', stolen:'O impostor acertou a palavra e roubou a vitória!'}[election.outcome];
    if (next.result.impostors.length === 2 && ['tie','impostors'].includes(election.outcome)) el('outcome').textContent = election.outcome === 'tie' ? 'Empate sem decisão: os impostores escaparam!' : 'Os impostores venceram!';
    if (next.mode === 'one') el('outcome').textContent = {crew:'A turma achou quem sabia!', impostors:'Quem sabia escapou!', tie:'Empate sem decisão: quem sabia escapou!'}[election.outcome] || el('outcome').textContent;
    el('final-accused').hidden = !election.accused;
    el('final-accused').textContent = election.accused ? 'A turma escolheu ' + election.accused.join(' e ') + '. Votos do último desempate abaixo.' : '';
    const most = Math.max(1, ...election.counts.map(({votes}) => votes));
    el('vote-counts').replaceChildren(...election.counts.map(({name,votes}) => {
      const item = document.createElement('li');
      item.classList.toggle('hit', next.result.impostors.includes(name));
      const who = document.createElement('span');
      who.textContent = name;
      const bar = document.createElement('span');
      bar.className = 'bar';
      const fill = document.createElement('i');
      fill.style.width = votes / most * 100 + '%';
      bar.append(fill);
      const total = document.createElement('span');
      total.className = 'n';
      total.textContent = votes;
      total.setAttribute('aria-label', votes + (votes === 1 ? ' voto' : ' votos'));
      item.append(who, bar, total);
      return item;
    }));
  }
}
// Som curto para mensagens de outras pessoas, gerado na hora (sem arquivo de áudio).
let soundOn = localStorage.getItem('sala-som') !== 'off', audio;
function paintSound() {
  el('chat-sound').setAttribute('aria-pressed', String(soundOn));
  el('chat-sound').classList.toggle('muted', !soundOn);
}
paintSound();
el('chat-sound').onclick = () => {
  soundOn = !soundOn;
  try { localStorage.setItem('sala-som', soundOn ? 'on' : 'off'); } catch {}
  paintSound();
  if (soundOn) chime();
};
// O navegador só libera áudio depois de um toque na página.
function unlockAudio() {
  try { audio ??= new AudioContext(); if (audio.state !== 'running') audio.resume(); } catch { return; }
  if (audio.state === 'running') for (const type of ['pointerdown','touchend','click','keydown']) document.removeEventListener(type, unlockAudio);
}
for (const type of ['pointerdown','touchend','click','keydown']) document.addEventListener(type, unlockAudio);
function chime() {
  if (!soundOn || !audio) return;
  try {
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime, osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(1320, t + .08);
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(.18, t + .01);
    gain.gain.exponentialRampToValueAtTime(.0001, t + .3);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + .32);
  } catch {}
}
function renderChat(next) {
  const list = el('messages');
  if (state?.code !== next.code) list.replaceChildren();
  const last = Number(list.lastElementChild?.dataset.id || 0);
  const fresh = (next.chat || []).filter(message => message.id > last);
  const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  for (const message of fresh) {
    const item = document.createElement('li');
    item.dataset.id = message.id;
    item.classList.toggle('mine', message.author === next.me);
    const author = document.createElement('strong');
    author.textContent = message.author;
    const text = document.createElement('span');
    if (message.sticker) text.append(sticker(message.sticker)); else text.textContent = message.text;
    item.append(author, text);
    list.append(item);
  }
  while (list.childElementCount > 100) list.firstElementChild.remove();
  if (fresh.length && (nearBottom || fresh.some(message => message.author === next.me))) list.scrollTop = list.scrollHeight;
  const others = fresh.filter(message => message.author !== next.me).length;
  if (state?.code === next.code && others) chime();
  if (state?.code === next.code && !chatVisible()) unread += others;
  el('unread').hidden = !unread;
  el('unread').textContent = unread > 9 ? '9+' : String(unread);
  el('empty-messages').hidden = list.childElementCount > 0;
}
function renderScores(next) {
  const scores = next.scores || [];
  el('scoreboard').hidden = !scores.length;
  el('reset-scores').hidden = !next.host || !['lobby','result'].includes(next.phase) || !scores.length;
  el('score-list').replaceChildren(...scores.map(({name, points}) => {
    const item = document.createElement('li');
    const who = document.createElement('span');
    who.textContent = name + (name === next.me ? ' (você)' : '');
    const total = document.createElement('strong');
    total.textContent = points + (points === 1 ? ' ponto' : ' pontos');
    item.append(who, total);
    return item;
  }));
}
// O servidor manda quanto falta, não a hora final: assim o relógio do aparelho não importa.
let timerEnd = 0, timerTotal = 0;
function paintTimer() {
  const left = Math.max(0, timerEnd - Date.now());
  const box = el('timer');
  if (!timerEnd || !state || !['playing','voting','guess'].includes(state.phase)) { box.hidden = true; pip.paintTimer(null); return; }
  const seconds = Math.ceil(left / 1000);
  const who = state.phase === 'voting' ? 'para votar' : state.phase === 'guess' ? 'para o chute do impostor' : state.turn >= 0 ? 'para ' + (state.names[state.turn] === state.me ? 'você' : state.names[state.turn]) + ' escrever' : '';
  el('timer-text').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  el('timer-who').textContent = 'Tempo ' + who;
  el('timer-bar').style.transform = 'scaleX(' + (timerTotal ? Math.min(1, left / timerTotal) : 0) + ')';
  box.classList.toggle('urgent', seconds <= 10);
  box.hidden = false;
  pip.paintTimer(pipTimer());
}
function renderGuess(next) {
  const guess = next.guess;
  el('last-chance').hidden = !guess;
  if (!guess) return;
  const who = guess.impostors.map(name => name === next.me ? 'você' : name).join(' e ');
  el('guess-info').textContent = 'A turma achou ' + who + '. ' + (guess.impostors.length === 1 ? 'O impostor tem' : 'Cada impostor tem') +
    ' um chute para acertar a palavra e roubar a vitória.';
  el('guess-form').hidden = !guess.canGuess;
  el('guess-attempts').replaceChildren(...guess.attempts.map(({author, text}) => {
    const item = document.createElement('li');
    item.textContent = author + ' chutou "' + text + '" e errou.';
    return item;
  }));
  el('end-guess').hidden = !next.host;
}
function render(next) {
  timerEnd = next.timer ? Date.now() + next.timer.remaining : 0;
  timerTotal = next.timer?.total || 0;
  renderScores(next);
  renderChat(next);
  activePlayers = next.names.length - (next.away?.length || 0);
  if (JSON.stringify(state?.settings) !== JSON.stringify(next.settings)) applySettings(next.settings);
  renderVoting(next);
  renderClues(next);
  if (state?.number !== next.number || !next.card) hideCard();
  renderGuess(next);
  state = next;
  el('entry-view').hidden = true; el('room').hidden = false; el('open-chat').hidden = false;
  if (el('code').textContent !== next.code) {
    el('code').textContent = next.code;
    const invite = location.origin + location.pathname + '?sala=' + next.code;
    try { el('qr').replaceChildren(qrSvg(invite, 'QR do convite da sala ' + next.code)); } catch { el('qr').replaceChildren(); }
  }
  el('names').replaceChildren(...next.names.map((name, i) => {
    const li = document.createElement('li');
    const away = next.away?.includes(i);
    li.textContent = name + (name === next.me ? ' (você)' : '') + (i === next.hostIndex ? ' · anfitrião' : '') + (away ? ' · saiu' : '');
    li.classList.toggle('away', Boolean(away));
    const playerId = next.playerIds?.[i];
    if (next.host && name !== next.me && !away && playerId) {
      const remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'text-button remove';
      remove.textContent = 'Remover'; remove.setAttribute('aria-label', 'Remover ' + name);
      remove.onclick = () => { if (confirm('Remover ' + name + ' da sala?')) run('kick', {playerId}); };
      li.append(' ', remove);
    }
    return li;
  }));
  const playing = next.phase === 'playing';
  const inRound = playing || Boolean(next.voting || next.guess);
  const step = inRound ? (playing ? 1 : 2) : next.result ? 3 : 0;
  [...el('steps').children].forEach((item, index) => {
    item.className = index < step ? 'done' : index === step ? 'now' : '';
    if (index === step) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
  });
  el('phase').textContent = playing ? 'Rodada ' + next.number + ' · ' + next.starter + ' começa a conversa.' :
    next.voting ? 'Rodada ' + next.number + ' · Votação aberta.' : next.guess ? 'Rodada ' + next.number + ' · Última chance do impostor.' : next.result ? 'Rodada ' + next.number + ' encerrada.' : next.names.length < 3 ? 'Aguardando pelo menos 3 participantes.' : 'Aguardando o início da rodada.';
  el('code-chip').textContent = next.code;
  el('copy').hidden = false;
  el('lobby').hidden = Boolean(next.number);
  el('people').hidden = inRound;
  el('people-title').textContent = next.names.length - (next.away?.length || 0) + ' na sala';
  el('settings').hidden = el('start').hidden = inRound || !next.host;
  el('start').textContent = next.number ? 'Próxima rodada' : 'Iniciar rodada';
  const activeCount = next.names.length - (next.away?.length || 0);
  el('start').disabled = el('skip-round').disabled = activeCount < 3;
  syncModeControls();
  el('reveal').hidden = el('skip-round').hidden = (!playing && !next.voting) || !next.host;
  el('score-rule').textContent = next.mode === 'one' ? 'Turma acha quem sabia: +1 para cada um dos outros. Quem sabia escapa: +2 para ele. Só rodadas votadas contam.' : 'Turma acerta: +1 para cada civil. Impostor escapa: +2 para cada impostor. Só rodadas votadas contam.';
  el('reveal').textContent = next.voting ? 'Cancelar votação e revelar' : 'Revelar sem votação';
  el('toggle').hidden = !next.card;
  el('card-round').textContent = 'Rodada ' + next.number + ' · ' + next.me;
  const result = next.result;
  el('verdict').hidden = !result;
  el('result').textContent = result ? 'Palavra: ' + result.word + ' · Impostor(es): ' + result.impostors.join(' e ') : '';
  if (result) {
    el('result-word').textContent = result.word;
    el('result-impostors-label').textContent = next.mode === 'one' ? 'Quem sabia' : result.impostors.length > 1 ? 'Impostores' : 'Impostor';
    el('result-impostors').textContent = result.impostors.join(' e ');
    el('verdict').classList.toggle('lost', ['impostors','tie','stolen'].includes(result.election?.outcome));
    const guesses = result.guesses || [];
    el('result-guesses').hidden = !guesses.length;
    el('result-guesses').textContent = guesses.map(g => g.author + ' chutou "' + g.text + '"').join(' · ');
  }
  // Barra de ação: uma ação principal por fase.
  const myTurn = playing && next.names[next.turn] === next.me;
  el('bar-status').textContent = myTurn ? '' :
    playing ? (next.turn < 0 ? 'Todo mundo já escreveu.' : 'Vez de ' + next.names[next.turn]) :
    next.voting ? (next.voting.mine ? 'Voto enviado · ' : '') + next.voting.submitted + ' de ' + (next.voting.voters ?? next.names.length) + ' votaram' :
    next.guess ? (next.guess.canGuess ? 'Sua última chance' : 'Esperando o chute do impostor') :
    next.host ? (activeCount < 3 ? 'Faltam pessoas: mínimo 3' : activeCount + ' pessoas prontas') : 'Esperando o anfitrião';
  el('bar-status').hidden = myTurn || !el('more-clues').hidden;
  el('pip-open').hidden = !pipSupported();
  renderPip(next);
  const menuItems = [...el('host-sheet').querySelectorAll('button')];
  el('host-menu').hidden = !next.host || menuItems.every(button => button.hidden);
  if (el('host-menu').hidden) closeHostMenu();
  el('names').replaceChildren(...next.names.map((name, i) => {
    const li = document.createElement('li');
    const away = next.away?.includes(i);
    const label = document.createElement('span');
    label.className = 'person-name';
    label.textContent = name;
    const role = document.createElement('small');
    role.textContent = [name === next.me ? 'você' : '', i === next.hostIndex ? 'anfitrião' : '', away ? 'saiu' : ''].filter(Boolean).join(' · ');
    if (role.textContent) label.append(role);
    li.className = 'person' + (name === next.me ? ' me' : '') + (away ? ' away' : '');
    li.append(avatar(name), label);
    const playerId = next.playerIds?.[i];
    if (next.host && name !== next.me && !away && playerId) {
      const remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'remove-button';
      remove.textContent = '×'; remove.setAttribute('aria-label', 'Remover ' + name);
      remove.onclick = () => { if (confirm('Remover ' + name + ' da sala?')) run('kick', {playerId}); };
      li.append(remove);
    }
    return li;
  }));
}
// Janelinha (Picture-in-Picture): usa as mesmas ações da sala.
const pip = createPip({
  onClue: text => run('clue', {number:state.number, lap:state.lap || 1, text}),
  onChat: async text => { await run('chat', {text}); return !el('notice').dataset.connection; },
  onVote: picks => state.voting ? run('vote', {number:state.number, pass:state.voting.pass || 0, picks}) : undefined,
  onTick: {poll: () => { if (token) run('state'); }, timer: () => paintTimer()},
  sticker: id => { const svg = sticker(id); svg.querySelector('use').setAttribute('href', new URL('./figurinhas.svg#' + id, location.href).href); return svg; },
});
function pipTimer() {
  if (!timerEnd || !state || !['playing','voting','guess'].includes(state.phase)) return null;
  return {seconds: Math.ceil(Math.max(0, timerEnd - Date.now()) / 1000)};
}
function renderPip(next) {
  if (!pip.isOpen()) return;
  pip.render(next, {outcome: next.result ? el('outcome').textContent : '', notice: el('notice').textContent, timer: pipTimer()});
}
el('pip-open').onclick = () => {
  pip.open(state).then(() => renderPip(state), () => notice('Não deu para abrir a janelinha neste navegador.'));
};
function leaveRoom() {
  localStorage.removeItem('sala-' + code); sessionStorage.removeItem('sala-' + code);
  token = null; state = null; hideCard(); el('room').hidden = true; el('entry-view').hidden = false;
  el('copy').hidden = el('open-chat').hidden = el('pip-open').hidden = true; setEntryMode('join');
  pip.close();
}
async function run(action, data = {}) {
  if (pendingPoll && action !== 'state') await pendingPoll;
  if (busy) return;
  busy = true;
  // Barra dourada no topo enquanto o servidor responde a uma ação (a consulta periódica não mostra).
  const loading = action !== 'state' && setTimeout(() => { el('load-bar').hidden = false; }, 120);
  let finishPoll;
  if (action === 'state') pendingPoll = new Promise(resolve => { finishPoll = resolve; });
  try {
    const response = await fetch('./api/sala', {method:'POST', cache:'no-store',
      headers:{'Content-Type':'application/json', ...(token ? {Authorization:'Bearer ' + token} : {})},
      body:JSON.stringify({action,code,...data}), signal:AbortSignal.timeout(8000)});
    const next = await response.json();
    if (!response.ok) {
      if (action === 'state' && [403,404].includes(response.status)) leaveRoom();
      throw new Error(next.error);
    }
    if (next.left) { leaveRoom(); notice('Você saiu da sala.'); return; }
    if (next.token) {
      token = next.token; code = next.code; localStorage.setItem('sala-' + code, token);
      history.replaceState(null, '', '?sala=' + code);
    }
    if (action !== 'state' || el('notice').dataset.connection) notice('');
    delete el('notice').dataset.connection;
    render(next);
  } catch (err) {
    el('notice').dataset.connection = '1';
    notice(err instanceof TypeError || err instanceof SyntaxError || err.name === 'TimeoutError' ? 'Sem conexão com a sala. Confira sua internet.' : err.message);
  } finally {
    busy = false;
    clearTimeout(loading); el('load-bar').hidden = true;
    if (finishPoll) { pendingPoll = null; finishPoll(); }
  }
}
form.onsubmit = event => {
  event.preventDefault();
  run(event.submitter?.value || 'join', {name:form.elements.name.value, code:form.elements.code.value.trim().toUpperCase()});
};
const settings = () => ({turnSeconds:Number(el('turn-seconds').value), voteSeconds:Number(el('vote-seconds').value), hints:el('hints').checked, impostorCount:el('two').checked ? 2 : 1, lastChance:el('last-chance-setting').checked, categories:checked('category'), levels:checked('level'), mode:el('room-mode').value});
el('start').onclick = () => run('start', {number:state.number || 0, ...settings()});
el('skip-round').onclick = () => {
  if (confirm('Descartar esta palavra sem revelar e sortear outra rodada?')) run('start', {number:state.number, ...(state.settings || settings())});
};
el('clue-form').onsubmit = async event => {
  event.preventDefault();
  const input = el('clue-text');
  if (!input.value.trim()) { input.focus(); notice('Escreva sua pista antes de enviar.'); return; }
  el('send-clue').disabled = true;
  try { await run('clue', {number:state.number, lap:state.lap || 1, text:input.value.trim()}); }
  finally { el('send-clue').disabled = false; }
};
el('leave').onclick = () => { if (confirm('Sair desta sala? Para voltar, entre de novo com um apelido.')) run('leave'); };
el('skip-turn').onclick = () => {
  const {names, number, turn} = state;
  if (confirm('Pular a vez de ' + names[turn] + '?')) run('skip-turn', {number, turn});
};
el('reset-scores').onclick = () => { if (confirm('Zerar o placar de todos?')) run('reset-scores', {number:state.number || 0}); };
el('talk-form').onsubmit = async event => {
  event.preventDefault();
  const input = el('talk-text');
  const text = input.value.trim();
  if (!text) { input.focus(); return; }
  el('send-talk').disabled = true;
  try {
    await run('chat', {text});
    if (!el('notice').dataset.connection) { input.value = ''; }
  } finally { el('send-talk').disabled = false; input.focus(); }
};
el('guess-form').onsubmit = async event => {
  event.preventDefault();
  const text = el('guess-text').value.trim();
  if (!text) { el('guess-text').focus(); return; }
  if (confirm('Chutar "' + text + '"? Você só tem uma chance.')) await run('guess', {number:state.number, text});
};
el('end-guess').onclick = () => { if (confirm('Encerrar a última chance e revelar?')) run('end-guess', {number:state.number}); };
el('open-vote').onclick = () => run('open-vote', {number:state.number});
el('open-vote-menu').onclick = () => run('open-vote', {number:state.number});
el('more-clues').onclick = () => run('more-clues', {number:state.number, lap:state.lap || 1});
el('vote-form').onchange = () => {
  const count = selectedCandidates().length;
  el('submit-vote').disabled = count !== state.voting.choices;
  for (const input of el('candidates').querySelectorAll('input[type=checkbox]')) {
    input.disabled = !input.checked && count >= state.voting.choices;
  }
};
el('vote-form').onsubmit = async event => {
  event.preventDefault();
  const picks = selectedCandidates();
  if (!state.voting || picks.length !== state.voting.choices) return;
  el('submit-vote').disabled = true;
  try { await run('vote', {number:state.number, pass:state.voting.pass || 0, picks}); }
  finally { if (state.voting && !state.voting.mine) el('vote-form').onchange(); }
};
el('reveal').onclick = () => {
  if (state.phase === 'voting') {
    if (confirm(state.mode === 'one' ? 'Descartar os votos e revelar quem sabia sem apuração?' : 'Descartar os votos e revelar os impostores sem apuração?')) run('cancel-vote', {number:state.number, pass:state.voting.pass || 0});
    return;
  }
  if (confirm(state.mode === 'one' ? 'Mostrar a palavra e quem sabia para todos?' : 'Mostrar a palavra e a identidade dos impostores para todos?')) run('reveal', {number:state.number});
};
el('copy-big').onclick = () => el('copy').onclick();
el('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(location.href); notice('Convite copiado.'); }
  catch { prompt('Copie o link da sala', location.href); }
};
el('toggle').onclick = () => {
  const button = el('toggle');
  if (button.classList.contains('open')) return hideCard();
  const card = state.card;
  const one = card.mode === 'one';
  el('role').textContent = one ? (card.knows ? 'Só você sabe a palavra' : 'Sua dica · alguém sabe a palavra') : card.impostor ? 'Você é o impostor' : 'Sua palavra';
  el('word').textContent = one ? card.text : card.impostor ? (card.text ? 'Dica: ' + card.text : 'Sem dica nesta rodada') : card.text;
  el('category').textContent = 'Categoria: ' + card.category;
  button.classList.toggle('impostor', Boolean(card.impostor || card.knows));
  button.classList.add('open');
  button.setAttribute('aria-pressed', 'true');
  button.setAttribute('aria-label', 'Toque para esconder sua carta');
};
window.addEventListener('blur', hideCard);
window.addEventListener('pagehide', hideCard);
document.addEventListener('visibilitychange', () => { if (document.hidden) hideCard(); else if (token) run('state'); });
if (token) { el('entry-view').hidden = true; run('state'); }
// Com a janelinha aberta, quem consulta a sala é ela (ver onTick).
setInterval(() => { if (token && !document.hidden && !pip.isOpen()) run('state'); }, 2500);
setInterval(paintTimer, 250);
