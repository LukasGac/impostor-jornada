import test from 'node:test';
import assert from 'node:assert/strict';
import {localDatabase} from '../scripts/local-db.mjs';
import {handleRoom,containsSecret} from '../scripts/rooms.mjs';
import {readFile} from 'node:fs/promises';
const entries=JSON.parse(await readFile(new URL('../dist/bible.json',import.meta.url)));
function roomClient(db=localDatabase(),list=entries) {
  let code;
  return async function api(action,data={},token='') {
    const request=new Request('http://localhost/api/sala',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,code,...data})});
    const response=await handleRoom(request,db,list);
    const state=await response.json();
    if (action==='create') code=state.code;
    return {status:response.status,...state};
  };
}
test('remoção usa a mesma pessoa quando a lista muda, inclusive em salas antigas',async()=>{
  const db=localDatabase(), api=roomClient(db);
  const host=await api('create',{name:'Ana'});
  const bia=await api('join',{name:'Bia'});
  const caio=await api('join',{name:'Caio'});
  const duda=await api('join',{name:'Duda'});
  const row=await db.prepare('SELECT data,revision FROM rooms WHERE code=? AND expires>?').bind(host.code,Date.now()).first();
  const room=JSON.parse(row.data);
  for (const player of room.players) delete player.id;
  await db.prepare('UPDATE rooms SET data=?,expires=?,revision=revision+1 WHERE code=? AND revision=?')
    .bind(JSON.stringify(room),Date.now()+3600000,host.code,row.revision).run();

  const before=await api('state',{},host.token);
  const playerId=before.playerIds[before.names.indexOf('Caio')];
  assert.ok(playerId && playerId!==caio.token);
  await api('leave',{},bia.token);
  const kicked=await api('kick',{playerId},host.token);
  assert.deepEqual(kicked.names,['Ana','Duda']);
  assert.equal((await api('state',{},caio.token)).status,403);
  assert.equal((await api('state',{},duda.token)).status,200);
  await api('join',{name:'Caio'});
  assert.equal((await api('kick',{playerId},host.token)).status,400);
  assert.deepEqual((await api('state',{},host.token)).names,['Ana','Duda','Caio']);
});

test('confirmar pulo depois que uma pista chega preserva a vez seguinte',async()=>{
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
  const start=await api('start',{number:0},members[0].token);
  const clue=await api('clue',{number:1,text:'🧩'},members[start.turn].token);
  assert.equal(clue.status,200);
  assert.notEqual(clue.turn,start.turn);

  const skip=await api('skip-turn',{number:1,turn:start.turn},members[0].token);
  assert.equal(skip.status,409);
  const current=await api('state',{},members[0].token);
  assert.equal(current.turn,clue.turn);
  assert.deepEqual(current.clues,clue.clues);
});

test('uma sala que cai de sete para seis pessoas permite começar com um impostor',async()=>{
  const api=roomClient();
  const host=await api('create',{name:'Ana'});
  const settings={categories:['bible'],levels:['easy'],hints:false,impostorCount:2};
  let lastGuest;
  for (const name of ['Bia','Caio','Dani','Eva','Fê','Gil']) lastGuest=await api('join',{name});
  const first=await api('start',{number:0,...settings},host.token);
  assert.equal(first.settings.impostorCount,2);
  await api('reveal',{number:1},host.token);
  await api('leave',{},lastGuest.token);

  const current=await api('state',{},host.token);
  assert.equal(current.names.length,6);
  assert.equal((await api('start',{number:1,...settings},host.token)).status,400);
  const {categories,levels,hints,impostorCount}=current.settings;
  assert.deepEqual({categories,levels,hints,impostorCount},{...settings,impostorCount:1});
  const next=await api('start',{number:1,...current.settings},host.token);
  assert.equal(next.status,200);
  assert.equal(next.phase,'playing');
});

