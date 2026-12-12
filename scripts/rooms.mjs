import {createRound, roleFor, LEVELS, MODES, MAX_LAPS, normalize, randomIndex, sameWord} from '../dist/game.js';
import {CATEGORIES} from '../dist/categories.js';
import {STICKERS} from '../dist/stickers.js';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const categories = CATEGORIES.map(c => c.id);
const categoryNames = Object.fromEntries(CATEGORIES.map(c => [c.id,c.cardName || c.name]));
const expiry = () => Date.now() + 12 * 3600000;
const json = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const inRound = room => ['playing','voting','guess'].includes(room.phase);
const newPlayer = name => ({name,id:crypto.randomUUID(),token:crypto.randomUUID()});
const encoder = new TextEncoder();
// Salas antigas têm apenas o token. Derive um ID público estável sem expor a credencial.
function playerIds(players) {
  return Promise.all(players.map(async player => {
    if (player.id) return player.id;
    const digest = await crypto.subtle.digest('SHA-256',encoder.encode(player.token));
    return btoa(String.fromCharCode(...new Uint8Array(digest)));
  }));
}
// Quem saiu fica marcado durante a rodada, para os índices da rodada continuarem
// valendo; fora dela, é retirado da lista. O anfitrião é o primeiro que ficou.
const hostOf = room => room.players.findIndex(p => !p.gone);
function compact(room) {
  if (!inRound(room)) room.players = room.players.filter(p => !p.gone);
}
function allVoted(room) {
  const {ballots} = room.round;
  return ballots.some(Boolean) && ballots.every((ballot,i) => ballot || room.players[i]?.gone);
}
// A vez de escrever segue a roda a partir de quem começa; quem saiu é pulado.
// Cada volta extra recomeça a roda: só contam as pistas da volta atual.
const lapOf = round => round.lap || 1;
const lapClues = round => (round.clues || []).filter(clue => (clue.lap || 1)===lapOf(round));
// Quem não pode escrever a palavra: no clássico, os civis; em "Só um sabe",
// só quem sabe. Recusar a mensagem de quem não sabe revelaria a palavra.
// Palavra curta ("Jó", "Ló") só conta inteira: senão "jogo" e "bolo" seriam recusados.
// Palavra longa: compara só as letras, então "sao-paulo" e "ave maria" também contam.
export function containsSecret(text,word) {
  const letters=value => normalize(value).replace(/[^a-z]/g,'');
  const secret=letters(word);
  if (!secret) return false;
  if (secret.length>3) return letters(text).includes(secret);
  // Hífen fica na palavra: "vê-lo" não é "Ló"; número separa: "jó2" é "Jó".
  return normalize(text).split(/[^a-z-]+/).includes(secret);
}
// Lista de palavras do baralho, montada uma vez por catálogo (usada no chute).
const deckCache=new WeakMap();
const deckWords=entries=>{if (!deckCache.has(entries)) deckCache.set(entries,entries.map(entry=>entry.word));return deckCache.get(entries);};
const knowsWord = (round,index) => round.mode==='one' ? round.impostors.includes(index) : !round.impostors.includes(index);
function turnOf(room) {
  const round = room.round, total = round.players.length;
  const done = new Set(lapClues(round).map(clue => clue.author));
  for (let step = 0; step < total; step++) {
    const i = (round.starter + step) % total;
    if (!done.has(round.players[i]) && !room.players[i]?.gone) return i;
  }
  return -1;
}
function countVotes(round) {
  const votes = round.players.map(() => 0);
  for (const ballot of round.ballots.filter(Boolean)) {
    for (const candidate of ballot) votes[candidate]++;
  }
  const fixed = round.runoff?.fixed || [];
  const pool = round.runoff?.candidates || round.players.map((_,i) => i);
  const ranked = [...pool].sort((a,b) => votes[b]-votes[a]);
  const seats = round.impostors.length-fixed.length;
  const cutoff = votes[ranked[seats-1]];
  const tied = ranked.filter(i => votes[i]===cutoff);
  const ahead = ranked.filter(i => votes[i]>cutoff);
  return {
    fixed:[...fixed,...ahead],
    tied:tied.length > seats-ahead.length ? tied : [],
    accused:[...fixed,...ranked.slice(0,seats)],
    counts:ranked.map(i => ({name:round.players[i], votes:votes[i]}))
  };
}
// Depois de três desempates sem decisão, a turma perde a chance e o impostor escapa.
export const MAX_RUNOFFS = 3;
// Remove caracteres de controle e invisíveis (como espaço de largura zero), que
// faziam "Bia" e "Bia\u200b" passarem por apelidos diferentes ou escondiam a
// palavra secreta dentro de uma pista.
export const cleanText = value => typeof value==='string' ? value.replace(/\p{C}/gu,'').replace(/\s+/g,' ').trim() : '';
function outcomeOf(round) {
  if (round.guess?.hit) return 'stolen';
  const {accused,tied} = countVotes(round);
  return tied.length ? 'tie' : round.impostors.every(i => accused.includes(i)) ? 'crew' : 'impostors';
}
// Última chance: quando a turma acha os impostores, cada um pode chutar a
// palavra uma vez antes da revelação. Acertou, rouba a vitória ('stolen').
function closeBallot(room) {
  const activeImpostor = room.round.impostors.some(i => room.players[i] && !room.players[i].gone);
  if (activeImpostor && room.settings?.lastChance===true && room.round.mode!=='one' && outcomeOf(room.round)==='crew') {
    room.phase = 'guess';
    room.round.guess = {attempts:[]};
    return;
  }
  room.phase = 'result';
  award(room);
}
function guessDone(room) {
  const {round} = room;
  return round.guess.hit || round.impostors.every(i => room.players[i]?.gone || round.guess.attempts.some(a => a.author===round.players[i]));
}
function closeGuess(room) {
  room.phase = 'result';
  award(room);
}
// Mesma regra do placar presencial: acerto da turma dá +1 a cada civil; fuga
// (inclusive por empate) dá +2 a cada impostor. Só rodadas votadas pontuam.
// O placar é uma lista de pares para nenhum apelido virar chave de objeto.
// Salas antigas guardam [apelido, pontos]; as novas, [id, apelido, pontos].
const scoreEntries = room => (room.scores || []).map(entry => entry.length===2 ? {key:entry[0],name:entry[0],points:entry[1]} : {key:entry[0],name:entry[1],points:entry[2]});
function award(room) {
  const round = room.round;
  if (round.scored) return;
  round.scored = true;
  const crew = outcomeOf(round)==='crew';
  // Os pontos ficam com a pessoa (id), não com o apelido: quem entra depois com o mesmo nome começa do zero.
  const scores = new Map(scoreEntries(room).map(entry => [entry.key,entry]));
  round.players.forEach((name,i) => {
    const key = room.players.find(p => p.name===name)?.id || name;
    let entry = scores.get(key);
    // Placar antigo, guardado pelo apelido: passa para o id em vez de abrir outra linha.
    if (!entry && scores.get(name)?.key===name) { entry = {...scores.get(name),key}; scores.delete(name); }
    entry ??= {key,name,points:0};
    entry.points += crew ? (round.impostors.includes(i) ? 0 : 1) : (round.impostors.includes(i) ? 2 : 0);
    scores.set(key,entry);
  });
  room.scores = [...scores.values()].map(({key,name,points}) => [key,name,points]);
}
function finishBallot(room) {
  const round = room.round;
  const {fixed,tied} = countVotes(round);
  if (!tied.length || (round.runoff?.pass || 0) >= MAX_RUNOFFS) {closeBallot(room); return;}
  round.runoff = {pass:(round.runoff?.pass || 0)+1, candidates:tied, fixed};
  round.ballots = round.players.map(() => null);
}
export const TURN_SECONDS = [0,30,45,60,90,120];
export const VOTE_SECONDS = [0,30,60,90,120];
// O primeiro da rodada ganha um tempo extra para ver a carta antes de escrever.
const READ_SECONDS = 10;
// O relógio avança a cada pedido (as telas consultam a sala a cada 2,5 s): ao
// esgotar a vez, a pista é pulada; ao esgotar a votação, quem não votou se
// abstém. Devolve true quando mudou a sala, que então precisa ser salva.
function tick(room, now=Date.now()) {
  const round = room.round, settings = room.settings || {};
  if (room.phase==='playing' && settings.turnSeconds) {
    let turn = turnOf(room), changed = false;
    if (turn>=0 && round.timer?.key!==lapOf(round)+'-'+turn) {
      round.timer = {key:lapOf(round)+'-'+turn,ends:now+(settings.turnSeconds+((round.clues || []).length ? 0 : READ_SECONDS))*1000};
      changed = true;
    }
    while (turn>=0 && round.timer.ends<=now) {
      (round.clues ??= []).push({author:round.players[turn],text:'',skipped:true,timeout:true,lap:lapOf(round)});
      const base = round.timer.ends;
      turn = turnOf(room);
      round.timer = turn>=0 ? {key:lapOf(round)+'-'+turn,ends:base+settings.turnSeconds*1000} : null;
      changed = true;
    }
    if (turn<0 && round.timer) {round.timer = null; changed = true;}
    return changed;
  }
  if (room.phase==='voting' && settings.voteSeconds) {
    const key = 'vote-'+(round.runoff?.pass || 0);
    if (round.timer?.key!==key) {round.timer = {key,ends:now+settings.voteSeconds*1000}; return true;}
    if (round.timer.ends>now) return false;
    round.ballots = round.ballots.map((ballot,i) => ballot || (room.players[i]?.gone ? null : []));
    if (round.ballots.some(ballot => ballot?.length)) finishBallot(room);
    else {room.phase='result'; award(room);}
    round.timer = room.phase==='voting' ? {key:'vote-'+round.runoff.pass,ends:now+settings.voteSeconds*1000} : null;
    return true;
  }
  if (room.phase==='guess' && settings.voteSeconds) {
    if (round.timer?.key!=='guess') {round.timer = {key:'guess',ends:now+settings.voteSeconds*1000}; return true;}
    if (round.timer.ends>now) return false;
    round.timer = null;
    closeGuess(room);
    return true;
  }
  if (round?.timer && !inRound(room)) {round.timer = null; return true;}
  return false;
}
async function view(room, index) {
  const {players,code,phase,round} = room;
  const host = hostOf(room);
  // Quem saiu continua no placar, marcado, para não se confundir com alguém de mesmo apelido.
  const present = new Set(players.filter(p => !p.gone).map(p => p.id));
  const scores = scoreEntries(room).map(({key,name,points}) => ({name:key!==name && !present.has(key) ? name+' (saiu)' : name,points}))
    .sort((a,b) => b.points-a.points || a.name.localeCompare(b.name,'pt-BR'));
  const away = players.flatMap((p,i)=>p.gone ? [i] : []);
  const settings = room.settings && players.length-away.length<7 ? {...room.settings,impostorCount:1} : room.settings;
  const result = {settings,scores,chat:(room.chat?.messages || []).slice(-50),names:players.map(p=>p.name),playerIds:await playerIds(players),away,code,phase,
    host:index===host,hostIndex:host,me:players[index].name};
  if (round?.timer && inRound(room)) result.timer = {remaining:Math.max(0,round.timer.ends-Date.now()),total:(phase==='playing' ? room.settings.turnSeconds : room.settings.voteSeconds)*1000};
  if (round) Object.assign(result,{number:round.number,starter:round.players[round.starter],clues:round.clues || [],lap:lapOf(round),maxLaps:MAX_LAPS,mode:round.mode || 'classic'});
  if (phase==='playing') Object.assign(result,{card:roleFor(round,index),turn:turnOf(room)});
  if (phase==='voting') result.voting = {
    choices:round.impostors.length-(round.runoff?.fixed.length || 0), submitted:round.ballots.filter(Boolean).length,
    voters:round.ballots.filter((ballot,i) => ballot || !players[i]?.gone).length,
    ...(round.runoff ? {...round.runoff,last:round.runoff.pass>=MAX_RUNOFFS} : {}),
    mine:round.ballots[index]
  };
  if (phase==='guess') {
    const impostor = round.impostors.includes(index);
    result.guess = {impostors:round.impostors.map(i=>round.players[i]),attempts:round.guess.attempts.map(({author,text})=>({author,text})),
      canGuess:impostor && !round.guess.attempts.some(a=>a.author===players[index].name)};
    if (impostor) result.card = roleFor(round,index);
  }
  if (phase==='result') result.result = {word:round.word,impostors:round.impostors.map(i=>round.players[i]),guesses:round.guess?.attempts || []};
  if (phase==='result' && round.ballots) {
    const {counts,accused} = countVotes(round);
    result.result.election = {counts,outcome:outcomeOf(round)};
    if (round.runoff) result.result.election.accused = accused.map(i => round.players[i]);
  }
  return result;
}
export async function handleRoom(request,db,entries,{allowCreate}={}) {
  const error = (status,message) => json({error:message},status);
  if (request.method!=='POST') return error(405,'Use POST.');
  const origin=request.headers.get('origin');
  if (origin && origin!==new URL(request.url).origin) return error(403,'Origem inválida.');
  if (!request.headers.get('content-type')?.startsWith('application/json')) return error(415,'Envie JSON.');
  if (Number(request.headers.get('content-length') || 0)>2048) return error(413,'Pedido muito grande.');
  const raw=await request.text();
  if (encoder.encode(raw).length>2048) return error(413,'Pedido muito grande.');
  let input;
  try {input=JSON.parse(raw);} catch {return error(400,'Pedido inválido.');}
  if (!input || typeof input!=='object') return error(400,'Pedido inválido.');
  const {action,code}=input;
  const name=cleanText(input.name);
  if (['create','join'].includes(action) && (!name || name.length>24)) return error(400,'Use um apelido de até 24 caracteres.');
  if (['create','join'].includes(action) && /\(saiu\)$/i.test(name)) return error(400,'Escolha outro apelido.');
  const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
  if (action==='create') {
    // Limite de criação por endereço (binding de rate limit da Cloudflare, quando existe).
    if (allowCreate && !(await allowCreate(request))) return error(429,'Muitas salas criadas agora. Espere um minuto.');
    await db.prepare('DELETE FROM rooms WHERE expires<=?').bind(Date.now()).run();
    for (let attempt=0;attempt<5;attempt++) {
      const code=Array.from({length:6},()=>alphabet[randomIndex(alphabet.length)]).join('');
      const player=newPlayer(name);
      const room={code,players:[player],phase:'lobby',usedWords:[]};
      const saved=await db.prepare('INSERT OR IGNORE INTO rooms(code,data,expires) VALUES(?,?,?)').bind(code,JSON.stringify(room),expiry()).run();
      if (saved.meta.changes) return json({...await view(room,0),token:player.token});
    }
    return error(503,'Tente criar a sala novamente.');
  }
  if (!/^[A-Z2-9]{6}$/.test(code)) return error(400,'Confira o código de seis caracteres.');
  for (let retry=0;retry<12;retry++) {
    const row=await db.prepare('SELECT data,revision FROM rooms WHERE code=? AND expires>?').bind(code,Date.now()).first();
    if (!row) return error(404,'Sala encerrada ou código incorreto.');
    const room=JSON.parse(row.data);
    let index=room.players.findIndex(p=>p.token===token && !p.gone);
    if (action==='join') {
      if (inRound(room)) return error(409,'Aguarde o fim desta rodada para entrar.');
      compact(room);
      if (room.players.length>=15) return error(409,'A sala está cheia.');
      if (room.players.some(p=>normalize(p.name)===normalize(name))) return error(409,'Esse apelido já está na sala.');
      index=room.players.push(newPlayer(name))-1;
    } else {
      if (index<0) return error(403,'Entre na sala com seu apelido.');
      const ticked=tick(room);
      if (action==='state' && !ticked) return json(await view(room,index));
      if (action!=='state') {
      if (!['clue','vote','leave','chat','guess'].includes(action) && index!==hostOf(room)) return error(403,'Só quem comanda a sala pode fazer isso.');
      if (!['leave','kick','chat'].includes(action) && input.number!==(room.round?.number || 0)) return error(409,'A rodada mudou. Atualize a sala.');
      if (action==='leave' || action==='kick') {
        const target = action==='leave' ? index : (await playerIds(room.players)).indexOf(input.playerId);
        if (!room.players[target] || room.players[target].gone || (action==='kick' && target===index))
          return error(400,'Escolha outro participante da sala.');
        room.players[target].gone = true;
        if (room.phase==='voting' && allVoted(room)) finishBallot(room);
        if (room.phase==='guess' && guessDone(room)) closeGuess(room);
      } else if (action==='chat') {
        const sticker=input.sticker;
        if (sticker!==undefined && !STICKERS.some(item=>item.id===sticker)) return error(400,'Figurinha desconhecida.');
        const text=sticker ? '' : cleanText(input.text);
        if (!sticker && (!text || text.length>200)) return error(400,'Escreva uma mensagem de até 200 caracteres.');
        const me=room.players[index], now=Date.now();
        if (now-(me.lastChat || 0)<800) return error(429,'Espere um instante para mandar outra mensagem.');
        // Durante a rodada, a conversa segue a regra das pistas: civil não escreve a palavra.
        if (inRound(room) && knowsWord(room.round,index) && containsSecret(text,room.round.word))
          return error(400,'A mensagem não pode conter a palavra secreta.');
        me.lastChat=now;
        const chat=room.chat ??= {next:1,messages:[]};
        chat.messages.push(sticker ? {id:chat.next++,author:me.name,sticker} : {id:chat.next++,author:me.name,text});
        chat.messages=chat.messages.slice(-100);
      } else if (action==='clue') {
        if (room.phase!=='playing') return error(409,'Envie sua pista durante a rodada.');
        const text=cleanText(input.text);
        if (!text || text.length>80) return error(400,'Escreva uma pista de até 80 caracteres.');
        const clues=room.round.clues ??= [];
        const author=room.players[index].name;
        // Reenvio atrasado de uma volta anterior não pode virar pista da volta atual.
        if (input.lap!==undefined && input.lap!==lapOf(room.round)) {
          if (clues.some(clue=>clue.author===author && (clue.lap || 1)===input.lap && clue.text===text)) return json(await view(room,index));
          return error(409,'A volta mudou. Atualize a sala.');
        }
        const prior=lapClues(room.round).find(clue=>clue.author===author);
        if (prior) {
          if (prior.text===text) return json(await view(room,index));
          return error(409,'Você já enviou sua pista nesta rodada.');
        }
        const turn=turnOf(room);
        if (turn!==index) return error(409,'Aguarde sua vez: '+room.round.players[turn]+' está escrevendo.');
        // Só quem sabe a palavra é barrado: recusar a pista de quem não sabe revelaria a palavra.
        if (knowsWord(room.round,index) && containsSecret(text,room.round.word))
          return error(400,'A pista não pode conter a palavra secreta.');
        clues.push({author,text,lap:lapOf(room.round)});
      } else if (action==='skip-turn' && room.phase==='playing') {
        const turn=turnOf(room);
        if (turn<0) return error(409,'Todo mundo já escreveu.');
        if (input.turn!==turn) return error(409,'A vez mudou. Confira quem está escrevendo.');
        (room.round.clues ??= []).push({author:room.round.players[turn],text:'',skipped:true,lap:lapOf(room.round)});
      } else if (action==='more-clues' && room.phase==='playing') {
        if (turnOf(room)>=0) return error(409,'Ainda falta gente escrever nesta volta.');
        if ((input.lap ?? 0)!==lapOf(room.round)) return error(409,'A volta mudou. Atualize a sala.');
        if (lapOf(room.round)>=MAX_LAPS) return error(409,'Esta rodada já teve '+MAX_LAPS+' voltas de pistas.');
        room.round.lap=lapOf(room.round)+1;
      } else if (action==='open-vote' && room.phase==='playing') {
        room.round.ballots = room.round.players.map(() => null);
        room.phase = 'voting';
      } else if (action==='vote') {
        const round = room.round;
        if (!round?.ballots || !['voting','result'].includes(room.phase)) return error(409,'A votação está fechada.');
        if ((input.pass ?? 0)!==(round.runoff?.pass || 0)) return error(409,'A votação mudou. Confira os candidatos do desempate.');
        // A lista de jogadores é encurtada no resultado; o voto segue a posição na rodada.
        const me = round.players.indexOf(room.players[index].name);
        const picks = input.picks;
        const choices = round.impostors.length-(round.runoff?.fixed.length || 0);
        if (!Array.isArray(picks) || picks.length !== choices ||
            new Set(picks).size !== picks.length || picks.some(i => !Number.isInteger(i) || i<0 || i>=round.players.length || i===me || (round.runoff && !round.runoff.candidates.includes(i))))
          return error(400,'Escolha a quantidade indicada de outros participantes.');
        const sorted = picks.slice().sort((a,b) => a-b);
        const prior = round.ballots[me];
        if (prior) {
          if (!prior.length) return error(409,'O tempo da votação acabou.');
          if (prior.every((candidate,i) => candidate===sorted[i])) return json(await view(room,index));
          return error(409,'Seu voto já foi confirmado.');
        }
        if (room.phase!=='voting') return error(409,'A votação está fechada.');
        round.ballots[me] = sorted;
        if (allVoted(room)) finishBallot(room);
      } else if (action==='start' && room.phase!=='guess') {
        // Começar no meio de uma rodada descarta a palavra atual sem revelar.
        const subset=(list,all)=>Array.isArray(list) && list.length>0 && new Set(list).size===list.length && list.every(item=>all.includes(item));
        const chosen=input.categories ?? categories, levels=input.levels ?? LEVELS;
        if (!subset(chosen,categories)) return error(400,'Escolha pelo menos uma categoria.');
        if (!subset(levels,LEVELS)) return error(400,'Escolha pelo menos uma dificuldade.');
        room.players=room.players.filter(p=>!p.gone);
        index=room.players.findIndex(p=>p.token===token);
        const turnSeconds=input.turnSeconds ?? 0, voteSeconds=input.voteSeconds ?? 0;
        if (!TURN_SECONDS.includes(turnSeconds) || !VOTE_SECONDS.includes(voteSeconds)) return error(400,'Escolha um tempo da lista.');
        const mode=input.mode ?? 'classic';
        if (!MODES.includes(mode)) return error(400,'Escolha um modo de jogo da lista.');
        const settings={categories:chosen,levels,hints:mode==='one' || input.hints!==false,impostorCount:mode==='one' ? 1 : input.impostorCount??1,turnSeconds,voteSeconds,lastChance:input.lastChance!==false,mode};
        try {
          Object.assign(room,createRound({entries,categories:chosen,categoryNames,levels,names:room.players.map(p=>p.name),
            hints:settings.hints,impostorCount:settings.impostorCount,mode,usedWords:room.usedWords,number:input.number+1,categoryMix:'balanced'}));
        } catch (err) {return error(400,err.message);}
        room.settings=settings;
        room.phase='playing';
      } else if (action==='guess') {
        if (room.phase!=='guess') return error(409,'A última chance não está aberta.');
        if (!room.round.impostors.includes(index)) return error(403,'Só o impostor pode chutar a palavra.');
        const text=cleanText(input.text);
        if (!text || text.length>80) return error(400,'Escreva um chute de até 80 caracteres.');
        const {round}=room, author=room.players[index].name;
        if (round.guess.attempts.some(a=>a.author===author)) return error(409,'Você já usou sua última chance.');
        const hit=sameWord(text,round.word,deckWords(entries));
        round.guess.attempts.push({author,text,hit});
        if (hit) round.guess.hit=true;
        if (guessDone(room)) closeGuess(room);
      } else if (action==='end-guess' && room.phase==='guess') closeGuess(room);
      else if (action==='reveal' && room.phase==='playing') room.phase='result';
      else if (action==='reset-scores' && !inRound(room)) delete room.scores;
      else if (action==='cancel-vote' && room.phase==='voting') {
        if ((input.pass ?? 0)!==(room.round.runoff?.pass || 0)) return error(409,'A votação mudou. Confira o desempate.');
        delete room.round.ballots;
        room.phase='result';
      }
      else return error(409,'Ação indisponível nesta fase.');
      }
      tick(room);
    }
    const me=room.players[index];
    compact(room);
    index=room.players.indexOf(me);
    const saved=await db.prepare('UPDATE rooms SET data=?,expires=?,revision=revision+1 WHERE code=? AND revision=?')
      .bind(JSON.stringify(room),expiry(),code,row.revision).run();
    if (saved.meta.changes) {
      if (index<0 || me.gone) return json({left:true});
      const response=await view(room,index);
      if (action==='join') response.token=room.players[index].token;
      return json(response);
    }
  }
  return error(409,'A sala mudou. Tente novamente.');
}
