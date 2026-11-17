import test from 'node:test';
import assert from 'node:assert/strict';
import {createRound,normalize,pickBalanced,eligibleEntries} from '../dist/game.js';
import {defaultState,recoverState,currentGroup,currentEncounter,syncGroup,selectGroup,addGroup,removePlayer,startEncounter,attachRound,recordOutcome,undoScore,canUndoRound,makeBackup,readBackup,importCategories,scoresByName,MAX_BACKUP_BYTES,LEGACY_KEY} from '../dist/state.js';
import {Repository,memoryAdapter} from '../dist/storage.js';
import {updateAvailable} from '../dist/pwa.js';
const entries=[{id:'bible-1',categoryId:'bible',word:'Noé',hint:'Embarcação',difficulty:'easy',reference:'Gn 6–9'},{id:'animals-1',categoryId:'animals',word:'Gato',hint:'Caixa',difficulty:'easy'}];
function prepared(count=3){const state=defaultState();state.names=Array.from({length:count},(_,i)=>`Pessoa ${i+1}`);state.scoring=true;syncGroup(state);return state;}
function resultRound(state,count=1){const {round}=createRound({entries,categories:['bible'],levels:['easy'],names:state.names,hints:true,impostorCount:count},()=>0);state.round=attachRound(state,{...round,cursor:state.names.length,phase:'result'},entries[0]);return state.round;}
test('partial legacy recovery preserves names, scores, history and valid categories',()=>{
  const raw={version:1,names:['Ana','Bia','Caio'],scores:{Ana:9,Antigo:4},usedWords:['noe'],totalRounds:8,categories:['bible'],levels:['easy'],customCategories:[{id:'custom-good',name:'Memórias',entries:[{id:'custom-good-1',word:'Acampamento',hint:'Convivência',difficulty:'easy'}]},{id:'custom-bad',name:'Erro',entries:[{word:'Palavra',hint:'',difficulty:'easy'}]}]};
  const before=JSON.stringify(raw),{state,issues}=recoverState(raw);
  assert.deepEqual(state.names,['Ana','Bia','Caio']);assert.equal(scoresByName(state).Ana,9);assert.ok(Object.values(currentEncounter(state).scores).includes(4));assert.deepEqual(state.usedWords,['noe']);assert.equal(state.totalRounds,8);assert.equal(state.customCategories.length,1);assert.ok(issues.length);assert.ok(state.quarantine.length);assert.equal(JSON.stringify(raw),before);
});
test('both old round formats migrate without changing secret or roles',()=>{
  const {round}=createRound({entries,categories:['bible'],levels:['easy'],names:['Ana','Bia','Caio'],hints:false},()=>0);
  for(const legacy of [round,(()=>{const {impostors,...rest}=round;return {...rest,impostor:impostors[0]};})()]){
    const {state}=recoverState({version:1,names:['Ana','Bia','Caio'],scoring:true,round:legacy});
    assert.equal(state.round.word,'Noé');assert.equal(state.round.hints,false);assert.deepEqual(state.round.impostors,[0]);assert.equal(state.round.playerIds.length,3);assert.equal(state.round.rule,'legacy-manual');assert.equal(state.round.scoringEnabled,true);
  }
});
test('participant IDs and points survive a rename and a removed slot',()=>{
  const state=prepared(4),ids=[...currentGroup(state).roster];resultRound(state);recordOutcome(state,'crew');
  state.names[1]='Beatriz';syncGroup(state);assert.equal(currentGroup(state).roster[1],ids[1]);assert.equal(scoresByName(state).Beatriz,1);
  removePlayer(state,0);assert.deepEqual(currentGroup(state).roster,ids.slice(1));assert.equal(scoresByName(state).Beatriz,1);
});
test('new encounters archive points and keep words/categories; groups keep separate rosters and scores',()=>{
  const state=prepared(),firstGroup=state.groupId;state.usedWords=['noe'];resultRound(state);recordOutcome(state,'crew');const oldEncounter=currentEncounter(state).id;
  startEncounter(state,'Segundo encontro');assert.notEqual(currentEncounter(state).id,oldEncounter);assert.deepEqual(currentEncounter(state).scores,{});assert.deepEqual(state.usedWords,['noe']);assert.equal(currentGroup(state).encounters[0].scores[currentGroup(state).roster[1]],1);
  addGroup(state,'Família');assert.equal(state.names.length,3);assert.deepEqual(currentEncounter(state).scores,{});selectGroup(state,firstGroup);assert.deepEqual(state.names,['Pessoa 1','Pessoa 2','Pessoa 3']);assert.equal(currentGroup(state).encounters.length,2);
});
test('two impostors win together; scores and undo are exactly once',()=>{
  const state=prepared(7),round=resultRound(state,2);assert.equal(round.rule,'all-impostors');assert.equal(round.scoringEnabled,true);
  state.scoring=false;recordOutcome(state,'impostor');const scores=currentEncounter(state).scores;
  round.playerIds.forEach((id,index)=>assert.equal(scores[id],round.impostors.includes(index)?2:0));
  assert.throws(()=>recordOutcome(state,'crew'));undoScore(state);assert.equal(state.round.outcome,null);assert.ok(Object.values(scores).every(value=>value===0));assert.throws(()=>undoScore(state));
  recordOutcome(state,'crew');round.playerIds.forEach((id,index)=>assert.equal(currentEncounter(state).scores[id],round.impostors.includes(index)?0:1));
});
test('v2 full backup preserves drafts, ratings, IDs, round and encounter score after restore',()=>{
  const state=prepared(7);resultRound(state,2);recordOutcome(state,'crew');state.hiddenWords=['gato'];state.feedback['bible-1']={rating:'good',word:'Noé',updatedAt:new Date().toISOString()};
  state.editorDraft={id:'custom-draft',name:'Retiro',entries:[],isNew:true,form:{word:'Barraca',hint:'',difficulty:'easy'},editIndex:-1};syncGroup(state);
  const restored=readBackup(JSON.stringify(makeBackup(state,'full'))).state;
  assert.deepEqual(restored.groups,state.groups);assert.deepEqual(restored.round,state.round);assert.deepEqual(restored.editorDraft,state.editorDraft);assert.deepEqual(restored.hiddenWords,['gato']);assert.equal(restored.feedback['bible-1'].rating,'good');
});
test('malformed full backups reject before any application data can change',()=>{
  const state=prepared(),before=JSON.stringify(state);
  const negative=makeBackup(state);negative.state.groups[0].encounters[0].scores[currentGroup(state).roster[0]]=-1;assert.throws(()=>readBackup(negative));
  const dangling=makeBackup(state);dangling.state.groups[0].roster[0]='missing';assert.throws(()=>readBackup(dangling));
  const format=makeBackup(state);format.version=999;assert.throws(()=>readBackup(format));
  assert.throws(()=>readBackup('{'));assert.throws(()=>readBackup('x'.repeat(MAX_BACKUP_BYTES+1)));assert.equal(JSON.stringify(state),before);
});
test('category import supports legacy and adding with distinct names; failures are atomic',()=>{
  const legacy={format:'impostor-da-jornada',version:1,categories:[{name:'Turma',entries:[{word:'Acampamento',hint:'Convivência',difficulty:'easy'}]}]};
  const state=defaultState(),parsed=readBackup(legacy);importCategories(state,parsed.categories,'add');importCategories(state,readBackup(legacy).categories,'add');assert.deepEqual(state.customCategories.map(c=>c.name),['Turma','Turma (importada 2)']);
  const own=readBackup(JSON.stringify(makeBackup(state,'categories')));assert.equal(own.categories.length,2);
  const before=JSON.stringify(state);assert.throws(()=>importCategories(state,Array.from({length:31},()=>parsed.categories[0]),'replace'));assert.equal(JSON.stringify(state),before);
});
test('the former 4 MB edge case now exports and imports all 15000 category entries',()=>{
  const state=defaultState();state.customCategories=Array.from({length:30},(_,i)=>({id:`custom-${i}`,name:`Categoria ${i}`,entries:Array.from({length:500},(_,j)=>({id:`custom-${i}-${j}`,categoryId:`custom-${i}`,word:`Palavra ${i}-${j} `+'a'.repeat(60),hint:'Pista '+'b'.repeat(105),difficulty:'medium'}))}));
  const text=JSON.stringify(makeBackup(state,'categories'));assert.ok(Buffer.byteLength(text)>2*1024*1024);assert.ok(Buffer.byteLength(text)<MAX_BACKUP_BYTES);const restored=readBackup(text);assert.equal(restored.categories.length,30);assert.equal(restored.categories.flatMap(c=>c.entries).length,15000);
});
test('repository leaves legacy storage untouched, keeps last good copy and handles write failure',async()=>{
  const adapter=memoryAdapter(),legacy=JSON.stringify({version:1,names:['Ana','Bia','Caio'],scores:{Ana:3}});let writes=0;
  const repository=new Repository(adapter,{legacyStorage:{getItem:key=>key===LEGACY_KEY?legacy:null,setItem(){writes++;}}});
  const {state}=await repository.load();await repository.save(state);state.totalRounds=9;await repository.save(state);
  let records=await adapter.read();assert.equal(records.current.state.totalRounds,9);assert.equal(records.lastGood.state.totalRounds,0);assert.equal(writes,0);
  const failure=new Repository({read:adapter.read,async write(){throw new Error('QuotaExceededError');}},{legacyStorage:null});await failure.load();state.totalRounds=10;await assert.rejects(()=>failure.save(state));records=await adapter.read();assert.equal(records.current.state.totalRounds,9);assert.equal(failure.pending,0);
});
test('stale tabs cannot overwrite newer snapshots',async()=>{
  const adapter=memoryAdapter(),first=new Repository(adapter,{legacyStorage:null}),second=new Repository(adapter,{legacyStorage:null});
  const a=(await first.load()).state,b=(await second.load()).state;a.totalRounds=10;b.totalRounds=2;await first.save(a);await assert.rejects(()=>second.save(b),error=>error.code==='STALE');assert.equal((await adapter.read()).current.state.totalRounds,10);
});
test('queued snapshots write in order and do not retain mutable caller references',async()=>{
  const adapter=memoryAdapter(),repository=new Repository(adapter,{legacyStorage:null});const {state}=await repository.load();state.totalRounds=1;const first=repository.save(state);state.totalRounds=2;const second=repository.save(state);state.totalRounds=100;await Promise.all([first,second]);await repository.flush();assert.equal((await adapter.read()).current.state.totalRounds,2);assert.equal(repository.pending,0);
});
test('balanced category selection and hidden words respect remaining global history',()=>{
  const large=Array.from({length:100},(_,i)=>({...entries[0],id:`b-${i}`,word:`Palavra ${i}`})),pool=[...large,entries[1]],options={entries:pool,categories:['bible','animals'],levels:['easy'],names:['A','B','C'],hints:true,categoryMix:'balanced'};
  const picks=[1,0,0,0],round=createRound(options,()=>picks.shift()).round;assert.equal(round.entryId,'animals-1');
  const filtered=eligibleEntries(pool,options.categories,options.levels,['gato']);assert.equal(filtered.length,100);
  const consumed=large.map(e=>normalize(e.word));const next=createRound({...options,usedWords:consumed},()=>0);assert.equal(next.round.entryId,'animals-1');assert.equal(next.round.restarted,false);
});
test('soft role balancing keeps everyone eligible and picks distinct players',()=>{
  const history=Array.from({length:10},()=>[0]);const lastTicket=length=>length-1;
  assert.deepEqual(pickBalanced(2,7,history,lastTicket),[5,6]);assert.deepEqual(pickBalanced(1,7,history,()=>0),[0]);
});
test('an update button depends on an actual waiting worker, never a stale flag',()=>{
  assert.equal(updateAvailable(null),false);assert.equal(updateAvailable({waiting:null,active:{}}),false);assert.equal(updateAvailable({waiting:{}}),true);
});


