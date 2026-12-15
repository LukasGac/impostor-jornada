import { LEVELS, normalize, playerNames, validateEntry, migrateRound, validRound, cleanScores, parseBackup as parseLegacyBackup } from './game.js';

export const LEGACY_KEY = 'impostor-jornada-v1';
export const MAX_BACKUP_BYTES = 16 * 1024 * 1024;
export const CATEGORY_IDS = ['bible','saints','mass','mary','community','animals','food','objects','jobs','places','screen','sports','brazil','christmas'];
export const uid = () => crypto.randomUUID();
const copy = value => structuredClone(value);
const safeId = value => typeof value === 'string' && !['__proto__','constructor','prototype'].includes(value) && /^[a-zA-Z0-9_-]{1,160}$/.test(value);
const string = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const strings = value => Array.isArray(value) ? [...new Set(value.filter(item => typeof item === 'string' && item.length <= 160))] : [];
const object = value => value && typeof value === 'object' && !Array.isArray(value);
export const settings = () => ({ categories:['bible'], levels:['easy','medium'], hints:true, impostorCount:1, mode:'classic', scoring:false, categoryMix:'balanced', balanceRoles:false, keepAwake:true });

export function newEncounter(name) {
  return { id: uid(), name: string(name, 60) || `Encontro de ${new Date().toLocaleDateString('pt-BR')}`, createdAt:new Date().toISOString(), scores:{}, events:[] };
}
export function newGroup(name = 'Jornada Jovem') {
  const members = Array.from({ length:3 }, () => ({ id:uid(), name:'' }));
  const encounter = newEncounter();
  return { id:uid(), name, members, roster:members.map(p=>p.id), encounters:[encounter], encounterId:encounter.id, roleHistory:[], preferences:settings() };
}
export function defaultState() {
  const group = newGroup();
  return { version:2, ...settings(), names:['','',''], scores:{}, groups:[group], groupId:group.id, usedWords:[], customCategories:[], round:null, totalRounds:0, feedback:{}, hiddenWords:[], editorDraft:null, quarantine:[] };
}
export const currentGroup = state => state.groups.find(group=>group.id===state.groupId) || state.groups[0];
export const currentEncounter = state => { const group=currentGroup(state); return group.encounters.find(item=>item.id===group.encounterId) || group.encounters.at(-1); };
export function scoresByName(state, round = null) {
  const group = round ? state.groups.find(g=>g.id===round.groupId) || currentGroup(state) : currentGroup(state);
  const encounter = group.encounters.find(e=>e.id===(round?.encounterId || group.encounterId)) || group.encounters.at(-1);
  if (round?.playerIds) return Object.fromEntries(round.players.map((name,index)=>[name,encounter.scores[round.playerIds[index]] || 0]));
  return Object.fromEntries(group.roster.map((id,index)=>[group.members.find(member=>member.id===id)?.name || `Jogador ${index+1}`,encounter.scores[id] || 0]));
}
export function syncGroup(state) {
  const group=currentGroup(state);
  while(group.roster.length < state.names.length) { const member={id:uid(),name:''}; group.members.push(member); group.roster.push(member.id); }
  group.roster=group.roster.slice(0,state.names.length);
  group.roster.forEach((id,index)=>{ const member=group.members.find(p=>p.id===id); if(member) member.name=String(state.names[index]).slice(0,24); });
  group.preferences=Object.fromEntries(Object.keys(settings()).map(key=>[key,copy(state[key])]));
  state.scores=scoresByName(state);
  return state;
}
export function selectGroup(state,id) {
  syncGroup(state);
  const group=state.groups.find(g=>g.id===id);
  if(!group) throw new Error('Grupo não encontrado.');
  state.groupId=id; Object.assign(state,settings(),group.preferences);
  state.names=group.roster.map(id=>group.members.find(p=>p.id===id)?.name || '');
  state.round=null; state.scores=scoresByName(state);
}
export function addGroup(state,name) {
  const label=string(name,60);
  if(label.length<2) throw new Error('Use um nome de pelo menos 2 caracteres.');
  if(state.groups.some(g=>normalize(g.name)===normalize(label))) throw new Error('Já existe um grupo com esse nome.');
  syncGroup(state); const group=newGroup(label); state.groups.push(group); selectGroup(state,group.id); return group;
}
export function removePlayer(state,index) { currentGroup(state).roster.splice(index,1); state.names.splice(index,1); syncGroup(state); }
export function startEncounter(state,name) {
  syncGroup(state); const group=currentGroup(state), encounter=newEncounter(name);
  group.encounters.push(encounter); group.encounterId=encounter.id; state.round=null; state.scores={}; return encounter;
}
export function attachRound(state, round, entry) {
  syncGroup(state); const group=currentGroup(state);
  const result={...round,id:uid(),groupId:group.id,encounterId:group.encounterId,playerIds:[...group.roster],scoringEnabled:state.scoring,rule:'all-impostors',reference:entry?.reference || ''};
  group.roleHistory.push(result.impostors.map(index=>result.playerIds[index]));
  group.roleHistory=group.roleHistory.slice(-10);
  return result;
}
export function roleHistory(state) { const group=currentGroup(state); return group.roleHistory.map(ids=>ids.map(id=>group.roster.indexOf(id)).filter(index=>index>=0)); }
export function recordOutcome(state,outcome) {
  const round=state.round;
  if(!round || round.phase!=='result' || round.outcome || !['crew','impostor'].includes(outcome)) throw new Error('Esta rodada não pode ser pontuada novamente.');
  const group=state.groups.find(g=>g.id===round.groupId), encounter=group?.encounters.find(e=>e.id===round.encounterId);
  if(!encounter || encounter.events.some(event=>event.roundId===round.id)) throw new Error('Esta rodada já foi pontuada.');
  const deltas=round.playerIds.map((id,index)=>({id,points:outcome==='crew'?(round.impostors.includes(index)?0:1):(round.impostors.includes(index)?2:0)}));
  for(const delta of deltas) encounter.scores[delta.id]=(encounter.scores[delta.id]||0)+delta.points;
  encounter.events.push({roundId:round.id,outcome,deltas,at:new Date().toISOString()});
  round.outcome=outcome; state.scores=scoresByName(state,round);
}
export function undoScore(state) {
  const encounter=currentEncounter(state), event=encounter.events.pop();
  if(!event) throw new Error('Não há pontuação para desfazer neste encontro.');
  for(const delta of event.deltas) encounter.scores[delta.id]=Math.max(0,(encounter.scores[delta.id]||0)-delta.points);
  if(state.round?.id===event.roundId) state.round.outcome=null;
  state.scores=scoresByName(state); return event;
}
export function canUndoRound(state) {
  return Boolean(state.round?.outcome && currentEncounter(state).events.at(-1)?.roundId===state.round.id);
}