test('sala sincroniza membros, preserva cartas privadas e protege comandos do anfitrião',async()=>{
  const api=roomClient();
  const host=await api('create',{name:'Ana'});
  const guests=await Promise.all(['Bia','Caio','Dani','Eva','Fê','Gil'].map(name=>api('join',{name})));
  assert.ok(guests.every(g=>g.status===200));
  assert.equal((await api('join',{name:'fé'})).status,409);
  assert.equal((await api('state')).status,403);
  assert.equal((await api('start',{number:0},guests[0].token)).status,403);
  const start=await api('start',{number:0,impostorCount:2,hints:false},host.token);
  assert.equal(start.names.length,7);
  assert.equal((await api('join',{name:'Rui'})).status,409);
  const states=await Promise.all([host,...guests].map(p=>api('state',{},p.token)));
  const civilians=states.filter(s=>!s.card.impostor);
  assert.equal(civilians.length,5);
  assert.equal(new Set(civilians.map(s=>s.card.text)).size,1);
  for (const s of states) {
    assert.ok(!('result' in s || 'token' in s || 'round' in s));
    if(s.card.impostor) {assert.equal(s.card.text,null);assert.ok(!JSON.stringify(s).includes(civilians[0].card.text));}
  }
  assert.deepEqual((await api('state',{},host.token)).card,start.card);
  const clue=(token,text,number=1)=>api('clue',{number,text,name:'Nome inventado'},token);
  assert.equal((await clue('', 'amanhecer')).status,403);
  assert.equal((await clue(host.token,'   ')).status,400);
  assert.equal((await clue(host.token,'x'.repeat(81))).status,400);
  const tokens=[host,...guests].map(p=>p.token);
  const seat=k=>(start.names.indexOf(start.starter)+k)%7;
  assert.equal(start.turn,seat(0));
  assert.equal((await clue(tokens[seat(1)],'brisa')).status,409);
  assert.equal((await clue(tokens[seat(0)],' manhã ')).status,200);
  assert.equal((await clue(tokens[seat(1)],'brisa')).status,200);
  const chat=(await api('state',{},tokens[seat(2)])).clues;
  assert.deepEqual(chat.map(c=>[c.author,c.text]),[[start.names[seat(0)],'manhã'],[start.names[seat(1)],'brisa']]);
  assert.deepEqual((await clue(tokens[seat(0)],'manhã')).clues,chat);
  assert.equal((await clue(tokens[seat(0)],'outra')).status,409);
  assert.equal((await api('skip-turn',{number:1,turn:seat(2)},tokens[seat(2)])).status,seat(2)===0 ? 200 : 403);
  assert.equal((await api('reveal',{number:1},guests[0].token)).status,403);
  const end=await api('reveal',{number:1},host.token);
  assert.equal(end.result.impostors.length,2);
  assert.equal(end.result.word,civilians[0].card.text);
  assert.deepEqual(end.clues.slice(0,2),chat);
  assert.equal((await clue(guests[1].token,'tarde')).status,409);
  const next=await api('start',{number:1},host.token);
  assert.equal(next.number,2);
  assert.deepEqual(next.clues,[]);
  assert.equal((await clue(host.token,'atrasada')).status,409);
  assert.equal((await clue(tokens[next.names.indexOf(next.starter)],'noite',2)).status,200);
  assert.equal((await api('reveal',{number:1},host.token)).status,409);
});

for (const choices of [1,2]) test('votação privada com '+choices+' suspeito(s)',async()=>{
  const api=roomClient();
  const host=await api('create',{name:'Ana'});
  const names=choices===1 ? ['Bia','Caio'] : ['Bia','Caio','Dani','Eva','Fê','Gil'];
  const members=[host,...await Promise.all(names.map(name=>api('join',{name})))];
  const action=(kind,who=0,data={})=>api(kind,{number:1,...data},members[who].token);
  await action('start',0,{number:0,impostorCount:choices,lastChance:false});
  assert.equal((await action('vote',1,{picks:[0]})).status,409);
  assert.equal((await action('open-vote',1)).status,403);
  const open=await action('open-vote');
  assert.equal(open.voting.choices,choices);
  assert.equal((await api('join',{name:'João'})).status,409);
  assert.equal((await action('clue',1,{text:'agora'})).status,409);
  for (const picks of [[],[0],[999],['1'],[1,1]]) {
    assert.equal((await action('vote',0,{picks})).status,400);
  }
  const indices=members.map((_,i)=>i);
  const picksFor=i=>indices.filter(j=>j!==i).slice(0,choices);
  const first=picksFor(0);
  const cast=(i,picks=picksFor(i))=>action('vote',i,{picks});
  const sent=await cast(0);
  assert.deepEqual(sent.voting.mine,first);
  assert.deepEqual((await cast(0)).voting,sent.voting);
  assert.equal((await cast(0,indices.slice(-choices))).status,409);
  assert.deepEqual((await action('state',1)).voting,{choices,submitted:1,voters:members.length,mine:null});
  assert.ok(!('result' in sent || 'ballots' in sent || 'counts' in sent));
  assert.ok((await Promise.all(indices.slice(1).map(i=>cast(i)))).every(v=>v.status===200));
  const end=await action('state');
  assert.equal(end.phase,'result');
  assert.equal(end.result.election.counts.reduce((total,row)=>total+row.votes,0),members.length*choices);
  const expected=indices.slice(0,choices).every(i=>end.result.impostors.includes(end.names[i])) ? 'crew' : 'impostors';
  assert.equal(end.result.election.outcome,expected);
  assert.deepEqual((await cast(0)).result,end.result);
  await action('start',0,{impostorCount:choices,lastChance:false});
  await action('open-vote',0,{number:2});
  assert.equal((await cast(0)).status,409);
  const ties=indices.map(i=>Array.from({length:choices},(_,j)=>(i+j+1)%members.length));
  for (const i of indices) await action('vote',i,{number:2,picks:ties[i]});
  const runoff=await action('state');
  assert.equal(runoff.phase,'voting');
  assert.deepEqual(runoff.voting.candidates,indices);
  assert.deepEqual(runoff.voting.fixed,[]);
  assert.equal(runoff.voting.choices,choices);
  assert.equal(runoff.voting.submitted,0);
  assert.equal(runoff.voting.pass,1);
  assert.ok(!runoff.result && !runoff.card);
  for (const i of indices) await action('vote',i,{number:2,pass:1,picks:ties[i]});
  assert.equal((await action('state')).voting.pass,2);
  assert.equal((await action('vote',0,{number:2,pass:1,picks:first})).status,409);
  const final=await Promise.all(indices.map(i=>action('vote',i,{number:2,pass:2,picks:picksFor(i)})));
  assert.ok(final.every(response=>response.status===200));
  assert.deepEqual((await action('state')).result.election.accused,end.names.slice(0,choices));
});

