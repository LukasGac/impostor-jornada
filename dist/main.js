import { LEVELS,MAX_LAPS,normalize,playerNames,eligibleEntries,createRound,advanceRound,impostorLimit,validateEntry } from './game.js';
import { currentGroup,currentEncounter,syncGroup,selectGroup,addGroup,removePlayer,startEncounter,attachRound,roleHistory,recordOutcome,undoScore,makeBackup,readBackup,importCategories,MAX_BACKUP_BYTES } from './state.js';
import { createRepository } from './storage.js';
import { createPwa,createWakeLock } from './pwa.js';
import { renderView } from './views.js';
import { escapeHtml as e,scoreView } from './views-extra.js';

import { CATEGORIES } from './categories.js';
const app=document.querySelector('#app'),modal=document.querySelector('#modal');
let initialized=false,externalConflict=false,storageIssue='',builtins=[],page='home',previousPage='home',revealed=false,draft=null,draftIndex=-1,importPreview=null;
let pwaStatus={},draftTimer,namesTimer,toastTimer,lastRenderedPage='';
const search={custom:'',entries:''};
const boot=await createRepository({onExternal:handleExternal});
const repository=boot.repository;
let state=boot.state;
storageIssue=boot.warning||boot.issues.join(' ');
draft=state.editorDraft?structuredClone(state.editorDraft):null;draftIndex=draft?.editIndex??-1;
page=state.round?'round':draft?'editor':'home';
const allEntries=()=>[...builtins,...state.customCategories.flatMap(c=>c.entries)];
const allCategories=()=>[...CATEGORIES,...state.customCategories.map(cat=>({...cat,custom:true}))];
const eligible=()=>eligibleEntries(allEntries(),state.categories,state.levels,state.hiddenWords);
const countFor=id=>allEntries().filter(entry=>entry.categoryId===id&&!state.hiddenWords.includes(normalize(entry.word))).length;
const wordCount=count=>`${count} palavra${count===1?'':'s'}`;
const activeRound=()=>Boolean(state.round&&(state.round.phase!=='result'||(state.round.scoringEnabled&&!state.round.outcome)));
const impostorsFor=()=>state.mode==='one'?1:Math.min(state.impostorCount,impostorLimit(state.names.length));
const resolvedNames=()=>{try{return playerNames(state.names);}catch{return [];}};
const canUpdate=()=>initialized&&!activeRound()&&page!=='editor'&&!draftTimer&&!namesTimer&&!repository.pending&&!modal.open&&!externalConflict;
const pwa=createPwa({onStatus:value=>{const before=JSON.stringify([pwaStatus.ready,pwaStatus.error,pwaStatus.checking,pwaStatus.waiting]);pwaStatus=value;renderStatus();if(initialized&&page==='settings'&&before!==JSON.stringify([value.ready,value.error,value.checking,value.waiting]))render();},onError:message=>toast(message),canUpdate});
const wake=createWakeLock();

