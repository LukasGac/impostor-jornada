import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRound, roleFor, advanceRound, eligibleEntries, normalize, validRound, parseBackup, makeBackup, playerNames, randomIndex } from '../dist/game.js';
const entries = (await Promise.all(['bible','catholic','general'].map(name => readFile(new URL(`../dist/${name}.json`, import.meta.url), 'utf8').then(JSON.parse)))).flat();
const base = { entries, categories:['bible'], levels:['easy','medium'], names:['Ana','Bia','Caio'], hints:true };

test('720 distinct original entries meet all category and difficulty targets', () => {
  assert.equal(entries.length,720);
  assert.equal(new Set(entries.map(e => e.id)).size,720);
  assert.equal(new Set(entries.map(e => normalize(e.word))).size,720);
  for (const [category, count] of Object.entries({bible:200,saints:50,mass:50,mary:50,community:50,animals:40,food:40,objects:40,jobs:40,places:40,screen:40,sports:40,brazil:40})) {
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
    const roles = round.players.map((_,i)=>roleFor(round,i));
    assert.equal(roles.filter(r=>r.impostor).length,1);
    assert.equal(roles[impostor].text,round.hint);
    assert.ok(roles.filter(r=>!r.impostor).every(r=>r.text===round.word));
    assert.equal(round.starter,count-1);
  }
});
test('without hints the impostor never receives the secret or a clue', () => {
  const {round}=createRound({...base,hints:false},()=>0);
  assert.deepEqual(roleFor(round,round.impostor),{impostor:true,text:null});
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
  assert.equal(validRound({...round,impostor:15}),false);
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