test('desempate da segunda vaga mantém o primeiro suspeito e restringe os votos aos empatados',async()=>{
  const api=roomClient();
  const host=await api('create',{name:'Ana'});
  const members=[host];
  for (const name of ['Bia','Caio','Dani','Eva','Fê','Gil']) members.push(await api('join',{name}));
  await api('start',{number:0,impostorCount:2,lastChance:false},host.token);
  await api('open-vote',{number:1},host.token);
  const cast=(voter,picks,pass)=>api('vote',{number:1,picks,pass},members[voter].token);
  const initial=[[1,2],[0,2],[0,1],[0,2],[0,1],[0,3],[0,4]];
  for (const [i,picks] of initial.entries()) await cast(i,picks,0);
  const get=()=>api('state',{},host.token);
  assert.deepEqual((await get()).voting,{choices:1,submitted:0,voters:7,pass:1,candidates:[1,2],fixed:[0],last:false,mine:null});
  assert.equal((await cast(3,[0],1)).status,400);
  assert.equal((await cast(1,[1],1)).status,400);
  assert.equal((await cast(0,[1,2],0)).status,409);
  assert.equal((await api('cancel-vote',{number:1,pass:0},host.token)).status,409);
  const sent=await cast(0,[1],1);
  assert.deepEqual(sent.voting.mine,[1]);
  assert.deepEqual((await get()).voting,sent.voting);
  assert.equal((await cast(0,[1],1)).voting.submitted,1);
  for (let i=1;i<members.length;i++) await cast(i,[i===1 ? 2 : 1],1);
  const {result}=await get();
  assert.deepEqual(result.election.accused,['Ana','Bia']);
  assert.deepEqual(result.election.counts,[{name:'Bia',votes:6},{name:'Caio',votes:1}]);
  assert.equal(result.election.outcome,result.impostors.every(n=>['Ana','Bia'].includes(n)) ? 'crew' : 'impostors');
});

test('participante sai, anfitrião remove, comando passa adiante e a votação não trava',async()=>{
  const api=roomClient();
  const host=await api('create',{name:'Ana'});
  const [bia,caio,dani]=await Promise.all(['Bia','Caio','Dani'].map(name=>api('join',{name})));
  assert.equal((await api('kick',{playerId:host.playerIds[0]},bia.token)).status,403);
  assert.equal((await api('kick',{playerId:host.playerIds[0]},host.token)).status,400);
  const kicked=await api('kick',{playerId:dani.playerIds[3]},host.token);
  assert.deepEqual(kicked.names,['Ana','Bia','Caio']);
  assert.equal((await api('state',{},dani.token)).status,403);
  const dani2=await api('join',{name:'Dani'});
  assert.equal(dani2.status,200);
  await api('start',{number:0,lastChance:false},host.token);
  await api('open-vote',{number:1},host.token);
  const left=await api('leave',{},caio.token);
  assert.deepEqual(left,{status:200,left:true});
  const during=await api('state',{},host.token);
  assert.deepEqual(during.away,[2]);
  assert.equal(during.voting.voters,3);
  assert.equal((await api('vote',{number:1,picks:[1]},host.token)).status,200);
  assert.equal((await api('leave',{},host.token)).left,true);
  const bias=await api('state',{},bia.token);
  assert.equal(bias.host,true);
  assert.equal(bias.hostIndex,1);
  assert.equal((await api('vote',{number:1,picks:[0]},bia.token)).phase,'voting');
  assert.equal((await api('join',{name:'Zé'})).status,409);
  const end=await api('vote',{number:1,picks:[1]},dani2.token);
  assert.equal(end.phase,'result');
  assert.deepEqual(end.names,['Bia','Dani']);
  assert.equal(end.result.election.counts.reduce((total,row)=>total+row.votes,0),3);
});