test('only the scored current round offers undo, including migrated results',()=>{
  const state=prepared();resultRound(state);assert.equal(canUndoRound(state),false);
  recordOutcome(state,'crew');assert.equal(canUndoRound(state),true);
  state.round.id='legacy-result';assert.equal(canUndoRound(state),false);
  state.round.id=currentEncounter(state).events.at(-1).roundId;undoScore(state);assert.equal(canUndoRound(state),false);
});

test('a damaged group recovers from last good without replacing that backup during repair',async()=>{
  const good=prepared(7);resultRound(good,2);recordOutcome(good,'crew');syncGroup(good);
  const damaged=structuredClone(good);damaged.groups[0].roster=['missing'];damaged.totalRounds=12;
  let written,options;
  const adapter={async read(){return {current:{state:damaged,revision:8},lastGood:{state:good,revision:7}};},async write(state,revision,flags){assert.equal(revision,8);written=state;options=flags;return 9;}};
  const repository=new Repository(adapter,{legacyStorage:null}),recovered=await repository.load();
  assert.deepEqual(recovered.state.groups,good.groups);assert.equal(recovered.state.totalRounds,12);assert.ok(recovered.state.quarantine.some(item=>item.section==='group'));
  assert.deepEqual(recovered.state.round.playerIds,good.round.playerIds);assert.ok(recovered.issues.length);
  await repository.save(recovered.state);assert.equal(options.preserveBackup,true);assert.deepEqual(written.groups,good.groups);assert.equal(repository.recovering,false);
});
