// Janelinha da sala (Document Picture-in-Picture): fica por cima de outras abas e programas.
// Existe nos navegadores de computador que têm a API (Chrome, Edge); nos outros o botão nem aparece.
export const pipSupported = () => 'documentPictureInPicture' in window;

const initials = name => [...String(name).trim()].slice(0, 2).join('').toUpperCase();

export function createPip({onClue, onChat, onVote, sticker, onTick = {}}) {
  let opening = null, timers = [], win = null, doc = null, tab = 'clues', unread = 0, lastChat = null, bodyKey = '', wasMyTurn = false;
  const $ = id => doc.getElementById(id);
  const make = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const avatar = name => { const span = make('span', 'avatar', initials(name)); span.setAttribute('aria-hidden', 'true'); return span; };

  function skeleton() {
    doc.title = 'Sala · Impostor da Jornada';
    doc.documentElement.lang = 'pt-BR';
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./pip.css', location.href).href;
    doc.head.append(link);
    doc.body.innerHTML = `
      <header class="pip-head">
        <span class="pip-code" id="pip-code"></span>
        <span class="pip-phase" id="pip-phase" role="status"></span>
        <span class="pip-timer" id="pip-timer" hidden></span>
      </header>
      <div class="pip-tabs" role="tablist" aria-label="Janelinha">
        <button type="button" role="tab" id="pip-tab-clues" aria-selected="true" aria-controls="pip-body">Pistas</button>
        <button type="button" role="tab" id="pip-tab-chat" aria-selected="false" aria-controls="pip-body">Conversa <span class="pip-badge" id="pip-badge" hidden></span></button>
      </div>
      <main class="pip-body" id="pip-body" role="tabpanel" tabindex="-1"></main>
      <button type="button" class="pip-peek" id="pip-peek" hidden></button>
      <p class="pip-notice" id="pip-notice" role="status" hidden></p>
      <footer class="pip-foot" id="pip-foot">
        <form class="pip-row" id="pip-clue-form" hidden>
          <label class="pip-turn" for="pip-clue">Sua vez de escrever</label>
          <div class="pip-line"><input id="pip-clue" maxlength="80" autocomplete="off" placeholder="Sua pista"><button>Enviar</button></div>
        </form>
        <form class="pip-row" id="pip-chat-form">
          <div class="pip-line"><input id="pip-chat" maxlength="280" autocomplete="off" placeholder="Mensagem para a sala" aria-label="Mensagem para a sala"><button>Enviar</button></div>
        </form>
      </footer>`;
    $('pip-tab-clues').onclick = () => setTab('clues');
    $('pip-tab-chat').onclick = () => setTab('chat');
    $('pip-peek').onclick = () => setTab('chat');
    $('pip-clue-form').onsubmit = async event => {
      event.preventDefault();
      const input = $('pip-clue');
      const text = input.value.trim();
      if (!text) return input.focus();
      await onClue(text);
    };
    $('pip-chat-form').onsubmit = async event => {
      event.preventDefault();
      const input = $('pip-chat');
      const text = input.value.trim();
      if (!text) return input.focus();
      if (await onChat(text)) input.value = '';
      input.focus();
    };
  }
  let last = null, lastOpts = {};
  function setTab(next) {
    tab = next;
    if (tab === 'chat') unread = 0;
    if (last) render(last, lastOpts);
  }
  // Sem await antes de requestWindow: a API exige o clique do usuário.
  function open(state) {
    if (win) { win.focus(); return Promise.resolve(); }
    opening ??= documentPictureInPicture.requestWindow({width: 320, height: 440}).then(w => {
      win = w; doc = w.document;
      tab = 'clues'; unread = 0; bodyKey = ''; lastChat = null; wasMyTurn = false;
      skeleton();
      // A janelinha fica visível; a aba pode estar escondida e com timers segurados pelo navegador.
      timers = [onTick.poll && w.setInterval(onTick.poll, 2500), onTick.timer && w.setInterval(onTick.timer, 250)].filter(Boolean);
      w.addEventListener('pagehide', () => { if (win === w) { win = doc = null; last = null; timers = []; } });
      if (state) render(state);
    }).finally(() => { opening = null; });
    return opening;
  }
  function close() { win?.close(); win = doc = null; last = null; timers = []; }
  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  function clueItem(clue) {
    const item = make('li', 'pip-clue' + (clue.skipped || clue.timeout ? ' skipped' : ''));
    const body = make('span');
    body.append(make('small', '', clue.author), make('strong', '', clue.timeout ? 'tempo esgotado' : clue.skipped ? 'passou a vez' : clue.text));
    item.append(avatar(clue.author), body);
    return item;
  }
  function cluesView(s, myTurn) {
    const list = make('ol', 'pip-list');
    let lap = 0;
    for (const clue of s.clues || []) {
      if ((clue.lap || 1) !== lap) {
        lap = clue.lap || 1;
        if ((s.lap || 1) > 1 || lap > 1) { const divider = make('li', 'pip-lap', lap + 'ª volta'); divider.setAttribute('role', 'presentation'); list.append(divider); }
      }
      list.append(clueItem(clue));
    }
    if (s.phase === 'playing' && s.turn >= 0) {
      // Volta nova sem pista ainda: a divisória vem antes de quem está escrevendo.
      if ((s.lap || 1) > Math.max(lap, 1)) { const divider = make('li', 'pip-lap', s.lap + 'ª volta'); divider.setAttribute('role', 'presentation'); list.append(divider); }
      const name = s.names[s.turn];
      const item = make('li', 'pip-clue writing' + (myTurn ? ' me' : ''));
      const body = make('span');
      body.append(make('small', '', myTurn ? 'Você' : name), make('strong', '', 'escrevendo…'));
      item.append(avatar(myTurn ? s.me : name), body);
      list.append(item);
    }
    if (!list.childElementCount) return [make('p', 'pip-empty', s.phase === 'playing' ? 'Ninguém escreveu ainda.' : 'As pistas aparecem aqui.')];
    return [list];
  }
  function voteView(s) {
    const vote = s.voting;
    const prompt = s.mode === 'one' ? 'Quem você acha que sabe a palavra?' : vote.choices === 1 ? 'Quem você acha que é o impostor?' : 'Quem são os dois suspeitos?';
    const progress = make('p', 'pip-muted pip-progress', vote.submitted + ' de ' + (vote.voters ?? s.names.length) + ' votaram.');
    if (vote.mine) {
      return [make('p', 'pip-big-line', vote.mine.length ? 'Você votou em ' + vote.mine.map(i => s.names[i]).join(' e ') + '.' : 'O tempo acabou antes do seu voto.'), progress];
    }
    const form = make('form', 'pip-vote');
    const legend = make('p', 'pip-muted', (vote.pass ? 'Desempate ' + vote.pass + ' · ' : '') + prompt);
    form.append(legend);
    s.names.forEach((name, index) => {
      if (name === s.me || (vote.candidates && !vote.candidates.includes(index))) return;
      const label = make('label', 'pip-suspect');
      const input = make('input');
      input.type = vote.choices === 1 ? 'radio' : 'checkbox';
      input.name = 'pip-suspect';
      input.value = String(index);
      label.append(input, avatar(name), make('span', '', name));
      form.append(label);
    });
    const submit = make('button', 'pip-primary', 'Confirmar voto');
    submit.disabled = true;
    form.append(submit);
    form.onchange = () => {
      const picked = form.querySelectorAll('input:checked').length;
      submit.disabled = picked !== vote.choices;
      for (const input of form.querySelectorAll('input[type=checkbox]')) input.disabled = !input.checked && picked >= vote.choices;
    };
    form.onsubmit = async event => {
      event.preventDefault();
      const picks = [...form.querySelectorAll('input:checked')].map(input => Number(input.value));
      if (picks.length !== vote.choices) return;
      submit.disabled = true;
      await onVote(picks);
      if (!submit.isConnected) return;
      form.onchange();
    };
    return [form, progress];
  }
  function resultView(s, outcome) {
    const r = s.result;
    const box = make('div', 'pip-result');
    box.append(make('span', 'pip-muted', 'A palavra era'), make('strong', 'pip-word', r.word),
      make('span', 'pip-muted', s.mode === 'one' ? 'Quem sabia' : r.impostors.length > 1 ? 'Os impostores eram' : 'O impostor era'),
      make('strong', 'pip-who', r.impostors.join(' e ')));
    if (outcome) box.append(make('span', 'pip-muted', outcome));
    return [box];
  }
  function chatView(s) {
    const list = make('ol', 'pip-messages');
    for (const message of s.chat || []) {
      const item = make('li', message.author === s.me ? 'mine' : '');
      item.append(make('small', '', message.author));
      if (message.sticker) item.append(sticker(message.sticker)); else item.append(make('span', '', message.text));
      list.append(item);
    }
    return list.childElementCount ? [list] : [make('p', 'pip-empty', 'Ninguém falou ainda.')];
  }
  function phaseText(s, myTurn) {
    const lap = (s.lap || 1) > 1 ? s.lap + 'ª volta · ' : '';
    if (s.phase === 'playing') return s.turn < 0 ? lap + 'todo mundo escreveu' : lap + (myTurn ? 'sua vez' : 'vez de ' + s.names[s.turn]);
    if (s.voting) return 'Votação aberta';
    if (s.guess) return 'Última chance do impostor';
    if (s.result) return 'Rodada ' + s.number + ' encerrada';
    return s.names.length < 3 ? 'Esperando mais gente' : 'Esperando o anfitrião';
  }

  // Chamado a cada atualização da sala. Só refaz a área do meio quando algo mudou,
  // para não perder o que está sendo digitado, o voto marcado nem a rolagem.
  function render(s, {outcome = '', notice = '', timer = null} = {}) {
    if (!doc) return;
    last = s; lastOpts = {outcome, notice, timer};
    doc.documentElement.dataset.theme = document.documentElement.dataset.theme || 'dark';
    const myTurn = s.phase === 'playing' && s.turn >= 0 && s.names[s.turn] === s.me;
    const chat = s.chat || [];
    const newest = chat.at(-1)?.id || 0;
    if (lastChat !== null && tab !== 'chat') unread += chat.filter(m => m.id > lastChat && m.author !== s.me).length;
    lastChat = newest;
    setText($('pip-code'), s.code);
    setText($('pip-phase'), phaseText(s, myTurn));
    doc.body.classList.toggle('my-turn', myTurn);
    $('pip-tab-clues').setAttribute('aria-selected', String(tab === 'clues'));
    $('pip-tab-chat').setAttribute('aria-selected', String(tab === 'chat'));
    $('pip-badge').hidden = !unread;
    $('pip-badge').textContent = unread > 9 ? '9+' : String(unread);
    const peekMessage = [...chat].reverse().find(m => m.author !== s.me);
    $('pip-peek').hidden = tab === 'chat' || !unread || !peekMessage;
    if (peekMessage) {
      $('pip-peek').replaceChildren(make('b', '', peekMessage.author + ': '), peekMessage.sticker ? 'figurinha' : peekMessage.text);
    }
    $('pip-notice').hidden = !notice;
    setText($('pip-notice'), notice);
    paintTimer(timer);

    const view = tab === 'chat' ? 'chat' : s.voting ? 'vote' : s.result && s.phase !== 'playing' ? 'result' : 'clues';
    const key = [view, s.code, s.number, s.phase, s.turn, s.lap, s.names.join(','), (s.clues || []).length, view === 'chat' ? newest : '',
      view === 'vote' ? s.voting.pass + '.' + Boolean(s.voting.mine) : '', view === 'result' ? outcome : ''].join('|');
    const body = $('pip-body');
    if (key !== bodyKey) {
      const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 40;
      body.replaceChildren(...(view === 'chat' ? chatView(s) : view === 'vote' ? voteView(s) : view === 'result' ? resultView(s, outcome) : cluesView(s, myTurn)));
      if (view === 'chat' || view === 'clues' && (nearBottom || !bodyKey.startsWith('clues|'))) body.scrollTop = body.scrollHeight;
      bodyKey = key;
    }
    // A contagem de votos muda sem refazer a lista, para não desmarcar a escolha.
    if (view === 'vote') {
      const progress = body.querySelector('.pip-progress');
      if (progress) progress.textContent = s.voting.submitted + ' de ' + (s.voting.voters ?? s.names.length) + ' votaram.';
    }
    const showClue = myTurn && tab === 'clues';
    $('pip-clue-form').hidden = !showClue;
    $('pip-chat-form').hidden = showClue;
    if (!myTurn) $('pip-clue').value = '';
    // Não puxa o foco de quem está no meio de uma mensagem: o texto viraria pista.
    const typingChat = doc.activeElement === $('pip-chat') && $('pip-chat').value.trim();
    if (showClue && typingChat) { $('pip-clue-form').hidden = true; $('pip-chat-form').hidden = false; }
    else if (myTurn && !wasMyTurn && tab === 'clues') $('pip-clue').focus();
    wasMyTurn = myTurn;
  }
  function paintTimer(timer) {
    if (!doc) return;
    const box = $('pip-timer');
    box.hidden = !timer;
    if (!timer) return;
    box.textContent = Math.floor(timer.seconds / 60) + ':' + String(timer.seconds % 60).padStart(2, '0');
    box.classList.toggle('urgent', timer.seconds <= 10);
  }
  return {open, close, render, paintTimer, isOpen: () => Boolean(win)};
}