test('fila de pistas: vez segue a roda, pula quem saiu, anfitrião pula a vez e civil não escreve a palavra',async()=>{
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio','Dani']) members.push(await api('join',{name}));
  const start=await api('start',{number:0},members[0].token);
  const seat=k=>(start.names.indexOf(start.starter)+k)%4;
  const first=await api('state',{},members[seat(0)].token);
  const word=first.card.impostor ? null : first.card.text;
  if (word) assert.equal((await api('clue',{number:1,text:'é '+word.toUpperCase()},members[seat(0)].token)).status,400);
  if (word) assert.equal((await api('clue',{number:1,text:word[0]+'\u200b'+word.slice(1)},members[seat(0)].token)).status,400);
  const skip=await api('skip-turn',{number:1,turn:seat(0)},members[0].token);
  assert.deepEqual(skip.clues[0],{author:start.names[seat(0)],text:'',skipped:true,lap:1});
  assert.equal(skip.turn,seat(1));
  await api('leave',{},members[seat(1)].token);
  assert.equal((await api('state',{},members[seat(2)].token)).turn,seat(2));
});

test('anfitrião escolhe categorias e dificuldade, e pode trocar a palavra no meio da rodada',async()=>{
  const api=roomClient();
  const host=await api('create',{name:'Ana'});
  const guests=[];
  for (const name of ['Bia','Caio']) guests.push(await api('join',{name}));
  for (const bad of [{categories:[]},{categories:['nada']},{categories:['bible','bible']},{levels:[]},{levels:['facil']},{categories:'bible'}])
    assert.equal((await api('start',{number:0,...bad},host.token)).status,400);
  const settings={categories:['bible'],levels:['easy'],hints:false,impostorCount:1,turnSeconds:0,voteSeconds:0,lastChance:true};
  const first=await api('start',{number:0,...settings},host.token);
  assert.deepEqual(first.settings,{...settings,mode:'classic'});
  assert.equal(first.card.category,'Bíblia');
  const cards=await Promise.all([host,...guests].map(p=>api('state',{},p.token)));
  const word=cards.find(s=>!s.card.impostor).card.text;
  assert.equal(entries.find(e=>e.word===word).difficulty,'easy');
  await api('open-vote',{number:1},host.token);
  assert.equal((await api('start',{number:1,...settings},guests[0].token)).status,403);
  const skipped=await api('start',{number:1,...settings},host.token);
  assert.equal(skipped.phase,'playing');
  assert.equal(skipped.number,2);
  assert.deepEqual(skipped.clues,[]);
  assert.ok(!skipped.voting);
});

test('apelido e pista sem caracteres invisíveis',async()=>{
  const api=roomClient();
  const host=await api('create',{name:'Ana'});
  assert.equal((await api('join',{name:'Bia\u200b'})).status,200);
  assert.equal((await api('join',{name:'B\u200bia'})).status,409);
  assert.equal((await api('join',{name:'\u200b\u2060'})).status,400);
  assert.equal((await api('join',{name:'Caio\u0007  Silva'})).me,'Caio Silva');
  const start=await api('start',{number:0},host.token);
  assert.deepEqual(start.names,['Ana','Bia','Caio Silva']);
});

test('depois de três desempates sem decisão, o impostor escapa',async()=>{
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
  await api('start',{number:0},members[0].token);
  await api('open-vote',{number:1},members[0].token);
  const circle=pass=>Promise.all(members.map((m,i)=>api('vote',{number:1,pass,picks:[(i+1)%3]},m.token)));
  for (let pass=0;pass<3;pass++) await circle(pass);
  const last=await api('state',{},members[0].token);
  assert.equal(last.voting.pass,3);
  assert.equal(last.voting.last,true);
  await circle(3);
  const end=await api('state',{},members[0].token);
  assert.equal(end.phase,'result');
  assert.equal(end.result.election.outcome,'tie');
});

