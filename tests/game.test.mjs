import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sameWord, createRound, roleFor, advanceRound, eligibleEntries, normalize, validRound, parseBackup, makeBackup, playerNames, randomIndex, migrateRound, impostorLimit, scoreRound, ranking, cleanScores } from '../dist/game.js';
const entries = (await Promise.all(['bible','catholic','general'].map(name => readFile(new URL(`../dist/${name}.json`, import.meta.url), 'utf8').then(JSON.parse)))).flat();
const base = { entries, categories:['bible'], levels:['easy','medium'], names:['Ana','Bia','Caio'], hints:true };

test('980 distinct original entries meet all category and difficulty targets', () => {
  assert.equal(entries.length,980);
  assert.equal(new Set(entries.map(e => e.id)).size,980);
  assert.equal(new Set(entries.map(e => normalize(e.word))).size,980);
  for (const [category, count] of Object.entries({bible:220,saints:60,mass:60,mary:60,community:60,animals:60,food:60,objects:60,jobs:60,places:60,screen:60,sports:60,brazil:60,christmas:40})) {
    const set = entries.filter(e => e.categoryId === category);
    assert.equal(set.length,count,category);
    for (const level of ['easy','medium','hard']) assert.ok(set.some(e => e.difficulty === level), `${category}: ${level}`);
  }
  for (const entry of entries) {
    assert.ok(entry.word.length >= 2 && entry.word.length <= 80,entry.id);
    assert.ok(entry.hint.length >= 2 && entry.hint.length <= 120,entry.id);
    assert.ok(!normalize(entry.word).includes(normalize(entry.hint)),entry.id);
    assert.ok(!normalize(entry.hint).includes(normalize(entry.word)),entry.id);
    if (['bible','saints','mass','mary','community'].includes(entry.categoryId)) assert.ok(entry.reference,entry.id);
  }
});
test('exactly one impostor, all civilians receive same secret, with 3 or 15 players', () => {
  for (const count of [3,15]) for (let impostor=0;impostor<count;impostor++) {
    const picks = [0,impostor,count-1];
    const {round} = createRound({...base,names:Array.from({length:count},(_,i)=>`Pessoa ${i+1}`)}, () => picks.shift());
    assert.ok(validRound(round));
    assert.deepEqual(round.impostors,[impostor]);
    const roles = round.players.map((_,i)=>roleFor(round,i));
    assert.equal(roles.filter(r=>r.impostor).length,1);
    assert.equal(roles[impostor].text,round.hint);
    assert.ok(roles.filter(r=>!r.impostor).every(r=>r.text===round.word));
    assert.equal(round.starter,count-1);
  }
});
test('without hints the impostor never receives the secret or a clue', () => {
  const {round}=createRound({...base,hints:false},()=>0);
  assert.deepEqual(roleFor(round,round.impostors[0]),{category:null,impostor:true,text:null,impostorCount:1});
});
test('each player must see a card before discussion; restored rounds contain no reveal flag', () => {
  let {round}=createRound(base,()=>0);
  for(let i=0;i<3;i++) { assert.equal(round.cursor,i); assert.equal(round.phase,'pass'); round=advanceRound(round); }
  assert.equal(round.phase,'discussion');
  assert.equal(round.cursor,3);
  assert.throws(()=>advanceRound(round));
  const restored=JSON.parse(JSON.stringify(round));
  assert.ok(validRound(restored));
  assert.equal(restored.revealed,undefined);
  assert.equal(validRound({...round,phase:'pass'}),false);
  assert.equal(validRound({...round,impostors:[15]}),false);
  assert.equal(validRound({...round,cursor:1}),false);
});
test('history prevents repeats, survives filter changes and resets only an exhausted pool', () => {
  const pool = entries.slice(0,3);
  let usedWords=['outside this pool'];
  const selected=[];
  for(let i=0;i<3;i++) { const next=createRound({...base,entries:pool,usedWords},()=>0); usedWords=next.usedWords; selected.push(next.round.word); assert.equal(next.round.restarted,false); }
  assert.equal(new Set(selected).size,3);
  const reset=createRound({...base,entries:pool,usedWords},()=>0);
  assert.equal(reset.round.restarted,true);
  assert.deepEqual(reset.usedWords,['outside this pool',normalize(pool[0].word)]);
  const filtered = createRound({...base,entries:pool,usedWords:[normalize(pool[0].word)]},()=>0);
  assert.equal(filtered.round.word,pool[1].word);
});
test('category and level filters apply, including normalized custom duplicates', () => {
  assert.ok(eligibleEntries(entries,['saints'],['hard']).every(e=>e.categoryId==='saints'&&e.difficulty==='hard'));
  const duplicate={...entries[0],id:'custom-x',categoryId:'custom-x',word:' NOE '};
  assert.equal(eligibleEntries([entries[0],duplicate],['bible','custom-x'],['easy']).length,1);
  assert.throws(()=>createRound({...base,categories:[]}),/Nenhuma palavra/);
  assert.throws(()=>createRound({...base,levels:[]}),/Nenhuma palavra/);
});
test('player count, blank names, and duplicate names have predictable behavior', () => {
  assert.deepEqual(playerNames(['','  Ana  ','']),['Jogador 1','Ana','Jogador 3']);
  assert.throws(()=>playerNames(['Ána','ana','Bia']),/nomes diferentes/);
  assert.deepEqual(playerNames(['','Jogador 1','Ana']),['Jogador 2','Jogador 1','Ana']);
  assert.deepEqual(playerNames(['','Bia','','jogador 3']),['Jogador 1','Bia','Jogador 4','jogador 3']);
  assert.throws(()=>playerNames(['A','B']),/3 a 15/);
  assert.throws(()=>playerNames(Array(16).fill('')),/3 a 15/);
});
test('custom backups round-trip safely and reject corrupted entries without partial imports', () => {
  const raw={format:'impostor-da-jornada',version:1,categories:[{name:'Nossa turma',entries:[{word:'Acampamento',hint:'Convivência',difficulty:'easy'}]}]};
  let n=0;
  const imported=parseBackup(raw,()=>String(++n));
  assert.deepEqual(makeBackup(imported),raw);
  assert.notEqual(imported[0].id,imported[0].entries[0].id);
  assert.throws(()=>parseBackup({...raw,version:2}));
  assert.throws(()=>parseBackup({...raw,categories:[{name:'Teste',entries:[]}]}));
  assert.throws(()=>parseBackup({...raw,categories:[{name:'Teste',entries:[{word:'Segredo',hint:'O segredo',difficulty:'easy'}]}]}));
  assert.throws(()=>parseBackup({...raw,categories:[{name:'Teste',entries:[...raw.categories[0].entries,...raw.categories[0].entries]}]}));
  assert.throws(()=>parseBackup({...raw,categories:[...raw.categories,...raw.categories]}));
  assert.throws(()=>parseBackup(null));
  assert.deepEqual(parseBackup({...raw,categories:[]}),[]);
});
test('crypto index stays within bounds and rejects empty sets', () => {
  for(const length of [1,3,15,720]) for(let i=0;i<100;i++) assert.ok(randomIndex(length)>=0&&randomIndex(length)<length);
  assert.throws(()=>randomIndex(0));
});
test('offline manifest covers every required local file', async () => {
  const sw=await readFile(new URL('../dist/sw.js',import.meta.url),'utf8');
  const files=Array.from(sw.matchAll(/'\.\/([^']*)'/g),m=>m[1]).filter(Boolean);
  for(const file of files) assert.ok((await readFile(new URL(`../dist/${file}`,import.meta.url))).length,file);
  const manifest=JSON.parse(await readFile(new URL('../dist/manifest.webmanifest',import.meta.url),'utf8'));
  assert.equal(manifest.display,'standalone');
  for(const icon of manifest.icons) assert.ok((await readFile(new URL(`../dist/${icon.src}`,import.meta.url))).length);
});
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

