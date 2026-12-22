/* Importazione estratto conto. Le bozze sono salvate localmente, senza il PDF. */
(function(){
  'use strict';
  const $bank=id=>document.getElementById(id);
  const screen=$bank('bankScreen'), file=$bank('bankFile'), account=$bank('bankAccount'), rowsEl=$bank('bankRows'), summary=$bank('bankSummary'), upload=$bank('bankUpload'), reset=$bank('bankReset');
  const confirmDialog=$bank('bankConfirmDialog');
  // Rimuove anche i controlli aggiunti nella precedente shell PWA eventualmente in cache.
  $bank('bankAccountsRetry')?.remove();$bank('bankAccountStatus')?.remove();
  // Una pagina PWA precedente può ancora essere in cache durante un aggiornamento.
  // In quel caso creiamo i contatori mancanti prima di registrare i pulsanti.
  (function ensureCounters(){
    let added=false, stats=$bank('bankStats'), box=$bank('bankReadyBox');
    if(!stats){
      stats=document.createElement('div');stats.id='bankStats';stats.className='bank-stats hidden';stats.setAttribute('aria-label','Riepilogo operazioni');
      const detected=document.createElement('p');detected.id='bankDetected';
      const pending=document.createElement('button');pending.type='button';pending.id='bankPending';pending.className='bank-pending-link';
      stats.append(detected,pending);rowsEl.before(stats);added=true;
    }
    if(!box){
      box=document.createElement('aside');box.id='bankReadyBox';box.className='bank-ready-box hidden';box.setAttribute('aria-live','polite');
      const ready=document.createElement('span');ready.id='bankReady';box.append(ready);screen.append(box);added=true;
    }
    if(added){
      const style=document.createElement('style');style.textContent='.bank-stats p{margin:4px 0}.bank-pending-link{display:block;padding:0;border:0;background:transparent;color:#fff;text-decoration:underline;text-align:left;font:inherit;font-size:14px;cursor:pointer}.bank-pending-link:disabled{cursor:default;opacity:.75;text-decoration:none}.bank-screen.has-counters{padding-bottom:calc(86px + env(safe-area-inset-bottom))}.bank-ready-box{position:fixed;z-index:1;right:16px;bottom:calc(12px + env(safe-area-inset-bottom));max-width:calc(100% - 32px);padding:10px 14px;background:var(--card);color:var(--txt);border:1px solid var(--border);border-radius:10px;box-shadow:0 4px 18px #0006;font-size:14px;font-weight:700}';document.head.append(style);
    }
  })();
  // Compatibilità con una shell PWA precedente ancora in cache.
  if(!$bank('bankRestoreDialog')){const dialog=document.createElement('dialog');dialog.id='bankRestoreDialog';dialog.className='bank-dialog';dialog.setAttribute('aria-labelledby','bankRestoreTitle');dialog.innerHTML='<h2 id="bankRestoreTitle">Ripristina operazioni dal PDF</h2><p>Questo PDF è già stato caricato. Ripristina tutte le operazioni mancanti oppure scegli quali aggiungere alla bozza. Le modifiche già presenti saranno mantenute.</p><p id="bankRestoreEmpty" role="status"></p><div id="bankRestoreChoices" class="bank-restore-choices"></div><div class="row"><button type="button" class="btn ghost" id="bankRestoreCancel">Annulla</button><button type="button" class="btn" id="bankRestoreSelected">Aggiungi selezionate</button><button type="button" class="btn" id="bankRestoreAll">Ripristina tutto</button></div>';screen.append(dialog);}
  let rows=[], errors=[], processing=false, attempted=false, importing=false, marker=null, generation=0, pendingAction=null, hasResult=false, outcome='';
  let draftKey=null, draftWarning='', draftNotice=null, draftRaw=null, draftConflict=false, pendingAccount='';
  let matches=[], matchState='idle', matchRun=0, matchAccount='', sourceFingerprint=null, restoreCandidates=[], statusFilter='all',sortKey=null,sortDirection='ascending';
  function contextKey(){
    const user=state.user?.userInfo?.codiceSocio, year=state.year?.value, i=state.incarico, u=state.unita;
    if(user==null || year==null)return null;
    return 'ab_bank_draft_v1:'+JSON.stringify([user,year,i?.tipoIncarico??null,i?.accessoTipo??null,i?.dati?.creg??null,i?.dati?.czona??null,i?.dati?.ord??null,i?.codiceUnita??null,u?.cun??null,u?.prog??null]);
  }
  function persistDraft(){
    if(!draftKey || processing || !hasResult || draftConflict)return false;
    try{
      if(localStorage.getItem(draftKey)!==draftRaw){draftConflict=true;draftWarning='La bozza è stata modificata in un’altra scheda. Riapri l’app prima di continuare.';return false;}
      const clean=rows.map(r=>({date:r.date,description:r.description,amount:r.amount,booked:r.booked,category:r.category,descriptionId:r.descriptionId??null,categoryId:r.categoryId??null,mapSource:r.mapSource??null,type:r.type??null,transfer:!!r.transfer,otherAccount:r.otherAccount??null,matchDecision:r.matchDecision||null,status:r.status||'',sourceKey:r.sourceKey??null}));
      const raw=JSON.stringify({version:1,account:account.value||pendingAccount,sourceFingerprint,rows:clean,errors,attempted,outcome});localStorage.setItem(draftKey,raw);draftRaw=raw;
      draftWarning='';return true;
    }catch(e){draftWarning='Impossibile salvare la bozza sul dispositivo. Non chiudere l’app: le modifiche potrebbero andare perse.';return false;}
  }
  function loadDraft(){
    rows=[];errors=[];attempted=false;hasResult=false;outcome='';sourceFingerprint=null;pendingAccount='';file.value='';account.value='';draftWarning='';draftRaw=null;draftConflict=false;
    if(!draftKey){draftWarning='Salvataggio locale non disponibile per questo account o anno.';return;}
    try{
      const raw=localStorage.getItem(draftKey);draftRaw=raw;if(!raw)return;
      const d=JSON.parse(raw);
      if(d.version!==1 || !Array.isArray(d.rows) || !Array.isArray(d.errors) || d.rows.some(r=>typeof r.description!=='string'||typeof r.date!=='string'||!Number.isFinite(r.amount)))throw new Error('Bozza non valida');
      rows=d.rows;errors=d.errors;sourceFingerprint=typeof d.sourceFingerprint==='string'?d.sourceFingerprint:null;attempted=!!d.attempted;hasResult=true;pendingAccount=String(d.account||'');account.value=pendingAccount;if(account.value)pendingAccount='';
      outcome=attempted?'Bozza ripristinata dopo un caricamento già avviato. Verifica tutte le operazioni nel Tool Bilancio prima di iniziare un nuovo estratto, per evitare duplicati.': '';
    }catch(e){draftWarning='Impossibile leggere la bozza salvata su questo dispositivo.';}
  }
  function showDraftNotice(){
    if(!draftNotice){draftNotice=document.createElement('p');draftNotice.id='bankDraftNotice';draftNotice.setAttribute('aria-live','polite');summary.after(draftNotice);}
    draftNotice.textContent=draftWarning;
  }
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
  function categoryMatch(name){const matches=visibleCategories().filter(c=>Number.isInteger(Number(c.value)) && Number(c.value)>0 && norm(c.label)===norm(name));return matches.length===1?matches[0]:null;}
  function chosenAccount(){if(window.bankAccountsLoadState==='loading'||window.bankAccountsLoadState==='error')return null;return state.conti.find(c=>Number.isInteger(Number(c.value)) && Number(c.value)>0 && String(c.value)===account.value);}
  function validTypes(r){return (r.amount>0?state.tipiE:state.tipiU).filter(t=>Number.isInteger(Number(t.value)) && Number(t.value)>0 && t.selezionabile!==false && !(t.codice==='C.2' && Number(String(state.year?.label||'').split('-')[1])>=25));}
  function transferAccounts(){return state.conti.filter(c=>Number(c.value)>0 && (c.assigned===true || c.assigned===1) && (c.isdummy===false || c.isdummy===0));}
  function otherAccount(r,acct){return transferAccounts().find(c=>String(c.value)===String(r.otherAccount) && String(c.value)!==String(acct?.value));}
  function transferNote(r){return 'HelperBA — '+r.description.trim();}
  function ready(r,acct){return r.transfer ? !!otherAccount(r,acct) : !!r.type && validTypes(r).some(t=>String(t.value)===String(r.type));}
  function transferReq(){
    const e=state.user,t=state.incarico,o=state.unita;
    if(t){
      const req={rendicontoid:state.year?.value,filterbydate:true,codicesocio:e?.userInfo?.codiceSocio,creg:t?.dati?.creg,czona:t?.dati?.czona,ord:t?.dati?.ord,contoid:0,tipoIncaricoMain:e?.userInfo?.tipoIncarico,tipoIncarico:t?.tipoIncarico,accessoTipo:t?.accessoTipo,gruppozona_nome:t?.dati?.nome,codiceUnita:t?.codiceUnita||null,unita_nome:getNomeUnitaByIncarico(t)};
      if(o){req.codiceUnita=o.cun+o.prog;req.unita_nome=o.nome;}return req;
    }
    return {rendicontoid:state.year?.value,filterbydate:true,codicesocio:e?.userInfo?.codiceSocio,creg:null,czona:0,ord:0,contoid:0};
  }
  function problems(r,acct,linksByDirection){
    const issues=[];
    if(!r.description.trim())issues.push('Descrizione mancante');
    if(!r.transfer && r.categoryId && !visibleCategories().some(c=>String(c.value)===String(r.categoryId)))issues.push('Categoria non più disponibile');
    if(!r.transfer && window.TypeMapping && r.type && r.categoryId){
      const dir=r.amount>0?'i':'o';
      const links=linksByDirection?.[dir];
      const relevant=links?.filter(l=>String(r.mapSource==='category'?l.category:l.type)===String(r.mapSource==='category'?r.categoryId:r.type));
      const compatible=links ? !relevant.length||relevant.some(l=>String(l.type)===String(r.type)&&String(l.category)===String(r.categoryId)) : window.TypeMapping.compatible(dir,r.type,r.categoryId,r.mapSource);
      if(!compatible)issues.push('Tipologia e categoria non sono collegate: correggi la selezione');
    }
    if(r.transfer){
      const other=otherAccount(r,acct);
      if(!other)issues.push('Seleziona un altro conto abilitato');
      if(acct && !transferAccounts().some(c=>String(c.value)===String(acct.value)))issues.push('Il conto dell’estratto non è abilitato ai giroconti');
      if(transferNote(r).length>255)issues.push('Descrizione troppo lunga per le note del giroconto (massimo 255 caratteri, incluso HelperBA)');
      const date=r.date+'T00:00:00.000Z';
      if(other?.data_inizio_attivita && date<other.data_inizio_attivita.slice(0,10)+'T00:00:00.000Z' || other?.data_fine_attivita && date>other.data_fine_attivita.slice(0,10)+'T00:00:00.000Z')issues.push('Data fuori dal periodo di attività dell’altro conto');
    }else if(!ready(r,acct))issues.push('Tipologia da assegnare');
    const date=r.date+'T00:00:00.000Z';
    if(state.year?.start && date<state.year.start.slice(0,10)+'T00:00:00.000Z' || state.year?.end && date>state.year.end.slice(0,10)+'T00:00:00.000Z')issues.push('Data fuori dall’anno selezionato');
    if(acct?.data_inizio_attivita && date<acct.data_inizio_attivita.slice(0,10)+'T00:00:00.000Z')issues.push('Data precedente al conto');
    if(acct?.data_fine_attivita && date>acct.data_fine_attivita.slice(0,10)+'T00:00:00.000Z')issues.push('Data successiva alla chiusura del conto');
    return issues;
  }
  function visibleRow(r){const q=norm($bank('bankSearch')?.value||''),filter=statusFilter,candidate=matching(r).length>0;return (!q||norm([r.description,r.date,fmtEUR(r.amount)].join(' ')).includes(q))&&(filter==='all'||filter==='unbooked'&&!r.booked||r.booked&&(filter==='matched'&&matchState==='ready'&&candidate&&r.matchDecision!=='include'||filter==='unmatched'&&matchState==='ready'&&(!candidate||r.matchDecision==='include')||filter==='pending'&&matchState!=='ready'));}
  function matching(r){const cents=Math.round(r.amount*100);return matches.filter(x=>String(x.data_operazione||'').slice(0,10)===r.date&&((r.amount>0&&Number(x.e_importo)>0&&Math.round(Number(x.e_importo)*100)===cents)||(r.amount<0&&Number(x.u_importo)>0&&Math.round(Number(x.u_importo)*100)===-cents)));}
  async function checkMatches(){
    const acct=chosenAccount(),run=++matchRun,key=contextKey();matchAccount=acct?String(acct.value):'';matches=[];rows.forEach(r=>{r.matchDecision=null;});
    if(!acct||!hasResult){matchState='idle';render();return;}
    matchState='loading';render();
    try{const result=await postReq('/api/vocecassa/listbyparams',{...buildReq(Number(acct.value)),loadMovimentiGroupedRF:true});if(run!==matchRun||key!==contextKey()||String(account.value)!==matchAccount)return;if(!Array.isArray(result)||result.some(x=>!x||typeof x!=='object'))throw Error('Risposta non valida');matches=result.filter(x=>String(x.idconto)===matchAccount&&!x.is_saldoiniziale&&!x.is_saldoiniziale_manuale&&!x.is_saldo_totale);matchState='ready';}
    catch(e){if(run!==matchRun)return;matchState='error';}
    render();
  }
  function decision(r,value){r.matchDecision=value;render();}
  function isTransferMatch(item){const id=item.idconto_movimento;return id!=null&&String(id)!==''&&String(id)!=='0';}
  function transferComparison(r,item){
    const id=item.idconto_movimento;
    if(!isTransferMatch(item))return r.transfer?'Non è un giroconto':'';
    const other=state.conti.find(c=>String(c.value)===String(id));
    const accountName=other?.label||'Conto non disponibile';
    const direction=Number(item.e_importo)>0?'Dal conto':'Verso il conto';
    const comparison=r.transfer&&r.otherAccount?(String(id)===String(r.otherAccount)?' · Conto coincidente':' · Conto diverso'):'';
    return direction+': '+accountName+comparison;
  }
  function comparisonRow(r,item){
    const comparison=document.createElement('article');comparison.className='bank-comparison-row'+(r.transfer&&isTransferMatch(item)?' bank-comparison-transfer':'');comparison.setAttribute('aria-label','Corrispondenza già presente nel Tool Bilancio');
    const type=[item.e_descrizionetipo||item.u_descrizionetipo||'',transferComparison(r,item)].filter(Boolean).join(' · ');
    const rawCategory=item.categoria||item.categoria_nome||item.descrizionecategoria||item.categoriaLabel;
    const category=typeof rawCategory==='string'?rawCategory:state.categorie.find(c=>String(c.value)===String(item.idcategoria))?.label||'';
    const incoming=Number(item.e_importo)||0,outgoing=Number(item.u_importo)||0;
    const transfer=isTransferMatch(item);
    const values=[String(item.data_operazione||'').slice(0,10).split('-').reverse().join('/'),item.descrizione,type,category,incoming>0?fmtEUR(incoming):'—',outgoing>0?fmtEUR(outgoing):'—',transfer?'Sì':'—'];
    const names=['data','descrizione','tipologia','categoria','entrata','uscita','giroconto'];values.forEach((value,i)=>{const cell=document.createElement('span');cell.className='bank-comparison-'+names[i];cell.textContent=value||'—';cell.title=cell.textContent;comparison.append(cell);});
    const actions=document.createElement('div');actions.className='bank-match-actions';actions.setAttribute('role','group');actions.setAttribute('aria-label','Scelta per la corrispondenza');
    for(const [value,text,label] of [['ignore','Non caricare','Già presente: non caricare questa operazione'],['include','Carica distinta','Operazione distinta: includi nel caricamento']]){const button=document.createElement('button');button.type='button';button.textContent=text;button.title=label;button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(r.matchDecision===value));button.disabled=attempted||importing;button.onclick=()=>decision(r,value);actions.append(button);}comparison.append(actions);return comparison;
  }
  function paragraph(text,cls){const p=document.createElement('p');p.textContent=text;if(cls)p.className=cls;return p;}
  function descriptionContext(){const i=state.incarico;return {userId:state.user?.userInfo?.codiceSocio,yearId:state.year?.value,role:i?.tipoIncarico,access:i?.accessoTipo,region:i?.dati?.creg,zone:i?.dati?.czona,group:i?.dati?.ord,roleUnit:i?.codiceUnita,unitCode:categoryUnitCode()};}
  function savedDescriptions(){
    try{
      return {items:DescriptionStore.createStore(localStorage,descriptionContext(),()=>({}),()=> '').read().items,error:''};
    }catch(e){return {items:[],error:e.message||'Impossibile leggere le descrizioni salvate.'};}
  }
  function render(){
    closeInlineDropdown();rowsEl.replaceChildren();const acct=chosenAccount(), descriptions=savedDescriptions();
    const display=rows.map((r,i)=>({r,i}));if(sortKey){const value=r=>sortKey==='date'?r.date:sortKey==='income'?(r.amount>0?r.amount:null):(r.amount<0?-r.amount:null);display.sort((a,b)=>{const x=value(a.r),y=value(b.r);if(x==null||y==null)return x==null&&y==null?a.i-b.i:x==null?1:-1;return (sortKey==='date'?String(x).localeCompare(String(y)):x-y)*(sortDirection==='ascending'?1:-1)||a.i-b.i;});}display.forEach(({r,i})=>{if(visibleRow(r))renderRow(r,i,acct,descriptions);});
    updateSummary();
  }
  // Stesso pannello delle descrizioni, solo per i campi di revisione desktop.
  let inlineDropdown=null;
  function closeInlineDropdown(restoreFocus=false){if(!inlineDropdown)return;const {panel,trigger}=inlineDropdown;inlineDropdown=null;panel.remove();trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-haspopup',window.matchMedia('(min-width: 701px)').matches?'listbox':'dialog');trigger.removeAttribute('aria-controls');if(restoreFocus&&trigger.isConnected)trigger.focus({preventScroll:true});}
  function installInlineDropdown(select){
    const trigger=select.nextElementSibling;if(!trigger)return;
    const desktop=()=>window.matchMedia('(min-width: 701px)').matches;
    function open(){
      if(select.disabled)return;if(inlineDropdown?.select===select){closeInlineDropdown(true);return;}closeInlineDropdown();
      const panel=document.createElement('div');panel.className='description-choices bank-inline-choices';panel.id='bankInlineChoices';panel.setAttribute('role','group');panel.setAttribute('aria-label',select.id.startsWith('bankRowType-')?'Seleziona tipologia':select.id.startsWith('bankRowCategory-')?'Seleziona categoria':'Seleziona conto');
      const search=document.createElement('input');search.type='search';search.className='bank-inline-search';search.placeholder='Cerca una voce';search.setAttribute('aria-label',panel.getAttribute('aria-label'));search.setAttribute('aria-controls','bankInlineOptions');search.setAttribute('role','combobox');search.setAttribute('aria-expanded','true');search.setAttribute('aria-autocomplete','list');
      const options=document.createElement('div');options.id='bankInlineOptions';options.setAttribute('role','listbox');options.setAttribute('aria-label',panel.getAttribute('aria-label'));panel.append(search,options);screen.append(panel);
      trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls',panel.id);inlineDropdown={select,trigger,panel};
      const anchor=trigger.getBoundingClientRect(),isAccount=select===account||select.id.startsWith('bankRowAccount-'),width=Math.min(isAccount?anchor.width:Math.max(anchor.width*2,600),innerWidth-16);panel.style.width=width+'px';panel.style.left=Math.max(8,Math.min(anchor.left,innerWidth-width-8))+'px';
      const below=innerHeight-anchor.bottom-8,above=anchor.top-8,desired=260,placeAbove=below<desired&&above>below;panel.style.maxHeight=Math.max(80,Math.min(desired,placeAbove?above:below))+'px';panel.style.top=(anchor.bottom+4)+'px';
      const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('it');
      function listOptions(){options.replaceChildren();const query=normalize(search.value.trim());for(const option of select.options){if(option.hidden||!normalize(option.textContent).includes(query))continue;const button=document.createElement('button');button.type='button';button.className='description-choice bank-inline-option';button.textContent=option.textContent;button.setAttribute('role','option');button.setAttribute('aria-selected',String(option.selected));button.disabled=option.disabled||!!option.closest('optgroup:disabled');button.addEventListener('click',()=>{const changed=select.selectedIndex!==option.index,id=select.id;select.selectedIndex=option.index;closeInlineDropdown();if(changed){select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));}const next=$bank(id)?.nextElementSibling;if(next&&!next.disabled)next.focus({preventScroll:true});});options.append(button);}if(!options.children.length){const empty=document.createElement('div');empty.className='description-choice-empty';empty.textContent='Nessuna voce trovata.';options.append(empty);}}
      search.addEventListener('input',listOptions);panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeInlineDropdown(true);return;}if(e.key==='ArrowDown'||e.key==='ArrowUp'){const items=[...options.querySelectorAll('button:not(:disabled)')];if(!items.length)return;e.preventDefault();const index=items.indexOf(document.activeElement);items[index<0?0:Math.max(0,Math.min(items.length-1,index+(e.key==='ArrowDown'?1:-1)))].focus();}else if(e.key==='Enter'&&document.activeElement===search){const first=options.querySelector('button:not(:disabled)');if(first){e.preventDefault();first.click();}}});listOptions();if(placeAbove)panel.style.top=Math.max(8,anchor.top-panel.getBoundingClientRect().height-4)+'px';search.focus({preventScroll:true});
    }
    trigger.setAttribute('aria-haspopup',desktop()?'listbox':'dialog');trigger.setAttribute('aria-expanded','false');
    trigger.addEventListener('focus',()=>trigger.setAttribute('aria-haspopup',desktop()?'listbox':'dialog'));
    trigger.addEventListener('click',e=>{if(!desktop())return;e.preventDefault();e.stopImmediatePropagation();open();},true);
    trigger.addEventListener('keydown',e=>{if(e.key==='Escape'&&inlineDropdown?.select===select){e.preventDefault();e.stopPropagation();closeInlineDropdown(true);}else if(desktop()&&e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();if(!inlineDropdown||inlineDropdown.select!==select)open();}});
  }
  document.addEventListener('pointerdown',e=>{if(inlineDropdown&&!inlineDropdown.panel.contains(e.target)&&!inlineDropdown.trigger.contains(e.target))closeInlineDropdown();});
  document.addEventListener('focusin',e=>{if(inlineDropdown&&!inlineDropdown.panel.contains(e.target)&&!inlineDropdown.trigger.contains(e.target))closeInlineDropdown();});
  document.addEventListener('scroll',e=>{if(inlineDropdown&&!inlineDropdown.panel.contains(e.target))closeInlineDropdown();},true);
  window.addEventListener('resize',()=>closeInlineDropdown());
  installInlineDropdown(account);
  function renderRow(r,i,acct,descriptions,previous){
      if(r.categoryId===undefined){r.categoryId=categoryMatch(r.category)?.value||null;if(r.categoryId && window.TypeMapping){const initial=window.TypeMapping.apply(r.amount>0?'i':'o','category',r.type,r.categoryId,validTypes(r),visibleCategories());r.type=initial.type||null;r.mapSource='category';}}
      const row=document.createElement('article');row.className='bank-row'+(r.booked?'':' bank-unbooked');row.tabIndex=-1;row.setAttribute('aria-label','Operazione '+(i+1));
      row.append(paragraph(r.date.split('-').reverse().join('/'),'bank-date'));
      row.append(paragraph('Operazione / descrizione:'));
      const dir=r.amount>0?'i':'o';
      const combo=document.querySelector('#fDesc').parentElement.cloneNode(true);combo.classList.add('bank-description-combo');
      const input=combo.querySelector('#fDesc'),toggle=combo.querySelector('#descriptionChoicesToggle'),save=combo.querySelector('#descriptionSaveInline'),list=combo.querySelector('#descriptionChoices');
      input.id='bankRowDescription-'+i;input.classList.add('bank-description');input.value=r.description;input.disabled=attempted||importing;input.setAttribute('aria-label','Descrizione operazione '+(i+1));
      toggle.id='bankDescriptionToggle-'+i;toggle.classList.add('bank-description-toggle');toggle.disabled=attempted||importing||!!descriptions.error;
      save.id='bankDescriptionSave-'+i;save.classList.add('bank-description-save');save.hidden=attempted||importing||!r.description.trim()||descriptions.items.some(d=>d.direction===dir&&norm(d.name)===norm(r.description));save.disabled=attempted||importing;
      list.id='bankDescriptionChoices-'+i;list.hidden=true;input.setAttribute('aria-controls',list.id);toggle.setAttribute('aria-controls',list.id);input.setAttribute('aria-expanded','false');toggle.setAttribute('aria-expanded','false');
      const status=paragraph('','bank-warning');status.setAttribute('role','status');
      const picker={
        findChoices(){const result=savedDescriptions();if(result.error)throw Error(result.error);return result.items.filter(d=>d.direction===dir);},
        choose(d){const current=this.findChoices().find(x=>x.id===d.id);if(!current||!validTypes(r).some(t=>String(t.value)===String(current.typeId))||current.categoryId&&!visibleCategories().some(c=>String(c.value)===String(current.categoryId)))throw Error('La descrizione contiene una voce non disponibile nel contesto: correggila prima di usarla.');r.description=current.name;r.descriptionId=current.id;r.type=current.typeId;r.categoryId=current.categoryId||null;r.mapSource='type';refreshRow(r,i,row);return true;},
        save(name){if(!name)throw Error('Inserisci la descrizione.');if(r.transfer)throw Error('Seleziona una tipologia prima di salvare la descrizione.');const type=validTypes(r).find(t=>String(t.value)===String(r.type));if(!type)throw Error('Seleziona una tipologia prima di salvare la descrizione.');const store=DescriptionStore.createStore(localStorage,descriptionContext(),()=>({income:state.tipiE,expense:state.tipiU,categories:visibleCategories()}),()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));const saved=store.read();if(saved.items.some(d=>d.direction===dir&&norm(d.name)===norm(name)))throw Error('Questa descrizione è già salvata per il tipo di operazione selezionato.');store.create({name,direction:dir,mode:type.voceMinisteroId!=null||type.gruppoZona?'scout':'ministero',typeId:type.value,categoryId:r.categoryId},saved.revision);},
        error(err){status.dataset.kind='error';status.textContent=err.message||String(err);},saved(){status.dataset.kind='success';status.textContent='Descrizione salvata e aggiunta alla mappatura.';}
      };
      input.addEventListener('input',()=>{r.description=input.value;r.descriptionId=null;input.setAttribute('aria-invalid',String(!r.description.trim()));window.updateDescriptionSaveState?.();updateSummary();});
      combo.append(status);row.append(combo);window.attachDescriptionPicker?.(input,list,toggle,save,picker);
      if(descriptions.error)row.append(paragraph(descriptions.error,'bank-warning'));
      row.append(paragraph(r.amount>0?fmtEUR(r.amount):'—','bank-amount bank-income'+(r.amount>0?'':' bank-amount-empty')));row.append(paragraph(r.amount<0?fmtEUR(Math.abs(r.amount)):'—','bank-amount bank-expense'+(r.amount<0?'':' bank-amount-empty')));
      const typeCell=document.createElement('div');typeCell.className='bank-type-cell';row.append(typeCell);
      const transferLabel=document.createElement('label');transferLabel.className='bank-transfer-check';
      const check=document.createElement('input');check.type='checkbox';check.checked=!!r.transfer;check.disabled=attempted||importing;check.setAttribute('aria-label','Giroconto operazione '+(i+1));
      check.addEventListener('change',()=>{const keyboardFocus=check.matches(':focus-visible');r.transfer=check.checked;r.matchDecision=null;refreshRow(r,i,row,true,keyboardFocus);});const transferText=document.createElement('span');transferText.className='bank-transfer-text';transferText.textContent='Giroconto';transferLabel.append(check,transferText);row.insertBefore(transferLabel,typeCell);
      const label=document.createElement('label');label.htmlFor=(r.transfer?'bankRowAccount-':'bankRowType-')+i;label.textContent=r.transfer?(r.amount>0?'Dal conto *':'Verso il conto *'):'Tipologia *';typeCell.append(label);
      const dropdown=document.createElement('select');dropdown.id=label.htmlFor;dropdown.disabled=attempted||importing;
      const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=r.transfer?'— Seleziona conto —':'— Seleziona tipologia —';dropdown.append(placeholder);
      const mapped=window.TypeMapping?.apply(dir,r.mapSource,r.type,r.categoryId,validTypes(r),visibleCategories());
      const visibleTypes=(!r.transfer&&r.mapSource==='category'&&mapped?.allowed)?validTypes(r).filter(t=>mapped.allowed.includes(String(t.value))):validTypes(r);
      (r.transfer?transferAccounts().filter(c=>String(c.value)!==String(acct?.value)):visibleTypes).forEach(t=>{const option=document.createElement('option');option.value=t.value;option.textContent=t.label;dropdown.append(option);});
      dropdown.value=(r.transfer?r.otherAccount:r.type)||'';dropdown.addEventListener('change',()=>{if(r.transfer){const value=dropdown.value||null;if(String(r.otherAccount||'')!==String(value||''))r.matchDecision=null;r.otherAccount=value;refreshRow(r,i,row);}else{r.type=dropdown.value||null;r.mapSource='type';const m=window.TypeMapping?.apply(dir,'type',r.type,r.categoryId,validTypes(r),visibleCategories());if(m)r.categoryId=m.category||null;refreshRow(r,i,row);}});typeCell.append(dropdown);
      let catSelect=null;
      if(!r.transfer){
        const catCell=document.createElement('div');catCell.className='bank-category-cell';row.append(catCell);const cl=document.createElement('label');cl.htmlFor='bankRowCategory-'+i;cl.textContent='Categoria (facoltativa)';catCell.append(cl);
        catSelect=document.createElement('select');catSelect.id=cl.htmlFor;catSelect.disabled=attempted||importing;
        const empty=document.createElement('option');empty.value='';empty.textContent='— Nessuna —';catSelect.append(empty);
        const cats=(r.mapSource==='type'&&mapped?.allowed)?visibleCategories().filter(c=>mapped.allowed.includes(String(c.value))):visibleCategories();
        cats.forEach(c=>{const option=document.createElement('option');option.value=c.value;option.textContent=c.label;catSelect.append(option);});
        catSelect.value=r.categoryId||'';catSelect.addEventListener('change',()=>{r.categoryId=catSelect.value||null;r.mapSource='category';const m=window.TypeMapping?.apply(dir,'category',r.type,r.categoryId,validTypes(r),visibleCategories());if(m)r.type=m.type||null;refreshRow(r,i,row);});catCell.append(catSelect);
      }
      if(!r.booked){
        let timer=null,start=null,suppressClickUntil=0;
        const cancelPress=()=>{if(timer!==null)clearTimeout(timer);timer=null;start=null;};
        row.addEventListener('pointerdown',e=>{
          if(attempted||importing||!e.isPrimary||e.button!==0||e.target.closest('.bank-description-combo,.select-wrapper,input,label,button,details'))return;
          start={x:e.clientX,y:e.clientY,id:e.pointerId};
          timer=setTimeout(()=>{timer=null;start=null;suppressClickUntil=Date.now()+1000;confirmRemoval(r);},650);
        });
        row.addEventListener('pointermove',e=>{if(start&&e.pointerId===start.id&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>10)cancelPress();});
        row.addEventListener('pointerup',cancelPress);row.addEventListener('pointercancel',cancelPress);row.addEventListener('pointerleave',cancelPress);
        row.addEventListener('contextmenu',e=>{if(!attempted&&!importing)e.preventDefault();});
        row.addEventListener('click',e=>{if(Date.now()<suppressClickUntil){e.preventDefault();e.stopImmediatePropagation();suppressClickUntil=0;}},true);
      }
      const statusCell=document.createElement('div');statusCell.className='bank-status-cell';
      const stateLine=document.createElement('div');stateLine.className='bank-state-line';
      if(!r.booked)stateLine.append(paragraph('Non contabilizzata','bank-state bank-state-unbooked'));
      else{const reviewState=matchState!=='ready'?'Da verificare':matching(r).length&&r.matchDecision!=='include'?'Sospesa':'Verificata';stateLine.append(paragraph(reviewState,'bank-state bank-state-'+(reviewState==='Sospesa'?'suspended':reviewState==='Verificata'?'verified':'pending')));}
      statusCell.append(stateLine);
      const messageLine=document.createElement('div');messageLine.className='bank-message-line';
      if(r.matchDecision==='ignore')messageLine.append(paragraph('Non verrà caricata','bank-state-note'));
      r.issuesNode=paragraph('', 'bank-warning');messageLine.append(r.issuesNode);
      r.statusNode=paragraph(r.status||'', 'bank-status');messageLine.append(r.statusNode);statusCell.append(messageLine);row.append(statusCell);
      const remove=document.createElement('button');remove.type='button';remove.className='bank-delete-row';remove.disabled=attempted||importing;remove.setAttribute('aria-label','Elimina operazione '+(i+1)+' dalla bozza');remove.title='Elimina dalla bozza';remove.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 10v6 M14 10v6"/></svg>';remove.onclick=()=>confirmRemoval(r);row.append(remove);
      const candidates=matching(r);
      const shell=document.createElement('div');shell.className='bank-entry'+(candidates.length?' has-match':'');
      const drawer=document.createElement('div');drawer.className='bank-drawer';row.classList.toggle('bank-chosen',r.matchDecision==='include');drawer.append(row);
      if(candidates.length){const peer=document.createElement('article');peer.className='bank-tool-card'+(r.matchDecision==='ignore'?' bank-chosen':'');peer.tabIndex=0;peer.append(paragraph('Operazione già presente sul Tool','bank-tool-title'));for(const c of candidates)peer.append(paragraph([String(c.data_operazione||'').slice(0,10).split('-').reverse().join('/'),c.descrizione||'—',fmtEUR(r.amount),c.e_descrizionetipo||c.u_descrizionetipo||'',transferComparison(r,c),c.note||''].filter(Boolean).join(' · '),r.transfer&&isTransferMatch(c)?'bank-comparison-transfer':''));const use=document.createElement('button');use.type='button';use.textContent='Già presente: non caricare';use.disabled=attempted||importing;use.onclick=()=>decision(r,'ignore');peer.append(use);drawer.append(peer);
        let scrollTimer;drawer.addEventListener('scroll',()=>{if(innerWidth>700||attempted||importing)return;clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{if(!drawer.isConnected)return;const side=drawer.scrollLeft>drawer.clientWidth/2?'ignore':'include';if(side!==r.matchDecision)decision(r,side);},150);},{passive:true});
      }
      shell.append(drawer);for(const candidate of candidates)shell.append(comparisonRow(r,candidate));if(previous)previous.closest('.bank-entry').replaceWith(shell);else rowsEl.append(shell);
      if(candidates.length&&r.matchDecision==='ignore'&&innerWidth<=700)requestAnimationFrame(()=>{drawer.scrollLeft=drawer.clientWidth;});
      window.registerSelectMenu?.(dropdown);installInlineDropdown(dropdown);if(catSelect){window.registerSelectMenu?.(catSelect);installInlineDropdown(catSelect);}
      return row;
  }
  function refreshRow(r,i,previous,focusTransfer=false,restoreFocus=false){
    closeInlineDropdown();
    const row=renderRow(r,i,chosenAccount(),savedDescriptions(),previous);
    if(focusTransfer){if(restoreFocus)row.querySelector('.bank-transfer-check input').focus({preventScroll:true});if(r.transfer){const select=row.querySelector('#bankRowAccount-'+i),target=select?.closest('.select-wrapper')||select;if(target){target.classList.add('bank-transfer-highlight');setTimeout(()=>target.classList.remove('bank-transfer-highlight'),2000);}}}
    updateSummary();
  }
  function updateSummary(){
    if(hasResult && !processing)persistDraft();
    showDraftNotice();
    const acct=chosenAccount();
    const linksByDirection={};if(window.TypeMapping?.activeLinks){for(const dir of ['i','o'])if(rows.some(r=>!r.transfer&&r.type&&r.categoryId&&(r.amount>0?'i':'o')===dir))linksByDirection[dir]=window.TypeMapping.activeLinks(dir);}
    const included=rows.filter(r=>r.matchDecision!=='ignore');
    const allProblems=rows.map(r=>r.matchDecision==='ignore'?[]:problems(r,acct,linksByDirection));
    rows.forEach((r,i)=>{if(r.issuesNode){r.issuesNode.textContent=allProblems[i].filter(x=>x!=='Tipologia da assegnare').join('. ');r.issuesNode.title=r.issuesNode.textContent;}});
    const missing=included.filter(r=>!ready(r,acct)).length;
    const pending=rows.filter(r=>!r.booked).length;
    const showCounters=hasResult||rows.length>0;
    $bank('bankReviewControls').classList.toggle('hidden',!showCounters);$bank('bankCheckAgain').disabled=!acct||!hasResult||matchState==='loading'||attempted||importing;$bank('bankMatchStatus').textContent=matchState==='loading'?'Verifica sul Tool in corso…':matchState==='error'?'Verifica non riuscita: riprova prima di caricare.':matchState==='ready'?(()=>{const count=rows.filter(r=>matching(r).length).length;return count===1?'1 possibile corrispondenza':count+' possibili corrispondenze';})():'Seleziona un conto per il confronto.';
    $bank('bankStats').classList.toggle('hidden',!showCounters);
    $bank('bankReadyBox').classList.toggle('hidden',!showCounters);
    screen.classList.toggle('has-counters',showCounters);
    $bank('bankDetected').textContent='Operazioni rilevate: '+rows.length;
    $bank('bankPending').textContent='Operazioni non contabilizzate: '+pending;
    $bank('bankPending').disabled=pending===0;
    $bank('bankReady').textContent='Operazioni pronte: '+(included.length-missing)+'/'+included.length;
    if(errors.length) summary.textContent='Lettura non completata: '+errors.join(' ')+' Nessuna operazione può essere caricata.';
    else if(processing) summary.textContent='Analisi del PDF sul dispositivo…';
    else if(window.bankAccountsLoadState==='error') summary.textContent='Impossibile caricare i conti.';
    else if(window.bankAccountsLoadState==='loading') summary.textContent='Caricamento conti in corso…';
    else if(!state.conti.length) summary.textContent='Nessun conto disponibile nel contesto selezionato.';
    else if(pendingAccount) summary.textContent='Il conto salvato nella bozza non è disponibile: seleziona un conto.';
    else summary.textContent=outcome;
    const invalid=!acct||!state.user||!state.year||$bank('btnBankImport').disabled||!included.length||errors.length||matchState!=='ready'||rows.some(r=>matching(r).length&&!r.matchDecision)||allProblems.some(issues=>issues.length);
    upload.disabled=!!(invalid||processing||importing||attempted||draftConflict);
    if($bank('bankBack'))$bank('bankBack').disabled=importing;
    file.disabled=processing||attempted||importing;account.disabled=attempted||importing||window.bankAccountsLoadState==='loading'||window.bankAccountsLoadState==='error'||!state.conti.length;reset.classList.toggle('hidden',!hasResult);reset.disabled=importing;
  }
  function syncBankAccounts(){const wanted=account.value||pendingAccount;fillSelect(account,state.conti,'— Seleziona conto —');if(wanted){account.value=wanted;pendingAccount=account.value?'':wanted;}account.dispatchEvent(new Event('input',{bubbles:true}));}
  window.addEventListener('aba:accounts-status',()=>{if(screen.classList.contains('hidden'))return;if(window.bankAccountsLoadState==='ready')syncBankAccounts();if(hasResult&&!attempted){checkMatches();}else render();});
  function prepareSourceRows(parsed){
    const counts=new Map();return parsed.map(r=>{const base=JSON.stringify([r.date,r.description,r.amount,!!r.booked,r.category||'']);const occurrence=counts.get(base)||0;counts.set(base,occurrence+1);return {...r,original:r.description,sourceKey:JSON.stringify([base,occurrence]),type:null,status:''};});
  }
  async function fingerprint(buffer){if(!globalThis.crypto?.subtle)return null;const digest=await crypto.subtle.digest('SHA-256',buffer);return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');}
  function applyParsed(newRows,newErrors,fingerprintValue){rows=newRows;errors=newErrors;sourceFingerprint=fingerprintValue;hasResult=rows.length>0||!errors.length;outcome='';render();if(hasResult&&chosenAccount())checkMatches();}
  function showRestore(newRows){
    const keys=new Set(rows.map(r=>r.sourceKey).filter(Boolean));restoreCandidates=newRows.filter(r=>!keys.has(r.sourceKey));
    const list=$bank('bankRestoreChoices');list.replaceChildren();
    restoreCandidates.forEach((r,i)=>{const label=document.createElement('label'),box=document.createElement('input'),text=document.createElement('span');box.type='checkbox';box.value=String(i);text.textContent=[r.date.split('-').reverse().join('/'),r.description,fmtEUR(r.amount),r.booked?'':'Non contabilizzata'].filter(Boolean).join(' · ');label.append(box,text);list.append(label);});
    $bank('bankRestoreEmpty').textContent=restoreCandidates.length?'Seleziona le operazioni mancanti da aggiungere.':'Non ci sono operazioni mancanti rispetto alla bozza.';
    $bank('bankRestoreSelected').disabled=true;$bank('bankRestoreAll').disabled=!restoreCandidates.length;$bank('bankRestoreDialog').showModal();$bank('bankRestoreCancel').focus();
  }
  $bank('bankRestoreChoices').addEventListener('change',()=>{$bank('bankRestoreSelected').disabled=!$bank('bankRestoreChoices').querySelector('input:checked');});
  function restoreRows(all){const selected=all?restoreCandidates:[...$bank('bankRestoreChoices').querySelectorAll('input:checked')].map(input=>restoreCandidates[Number(input.value)]).filter(Boolean);$bank('bankRestoreDialog').close();if(!selected.length)return;rows.push(...selected);restoreCandidates=[];outcome='';render();}
  $bank('bankRestoreCancel').onclick=()=>$bank('bankRestoreDialog').close();$bank('bankRestoreSelected').onclick=()=>restoreRows(false);$bank('bankRestoreAll').onclick=()=>restoreRows(true);
  async function readPdf(f){
    if(!f || attempted||importing)return; const id=++generation;processing=true;summary.textContent='Analisi del PDF sul dispositivo…';render();
    let parsed=null,hash=null;
    try{
      if(f.size>20*1024*1024)throw new Error('Il file supera 20 MB.');
      const buffer=await f.arrayBuffer();hash=await fingerprint(buffer);
      const pdfjs=await import('./vendor/pdfjs/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.min.mjs',document.baseURI).href;
      const task=pdfjs.getDocument({data:new Uint8Array(buffer),isEvalSupported:false});
      let doc;
      try{
        doc=await task.promise;if(doc.numPages>100)throw new Error('Il PDF supera 100 pagine.');
        const pages=[];for(let n=1;n<=doc.numPages;n++){const page=await doc.getPage(n);pages.push((await page.getTextContent()).items);page.cleanup();}
        const result=BankStatement.parsePages(pages);if(id!==generation)return;if(result.errors.length && hasResult){outcome='Il nuovo PDF non è stato riconosciuto. La bozza precedente è stata mantenuta.';return;}parsed={rows:prepareSourceRows(result.rows),errors:result.errors};
      }finally{if(doc)await doc.destroy();else await task.destroy();}
    }catch(err){if(id!==generation)return;const message=err?.name==='PasswordException'?'PDF protetto da password: usa una copia senza password.':'PDF non leggibile o formato non supportato.';if(hasResult)outcome=message+' La bozza precedente è stata mantenuta.';else errors=[message];}
    finally{if(id===generation){processing=false;render();}}
    if(id!==generation||!parsed)return;
    if(!hasResult)applyParsed(parsed.rows,parsed.errors,hash);
    else if(hash&&sourceFingerprint===hash&&rows.every(r=>typeof r.sourceKey==='string'))showRestore(parsed.rows);
    else confirmAction('Sostituire la bozza corrente con questo estratto? Il PDF è diverso oppure la bozza precedente non contiene informazioni sufficienti per riconoscerlo. Le modifiche alla bozza andranno perse.','Sostituisci bozza',()=>applyParsed(parsed.rows,parsed.errors,hash));
  }
  function confirmRemoval(r){
    if(attempted||importing||confirmDialog.open||!rows.includes(r))return;
    confirmAction('Vuoi rimuovere questa operazione dall’elenco da caricare? Non verrà eliminata dalla banca.','Rimuovi',()=>{const index=rows.indexOf(r);if(index>=0)rows.splice(index,1);render();});
  }
  function confirmAction(text,label,fn){$bank('bankConfirmText').textContent=text;$bank('bankConfirmAccept').textContent=label;$bank('bankConfirmAccept').classList.toggle('danger',label!=='Sì, carica');pendingAction=fn;confirmDialog.showModal();$bank(label==='Elimina bozza'||label==='Rimuovi'?'bankConfirmAccept':'bankConfirmCancel').focus();}
  $bank('bankConfirmCancel').onclick=()=>{pendingAction=null;confirmDialog.close();};
  $bank('bankConfirmAccept').onclick=()=>{const fn=pendingAction;pendingAction=null;confirmDialog.close();if(fn)fn();};
  confirmDialog.addEventListener('cancel',()=>{pendingAction=null;});
  upload.onclick=()=>{
    render();if(upload.disabled)return;
    const toSend=rows.filter(r=>r.matchDecision!=='ignore'),pending=toSend.filter(r=>!r.booked).length;
    confirmAction('Hai verificato tutte le '+toSend.length+' operazioni, le date, i segni, le tipologie e i conti dei giroconti? '+(pending?pending+' operazioni risultano non contabilizzate dalla banca. ':'')+'Verifica anche che non siano già presenti: il caricamento può creare duplicati.','Sì, carica',send);
  };
  async function send(){
    render();if(upload.disabled)return;const acct=chosenAccount();attempted=true;outcome='Caricamento in corso…';if(!persistDraft()){attempted=false;outcome='Caricamento bloccato: impossibile salvare lo stato di sicurezza sul dispositivo.';updateSummary();return;}importing=true;render();
    for(let i=0;i<rows.length;i++){
      const r=rows[i];if(r.matchDecision==='ignore')continue;const typ=validTypes(r).find(t=>String(t.value)===String(r.type)),category=visibleCategories().find(c=>String(c.value)===String(r.categoryId)),inc=r.amount>0;
      if(!state.user||!acct||problems(r,acct).length){r.status='Interrotta: contesto non più disponibile.';break;}
      const unit=state.unita,voce=r.transfer?null:{idconto:Number(acct.value),data_operazione:r.date+'T00:00:00.000Z',descrizione:r.description,e_importo:inc?r.amount:null,u_importo:inc?null:Math.abs(r.amount),e_idtipo:inc?Number(typ.value):null,u_idtipo:inc?null:Number(typ.value),e_descrizionetipo:inc?typ.label:null,u_descrizionetipo:inc?null:typ.label,conto:acct.label,idcategoria:category?Number(category.value):null,note:'HelperBA',unita_codice:unit?unit.cun+unit.prog:null,unita_nome:unit?.nome||null};
      r.status='Caricamento…';r.statusNode.textContent=r.status;if(!persistDraft()){r.status='Interrotta: impossibile salvare lo stato sul dispositivo.';break;}
      try{
        const other=otherAccount(r,acct);
        const giroconto=r.transfer?{dataEffettuazione:r.date+'T00:00:00.000Z',fromContoId:Number(inc?other.value:acct.value),toContoId:Number(inc?acct.value:other.value),importo:Math.abs(r.amount),note:transferNote(r)}:null;
        const result=r.transfer ? await api('/api/conto/saveGiroconto',{body:{req:transferReq(),giroconto}}) : await api('/api/vocecassa/save',{body:{req:buildReq(voce.idconto),vocecassa:voce}});
        if(typeof result==='string'||result==null||result===false||result?.success===false||result?.ok===false){r.status='Risposta non confermata: verifica sul Tool Bilancio prima di riprovare.';break;}
        r.status='Caricata';r.statusNode.textContent=r.status;if(!persistDraft()){r.status='Caricata; salvataggio locale non riuscito.';break;}
      }catch(err){r.status='Esito non confermato: verifica sul Tool Bilancio prima di riprovare.';break;}
    }
    importing=false;render();
    const done=rows.filter(r=>r.status==='Caricata').length,total=rows.filter(r=>r.matchDecision!=='ignore').length;
    outcome=done+' di '+total+' operazioni confermate. '+(done<total?'Caricamento interrotto: verifica la riga non confermata e le operazioni rimanenti nel Tool Bilancio prima di ripetere.':'Caricamento completato.');updateSummary();
  }
  reset.onclick=()=>confirmAction('Eliminare la bozza salvata su questo dispositivo? Se il caricamento era iniziato, verifica prima le operazioni nel Tool Bilancio per evitare duplicati.','Elimina bozza',()=>{
    try{if(draftKey){if(draftConflict || localStorage.getItem(draftKey)!==draftRaw){draftConflict=true;draftWarning='La bozza è stata modificata in un’altra scheda. Riapri l’app prima di continuare.';showDraftNotice();return;}localStorage.removeItem(draftKey);draftRaw=null;}}catch(e){draftWarning='Impossibile eliminare la bozza dal dispositivo.';showDraftNotice();return;}
    ++generation;++matchRun;matches=[];matchState='idle';sourceFingerprint=null;pendingAccount='';rows=[];errors=[];attempted=false;hasResult=false;outcome='';draftWarning='';file.value='';render();
  });
  let pendingHighlightRun=0;
  $bank('bankPending').addEventListener('click',()=>{
    let row=rowsEl.querySelector('.bank-unbooked');
    if(!row&&rows.some(r=>!r.booked)){statusFilter='all';$bank('bankSearch').value='';const trigger=$bank('bankFilterTrigger'),menu=$bank('bankFilterMenu');trigger?.classList.remove('bank-filter-active');menu?.querySelectorAll('[data-bank-filter]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.bankFilter==='all')));if($bank('bankFilter'))$bank('bankFilter').value='all';render();row=rowsEl.querySelector('.bank-unbooked');}
    if(!row)return;const run=++pendingHighlightRun,target=row;let pulseNumber=0;
    const pulse=()=>{if(run!==pendingHighlightRun||!target.isConnected)return;const pulseId=++pulseNumber;target.classList.remove('bank-pending-highlight');void target.offsetWidth;target.classList.add('bank-pending-highlight');setTimeout(()=>{if(run===pendingHighlightRun&&pulseId===pulseNumber)target.classList.remove('bank-pending-highlight');},2000);};
    const scroller=target.closest('.bank-table-scroll'),rect=target.getBoundingClientRect(),screenRect=screen.getBoundingClientRect();const needsScroll=(screen.scrollHeight>screen.clientHeight||scroller&&scroller.scrollHeight>scroller.clientHeight)&&Math.abs((rect.top+rect.bottom-screenRect.top-screenRect.bottom)/2)>40;
    let restarted=false;const restartAfterScroll=()=>{if(restarted)return;restarted=true;screen.removeEventListener('scrollend',restartAfterScroll);scroller?.removeEventListener('scrollend',restartAfterScroll);pulse();};
    if(needsScroll){screen.addEventListener('scrollend',restartAfterScroll,{once:true});scroller?.addEventListener('scrollend',restartAfterScroll,{once:true});setTimeout(restartAfterScroll,1800);}
    target.scrollIntoView({behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});target.focus({preventScroll:true});pulse();
  });
  const dropZone=$bank('bankDropZone');
  if(dropZone){
    for(const name of ['dragenter','dragover'])dropZone.addEventListener(name,e=>{e.preventDefault();if(!file.disabled){e.dataTransfer.dropEffect='copy';dropZone.classList.add('bank-drop-active');}});
    dropZone.addEventListener('dragleave',e=>{if(!dropZone.contains(e.relatedTarget))dropZone.classList.remove('bank-drop-active');});
    dropZone.addEventListener('drop',e=>{e.preventDefault();dropZone.classList.remove('bank-drop-active');if(file.disabled)return;const f=e.dataTransfer?.files?.[0];if(f)readPdf(f);});
  }
  file.addEventListener('change',()=>{
    const f=file.files?.[0];if(!f)return;
    file.value='';readPdf(f);
  });account.addEventListener('change',()=>{pendingAccount='';checkMatches();});
  function clearDescriptionErrors(e){for(const status of screen.querySelectorAll('.bank-description-combo [role=status][data-kind=error]'))if(!status.closest('.bank-description-combo').contains(e.target)){status.textContent='';delete status.dataset.kind;}}
  document.addEventListener('pointerdown',clearDescriptionErrors);document.addEventListener('focusin',clearDescriptionErrors);
  const filterTrigger=$bank('bankFilterTrigger'),filterMenu=$bank('bankFilterMenu');
  if(filterTrigger&&filterMenu){const closeFilter=()=>{filterMenu.hidden=true;filterTrigger.setAttribute('aria-expanded','false');};filterTrigger.addEventListener('click',()=>{filterMenu.hidden=!filterMenu.hidden;filterTrigger.setAttribute('aria-expanded',String(!filterMenu.hidden));if(!filterMenu.hidden){const anchor=filterTrigger.getBoundingClientRect(),menu=filterMenu.getBoundingClientRect();filterMenu.style.left=Math.max(8,Math.min(anchor.left,innerWidth-menu.width-8))+'px';filterMenu.style.top=(anchor.bottom+5+menu.height>innerHeight?Math.max(8,anchor.top-menu.height-5):anchor.bottom+5)+'px';}});document.addEventListener('scroll',e=>{if(!filterMenu.hidden&&!filterMenu.contains(e.target))closeFilter();},true);window.addEventListener('resize',closeFilter);filterMenu.addEventListener('click',e=>{const option=e.target.closest('[data-bank-filter]');if(!option)return;statusFilter=option.dataset.bankFilter;filterMenu.querySelectorAll('[data-bank-filter]').forEach(b=>b.setAttribute('aria-checked',String(b===option)));filterTrigger.classList.toggle('bank-filter-active',statusFilter!=='all');closeFilter();render();filterTrigger.focus({preventScroll:true});});document.addEventListener('pointerdown',e=>{if(!e.target.closest('.bank-status-filter'))closeFilter();});filterTrigger.parentElement.addEventListener('keydown',e=>{if(e.key==='Escape'&&!filterMenu.hidden){e.preventDefault();e.stopPropagation();closeFilter();filterTrigger.focus();}else if(e.key==='ArrowDown'&&!filterMenu.hidden){e.preventDefault();const options=[...filterMenu.querySelectorAll('button')],i=options.indexOf(document.activeElement);options[Math.min(i+1,options.length-1)]?.focus();}else if(e.key==='ArrowUp'&&!filterMenu.hidden){e.preventDefault();const options=[...filterMenu.querySelectorAll('button')],i=options.indexOf(document.activeElement);options[Math.max(0,i-1)]?.focus();}});}
  else $bank('bankFilter')?.addEventListener('change',e=>{statusFilter=e.target.value;render();});
  screen.querySelectorAll?.('.bank-sort').forEach(button=>{const label=button.textContent.trim();button.setAttribute('aria-label',label+': ordina crescente');button.dataset.direction='none';button.addEventListener('click',()=>{const key=button.dataset.sort;sortDirection=sortKey===key&&sortDirection==='ascending'?'descending':'ascending';sortKey=key;screen.querySelectorAll('.bank-sort').forEach(b=>{const active=b===button,asc=sortDirection==='ascending';b.dataset.direction=active?sortDirection:'none';b.parentElement.setAttribute('aria-sort',active?sortDirection:'none');b.setAttribute('aria-label',b.textContent.trim()+': ordina '+(active&&asc?'decrescente':'crescente')+(active?', attualmente '+(asc?'crescente':'decrescente'):''));b.querySelector('path').setAttribute('d',active?(asc?'M5 14l7-7 7 7':'M5 10l7 7 7-7'):'M7 10l5-5 5 5M7 14l5 5 5-5');});render();});});
  const actions=screen.querySelector?.('.bank-actions'),desktopActions=$bank('bankActionsDesktop'),mobileActions=$bank('bankActionsMobile');if(actions&&desktopActions&&mobileActions&&window.matchMedia){const media=window.matchMedia('(min-width:701px)');const move=()=>(media.matches?desktopActions:mobileActions).append(actions);move();media.addEventListener?.('change',move);}
  $bank('bankSearch').addEventListener('input',render);$bank('bankCheckAgain').addEventListener('click',checkMatches);
  $bank('btnBankImport').onclick=()=>{
    if(!state.user||$bank('btnBankImport').disabled)return;
    syncBankAccounts();
    const key=contextKey();if(key!==draftKey || !hasResult){draftKey=key;loadDraft();}
    marker=Date.now().toString(36)+Math.random().toString(36).slice(2);history.pushState({...history.state,abaBank:marker},'');document.querySelector('.wrap').inert=true;screen.classList.remove('hidden');screen.focus({preventScroll:true});render();if(hasResult&&chosenAccount()&&!attempted)checkMatches();
  };
  function closeBank(){closeInlineDropdown();if(filterMenu){filterMenu.hidden=true;filterTrigger?.setAttribute('aria-expanded','false');}if(confirmDialog.open)confirmDialog.close();if($bank('bankRestoreDialog').open)$bank('bankRestoreDialog').close();screen.classList.add('hidden');document.querySelector('.wrap').inert=false;$bank('btnBankImport').focus({preventScroll:true});}
  function navigateBankBack(){if(importing)return;if(history.state?.abaBank===marker)history.back();else closeBank();}
  if($bank('bankBack'))$bank('bankBack').onclick=navigateBankBack;
  window.addEventListener('popstate',()=>{
    if(!screen.classList.contains('hidden')&&history.state?.abaBank!==marker){
      if(importing){history.pushState({...history.state,abaBank:marker},'');return;}
      closeBank();
    }
  });
  screen.addEventListener('keydown',e=>{if(e.key==='Escape'||(e.key==='ArrowLeft'&&e.altKey)){e.preventDefault();navigateBankBack();return;}if(e.key==='Tab'){const items=[...screen.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')].filter(el=>el.tabIndex>=0 && el.getClientRects().length);if(items.length&&e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items[items.length-1].focus();}else if(items.length&&!e.shiftKey&&document.activeElement===items[items.length-1]){e.preventDefault();items[0].focus();}}});
  screen.addEventListener('touchstart',e=>{const t=e.touches[0];screen._swipe=!e.target.closest('.bank-drawer')&&e.touches.length===1&&t.clientX<=24?{x:t.clientX,y:t.clientY}:null;},{passive:true});
  screen.addEventListener('touchend',e=>{const p=screen._swipe;screen._swipe=null;if(!p||importing)return;const t=e.changedTouches[0],dx=t.clientX-p.x,dy=t.clientY-p.y;if(dx>70&&dx>Math.abs(dy)*1.5)navigateBankBack();},{passive:true});
  window.bankSessionLost=()=>{screen.classList.add('hidden');document.querySelector('.wrap').inert=false;if(confirmDialog.open)confirmDialog.close();};
  window.addEventListener('beforeunload',e=>{if(importing){e.preventDefault();e.returnValue='';}});
  document.addEventListener('click',e=>{if(e.target?.id==='btnLogout'||e.target?.id==='btnForget'){++generation;rows=[];errors=[];attempted=false;processing=false;hasResult=false;outcome='';draftKey=null;file.value='';screen.classList.add('hidden');document.querySelector('.wrap').inert=false;}});
})();