function toast(message){const node=document.querySelector('#toast');node.textContent=message;node.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{node.hidden=true;},6500);}
function renderStatus(){
  const node=document.querySelector('#offline-status');
  node.classList.toggle('available',Boolean(pwaStatus.ready));
  node.innerHTML=pwaStatus.waiting&&canUpdate()?'<button class="text-button" data-action="update">Atualizar jogo</button>':pwaStatus.checking?'Verificando…':pwaStatus.ready?'<i></i> Disponível offline':pwaStatus.error?'<button class="text-button" data-action="repair-offline">Tentar offline</button>':'Preparando offline…';
  const warning=document.querySelector('#storage-warning');
  warning.hidden=!storageIssue;warning.innerHTML=storageIssue?`<p>${e(storageIssue)}</p><div><button class="text-button" data-action="export-full">Exportar backup</button>${externalConflict?'<button class="text-button" data-action="reload-data">Reabrir dados desta aba</button>':'<button class="text-button" data-action="dismiss-warning">Entendi</button>'}</div>`:'';
}
function render(){
  if(!initialized)return;
  if(page==='round'&&!state.round)page='home';
  const samePage=lastRenderedPage===page,focused=document.activeElement?.id;
  const openDetails=samePage?Array.from(app.querySelectorAll('details')).map((node,index)=>node.open?index:-1):[];
  app.className=`app page-${page}`;
  // Troca de tela com movimento: deslizar no passo a passo, subir em cascata nas outras.
  if(!samePage&&lastRenderedPage)app.dataset.enter=enterFor(lastRenderedPage,page);else delete app.dataset.enter;
  app.innerHTML=renderView(page,{state,draft,draftIndex,revealed,builtins,e,allEntries,allCategories,eligible,countFor,wordCount,scoreboard:names=>scoreView(state,names,page==='round'?state.round:null),resolvedNames,impostorsFor,impostorLimit,search,pwaStatus,storageIssue,importPreview});
  if(samePage){const details=app.querySelectorAll('details');for(const index of openDetails)if(details[index])details[index].open=true;if(focused&&!modal.open)document.getElementById(focused)?.focus({preventScroll:true});}
  lastRenderedPage=page;
  document.querySelector('.footer').hidden=page==='round';
  document.title=page==='round'?'Sua rodada · Impostor da Jornada':'Impostor da Jornada';
  wake.set(state.keepAwake&&state.round?.phase!=='result'&&page==='round');
}
const STEPS=['home','players','themes','ready'];
function enterFor(from,to){
  const a=STEPS.indexOf(from),b=STEPS.indexOf(to);
  return a>=0&&b>=0&&(a>0||b>0)?(b>a?'forward':'back'):'rise';
}
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
// Cortina com a máscara ao começar a rodada; a tela troca quando a cortina cobre tudo.
function curtain(then){
  if(reducedMotion.matches)return then();
  const node=document.createElement('div');
  node.className='curtain';node.setAttribute('aria-hidden','true');
  node.innerHTML='<svg viewBox="0 0 64 32"><path d="M2 10Q32-8 62 10L56 26Q32 40 8 26Z" fill="currentColor"/><path d="M15 17l9 2m16 0 9-2" stroke="#f1d68f" stroke-width="4" stroke-linecap="round"/></svg>';
  document.body.append(node);
  setTimeout(then,320);
  node.addEventListener('animationend',event=>{if(event.target===node)node.remove();});
  setTimeout(()=>node.remove(),1200);
}
function go(next){
  if(page==='editor'&&draft)flushDraft();
  flushNames();
  revealed=false;page=next;render();window.scrollTo({top:0,behavior:'instant'});app.querySelector('h1')?.focus({preventScroll:true});pwa.refresh();
}
async function save(){
  if(externalConflict)return false;
  syncGroup(state);
  try{await repository.save(state);pwa.refresh();return true;}
  catch(error){storageIssue=error.code==='STALE'?'Os dados mudaram em outra aba. Exporte suas alterações antes de reabrir os dados.':'Não foi possível salvar. A rodada continua em memória; exporte um backup antes de fechar.';externalConflict=error.code==='STALE';renderStatus();return false;}
}
function persistDraft(){if(!draft)return;draft.editIndex=draftIndex;state.editorDraft=structuredClone(draft);}
function scheduleDraft(){persistDraft();clearTimeout(draftTimer);draftTimer=setTimeout(()=>{draftTimer=null;save();},300);}
function flushDraft(){clearTimeout(draftTimer);draftTimer=null;if(draft){persistDraft();save();}}
// Nomes digitados gravam após uma pausa, não a cada tecla.
function scheduleNames(){clearTimeout(namesTimer);namesTimer=setTimeout(()=>{namesTimer=null;save();},300);}
function flushNames(){if(!namesTimer)return;clearTimeout(namesTimer);namesTimer=null;save();}
function formDefaults(){return {word:'',hint:'',difficulty:'medium'};}
function newDraft(category){
  if(state.editorDraft&&state.editorDraft.id!==category?.id)return confirmAction('Há um rascunho salvo','Deseja descartá-lo para começar outra categoria?','Descartar rascunho',()=>{state.editorDraft=null;draft=null;newDraft(category);});
  draft=category?{...structuredClone(category),isNew:false,form:formDefaults(),editIndex:-1}:{id:`custom-${crypto.randomUUID()}`,name:'',entries:[],isNew:true,form:formDefaults(),editIndex:-1};
  draftIndex=-1;persistDraft();save();go('editor');
}
function confirmAction(title,message,label,action,input=null){
  if(modal.open)modal.close('cancel');
  modal.returnValue='cancel';
  document.querySelector('#modal-content').innerHTML=`<h2 id="modal-title">${e(title)}</h2><p id="modal-description">${e(message)}</p>${input?`<label for="modal-input">${e(input.label||'Nome')}</label><input id="modal-input" maxlength="60" value="${e(input.value||'')}" autocomplete="off">`:''}`;
  document.querySelector('#modal-confirm').textContent=label;
  const close=()=>{modal.removeEventListener('close',close);if(modal.returnValue==='confirm'){const value=document.querySelector('#modal-input')?.value;Promise.resolve(action(value)).catch(error=>toast(error.message));}pwa.refresh();};
  modal.addEventListener('close',close);modal.showModal();if(input)document.querySelector('#modal-input').focus();
}
modal.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.id==='modal-input'){event.preventDefault();modal.querySelector('form').requestSubmit(document.querySelector('#modal-confirm'));}});
function home(){
  const finish=()=>{state.round=null;save();go('home');};
  if(activeRound())return confirmAction('Encerrar esta rodada?','A palavra continuará no histórico. Nenhuma pontuação pendente será registrada.','Encerrar',finish);
  finish();
}
async function handleExternal(){
  if(!initialized)return;
  if(repository.pending||activeRound()||page==='editor'||draftTimer||namesTimer){externalConflict=true;storageIssue='O jogo mudou em outra aba. Exporte suas alterações antes de reabrir os dados desta aba.';conceal();renderStatus();return;}
  try{const result=await repository.load();state=result.state;draft=state.editorDraft?structuredClone(state.editorDraft):null;draftIndex=draft?.editIndex??-1;revealed=false;if(activeRound())page='round';render();toast('Dados atualizados a partir da outra aba.');}catch{storageIssue='Não foi possível sincronizar esta aba. Seus dados anteriores foram mantidos.';renderStatus();}
}
function startRound(){
  try{
    syncGroup(state);
    const result=createRound({entries:allEntries(),categories:state.categories,levels:state.levels,names:state.names,hints:state.hints,mode:state.mode==='one'?'one':'classic',usedWords:state.usedWords,number:state.totalRounds+1,impostorCount:impostorsFor(),categoryNames:Object.fromEntries(allCategories().map(cat=>[cat.id,cat.cardName||cat.name])),categoryMix:state.categoryMix,roleHistory:state.balanceRoles?roleHistory(state):null,hiddenWords:state.hiddenWords});
    state.round=attachRound(state,result.round,allEntries().find(entry=>entry.id===result.round.entryId));state.usedWords=result.usedWords;state.totalRounds++;
    save();curtain(()=>go('round'));
  }catch(error){toast(error.message);}
}
function downloadBackup(kind='full'){
  try{
    if(draft)persistDraft();
    const backup=makeBackup(state,kind),url=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));
    const anchor=document.createElement('a');anchor.href=url;anchor.download=`jornada-${kind==='full'?'completo':'categorias'}-${new Date().toISOString().slice(0,10)}.json`;document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    toast('Backup preparado. Guarde o arquivo em Arquivos no iPhone.');
  }catch(error){toast(error.message);}
}
async function replaceState(next){
  await repository.flush().catch(()=>{});const previous=state;state=next;
  if(!await save()){state=previous;render();return false;}
  draft=state.editorDraft?structuredClone(state.editorDraft):null;draftIndex=draft?.editIndex??-1;return true;
}
const mutationsAllowed=action=>!externalConflict||['export-full','reload-data','dismiss-warning','help','install','return'].includes(action);
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action]');if(!button||button.disabled||!initialized)return;
  const {action,id,index}=button.dataset,i=Number(index);
  if(!mutationsAllowed(action))return toast('Reabra os dados desta aba para continuar. Você pode exportar um backup primeiro.');
  try{
    if(action==='home')return home();
    if(action==='prepare'||action==='edit-players'){state.round=null;save();return go('players');}
    if(action==='quick-play'){try{playerNames(state.names);}catch{return go('players');}if(!eligible().length){go('themes');return toast('Nenhuma palavra disponível com esses temas. Escolha outros.');}return go('ready');}
    if(action==='bible'){state.categories=['bible'];save();return go('players');}
    if(action==='back')return go(page==='players'?'home':page==='themes'?'players':'themes');
    if(action==='help'||action==='install'){if(!['help','install'].includes(page))previousPage=page;return go(action);}
    if(action==='return')return go(previousPage);
    if(['custom','groups','settings'].includes(action))return go(action);
    if(action==='dismiss-warning'){if(!boot.warning)storageIssue='';return renderStatus();}
    if(action==='reload-data')return confirmAction('Reabrir os dados?','Alterações desta aba que não foram salvas serão substituídas. Exporte um backup se quiser guardá-las.','Reabrir',()=>location.reload());
    if(action==='add-player'&&state.names.length<15){state.names.push('');save();render();return app.querySelector(`#player-${state.names.length-1}`).focus();}
    if(action==='remove-player'&&state.names.length>3){removePlayer(state,i);save();return render();}
    if(action==='players-next'){playerNames(state.names);return go('themes');}
    if(action==='category'){state.categories=state.categories.includes(id)?state.categories.filter(value=>value!==id):[...state.categories,id];save();render();return app.querySelector(`[data-action="category"][data-id="${id}"]`)?.focus({preventScroll:true});}
    if(action==='level'){state.levels=state.levels.includes(id)?state.levels.filter(value=>value!==id):[...state.levels,id];save();render();return app.querySelector(`[data-action="level"][data-id="${id}"]`)?.focus({preventScroll:true});}
    if(action==='themes-next'&&eligible().length)return go('ready');
    if(action==='mode'){if(['classic','one'].includes(id)){state.mode=id;save();render();app.querySelector(`[data-action="mode"][data-id="${id}"]`)?.focus({preventScroll:true});}return;}
    if(action==='more-lap'){const round=state.round;if(round?.phase==='discussion'&&(round.lap||1)<MAX_LAPS){state.round={...round,lap:(round.lap||1)+1,starter:(round.starter+1)%round.players.length};save();render();app.querySelector('.starter-card')?.focus?.({preventScroll:true});}return;}
    if(action==='impostors'){if([1,2].includes(Number(id))&&Number(id)<=impostorLimit(state.names.length)){state.impostorCount=Number(id);save();render();}return;}
    if(action==='reset-scores'||action==='new-encounter')return confirmAction('Começar outro encontro?','O placar atual será guardado no histórico. Jogadores, palavras e categorias continuam.','Criar encontro',name=>{startEncounter(state,name);save();go('groups');},{label:'Nome do encontro',value:`Encontro de ${new Date().toLocaleDateString('pt-BR')}`});
    if(action==='new-group')return confirmAction('Nova turma','Crie um grupo para guardar seus participantes e encontros.','Criar grupo',name=>{addGroup(state,name);save();go('players');},{label:'Nome do grupo',value:''});
    if(action==='rename-group')return confirmAction('Nome do grupo','Participantes, encontros e pontos serão preservados.','Salvar nome',name=>{const label=name.trim();if(label.length<2)throw new Error('Use um nome de pelo menos 2 caracteres.');if(state.groups.some(g=>g.id!==state.groupId&&normalize(g.name)===normalize(label)))throw new Error('Já existe um grupo com esse nome.');currentGroup(state).name=label;save();render();},{label:'Nome do grupo',value:currentGroup(state).name});
    if(action==='select-group'){selectGroup(state,id);save();return render();}
    if(action==='undo-score')return confirmAction('Desfazer a última pontuação?','Os últimos pontos deste encontro serão removidos. A palavra continuará no histórico.','Desfazer',()=>{undoScore(state);save();render();});
    if(action==='start')return startRound();
    if(action==='reveal'&&state.round?.phase==='pass'){revealed=true;render();const heading=app.querySelector('.secret-card h2');heading?.setAttribute('tabindex','-1');return heading?.focus({preventScroll:true});}
    if(action==='hide'){conceal();return app.querySelector('[data-action="reveal"]')?.focus({preventScroll:true});}
    if(action==='memorized'&&revealed&&state.round?.phase==='pass'){revealed=false;state.round=advanceRound(state.round);save();return go('round');}
    if(action==='finish')return confirmAction('A turma já votou?',state.round?.mode==='one'?'A próxima tela mostra a palavra e quem sabia.':state.round?.impostors?.length>1?'A próxima tela mostra a palavra e os dois impostores. A turma precisa ter identificado ambos.':'A próxima tela mostra a palavra e quem era o impostor.','Revelar agora',()=>{if(state.round?.phase==='discussion'){state.round={...state.round,phase:'result'};save();go('round');}});
    if(action==='outcome'&&state.round?.phase==='result'&&!state.round.outcome)return confirmAction(state.round.mode==='one'?(id==='crew'?'A turma achou quem sabia?':'Quem sabia escapou?'):id==='crew'?'A turma identificou todos?':'Algum impostor escapou?',state.round.mode==='one'?(id==='crew'?'Cada um dos outros recebe um ponto.':'Quem sabia recebe dois pontos.'):id==='crew'?'Cada civil recebe um ponto.':'Cada impostor recebe dois pontos, mesmo que só um tenha escapado.','Registrar',()=>{recordOutcome(state,id);save();render();});
    if(action==='next'){if(state.round?.scoringEnabled&&!state.round.outcome)return toast('Registre quem venceu antes de continuar.');return startRound();}
    if(action==='change'){const change=()=>{state.round=null;save();go('players');};if(state.round?.scoringEnabled&&!state.round.outcome)return confirmAction('Mudar sem registrar?','Ninguém registrou quem venceu esta rodada. A pontuação dela não será contada.','Mudar mesmo assim',change);return change();}
    if(action==='feedback'&&state.round){if(!['good','obvious','confusing','unknown'].includes(id))return;state.feedback[state.round.entryId]={rating:id,word:state.round.word,updatedAt:new Date().toISOString()};save();return render();}
    if(action==='hide-word'&&state.round){const key=normalize(state.round.word);state.hiddenWords=[...new Set([...state.hiddenWords,key])];save();render();return toast('Palavra ocultada. Você pode reativá-la nos ajustes.');}
    if(action==='unhide-word'){state.hiddenWords=state.hiddenWords.filter(word=>word!==id);save();return render();}
    if(action==='new-category')return newDraft();
    if(action==='edit-category')return newDraft(state.customCategories.find(cat=>cat.id===id));
    if(action==='resume-draft'){draft=structuredClone(state.editorDraft);draftIndex=draft.editIndex??-1;return go('editor');}
    if(action==='delete-category'){const cat=state.customCategories.find(c=>c.id===id);return confirmAction(`Excluir ${cat.name}?`,'Exporte um backup se quiser guardar suas palavras.','Excluir categoria',()=>{state.customCategories=state.customCategories.filter(c=>c.id!==id);state.categories=state.categories.filter(c=>c!==id);if(state.editorDraft?.id===id){state.editorDraft=null;draft=null;}save();render();});}
    if(action==='editor-back'){flushDraft();return go('custom');}
    if(action==='entry-edit'){draftIndex=i;const entry=draft.entries[i];draft.form={word:entry.word,hint:entry.hint,difficulty:entry.difficulty};scheduleDraft();render();return app.querySelector('#entry-word').focus();}
    if(action==='entry-cancel'){draftIndex=-1;draft.form=formDefaults();scheduleDraft();return render();}
    if(action==='entry-delete'){draft.entries.splice(i,1);draftIndex=-1;draft.form=formDefaults();scheduleDraft();return render();}
    if(action==='save-category'){
      if(draftIndex!==-1||draft.form.word.trim()||draft.form.hint.trim())return toast('Adicione ou salve a palavra antes de salvar a categoria.');
      if(draft.name.trim().length<2)return toast('Dê um nome de pelo menos 2 caracteres para a categoria.');
      if(!draft.entries.length)return toast('Adicione pelo menos uma palavra com dica.');
      if(state.customCategories.some(cat=>cat.id!==draft.id&&normalize(cat.name)===normalize(draft.name)))return toast('Já existe uma categoria com esse nome.');
      if(draft.isNew&&state.customCategories.length>=30)return toast('O limite é de 30 categorias próprias.');
      const category={id:draft.id,name:draft.name.trim(),entries:structuredClone(draft.entries)};
      state.customCategories=draft.isNew?[...state.customCategories,category]:state.customCategories.map(cat=>cat.id===category.id?category:cat);
      clearTimeout(draftTimer);draftTimer=null;state.editorDraft=null;draft=null;draftIndex=-1;await save();go('custom');return toast('Categoria salva e pronta para jogar.');
    }
    if(action==='export-full')return downloadBackup('full');
    if(action==='export')return downloadBackup('categories');
    if(action==='import')return document.querySelector('#import-file').click();
    if(action==='import-add'||action==='import-replace')return confirmAction(action==='import-add'?'Adicionar categorias?':'Substituir categorias próprias?',action==='import-add'?'Suas categorias atuais serão mantidas.':'As categorias próprias atuais serão substituídas. Os grupos e encontros serão mantidos.','Importar',async()=>{const next=structuredClone(state);importCategories(next,importPreview.categories,action==='import-add'?'add':'replace');if(await replaceState(next)){importPreview=null;go('custom');toast('Categorias importadas.');}});
    if(action==='restore-full')return confirmAction('Restaurar o backup completo?','Grupos, encontros e categorias deste arquivo substituirão os dados atuais. A última cópia válida será mantida.','Restaurar',async()=>{if(await replaceState(structuredClone(importPreview.state))){importPreview=null;go(state.round?'round':draft?'editor':'home');toast('Backup restaurado.');}});
    if(action==='check-update'){const promise=pwa.checkUpdate(true);render();await promise;return render();}
    if(action==='repair-offline'){const promise=pwa.repair();render();await promise;return render();}
    if(action==='update'){await repository.flush().catch(()=>{});return pwa.apply();}
    if(action==='copy-link'){const link=new URL('./',location.href).href;try{await navigator.clipboard.writeText(link);toast('Link copiado.');}catch{confirmAction('Link do jogo',link,'Entendi',()=>{});}return;}
  }catch(error){toast(error.message);}
});
document.addEventListener('input',event=>{
  if(!initialized||externalConflict)return;
  const target=event.target;
  if(target.matches('[data-player]')){state.names[Number(target.dataset.player)]=target.value;scheduleNames();}
  if(draft&&target.id==='category-name'){draft.name=target.value;scheduleDraft();}
  if(draft&&['entry-word','entry-hint'].includes(target.id)){draft.form[target.id==='entry-word'?'word':'hint']=target.value;scheduleDraft();}
  if(['custom-search','entry-search'].includes(target.id)){const key=target.id==='custom-search'?'custom':'entries',position=target.selectionStart;search[key]=target.value;render();const input=document.querySelector('#'+target.id);input.focus({preventScroll:true});input.setSelectionRange(position,position);}
});
document.addEventListener('change',async event=>{
  if(!initialized||externalConflict)return;const target=event.target;
  if(draft&&target.id==='entry-level'){draft.form.difficulty=target.value;scheduleDraft();}
  if(target.id==='hints'){state.hints=target.checked;save();}
  if(target.id==='scoring'){state.scoring=target.checked;save();render();document.querySelector('#scoring')?.focus({preventScroll:true});}
  const preferences={'category-mix':['categoryMix',target.checked?'balanced':'proportional'],'balance-roles':['balanceRoles',target.checked],'keep-awake':['keepAwake',target.checked]};
  if(preferences[target.id]){const [key,value]=preferences[target.id];state[key]=value;save();render();document.querySelector('#'+target.id)?.focus({preventScroll:true});}
  if(target.id!=='import-file'||!target.files[0])return;
  const file=target.files[0];target.value='';
  try{if(file.size>MAX_BACKUP_BYTES)throw new Error('Use um backup de até 16 MB.');importPreview=readBackup(await file.text());go('import');}catch(error){toast(error.message);}
});
document.addEventListener('submit',event=>{
  if(event.target.id!=='entry-form')return;event.preventDefault();if(externalConflict)return;
  try{const entry=validateEntry(draft.form);if(draft.entries.some((item,index)=>index!==draftIndex&&normalize(item.word)===normalize(entry.word)))throw new Error('Essa palavra já está na categoria.');if(draftIndex<0&&draft.entries.length>=500)throw new Error('O limite é de 500 palavras por categoria.');
    const item={...entry,id:draftIndex>=0?draft.entries[draftIndex].id:`${draft.id}-${crypto.randomUUID()}`,categoryId:draft.id};if(draftIndex>=0)draft.entries[draftIndex]=item;else draft.entries.push(item);draftIndex=-1;draft.form=formDefaults();scheduleDraft();render();document.querySelector('#entry-word').focus({preventScroll:true});
  }catch(error){toast(error.message);}
});
function conceal(){if(modal.open)modal.close('cancel');if(revealed){revealed=false;render();}}
document.addEventListener('visibilitychange',()=>{if(document.hidden){conceal();flushDraft();flushNames();wake.set(false);}else{wake.set(state.keepAwake&&state.round?.phase!=='result'&&page==='round');}});
window.addEventListener('blur',conceal);window.addEventListener('pagehide',()=>{conceal();flushDraft();flushNames();});window.addEventListener('pageshow',conceal);
try{
  builtins=(await Promise.all(['bible.json','catholic.json','general.json'].map(async file=>{const response=await fetch('./'+file);if(!response.ok)throw new Error('Catálogo indisponível.');return response.json();}))).flat();
  initialized=true;render();renderStatus();await save();pwa.start();
  if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});
}catch(error){app.innerHTML='<section class="setup narrow"><h1>Vamos tentar de novo?</h1><p class="intro">Conecte à internet para preparar as palavras neste aparelho.</p><button id="retry" class="primary">Tentar novamente</button></section>';document.querySelector('#retry').onclick=()=>location.reload();document.querySelector('#offline-status').textContent='Aguardando conexão';}