test('modo "Só um sabe": só uma pessoa recebe a palavra, as outras recebem a dica, sempre com um só e com dica', () => {
  const entries = [{ id: 'x', word: 'Arca de Noé', hint: 'Dilúvio', categoryId: 'bible', difficulty: 'easy' }];
  const { round } = createRound({ entries, categories: ['bible'], levels: ['easy'], names: ['Ana', 'Bia', 'Caio', 'Dani', 'Edu', 'Fê', 'Gabi'], hints: false, impostorCount: 2, mode: 'one' });
  assert.equal(round.mode, 'one');
  assert.equal(round.impostors.length, 1);
  assert.equal(round.hints, true);
  const roles = round.players.map((_, i) => roleFor(round, i));
  assert.deepEqual(roles.filter(r => r.knows).map(r => r.text), ['Arca de Noé']);
  assert.ok(roles.filter(r => !r.knows).every(r => r.text === 'Dilúvio' && r.mode === 'one' && !r.impostor));
  assert.ok(validRound(round));
  assert.ok(!validRound({ ...round, mode: 'outro' }));
  assert.ok(!validRound({ ...round, lap: 4 }));
  assert.throws(() => createRound({ entries, categories: ['bible'], levels: ['easy'], names: ['Ana', 'Bia', 'Caio'], hints: true, mode: 'x' }), /Modo/);
});