test('placar online soma só rodadas votadas e o anfitrião pode zerar',async()=>{
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['__proto__','Caio']) members.push(await api('join',{name}));
  const host=members[0].token;
  await api('start',{number:0,lastChance:false},host);
  await api('open-vote',{number:1},host);
  const {names}=await api('state',{},host);
  await Promise.all(members.map((m,i)=>api('vote',{number:1,picks:[i===2 ? 0 : 2]},m.token)));
  const final=await api('state',{},host);
  const impostor=names.indexOf(final.result.impostors[0]);
  const points=Object.fromEntries(final.scores.map(s=>[s.name,s.points]));
  if (final.result.election.outcome==='crew') names.forEach((n,i)=>assert.equal(points[n],i===impostor ? 0 : 1));
  else names.forEach((n,i)=>assert.equal(points[n],i===impostor ? 2 : 0));
  assert.equal(Object.getPrototypeOf(points),Object.prototype);
  assert.deepEqual((await api('vote',{number:1,picks:[2]},host)).scores,final.scores);
  await api('start',{number:1},host);
  assert.equal((await api('reveal',{number:2},host)).scores.length,3);
  assert.deepEqual((await api('state',{},host)).scores,final.scores);
  assert.equal((await api('reset-scores',{number:2},members[1].token)).status,403);
  assert.deepEqual((await api('reset-scores',{number:2},host)).scores,[]);
});

test('conversa da sala: todos falam em qualquer fase, sem a palavra secreta e sem enxurrada',async()=>{
  const api=roomClient();
  const host=await api('create',{name:'Ana'});
  const bia=await api('join',{name:'Bia'});
  const caio=await api('join',{name:'Caio'});
  assert.equal((await api('chat',{text:'oi'},'')).status,403);
  assert.equal((await api('chat',{text:'  '},bia.token)).status,400);
  assert.equal((await api('chat',{text:'x'.repeat(201)},bia.token)).status,400);
  const first=await api('chat',{text:' oi,  gente '},bia.token);
  assert.deepEqual(first.chat,[{id:1,author:'Bia',text:'oi, gente'}]);
  assert.equal((await api('chat',{text:'de novo'},bia.token)).status,429);
  const start=await api('start',{number:0},host.token);
  const cards=await Promise.all([host,bia,caio].map(p=>api('state',{},p.token)));
  const civil=[host,caio][[cards[0],cards[2]].findIndex(s=>!s.card.impostor)];
  const word=cards.find(s=>!s.card.impostor).card.text;
  assert.equal((await api('chat',{text:'é '+word},civil.token)).status,400);
  assert.equal((await api('chat',{text:'boa sorte'},caio.token)).status,200);
  const seen=await api('state',{},host.token);
  assert.deepEqual(seen.chat.map(m=>[m.author,m.text]),[['Bia','oi, gente'],['Caio','boa sorte']]);
  assert.ok(!JSON.stringify(seen).includes('lastChat'));
  assert.equal(start.number,1);
});

test('timer: vez esgotada pula a pista, votação esgotada conta como abstenção',async(t)=>{
  let now=Date.parse('2026-12-03T12:00:00Z');
  t.mock.method(Date,'now',()=>now);
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
  const host=members[0].token;
  for (const bad of [{turnSeconds:5},{voteSeconds:-1},{turnSeconds:'30'}])
    assert.equal((await api('start',{number:0,...bad},host)).status,400);
  const start=await api('start',{number:0,turnSeconds:30,voteSeconds:60,lastChance:false},host);
  assert.deepEqual(start.timer,{remaining:40000,total:30000});
  const first=start.turn;
  now+=39000;
  assert.equal((await api('state',{},host)).turn,first);
  now+=2000;
  const late=await api('state',{},host);
  assert.deepEqual(late.clues[0],{author:start.names[first],text:'',skipped:true,timeout:true,lap:1});
  assert.equal(late.timer.remaining,29000);
  now+=29000+30000;
  const all=await api('state',{},host);
  assert.equal(all.clues.length,3);
  assert.equal(all.turn,-1);
  assert.ok(!all.timer);
  await api('open-vote',{number:1},host);
  assert.equal((await api('vote',{number:1,picks:[2]},members[1].token)).status,200);
  now+=61000;
  const end=await api('state',{},members[2].token);
  assert.equal(end.phase,'result');
  assert.equal(end.result.election.counts.reduce((sum,row)=>sum+row.votes,0),1);
  assert.equal(end.result.election.outcome,end.result.impostors.includes('Caio') ? 'crew' : 'impostors');
});

test('timer: votação sem nenhum voto termina sem decisão e o impostor escapa',async(t)=>{
  let now=Date.parse('2026-12-03T12:00:00Z');
  t.mock.method(Date,'now',()=>now);
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
  await api('start',{number:0,voteSeconds:30},members[0].token);
  const open=await api('open-vote',{number:1},members[0].token);
  assert.equal(open.timer.remaining,30000);
  now+=31000;
  const end=await api('state',{},members[1].token);
  assert.equal(end.result.election.outcome,'tie');
  assert.ok(end.scores.every(s=>s.points===(end.result.impostors.includes(s.name) ? 2 : 0)));
  // Voto que chega depois do tempo não pode parecer confirmado.
  const other=end.names.findIndex((n,i)=>i!==1);
  assert.equal((await api('vote',{number:1,pass:0,picks:[other]},members[1].token)).status,409);
});

