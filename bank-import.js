/* Importazione estratto conto. Le bozze sono salvate localmente, senza il PDF. */
(function(){
  'use strict';
  const $bank=id=>document.getElementById(id);
  const screen=$bank('bankScreen'), file=$bank('bankFile'), account=$bank('bankAccount'), compare=$bank('bankCompareAccount'), rowsEl=$bank('bankRows'), summary=$bank('bankSummary'), upload=$bank('bankUpload'), reset=$bank('bankReset');
  const confirmDialog=$bank('bankConfirmDialog');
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
  let rows=[], errors=[], processing=false, attempted=false, importing=false, marker=null, generation=0, pendingAction=null, hasResult=false, outcome='';
  let draftKey=null, draftWarning='', draftNotice=null, draftRaw=null, draftConflict=false;
  let matches=[], matchState='idle', matchRun=0, matchAccount='', compareTouched=false, selection=new Set();
  function contextKey(){
    const user=state.user?.userInfo?.codiceSocio, year=state.year?.value, i=state.incarico, u=state.unita;
    if(user==null || year==null)return null;
    return 'ab_bank_draft_v1:'+JSON.stringify([user,year,i?.tipoIncarico??null,i?.accessoTipo??null,i?.dati?.creg??null,i?.dati?.czona??null,i?.dati?.ord??null,i?.codiceUnita??null,u?.cun??null,u?.prog??null]);
  }
  function persistDraft(){
    if(!draftKey || processing || !hasResult || draftConflict)return false;
    try{
      if(localStorage.getItem(draftKey)!==draftRaw){draftConflict=true;draftWarning='La bozza è stata modificata in un’altra scheda. Riapri l’app prima di continuare.';return false;}
      const clean=rows.map(r=>({date:r.date,description:r.description,amount:r.amount,booked:r.booked,category:r.category,descriptionId:r.descriptionId??null,categoryId:r.categoryId??null,mapSource:r.mapSource??null,type:r.type??null,transfer:!!r.transfer,otherAccount:r.otherAccount??null,matchDecision:r.matchDecision||null,status:r.status||''}));
      const raw=JSON.stringify({version:1,account:account.value,compareAccount:compare.value,compareTouched,rows:clean,errors,attempted,outcome});localStorage.setItem(draftKey,raw);draftRaw=raw;
      draftWarning='';return true;
    }catch(e){draftWarning='Impossibile salvare la bozza sul dispositivo. Non chiudere l’app: le modifiche potrebbero andare perse.';return false;}
  }
  function loadDraft(){
    rows=[];errors=[];attempted=false;hasResult=false;outcome='';file.value='';account.value='';compare.value='';compareTouched=false;draftWarning='';draftRaw=null;draftConflict=false;
    if(!draftKey){draftWarning='Salvataggio locale non disponibile per questo account o anno.';return;}
    try{
      const raw=localStorage.getItem(draftKey);draftRaw=raw;if(!raw)return;
      const d=JSON.parse(raw);
      if(d.version!==1 || !Array.isArray(d.rows) || !Array.isArray(d.errors) || d.rows.some(r=>typeof r.description!=='string'||typeof r.date!=='string'||!Number.isFinite(r.amount)))throw new Error('Bozza non valida');
      rows=d.rows;errors=d.errors;attempted=!!d.attempted;hasResult=true;account.value=d.account||'';compare.value=d.compareAccount||d.account||'';compareTouched=!!d.compareTouched;
      outcome=attempted?'Bozza ripristinata dopo un caricamento già avviato. Verifica tutte le operazioni nel Tool Bilancio prima di iniziare un nuovo estratto, per evitare duplicati.': '';
    }catch(e){draftWarning='Impossibile leggere la bozza salvata su questo dispositivo.';}
  }
  function showDraftNotice(){
    if(!draftNotice){draftNotice=document.createElement('p');draftNotice.id='bankDraftNotice';draftNotice.setAttribute('aria-live','polite');summary.after(draftNotice);}
    draftNotice.textContent=draftWarning;
  }
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
  function categoryMatch(name){const matches=visibleCategories().filter(c=>Number.isInteger(Number(c.value)) && Number(c.value)>0 && norm(c.label)===norm(name));return matches.length===1?matches[0]:null;}
  function chosenAccount(){return state.conti.find(c=>Number.isInteger(Number(c.value)) && Number(c.value)>0 && String(c.value)===account.value);}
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
  function visibleRow(r){const q=norm($bank('bankSearch')?.value||''),filter=$bank('bankFilter')?.value||'all',candidate=matching(r).length>0;return (!q||norm([r.description,r.date,fmtEUR(r.amount)].join(' ')).includes(q))&&(filter==='all'||filter==='matched'&&candidate&&r.matchDecision!=='include'||filter==='unmatched'&&matchState==='ready'&&(!candidate||r.matchDecision==='include')||filter==='selected'&&selection.has(r)||filter==='unbooked'&&!r.booked);}
  function matching(r){const cents=Math.round(r.amount*100);return matches.filter(x=>String(x.data_operazione||'').slice(0,10)===r.date&&((r.amount>0&&Number(x.e_importo)>0&&Math.round(Number(x.e_importo)*100)===cents)||(r.amount<0&&Number(x.u_importo)>0&&Math.round(Number(x.u_importo)*100)===-cents)));}
  async function checkMatches(){
    const acct=state.conti.find(c=>Number(c.value)>0&&String(c.value)===compare.value),run=++matchRun,key=contextKey();matchAccount=acct?String(acct.value):'';matches=[];rows.forEach(r=>{r.matchDecision=null;});
    if(!acct||!hasResult){matchState='idle';render();return;}
    matchState='loading';render();
    try{const result=await postReq('/api/vocecassa/listbyparams',{...buildReq(Number(acct.value)),loadMovimentiGroupedRF:true});if(run!==matchRun||key!==contextKey()||String(compare.value)!==matchAccount)return;if(!Array.isArray(result)||result.some(x=>!x||typeof x!=='object'))throw Error('Risposta non valida');matches=result.filter(x=>String(x.idconto)===matchAccount&&!x.is_saldoiniziale&&!x.is_saldoiniziale_manuale&&!x.is_saldo_totale);matchState='ready';}
    catch(e){if(run!==matchRun)return;matchState='error';}
    render();
  }
  function decision(r,value){r.matchDecision=value;render();}
  function matchDetails(r){
    const candidates=matching(r);if(!candidates.length)return null;
    const wrap=document.createElement('div');wrap.className='bank-matches';const details=document.createElement('details');details.className='bank-match-details';const title=document.createElement('summary');title.textContent='Confronta ('+candidates.length+')';details.append(title);
    for(const item of candidates){const p=paragraph([String(item.data_operazione||'').slice(0,10).split('-').reverse().join('/'),item.descrizione||'—',fmtEUR(r.amount),item.e_descrizionetipo||item.u_descrizionetipo||'',item.note||''].filter(Boolean).join(' · '));details.append(p);}wrap.append(details);
    const actions=document.createElement('div');actions.className='bank-match-actions';for(const [value,text] of [['ignore','Già presente: non caricare'],['include','Operazione distinta: carica']]){const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-pressed',String(r.matchDecision===value));b.disabled=attempted||importing;b.onclick=()=>decision(r,value);actions.append(b);}wrap.append(actions);return wrap;
  }
  function paragraph(text,cls){const p=document.createElement('p');p.textContent=text;if(cls)p.className=cls;return p;}
  function descriptionContext(){const i=state.incarico;return {userId:state.user?.userInfo?.codiceSocio,yearId:state.year?.value,role:i?.tipoIncarico,access:i?.accessoTipo,region:i?.dati?.creg,zone:i?.dati?.czona,group:i?.dati?.ord,roleUnit:i?.codiceUnita,unitCode:categoryUnitCode()};}
  function savedDescriptions(){
    try{
      return {items:DescriptionStore.createStore(localStorage,descriptionContext(),()=>({}),()=> '').read().items,error:''};
    }catch(e){return {items:[],error:e.message||'Impossibile leggere le descrizioni salvate.'};}
  }
  function render(){
    rowsEl.replaceChildren();const acct=chosenAccount(), descriptions=savedDescriptions();
    rows.forEach((r,i)=>{if(visibleRow(r))renderRow(r,i,acct,descriptions);});
    updateSummary();
  }
  function renderRow(r,i,acct,descriptions,previous){
      if(r.categoryId===undefined){r.categoryId=categoryMatch(r.category)?.value||null;if(r.categoryId && window.TypeMapping){const initial=window.TypeMapping.apply(r.amount>0?'i':'o','category',r.type,r.categoryId,validTypes(r),visibleCategories());r.type=initial.type||null;r.mapSource='category';}}
      const row=document.createElement('article');row.className='bank-row'+(r.booked?'':' bank-unbooked');row.tabIndex=-1;row.setAttribute('aria-label','Operazione '+(i+1));
      const select=document.createElement('input');select.type='checkbox';select.className='bank-row-select';select.checked=selection.has(r);select.disabled=attempted||importing;select.setAttribute('aria-label','Seleziona operazione '+(i+1));select.addEventListener('change',()=>{if(select.checked)selection.add(r);else selection.delete(r);updateSummary();});row.append(select);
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
        error(err){status.textContent=err.message||String(err);},saved(){status.textContent='Descrizione salvata e aggiunta alla mappatura.';}
      };
      input.addEventListener('input',()=>{r.description=input.value;r.descriptionId=null;input.setAttribute('aria-invalid',String(!r.description.trim()));window.updateDescriptionSaveState?.();updateSummary();});
      combo.append(status);row.append(combo);window.attachDescriptionPicker?.(input,list,toggle,save,picker);
      if(descriptions.error)row.append(paragraph(descriptions.error,'bank-warning'));
      row.append(paragraph(r.amount>0?fmtEUR(r.amount):'—','bank-amount bank-income'+(r.amount>0?'':' bank-amount-empty')));row.append(paragraph(r.amount<0?fmtEUR(Math.abs(r.amount)):'—','bank-amount bank-expense'+(r.amount<0?'':' bank-amount-empty')));
      const typeCell=document.createElement('div');typeCell.className='bank-type-cell';row.append(typeCell);
      const transferLabel=document.createElement('label');transferLabel.className='bank-transfer-check';
      const check=document.createElement('input');check.type='checkbox';check.checked=!!r.transfer;check.disabled=attempted||importing;check.setAttribute('aria-label','Giroconto operazione '+(i+1));
      check.addEventListener('change',()=>{r.transfer=check.checked;refreshRow(r,i,row,true);});const transferText=document.createElement('span');transferText.className='bank-transfer-text';transferText.textContent='Giroconto';transferLabel.append(check,transferText);row.insertBefore(transferLabel,typeCell);
      const label=document.createElement('label');label.htmlFor=(r.transfer?'bankRowAccount-':'bankRowType-')+i;label.textContent=r.transfer?(r.amount>0?'Dal conto *':'Verso il conto *'):'Tipologia *';typeCell.append(label);
      const dropdown=document.createElement('select');dropdown.id=label.htmlFor;dropdown.disabled=attempted||importing;
      const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=r.transfer?'— Seleziona conto —':'— Seleziona tipologia —';dropdown.append(placeholder);
      const mapped=window.TypeMapping?.apply(dir,r.mapSource,r.type,r.categoryId,validTypes(r),visibleCategories());
      const visibleTypes=(!r.transfer&&r.mapSource==='category'&&mapped?.allowed)?validTypes(r).filter(t=>mapped.allowed.includes(String(t.value))):validTypes(r);
      (r.transfer?transferAccounts().filter(c=>String(c.value)!==String(acct?.value)):visibleTypes).forEach(t=>{const option=document.createElement('option');option.value=t.value;option.textContent=t.label;dropdown.append(option);});
      dropdown.value=(r.transfer?r.otherAccount:r.type)||'';dropdown.addEventListener('change',()=>{if(r.transfer){r.otherAccount=dropdown.value||null;refreshRow(r,i,row);}else{r.type=dropdown.value||null;r.mapSource='type';const m=window.TypeMapping?.apply(dir,'type',r.type,r.categoryId,validTypes(r),visibleCategories());if(m)r.categoryId=m.category||null;refreshRow(r,i,row);}});typeCell.append(dropdown);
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
        row.append(paragraph('Operazione non contabilizzata: tieni premuto per rimuoverla dalla lista.','bank-warning'));
        const remove=document.createElement('button');remove.type='button';remove.className='bank-remove';remove.textContent='Rimuovi dalla lista';remove.disabled=attempted||importing;
        remove.setAttribute('aria-label','Rimuovi dalla lista operazione non contabilizzata '+(i+1));
        remove.onclick=()=>confirmRemoval(r);row.append(remove);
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
      if(!r.booked)statusCell.append(paragraph('Non contabilizzata','bank-state bank-state-unbooked'));
      const reviewState=matchState!=='ready'?'Da verificare':matching(r).length&&r.matchDecision!=='include'?'Sospesa':'Verificata';statusCell.append(paragraph(reviewState,'bank-state bank-state-'+(reviewState==='Sospesa'?'suspended':reviewState==='Verificata'?'verified':'pending')));
      if(r.matchDecision==='ignore')statusCell.append(paragraph('Non verrà caricata','bank-state-note'));
      r.issuesNode=paragraph('', 'bank-warning');statusCell.append(r.issuesNode);
      r.statusNode=paragraph(r.status||'', 'bank-status');statusCell.append(r.statusNode);
      const match=matchDetails(r);if(match)statusCell.append(match);const unbookedWarning=row.querySelector(':scope > .bank-warning'),removeButton=row.querySelector(':scope > .bank-remove');if(unbookedWarning)statusCell.append(unbookedWarning);if(removeButton)statusCell.append(removeButton);row.append(statusCell);
      const candidates=matching(r);
      const shell=document.createElement('div');shell.className='bank-entry'+(candidates.length?' has-match':'');
      const drawer=document.createElement('div');drawer.className='bank-drawer';row.classList.toggle('bank-chosen',r.matchDecision==='include');drawer.append(row);
      if(candidates.length){const peer=document.createElement('article');peer.className='bank-tool-card'+(r.matchDecision==='ignore'?' bank-chosen':'');peer.tabIndex=0;peer.append(paragraph('Operazione già presente sul Tool','bank-tool-title'));for(const c of candidates)peer.append(paragraph([String(c.data_operazione||'').slice(0,10).split('-').reverse().join('/'),c.descrizione||'—',fmtEUR(r.amount),c.e_descrizionetipo||c.u_descrizionetipo||'',c.note||''].filter(Boolean).join(' · ')));const use=document.createElement('button');use.type='button';use.textContent='Già presente: non caricare';use.disabled=attempted||importing;use.onclick=()=>decision(r,'ignore');peer.append(use);drawer.append(peer);
        let scrollTimer;drawer.addEventListener('scroll',()=>{if(innerWidth>700||attempted||importing)return;clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{if(!drawer.isConnected)return;const side=drawer.scrollLeft>drawer.clientWidth/2?'ignore':'include';if(side!==r.matchDecision)decision(r,side);},150);},{passive:true});
      }
      shell.append(drawer);if(previous)previous.closest('.bank-entry').replaceWith(shell);else rowsEl.append(shell);
      if(candidates.length&&r.matchDecision==='ignore'&&innerWidth<=700)requestAnimationFrame(()=>{drawer.scrollLeft=drawer.clientWidth;});
      window.registerSelectMenu?.(dropdown);if(catSelect)window.registerSelectMenu?.(catSelect);
      return row;
  }
  function refreshRow(r,i,previous,focusTransfer=false){
    const row=renderRow(r,i,chosenAccount(),savedDescriptions(),previous);
    if(focusTransfer)row.querySelector('.bank-transfer-check input').focus({preventScroll:true});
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
    $bank('bankReviewControls').classList.toggle('hidden',!showCounters);const visible=rows.filter(visibleRow);$bank('bankSelectAll').checked=visible.length>0&&visible.every(r=>selection.has(r));$bank('bankSelectAll').indeterminate=visible.some(r=>selection.has(r))&&!$bank('bankSelectAll').checked;$bank('bankDeleteSelected').disabled=!selection.size||attempted||importing;$bank('bankCheckAgain').disabled=!compare.value||!hasResult||matchState==='loading'||attempted||importing;$bank('bankMatchStatus').textContent=matchState==='loading'?'Verifica sul Tool in corso…':matchState==='error'?'Verifica non riuscita: riprova prima di caricare.':matchState==='ready'?rows.filter(r=>matching(r).length).length+' possibili corrispondenze':'Seleziona un conto per il confronto.';
    $bank('bankStats').classList.toggle('hidden',!showCounters);
    $bank('bankReadyBox').classList.toggle('hidden',!showCounters);
    screen.classList.toggle('has-counters',showCounters);
    $bank('bankDetected').textContent='Operazioni rilevate: '+rows.length;
    $bank('bankPending').textContent='Operazioni non contabilizzate: '+pending;
    $bank('bankPending').disabled=pending===0;
    $bank('bankReady').textContent='Operazioni pronte: '+(included.length-missing)+'/'+included.length;
    if(errors.length) summary.textContent='Lettura non completata: '+errors.join(' ')+' Nessuna operazione può essere caricata.';
    else if(processing) summary.textContent='Analisi del PDF sul dispositivo…';
    else summary.textContent=outcome;
    const invalid=!acct||!state.user||!state.year||$bank('btnBankImport').disabled||!included.length||errors.length||matchState!=='ready'||rows.some(r=>matching(r).length&&!r.matchDecision)||allProblems.some(issues=>issues.length);
    upload.disabled=!!(invalid||processing||importing||attempted||draftConflict);
    if($bank('bankBack'))$bank('bankBack').disabled=importing;
    file.disabled=processing||attempted||importing;account.disabled=attempted||importing;compare.disabled=attempted||importing;reset.classList.toggle('hidden',!hasResult);reset.disabled=importing;
  }
  async function readPdf(f){
    if(!f || attempted||importing)return; const id=++generation;processing=true;summary.textContent='Analisi del PDF sul dispositivo…';render();
    try{
      if(f.size>20*1024*1024)throw new Error('Il file supera 20 MB.');
      const pdfjs=await import('./vendor/pdfjs/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.min.mjs',document.baseURI).href;
      const task=pdfjs.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false});
      let doc;
      try{
        doc=await task.promise;if(doc.numPages>100)throw new Error('Il PDF supera 100 pagine.');
        const pages=[];for(let n=1;n<=doc.numPages;n++){const page=await doc.getPage(n);pages.push((await page.getTextContent()).items);page.cleanup();}
        const result=BankStatement.parsePages(pages);if(id!==generation)return;if(result.errors.length && hasResult){outcome='Il nuovo PDF non è stato riconosciuto. La bozza precedente è stata mantenuta.';return;}outcome='';selection.clear();rows=result.rows.map(r=>({...r,original:r.description,type:null,status:''}));errors=result.errors;hasResult=rows.length>0||!errors.length;
      }finally{if(doc)await doc.destroy();else await task.destroy();}
    }catch(err){if(id!==generation)return;const message=err?.name==='PasswordException'?'PDF protetto da password: usa una copia senza password.':'PDF non leggibile o formato non supportato.';if(hasResult)outcome=message+' La bozza precedente è stata mantenuta.';else errors=[message];}
    finally{if(id===generation){processing=false;render();if(hasResult&&compare.value)checkMatches();}}
  }
  function confirmRemoval(r){
    if(attempted||importing||confirmDialog.open||!rows.includes(r))return;
    confirmAction('Vuoi rimuovere questa operazione dall’elenco da caricare? Non verrà eliminata dalla banca.','Rimuovi',()=>{const index=rows.indexOf(r);if(index>=0)rows.splice(index,1);selection.delete(r);render();});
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
    ++generation;++matchRun;matches=[];matchState='idle';selection.clear();rows=[];errors=[];attempted=false;hasResult=false;outcome='';draftWarning='';file.value='';render();
  });
  $bank('bankPending').addEventListener('click',()=>{const row=rowsEl.querySelector('.bank-unbooked');if(row){row.scrollIntoView({behavior:'smooth',block:'center'});row.focus({preventScroll:true});}});
  file.addEventListener('change',()=>{
    const f=file.files?.[0];if(!f)return;
    if(hasResult){file.value='';confirmAction('Sostituire la bozza corrente con questo estratto? Le modifiche alla bozza andranno perse se il nuovo PDF viene letto correttamente.','Sostituisci bozza',()=>readPdf(f));}
    else readPdf(f);
  });account.addEventListener('change',()=>{if(!compareTouched){compare.value=account.value;compare.dispatchEvent(new Event('input',{bubbles:true}));}checkMatches();});compare.addEventListener('change',()=>{compareTouched=true;checkMatches();});
  $bank('bankSearch').addEventListener('input',render);$bank('bankFilter').addEventListener('change',render);$bank('bankCheckAgain').addEventListener('click',checkMatches);
  $bank('bankSelectAll').addEventListener('change',e=>{for(const r of rows.filter(visibleRow)){if(e.target.checked)selection.add(r);else selection.delete(r);}render();});
  $bank('bankDeleteSelected').addEventListener('click',()=>{if(!selection.size||attempted||importing)return;confirmAction('Rimuovere '+selection.size+' operazioni selezionate dalla bozza? Nessuna operazione verrà eliminata dalla banca o dal Tool.','Rimuovi',()=>{rows=rows.filter(r=>!selection.has(r));selection.clear();render();});});
  $bank('btnBankImport').onclick=()=>{
    if(!state.user||$bank('btnBankImport').disabled)return;
    const old=account.value,oldCompare=compare.value;fillSelect(account,state.conti,'— Seleziona conto —');fillSelect(compare,state.conti,'— Seleziona conto —');if(old)account.value=old;if(oldCompare)compare.value=oldCompare;compare.dispatchEvent(new Event('input',{bubbles:true}));
    const key=contextKey();if(key!==draftKey || !hasResult){draftKey=key;loadDraft();}
    marker=Date.now().toString(36)+Math.random().toString(36).slice(2);history.pushState({...history.state,abaBank:marker},'');document.querySelector('.wrap').inert=true;screen.classList.remove('hidden');screen.focus({preventScroll:true});render();if(hasResult&&compare.value&&!attempted)checkMatches();
  };
  function closeBank(){if(confirmDialog.open)confirmDialog.close();screen.classList.add('hidden');document.querySelector('.wrap').inert=false;$bank('btnBankImport').focus({preventScroll:true});}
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