test('chute tolerante: aceita grafias parecidas e não confunde palavras do baralho', () => {
  const words = entries.map(e => e.word);
  for (const [guess, word] of [['baisebol','Beisebol'],['baseball','Beisebol'],['geladiera','Geladeira'],['chicara','Xícara'],[' XÍCARA ','Xícara'],['terso','Terço'],['bensao','Bênção'],['Gatos','Gato'],['Leoes','Leão']])
    assert.equal(sameWord(guess, word, words), true, guess + ' × ' + word);
  for (const [guess, word] of [['Padre','Pedro'],['Marta','Maria'],['Pai','Pão'],['Jó','Ló'],['Eva','Ave'],['Moisés','Messias'],['','Pão'],
    ['cozinha','Coxinha'],['salmão','Salomão'],['carneiro','Carteiro'],['carteira','Carteiro'],['areia','Arraia'],['banquete','Basquete'],['conselho','Concílio'],
    ['claridade','Caridade'],['elogio','Relógio'],['cachoeira','Capoeira'],['vencedor','Vendedor'],['gravado','Gramado'],['miranda','Ciranda'],['enquanto','Encanto'],
    ['monteiro','Mosteiro'],['quem','Caim'],['saara','Sara'],['contar','Cantor'],['cantar','Cantor'],['pintar','Pintor'],['crismo','Crisma'],['vale','WALL-E']])
    assert.equal(sameWord(guess, word, words), false, guess + ' × ' + word);
  for (let i = 0; i < words.length; i++) for (let j = 0; j < words.length; j++)
    if (i !== j) assert.ok(!sameWord(words[i], words[j], words), words[i] + ' × ' + words[j]);
});

// O tema pode aparecer no nome ("Maria" em "Maria e Devoções"); a palavra inteira, não.
test('nome da categoria na carta não contém nenhuma palavra inteira dela', async () => {
  const { CATEGORIES } = await import('../dist/categories.js');
  const stop = new Set(['e','da','de','do','das','dos','a','o']);
  const parts = value => normalize(value).split(/[^a-z]+/).filter(part => part && !stop.has(part));
  for (const category of CATEGORIES) {
    const name = parts(category.cardName || category.name);
    for (const entry of entries.filter(e => e.categoryId === category.id))
      assert.ok(!parts(entry.word).every(part => name.includes(part)), category.id + ': ' + entry.word);
  }
});