test('figurinhas: só as do jogo entram na conversa',async()=>{
  const api=roomClient();
  const ana=await api('create',{name:'Ana'});
  for (const bad of ['../x','<svg>','nada',7,null]) assert.equal((await api('chat',{sticker:bad},ana.token)).status,400);
  const sent=await api('chat',{sticker:'lupa',text:'ignorado'},ana.token);
  assert.deepEqual(sent.chat,[{id:1,author:'Ana',sticker:'lupa'}]);
});

test('última chance: impostor achado chuta a palavra uma vez e pode roubar a vitória',async()=>{
  for (const acerta of [true,false]) {
    const api=roomClient();
    const members=[await api('create',{name:'Ana'})];
    for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
    const host=members[0].token;
    const start=await api('start',{number:0},host);
    const states=await Promise.all(members.map(m=>api('state',{},m.token)));
    const imp=states.findIndex(s=>s.card.impostor);
    const word=states.find(s=>!s.card.impostor).card.text;
    await api('open-vote',{number:1},host);
    await Promise.all(members.map((m,i)=>api('vote',{number:1,picks:[i===imp ? (imp+1)%3 : imp]},m.token)));
    const civil=members[(imp+1)%3].token, impostor=members[imp].token;
    const guess=await api('state',{},civil);
    assert.equal(guess.phase,'guess');
    assert.equal((await api('start',{number:1},host)).status,409);
    assert.deepEqual(guess.guess,{impostors:[start.names[imp]],attempts:[],canGuess:false});
    assert.ok(!guess.result && !JSON.stringify(guess).includes(word));
    assert.equal((await api('guess',{number:1,text:word},civil)).status,403);
    assert.equal((await api('state',{},impostor)).guess.canGuess,true);
    assert.equal((await api('chat',{text:word},civil)).status,400);
    const end=await api('guess',{number:1,text:acerta ? ' '+word.toUpperCase()+' ' : 'nada a ver'},impostor);
    assert.equal(end.phase,'result');
    assert.equal(end.result.election.outcome,acerta ? 'stolen' : 'crew');
    const points=Object.fromEntries(end.scores.map(s=>[s.name,s.points]));
    start.names.forEach((n,i)=>assert.equal(points[n],acerta ? (i===imp ? 2 : 0) : (i===imp ? 0 : 1)));
    assert.equal((await api('guess',{number:1,text:word},impostor)).status,409);
  }
});

test('última chance: anfitrião encerra e o impostor que sai não trava',async()=>{
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio','Dani']) members.push(await api('join',{name}));
  const host=members[0].token;
  await api('start',{number:0},host);
  const states=await Promise.all(members.map(m=>api('state',{},m.token)));
  const imp=states.findIndex(s=>s.card.impostor);
  await api('open-vote',{number:1},host);
  await Promise.all(members.map((m,i)=>api('vote',{number:1,picks:[i===imp ? (imp+1)%4 : imp]},m.token)));
  assert.equal((await api('state',{},host)).phase,'guess');
  if (imp===0) {
    assert.equal((await api('leave',{},host)).left,true);
    assert.equal((await api('state',{},members[1].token)).phase,'result');
  } else {
    assert.equal((await api('end-guess',{number:1},members[imp].token)).status,403);
    assert.equal((await api('end-guess',{number:1},host)).phase,'result');
  }
});

test('última chance: votação revela quando o último impostor já saiu',async()=>{
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
  const host=members[0].token;
  await api('start',{number:0},host);
  const states=await Promise.all(members.map(member=>api('state',{},member.token)));
  const imp=states.findIndex(state=>state.card.impostor);
  await api('open-vote',{number:1},host);
  await api('leave',{},members[imp].token);
  const active=members.filter((_,i)=>i!==imp);
  await api('vote',{number:1,picks:[imp]},active[0].token);
  const end=await api('vote',{number:1,picks:[imp]},active[1].token);
  assert.equal(end.phase,'result');
  assert.equal(end.result.election.outcome,'crew');
  assert.deepEqual(end.result.guesses,[]);
});