function recoverCategories(raw,issues,quarantine) {
  const result=[], seen=new Set();
  if(!Array.isArray(raw)) { if(raw!==undefined) issues.push('Categorias próprias inválidas.'); return result; }
  for(const cat of raw.slice(0,30)) {
    try {
      if(!object(cat) || !string(cat.name,60) || !Array.isArray(cat.entries)) throw new Error('Categoria sem nome ou lista.');
      const id=safeId(cat.id)&&cat.id.startsWith('custom-')?cat.id:`custom-${uid()}`;
      if(seen.has(id)) throw new Error('Identificador de categoria repetido.');
      const words=new Set(), ids=new Set(), entries=[];
      for(const item of cat.entries.slice(0,500)) {
        try { const entry=validateEntry(item), key=normalize(entry.word); if(words.has(key)) throw new Error('Palavra repetida.'); words.add(key);
          let entryId=safeId(item.id)?item.id:`${id}-${uid()}`; if(ids.has(entryId)) entryId=`${id}-${uid()}`; ids.add(entryId);
          entries.push({...entry,id:entryId,categoryId:id});
        } catch(error) { issues.push(`Palavra recuperável em ${cat.name}.`); quarantine.push({section:'entry',reason:error.message,data:copy(item)}); }
      }
      if(!entries.length) throw new Error('Categoria sem palavras válidas.');
      seen.add(id); result.push({id,name:string(cat.name,60),entries});
    } catch(error) { issues.push('Uma categoria precisa de recuperação.'); quarantine.push({section:'category',reason:error.message,data:copy(cat)}); }
  }
  return result;
}
function recoverSettings(raw,target,validCategories) {
  if(!object(raw)) return;
  if(Array.isArray(raw.categories)) target.categories=strings(raw.categories).filter(id=>validCategories.includes(id));
  if(Array.isArray(raw.levels)) target.levels=strings(raw.levels).filter(level=>LEVELS.includes(level));
  for(const key of ['hints','scoring','balanceRoles','keepAwake']) if(typeof raw[key]==='boolean') target[key]=raw[key];
  target.impostorCount=raw.impostorCount===2?2:1;
  target.mode=raw.mode==='one'?'one':'classic';
  target.categoryMix=raw.categoryMix==='proportional'?'proportional':'balanced';
}
function recoverGroups(raw,issues,quarantine) {
  if(!Array.isArray(raw)) { issues.push('A lista de grupos precisa de recuperação.'); if(raw!==undefined)quarantine.push({section:'groups',data:copy(raw)}); return []; }
  const ids=new Set();
  return raw.flatMap(value=>{
    try {
      if(!object(value)||!safeId(value.id)||ids.has(value.id)||!string(value.name,60)||!Array.isArray(value.members)) throw new Error();
      const members=[], memberIds=new Set();
      for(const member of value.members) if(object(member)&&safeId(member.id)&&!memberIds.has(member.id)&&typeof member.name==='string'&&member.name.length<=24) { memberIds.add(member.id); members.push({id:member.id,name:member.name}); }
      const roster=strings(value.roster).filter(id=>memberIds.has(id)).slice(0,15);
      if(roster.length<3) throw new Error();
      const encounters=[], encounterIds=new Set();
      for(const item of Array.isArray(value.encounters)?value.encounters:[]) {
        if(!object(item)||!safeId(item.id)||encounterIds.has(item.id)) { issues.push('Um encontro inválido foi isolado.'); quarantine.push({section:'encounter',data:copy(item)}); continue; }
        const scores=Object.fromEntries(Object.entries(cleanScores(item.scores)).filter(([id])=>memberIds.has(id)));
        // IDs de participantes são maiores que nomes; validate scores separately.
        for(const [id,points] of Object.entries(object(item.scores)?item.scores:{})) if(memberIds.has(id)&&Number.isSafeInteger(points)&&points>=0) scores[id]=points;
        const events=(Array.isArray(item.events)?item.events:[]).filter(event=>object(event)&&safeId(event.roundId)&&['crew','impostor'].includes(event.outcome)&&Array.isArray(event.deltas)&&event.deltas.every(d=>memberIds.has(d.id)&&[0,1,2].includes(d.points))).map(event=>({roundId:event.roundId,outcome:event.outcome,deltas:event.deltas.map(d=>({id:d.id,points:d.points})),at:string(event.at,40)}));
        encounterIds.add(item.id); encounters.push({id:item.id,name:string(item.name,60)||'Encontro',createdAt:string(item.createdAt,40),scores,events});
      }
      if(!encounters.length) encounters.push(newEncounter());
      ids.add(value.id); return [{id:value.id,name:string(value.name,60),members,roster,encounters,encounterId:encounterIds.has(value.encounterId)?value.encounterId:encounters.at(-1).id,roleHistory:(Array.isArray(value.roleHistory)?value.roleHistory:[]).slice(-10).filter(Array.isArray).map(ids=>ids.filter(id=>memberIds.has(id))),preferences:object(value.preferences)?copy(value.preferences):settings()}];
    } catch { issues.push('Um grupo inválido foi isolado.'); quarantine.push({section:'group',data:copy(value)}); return []; }
  });
}
export function recoverState(raw) {
  const state=defaultState(), issues=[];
  if(!object(raw)) return {state,issues:raw==null?[]:['O estado anterior não pôde ser lido.']};
  state.quarantine=Array.isArray(raw.quarantine)?copy(raw.quarantine):[];
  state.customCategories=recoverCategories(raw.customCategories,issues,state.quarantine);
  const validCategories=[...CATEGORY_IDS,...state.customCategories.map(c=>c.id)];
  recoverSettings(raw,state,validCategories);
  state.usedWords=strings(raw.usedWords).map(normalize);
  state.hiddenWords=strings(raw.hiddenWords).map(normalize);
  state.totalRounds=Number.isSafeInteger(raw.totalRounds)&&raw.totalRounds>=0?raw.totalRounds:0;
  state.feedback=Object.fromEntries(Object.entries(object(raw.feedback)?raw.feedback:{}).filter(([id,value])=>safeId(id)&&object(value)&&['good','obvious','confusing','unknown'].includes(value.rating)).map(([id,value])=>[id,{rating:value.rating,word:string(value.word,80),updatedAt:string(value.updatedAt,40)}]));
  if(raw.version===2) {
    const groups=recoverGroups(raw.groups,issues,state.quarantine);
    if(groups.length) state.groups=groups;
    state.groupId=groups.some(g=>g.id===raw.groupId)?raw.groupId:state.groups[0].id;
    const group=currentGroup(state);
    const prefs=settings(); recoverSettings(group.preferences,prefs,validCategories); group.preferences=prefs;
    Object.assign(state,prefs);
    state.names=group.roster.map(id=>group.members.find(p=>p.id===id).name);
  } else {
    if(raw.version!==1) issues.push('Formato antigo ou desconhecido: recuperação parcial.');
    if(Array.isArray(raw.names)&&raw.names.length>=3&&raw.names.length<=15) state.names=raw.names.map(name=>String(name).slice(0,24));
    syncGroup(state); const group=currentGroup(state), encounter=currentEncounter(state);
    const names=state.names.map((name,index)=>name.trim()||`Jogador ${index+1}`);
    for(const [name,points] of Object.entries(cleanScores(raw.scores))) {
      let index=names.indexOf(name), member=index>=0?group.members.find(p=>p.id===group.roster[index]):null;
      if(!member) {member={id:uid(),name};group.members.push(member);}
      encounter.scores[member.id]=points;
    }
  }
  let round=migrateRound(raw.round);
  if(validRound(round)) {
    round=copy(round); const group=state.groups.find(g=>g.id===round.groupId)||currentGroup(state);
    const encounter=group.encounters.find(e=>e.id===round.encounterId)||group.encounters.find(e=>e.id===group.encounterId);
    let playerIds=Array.isArray(round.playerIds)&&round.playerIds.length===round.players.length&&round.playerIds.every(id=>group.members.some(p=>p.id===id))?round.playerIds:null;
    if(!playerIds) playerIds=round.players.map((name,index)=>{
      let member=group.members.find(p=>p.id===group.roster[index]&&(p.name.trim()||`Jogador ${index+1}`)===name)||group.members.find(p=>p.name===name);
      if(!member){member={id:uid(),name};group.members.push(member);} return member.id;
    });
    state.round={...round,id:safeId(round.id)?round.id:uid(),groupId:group.id,encounterId:encounter.id,playerIds,scoringEnabled:typeof round.scoringEnabled==='boolean'?round.scoringEnabled:state.scoring,rule:round.rule==='all-impostors'?'all-impostors':'legacy-manual',reference:string(round.reference,1000)};
  } else if(raw.round) {issues.push('A rodada inválida foi isolada.');state.quarantine.push({section:'round',data:copy(raw.round)});}
  if(object(raw.editorDraft)) {
    const d=raw.editorDraft;
    state.editorDraft={id:safeId(d.id)&&d.id.startsWith('custom-')?d.id:`custom-${uid()}`,name:string(d.name,60),isNew:d.isNew!==false,entries:[],form:{word:string(d.form?.word,80),hint:string(d.form?.hint,120),difficulty:LEVELS.includes(d.form?.difficulty)?d.form.difficulty:'medium'},editIndex:Number.isInteger(d.editIndex)?d.editIndex:-1};
    const words=new Set(); for(const item of Array.isArray(d.entries)?d.entries.slice(0,500):[])try{const e=validateEntry(item);if(words.has(normalize(e.word)))continue;words.add(normalize(e.word));state.editorDraft.entries.push({...e,id:safeId(item.id)?item.id:`${state.editorDraft.id}-${uid()}`,categoryId:state.editorDraft.id});}catch{issues.push('Uma palavra do rascunho precisa ser revista.');}
    if(state.editorDraft.editIndex>=state.editorDraft.entries.length)state.editorDraft.editIndex=-1;
  }
  state.scores=scoresByName(state);
  return {state,issues:[...new Set(issues)]};
}
export function makeBackup(state,kind='full') {
  const data={format:'impostor-da-jornada',version:2,kind,createdAt:new Date().toISOString(),...(kind==='full'?{state:copy(state)}:{categories:state.customCategories.map(({name,entries})=>({name,entries:entries.map(({word,hint,difficulty})=>({word,hint,difficulty}))}))})};
  if(new TextEncoder().encode(JSON.stringify(data)).length>MAX_BACKUP_BYTES)throw new Error('O backup excede 16 MB. Exporte as categorias separadamente.');
  return data;
}
export function readBackup(text) {
  if(new TextEncoder().encode(typeof text==='string'?text:JSON.stringify(text)).length>MAX_BACKUP_BYTES)throw new Error('O limite do backup é de 16 MB.');
  let raw;try{raw=typeof text==='string'?JSON.parse(text):text;}catch{throw new Error('O arquivo não contém um JSON válido.');}
  if(raw?.format!=='impostor-da-jornada')throw new Error('Este arquivo não é um backup do jogo.');
  if(raw.version===1)return {kind:'categories',categories:parseLegacyBackup(raw)};
  if(raw.version!==2)throw new Error('Esta versão de backup não é suportada.');
  if(raw.kind==='categories')return {kind:'categories',categories:parseLegacyBackup({...raw,version:1})};
  if(raw.kind==='full'&&raw.state?.version===2){validateFullState(raw.state);const result=recoverState(raw.state);if(result.issues.length)throw new Error('O backup completo contém registros inválidos. Nenhum dado foi alterado.');return {kind:'full',state:result.state};}
  throw new Error('Backup incompleto ou inválido.');
}
function validateFullState(state){
  const fail=()=>{throw new Error('O backup completo contém registros inválidos. Nenhum dado foi alterado.');};
  if(!Array.isArray(state.groups)||!state.groups.length||!Array.isArray(state.customCategories)||state.customCategories.length>30)fail();
  const groupIds=new Set();
  for(const group of state.groups){
    if(!object(group)||!safeId(group.id)||groupIds.has(group.id)||typeof group.name!=='string'||group.name.trim().length<2||group.name.length>60||!Array.isArray(group.members)||!Array.isArray(group.roster)||group.roster.length<3||group.roster.length>15||!Array.isArray(group.encounters)||!group.encounters.length)fail();
    groupIds.add(group.id);const memberIds=new Set();
    for(const member of group.members){if(!safeId(member?.id)||memberIds.has(member.id)||typeof member.name!=='string'||member.name.length>24)fail();memberIds.add(member.id);}
    if(new Set(group.roster).size!==group.roster.length||group.roster.some(id=>!memberIds.has(id)))fail();
    const encounters=new Set();for(const encounter of group.encounters){
      if(!safeId(encounter?.id)||encounters.has(encounter.id)||!object(encounter.scores)||!Array.isArray(encounter.events))fail();encounters.add(encounter.id);
      if(Object.entries(encounter.scores).some(([id,points])=>!memberIds.has(id)||!Number.isSafeInteger(points)||points<0))fail();
      const rounds=new Set();for(const event of encounter.events){if(!safeId(event?.roundId)||rounds.has(event.roundId)||!['crew','impostor'].includes(event.outcome)||!Array.isArray(event.deltas)||event.deltas.some(d=>!memberIds.has(d?.id)||![0,1,2].includes(d.points)))fail();rounds.add(event.roundId);}
    }
    if(!encounters.has(group.encounterId))fail();
  }
  if(!groupIds.has(state.groupId))fail();
  const categories=new Set();for(const cat of state.customCategories){if(!safeId(cat?.id)||!cat.id.startsWith('custom-')||categories.has(cat.id)||typeof cat.name!=='string'||cat.name.trim().length<2||cat.name.length>60||!Array.isArray(cat.entries)||!cat.entries.length||cat.entries.length>500)fail();categories.add(cat.id);const words=new Set();for(const entry of cat.entries){const clean=validateEntry(entry);if(words.has(normalize(clean.word)))fail();words.add(normalize(clean.word));}}
  for(const key of ['usedWords','hiddenWords'])if(!Array.isArray(state[key])||state[key].some(word=>typeof word!=='string'||word.length>160))fail();
  if(state.round){const round=state.round,group=state.groups.find(g=>g.id===round.groupId);if(!validRound(round)||!safeId(round.id)||!group||!group.encounters.some(e=>e.id===round.encounterId)||!Array.isArray(round.playerIds)||round.playerIds.length!==round.players.length||new Set(round.playerIds).size!==round.playerIds.length||round.playerIds.some(id=>!group.members.some(m=>m.id===id)))fail();}
}
export function importCategories(state,categories,mode) {
  const target=mode==='replace'?[]:copy(state.customCategories);
  if(target.length+categories.length>30)throw new Error('O limite é de 30 categorias próprias.');
  for(const input of categories){const cat=copy(input);let name=cat.name,n=2;while(target.some(c=>normalize(c.name)===normalize(name)))name=`${cat.name.slice(0,43)} (importada ${n++})`;cat.name=name;target.push(cat);}
  state.customCategories=target;
  state.categories=state.categories.filter(id=>CATEGORY_IDS.includes(id)||state.customCategories.some(c=>c.id===id));
}
