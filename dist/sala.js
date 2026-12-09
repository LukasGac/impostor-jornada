import {CATEGORIES} from './categories.js';
import {STICKERS} from './stickers.js';
import {createWakeLock} from './pwa.js';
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
const checked = name => [...el('settings').querySelectorAll('input[name=' + name + ']:checked')].map(input => input.value);
function applySettings(settings) {
  if (!settings) return;
  for (const input of el('settings').querySelectorAll('input[name=category]')) input.checked = settings.categories.includes(input.value);
  for (const input of el('settings').querySelectorAll('input[name=level]')) input.checked = settings.levels.includes(input.value);
  el('hints').checked = settings.hints;
  el('turn-seconds').value = String(settings.turnSeconds || 0);
  el('vote-seconds').value = String(settings.voteSeconds || 0);
  el('two').checked = settings.impostorCount === 2;
  el('last-chance-setting').checked = settings.lastChance !== false;
}
const form = el('entry');
let code = (new URLSearchParams(location.search).get('sala') || '').toUpperCase();
// localStorage mantém a identidade ao fechar a aba ou o navegador; sair da sala apaga.
const saved = c => localStorage.getItem('sala-' + c) || sessionStorage.getItem('sala-' + c);
let token = saved(code);
let state, busy = false;
let pendingPoll;
// A tela apagada pausa as atualizações da sala: mantém acesa enquanto a rodada está em andamento.
const wake = createWakeLock();
form.elements.code.value = code;
function notice(message) { el('notice').textContent = message; }
function hideCard() {
  el('card').hidden = true;
  for (const id of ['word','role','category']) el(id).textContent = '';
  el('toggle').textContent = 'Ver minha carta';
}
function renderClues(next) {
  const list = el('clues');
  if (state?.number !== next.number || state?.code !== next.code) {
    list.replaceChildren();
    el('clue-form').reset();
  }
  const clues = next.clues || [];
  for (const clue of clues.slice(list.childElementCount)) {
    const item = document.createElement('li');
    const author = document.createElement('strong');
    author.textContent = clue.author;
    const text = document.createElement('span');
    text.textContent = clue.timeout ? 'tempo esgotado' : clue.skipped ? 'passou a vez' : clue.text;
    if (clue.skipped) item.className = 'skipped';
    item.append(author, text);
    list.append(item);
  }
  el('chat').hidden = !next.number;
  el('empty-clues').hidden = clues.length > 0;
  const playing = next.phase === 'playing', myTurn = playing && next.names[next.turn] === next.me;
  el('clue-form').hidden = !myTurn;
  el('turn-info').hidden = !playing;
  el('turn-info').textContent = !playing ? '' : next.turn < 0 ? 'Todo mundo já escreveu. Hora de votar.' :
    myTurn ? 'Sua vez de escrever a pista.' : 'Vez de ' + next.names[next.turn] + ' escrever.';
  el('skip-turn').hidden = !playing || !next.host || next.turn < 0;
  if (myTurn && state?.turn !== next.turn) el('clue-text').focus();
}
function selectedCandidates() {
  return [...el('candidates').querySelectorAll('input:checked')].map(input => Number(input.value));
}
function renderVoting(next) {
  const vote = next.voting;
  el('open-vote').hidden = next.phase !== 'playing' || !next.host;
  el('voting').hidden = !vote;
  if (vote) {
    if (state?.phase !== 'voting' || state.number !== next.number || state.code !== next.code || state.voting.pass !== vote.pass) {
      el('voting-title').textContent = vote.pass ? 'Desempate ' + vote.pass : 'Votação da rodada';
      el('runoff-info').hidden = !vote.pass;
      if (vote.pass) {
        const tied = vote.candidates.map(i => next.names[i]).join(', ');
        const fixed = vote.fixed.map(i => next.names[i]).join(', ');
        el('runoff-info').textContent = 'Empate entre ' + tied + '. Todo mundo vota outra vez.' +
          (fixed ? ' A turma já escolheu ' + fixed + ' para a primeira vaga.' : '') +
          (vote.last ? ' Último desempate: se empatar de novo, o impostor escapa.' : '');
      }
      el('vote-prompt').textContent = vote.choices === 1 ? 'Quem você acha que é o impostor?' : 'Quem são os dois suspeitos? Escolha duas pessoas.';
      const options = next.names.flatMap((name,index) => {
        if (name === next.me || (vote.candidates && !vote.candidates.includes(index))) return [];
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = vote.choices === 1 ? 'radio' : 'checkbox';
        input.name = 'suspect';
        input.value = String(index);
        label.append(input, name);
        return [label];
      });
      el('candidates').replaceChildren(...options);
      el('submit-vote').disabled = true;
    }
    el('vote-form').hidden = Boolean(vote.mine);
    el('my-vote').hidden = !vote.mine;
    el('my-vote').textContent = !vote.mine ? '' : vote.mine.length ? 'Você votou em ' + vote.mine.map(i => next.names[i]).join(' e ') + '.' : 'O tempo acabou antes do seu voto.';
    el('vote-progress').textContent = vote.submitted + ' de ' + (vote.voters ?? next.names.length) + ' participantes votaram.';
  }
  const election = next.result?.election;
  el('tally').hidden = !election;
  if (election && (state?.code !== next.code || state.number !== next.number || !state.result?.election)) {
    el('outcome').textContent = {crew:'A turma acertou!', impostors:'O impostor escapou!', tie:'Empate sem decisão: o impostor escapou!', stolen:'O impostor acertou a palavra e roubou a vitória!'}[election.outcome];
    if (next.result.impostors.length === 2 && ['tie','impostors'].includes(election.outcome)) el('outcome').textContent = election.outcome === 'tie' ? 'Empate sem decisão: os impostores escaparam!' : 'Os impostores venceram!';
    el('final-accused').hidden = !election.accused;
    el('final-accused').textContent = election.accused ? 'A turma escolheu ' + election.accused.join(' e ') + '. Votos do último desempate abaixo.' : '';
    el('vote-counts').replaceChildren(...election.counts.map(({name,votes}) => {
      const item = document.createElement('li');
      item.textContent = name + ' · ' + votes + (votes === 1 ? ' voto' : ' votos');
      return item;
    }));
  }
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
  el('empty-messages').hidden = list.childElementCount > 0;
}
function renderScores(next) {
  const scores = next.scores || [];
  el('scoreboard').hidden = !scores.length;
  el('reset-scores').hidden = !next.host || !['lobby','result'].includes(next.phase);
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
  if (!timerEnd || !state || !['playing','voting','guess'].includes(state.phase)) { box.hidden = true; return; }
  const seconds = Math.ceil(left / 1000);
  const who = state.phase === 'voting' ? 'para votar' : state.phase === 'guess' ? 'para o chute do impostor' : state.turn >= 0 ? 'para ' + (state.names[state.turn] === state.me ? 'você' : state.names[state.turn]) + ' escrever' : '';
  el('timer-text').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' ' + who;
  el('timer-bar').style.width = (timerTotal ? Math.min(100, left / timerTotal * 100) : 0) + '%';
  box.classList.toggle('urgent', seconds <= 10);
  box.hidden = false;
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
  if (JSON.stringify(state?.settings) !== JSON.stringify(next.settings)) applySettings(next.settings);
  renderVoting(next);
  renderClues(next);
  if (state?.number !== next.number || !next.card) hideCard();
  renderGuess(next);
  state = next;
  wake.set(['playing','voting','guess'].includes(next.phase));
  form.hidden = true; el('room').hidden = false;
  el('code').textContent = next.code;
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
  el('phase').textContent = playing ? 'Rodada ' + next.number + ' · ' + next.starter + ' começa a conversa.' :
    next.voting ? 'Rodada ' + next.number + ' · Votação aberta.' : next.guess ? 'Rodada ' + next.number + ' · Última chance do impostor.' : next.result ? 'Rodada encerrada.' : next.names.length < 3 ? 'Aguardando pelo menos 3 participantes.' : 'Aguardando o início da rodada.';
  el('settings').hidden = el('start').hidden = playing || Boolean(next.voting || next.guess) || !next.host;
  el('start').textContent = next.number ? 'Sortear nova rodada' : 'Iniciar rodada';
  const activeCount = next.names.length - (next.away?.length || 0);
  el('start').disabled = el('skip-round').disabled = activeCount < 3;
  el('two').disabled = activeCount < 7;
  if (el('two').disabled) el('two').checked = false;
  el('reveal').hidden = el('skip-round').hidden = (!playing && !next.voting) || !next.host; el('toggle').hidden = !next.card;
  el('reveal').textContent = next.voting ? 'Cancelar votação e revelar' : 'Revelar sem votação';
  el('result').hidden = !next.result;
  el('result').textContent = next.result ? 'Palavra: ' + next.result.word + ' · Impostor(es): ' + next.result.impostors.join(' e ') +
    (next.result.guesses || []).map(g => ' · ' + g.author + ' chutou "' + g.text + '"').join('') : '';
}
function leaveRoom() {
  localStorage.removeItem('sala-' + code); sessionStorage.removeItem('sala-' + code);
  wake.set(false);
  token = null; state = null; hideCard(); el('room').hidden = true; form.hidden = false;
}
async function run(action, data = {}) {
  if (pendingPoll && action !== 'state') await pendingPoll;
  if (busy) return;
  busy = true;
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
    if (finishPoll) { pendingPoll = null; finishPoll(); }
  }
}
form.onsubmit = event => {
  event.preventDefault();
  run(event.submitter?.value || 'join', {name:form.elements.name.value, code:form.elements.code.value.trim().toUpperCase()});
};
const settings = () => ({turnSeconds:Number(el('turn-seconds').value), voteSeconds:Number(el('vote-seconds').value), hints:el('hints').checked, impostorCount:el('two').checked ? 2 : 1, lastChance:el('last-chance-setting').checked, categories:checked('category'), levels:checked('level')});
el('start').onclick = () => run('start', {number:state.number || 0, ...settings()});
el('skip-round').onclick = () => {
  if (confirm('Descartar esta palavra sem revelar e sortear outra rodada?')) run('start', {number:state.number, ...(state.settings || settings())});
};
el('clue-form').onsubmit = async event => {
  event.preventDefault();
  const input = el('clue-text');
  if (!input.value.trim()) { input.focus(); notice('Escreva sua pista antes de enviar.'); return; }
  el('send-clue').disabled = true;
  try { await run('clue', {number:state.number, text:input.value.trim()}); }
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
    if (confirm('Descartar os votos e revelar os impostores sem apuração?')) run('cancel-vote', {number:state.number, pass:state.voting.pass || 0});
    return;
  }
  if (confirm('Mostrar a palavra e a identidade dos impostores para todos?')) run('reveal', {number:state.number});
};
// No celular, o convite abre o menu de compartilhar (WhatsApp etc.); sem ele, copia o link.
if (navigator.share) el('copy').textContent = 'Compartilhar convite';
el('copy').onclick = async () => {
  if (navigator.share) {
    try { await navigator.share({title:'Impostor da Jornada', text:'Entre na minha sala do Impostor da Jornada! Código: ' + code, url:location.href}); return; }
    catch (err) { if (err.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(location.href); notice('Convite copiado.'); }
  catch { prompt('Copie o link da sala', location.href); }
};
el('toggle').onclick = () => {
  if (!el('card').hidden) return hideCard();
  const card = state.card;
  el('role').textContent = card.impostor ? 'VOCÊ É O IMPOSTOR' : 'SUA PALAVRA';
  el('word').textContent = card.text || 'Sem dica nesta rodada';
  el('category').textContent = 'Categoria: ' + card.category;
  el('card').hidden = false; el('toggle').textContent = 'Ocultar minha carta';
};
window.addEventListener('blur', hideCard);
window.addEventListener('pagehide', hideCard);
document.addEventListener('visibilitychange', () => { if (document.hidden) hideCard(); else if (token) { wake.resume(); run('state'); } });
if (token) { form.hidden = true; run('state'); }
setInterval(() => { if (token && !document.hidden) run('state'); }, 2500);
setInterval(paintTimer, 250);