test('mais uma volta de pistas: só depois de todos escreverem, só o anfitrião e no máximo três voltas',async()=>{
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
  const start=await api('start',{number:0},members[0].token);
  const order=k=>(start.names.indexOf(start.starter)+k)%3;
  const byName=name=>members[start.names.indexOf(name)];
  assert.equal((await api('more-clues',{number:1,lap:1},members[0].token)).status,409);
  const writeLap=async(lap)=>{
    for (let k=0;k<3;k++) {
      const who=members[order(k)];
      const res=await api('clue',{number:1,text:'pista'+lap+k},who.token);
      assert.equal(res.status,200);
    }
  };
  await writeLap(1);
  const done=await api('state',{},members[0].token);
  assert.equal(done.turn,-1);
  assert.equal(done.lap,1);
  const guest=members.find((m,i)=>i!==0);
  assert.equal((await api('more-clues',{number:1,lap:1},guest.token)).status,403);
  const second=await api('more-clues',{number:1,lap:1},members[0].token);
  assert.equal(second.lap,2);
  assert.equal(second.turn,order(0));
  assert.equal((await api('more-clues',{number:1,lap:1},members[0].token)).status,409);
  // Reenvio atrasado da volta 1 não vira pista da volta 2.
  const first=members[order(0)];
  assert.equal((await api('clue',{number:1,lap:1,text:'pista10'},first.token)).status,200);
  assert.equal((await api('clue',{number:1,lap:1,text:'outra'},first.token)).status,409);
  assert.equal((await api('state',{},first.token)).clues.length,3);
  await writeLap(2);
  const after=await api('state',{},byName(start.starter).token);
  assert.equal(after.clues.length,6);
  assert.deepEqual(after.clues.map(c=>c.lap),[1,1,1,2,2,2]);
  await api('more-clues',{number:1,lap:2},members[0].token);
  await writeLap(3);
  const capped=await api('more-clues',{number:1,lap:3},members[0].token);
  assert.equal(capped.status,409);
  const vote=await api('open-vote',{number:1},members[0].token);
  assert.equal(vote.phase,'voting');
});

test('modo "Só um sabe": cartas, quem sabe não escreve a palavra, os outros podem, e não há última chance',async()=>{
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio','Dani']) members.push(await api('join',{name}));
  assert.equal((await api('start',{number:0,mode:'nada'},members[0].token)).status,400);
  const start=await api('start',{number:0,mode:'one',hints:false,impostorCount:2,lastChance:true},members[0].token);
  assert.equal(start.settings.mode,'one');
  assert.equal(start.settings.hints,true);
  const states=await Promise.all(members.map(m=>api('state',{},m.token)));
  const knower=states.findIndex(s=>s.card.knows);
  assert.ok(knower>=0);
  assert.equal(states.filter(s=>s.card.knows).length,1);
  const word=states[knower].card.text;
  assert.ok(states.every((s,i)=>i===knower || (s.card.text!==word && !s.card.knows)));
  assert.equal((await api('chat',{text:'a palavra é '+word},members[knower].token)).status,400);
  const other=members.findIndex((_,i)=>i!==knower);
  assert.equal((await api('chat',{text:'seria '+word+'?'},members[other].token)).status,200);
  await api('open-vote',{number:1},members[0].token);
  const names=states[0].names;
  for (const [i,m] of members.entries()) {
    const pick=i===knower ? (knower+1)%4 : knower;
    await api('vote',{number:1,pass:0,picks:[pick]},m.token);
  }
  const end=await api('state',{},members[0].token);
  assert.equal(end.phase,'result');
  assert.equal(end.result.election.outcome,'crew');
  assert.deepEqual(end.result.impostors,[names[knower]]);
  assert.equal(end.scores.find(s=>s.name===names[knower]).points,0);
  assert.ok(end.scores.filter(s=>s.name!==names[knower]).every(s=>s.points===1));
});

const only=(word,categoryId='sports')=>[{id:'x-1',categoryId,word,hint:'Dica',difficulty:'easy'}];
test('última chance aceita outra grafia da palavra (baseball, baisebol)',async()=>{
  for (const [text,hit] of [['baseball',true],['baisebol',true],['Futebol',false]]) {
    const api=roomClient(localDatabase(),only('Beisebol'));
    const members=[await api('create',{name:'Ana'})];
    for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
    await api('start',{number:0,categories:['sports'],levels:['easy']},members[0].token);
    const states=await Promise.all(members.map(m=>api('state',{},m.token)));
    const imp=states.findIndex(s=>s.card.impostor);
    await api('open-vote',{number:1},members[0].token);
    await Promise.all(members.map((m,i)=>api('vote',{number:1,picks:[i===imp ? (imp+1)%3 : imp]},m.token)));
    const end=await api('guess',{number:1,text},members[imp].token);
    assert.equal(end.result.election.outcome,hit ? 'stolen' : 'crew',text);
  }
});

test('palavra curta só é barrada inteira: "jogo" passa quando a palavra é Jó',async()=>{
  assert.equal(containsSecret('meu jogo favorito','Jó'),false);
  assert.equal(containsSecret('é o jó!','Jó'),true);
  assert.equal(containsSecret('uma geladeira nova','Geladeira'),true);
  for (const [text,word] of [['jó2','Jó'],['5jó','Jó'],['ave maria','Ave-Maria'],['saopaulo','São Paulo'],['são-paulo','São Paulo']]) assert.equal(containsSecret(text,word),true,text);
  for (const [text,word] of [['vou vê-lo','Ló'],['meu jogo','Jó']]) assert.equal(containsSecret(text,word),false,text);
  const api=roomClient(localDatabase(),only('Jó','bible'));
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
  await api('start',{number:0,categories:['bible'],levels:['easy']},members[0].token);
  const states=await Promise.all(members.map(m=>api('state',{},m.token)));
  const civil=members[states.findIndex(s=>!s.card.impostor)].token;
  assert.equal((await api('chat',{text:'que jogo bom'},civil)).status,200);
  await new Promise(resolve=>setTimeout(resolve,850));
  assert.equal((await api('chat',{text:'é Jó'},civil)).status,400);
});

test('placar fica com a pessoa: quem entra com o mesmo apelido começa do zero',async()=>{
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
  const host=members[0].token;
  await api('start',{number:0,lastChance:false},host);
  const states=await Promise.all(members.map(m=>api('state',{},m.token)));
  const imp=states.findIndex(s=>s.card.impostor);
  await api('open-vote',{number:1},host);
  await Promise.all(members.map((m,i)=>api('vote',{number:1,picks:[i===imp ? (imp+1)%3 : imp]},m.token)));
  const biaPoints=imp===1 ? 0 : 1;
  await api('leave',{},members[1].token);
  await api('join',{name:'Bia'});
  const scores=(await api('state',{},host)).scores;
  assert.equal(scores.find(s=>s.name==='Bia (saiu)').points,biaPoints);
  assert.equal(scores.find(s=>s.name==='Bia'),undefined);
});

test('reenvio de voto depois que alguém sai continua valendo como repetição',async()=>{
  const api=roomClient();
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio','Dani','Edu']) members.push(await api('join',{name}));
  const host=members[0].token;
  await api('start',{number:0,lastChance:false},host);
  await api('open-vote',{number:1},host);
  await api('leave',{},members[1].token);
  const picks=i=>[i===2 ? 3 : 2];
  for (const i of [0,2,3,4]) await api('vote',{number:1,picks:picks(i)},members[i].token);
  assert.equal((await api('state',{},host)).phase==='voting',false);
  for (const i of [0,2,3,4]) assert.equal((await api('vote',{number:1,picks:picks(i)},members[i].token)).status,200);
});

test('criar sala respeita o limite de frequência e pedido grande é recusado antes de ler',async()=>{
  const db=localDatabase();
  const make=(headers={})=>new Request('http://localhost/api/sala',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({action:'create',name:'Ana'})});
  assert.equal((await handleRoom(make(),db,entries,{allowCreate:async()=>false})).status,429);
  assert.equal((await handleRoom(make(),db,entries,{allowCreate:async()=>true})).status,200);
  assert.equal((await handleRoom(make({'Content-Length':'5000'}),db,entries)).status,413);
});

test('placar antigo [apelido, pontos] passa para o id sem duplicar e "(saiu)" não vale como apelido',async()=>{
  const db=localDatabase(), api=roomClient(db);
  const members=[await api('create',{name:'Ana'})];
  for (const name of ['Bia','Caio']) members.push(await api('join',{name}));
  assert.equal((await api('join',{name:'Edu (saiu)'})).status,400);
  const code=members[0].code;
  const row=db.prepare('SELECT data FROM rooms WHERE code=?').bind(code).first();
  const room=JSON.parse(row.data);
  room.scores=[['Ana',3],['Bia',2],['Caio',1]];
  db.prepare('UPDATE rooms SET data=? WHERE code=?').bind(JSON.stringify(room),code).run();
  const host=members[0].token;
  await api('start',{number:0,lastChance:false},host);
  const states=await Promise.all(members.map(m=>api('state',{},m.token)));
  const imp=states.findIndex(s=>s.card.impostor);
  await api('open-vote',{number:1},host);
  await Promise.all(members.map((m,i)=>api('vote',{number:1,picks:[i===imp ? (imp+1)%3 : imp]},m.token)));
  const scores=(await api('state',{},host)).scores;
  assert.equal(scores.length,3);
  const base={Ana:3,Bia:2,Caio:1};
  for (const [i,name] of states[0].names.entries()) assert.equal(scores.find(s=>s.name===name).points,base[name]+(i===imp ? 0 : 1));
});
