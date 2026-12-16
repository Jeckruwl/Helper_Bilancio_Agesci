/* Prima nota: lettura e modifica delle operazioni ordinarie del Tool. */
(function(){
  'use strict';
  const $l=id=>document.getElementById(id),screen=$l('ledgerScreen'),status=$l('ledgerStatusMessage'),list=$l('ledgerRows'),year=$l('ledgerYear'),account=$l('ledgerAccount'),unit=$l('ledgerUnit');
  let rows=[],accounts=[],categories=[],marker=null,version=0,context=null,ready=false;
  let actionRow=null,busy=false,editTypes={i:[],o:[]},summaryGroups=[];
  const key=()=>JSON.stringify([state.user?.userInfo?.codiceSocio??null,state.year?.value??null,state.incarico?.tipoIncarico??null,state.incarico?.accessoTipo??null,state.incarico?.dati?.creg??null,state.incarico?.dati?.czona??null,state.incarico?.dati?.ord??null,state.incarico?.codiceUnita??null,state.unita?.cun??null,state.unita?.prog??null]);
  const canChooseUnit=()=>!!state.incarico&&[3,4].includes(state.incarico.accessoTipo)&&Array.isArray(state.incarico.dati?.unita)&&state.incarico.dati.unita.length>0;
  const date=s=>{if(!s)return '—';const m=String(s).match(/^(\d{4})-(\d\d)-(\d\d)/);return m?m[3]+'/'+m[2]+'/'+m[1]:String(s);};
  const amount=x=>{if(x===null||x===undefined||x==='')return null;const n=Number(x);return Number.isFinite(n)?n:null;};
  function option(sel,value,text){const o=document.createElement('option');o.value=String(value);o.textContent=String(text);sel.append(o);}
  function syncStatus(mode){const overlay=$l('ledgerStatus');overlay.hidden=!status.textContent.trim();overlay.dataset.state=mode;}
  function resetTotals(){$l('ledgerOpening').textContent='—';$l('ledgerIncome').textContent='—';$l('ledgerExpense').textContent='—';$l('ledgerClosing').textContent='—';$l('ledgerClosing').classList.remove('positive','negative');}
  function clear(){ready=false;rows=[];list.replaceChildren();resetTotals();}
  function reqForSelection(conto){
    const req=buildReq(conto);req.rendicontoid=year.value?Number(year.value):null;
    if(canChooseUnit()){
      const u=state.incarico.dati.unita.find(x=>String(x.cun)+String(x.prog)===unit.value);
      req.codiceUnita=u?String(u.cun)+String(u.prog):(state.incarico.codiceUnita||null);
      req.unita_nome=u?u.nome:getNomeUnitaByIncarico(state.incarico);
    }
    return req;
  }
  function initialize(){
    year.replaceChildren();const years=state.allYears?.length?state.allYears:state.years||[];
    for(const y of years)if(y?.value!=null)option(year,y.value,y.label||y.value);
    if(![...year.options].some(o=>o.value===String(state.year?.value)))option(year,state.year.value,state.year.label||state.year.value);
    year.value=String(state.year.value);
    unit.replaceChildren();if(canChooseUnit()){option(unit,'','Tutte le unità');for(const u of state.incarico.dati.unita)option(unit,String(u.cun)+String(u.prog),u.nome?String(u.cun)+String(u.prog)+' — '+u.nome:String(u.cun)+String(u.prog));unit.value=state.unita?String(state.unita.cun)+String(state.unita.prog):'';unit.disabled=false;}
    else{option(unit,'',state.unita?.nome||getNomeUnitaByIncarico(state.incarico)||'Unità del contesto');unit.disabled=true;}
    account.replaceChildren();option(account,'','Tutti i conti');account.disabled=true;summaryGroups=[];renderTabs();
  }
  function category(r){const v=r.categoria||r.categoria_nome||r.descrizionecategoria||r.categoriaLabel;if(typeof v==='string')return v;return categories.find(c=>String(c.value)===String(r.idcategoria))?.label||'';}
  function cell(tr,text,cls){const td=document.createElement('td');if(cls)td.className=cls;td.textContent=text===null||text===undefined||text===''?'—':String(text);tr.append(td);}
  // Importi assenti sul lato opposto sono ammessi, ma non quelli non numerici.
  function amounts(r){
    const e=amount(r.e_importo),u=amount(r.u_importo);
    const invalid=(v,n)=>v!==null&&v!==undefined&&v!==''&&n===null;
    if((e===null&&u===null)||invalid(r.e_importo,e)||invalid(r.u_importo,u))return null;
    return {e:Math.round((e??0)*100),u:Math.round((u??0)*100)};
  }
  // Il Tool distingue saldi iniziali calcolati e inseriti manualmente.
  const isOpening=r=>r.is_saldoiniziale===true||r.is_saldoiniziale_manuale===true;
  function renderTabs(){
    const tabs=$l('ledgerUnitTabs'),panel=$l('ledgerAccountsPanel');tabs.replaceChildren();
    const opts=canChooseUnit()?[{value:'',label:'Gruppo'},...[...unit.options].filter(o=>o.value).map(o=>({value:o.value,label:o.textContent}))]:[{value:'',label:unit.options[0]?.textContent||'Unità'}];
    opts.forEach((item,index)=>{const tab=document.createElement('button');tab.type='button';tab.id='ledgerUnitTab'+index;tab.className='ledger-unit-tab';tab.setAttribute('role','tab');tab.setAttribute('aria-controls','ledgerAccountsPanel');const active=item.value===unit.value;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;tab.textContent=item.label;tab.addEventListener('click',()=>{if(unit.value===item.value){if(account.value){account.value='';account.dispatchEvent(new Event('change',{bubbles:true}));}return;}unit.value=item.value;renderTabs();tabs.querySelector('[aria-selected=true]')?.focus({preventScroll:true});unit.dispatchEvent(new Event('change',{bubbles:true}));});tab.addEventListener('keydown',e=>{let next=index;if(e.key==='ArrowRight')next=(index+1)%opts.length;else if(e.key==='ArrowLeft')next=(index+opts.length-1)%opts.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=opts.length-1;else return;e.preventDefault();const target=tabs.querySelectorAll('[role=tab]')[next];target.click();tabs.querySelector('[aria-selected=true]')?.focus({preventScroll:true});});tabs.append(tab);if(active)panel.setAttribute('aria-labelledby',tab.id);});
  }
  function renderAccounts(){
    const body=$l('ledgerAccountsRows'),focused=body.contains(document.activeElement)?document.activeElement.dataset.accountId:null;body.replaceChildren();
    for(const group of summaryGroups){
      if(group.title){const header=document.createElement('tr'),th=document.createElement('th');th.colSpan=9;th.scope='rowgroup';th.textContent=group.title;header.className='ledger-account-group';header.append(th);body.append(header);}
      if(group.error){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=9;td.textContent='Impossibile caricare i conti di questa unità.';tr.append(td);body.append(tr);continue;}
      const openings=group.rows.filter(isOpening),movements=group.rows.filter(r=>!isOpening(r)&&r.is_saldo_totale!==true),ids=new Set(group.accounts.map(a=>String(a.value))),unassigned=movements.some(r=>!ids.has(String(r.idconto)));
      for(const a of group.accounts){const id=String(a.value),tr=document.createElement('tr'),name=document.createElement('td'),button=document.createElement('button');button.type='button';button.className='ledger-account-link';button.dataset.accountId=id;button.setAttribute('aria-pressed',String(account.value===id));button.textContent=a.label||id;button.setAttribute('aria-label','Mostra operazioni conto '+(a.label||id));if(account.value===id)button.setAttribute('aria-current','true');button.onclick=()=>{if(![...account.options].some(o=>o.value===id))option(account,id,a.label||id);account.value=id;account.dispatchEvent(new Event('change',{bubbles:true}));};name.append(button);tr.append(name);
        const pertinent=a.pertinente??a.is_pertinente;cell(tr,pertinent===true||pertinent===1?'Sì':pertinent===false||pertinent===0?'No':'—');cell(tr,a.descrizione||a.description||'');cell(tr,date(a.data_inizio_attivita));cell(tr,date(a.data_fine_attivita));
        const open=openings.filter(r=>String(r.idconto)===id),v=open.length===1?amounts(open[0]):null,opening=v?v.e-v.u:null,entries=movements.filter(r=>String(r.idconto)===id).map(amounts),valid=!unassigned&&entries.every(Boolean),income=valid?entries.reduce((n,x)=>n+x.e,0):null,expense=valid?entries.reduce((n,x)=>n+x.u,0):null;
        for(const [i,amount] of [opening,income,expense,opening!==null&&valid?opening+income-expense:null].entries()){const known=amount!==null&&Number.isSafeInteger(amount);let cls='ledger-account-amount';if(known){if(i===1)cls+=' ledger-account-income';else if(i===2)cls+=' ledger-account-expense';else if(amount>0)cls+=' ledger-account-positive';else if(amount<0)cls+=' ledger-account-negative';}cell(tr,known?fmtEUR(amount/100):'—',cls);}body.append(tr);
      }
    }
    if(focused!=null)[...body.querySelectorAll('.ledger-account-link')].find(b=>b.dataset.accountId===focused)?.focus({preventScroll:true});
  }
  async function loadGroupSummaries(run,c){
    if(!canChooseUnit()||unit.value)return;
    const choices=[...unit.options].filter(o=>o.value).map(o=>({value:o.value,label:o.textContent}));
    const result=await Promise.all(choices.map(async u=>{try{const req={...reqForSelection(0),codiceUnita:u.value,unita_nome:state.incarico.dati.unita.find(x=>String(x.cun)+String(x.prog)===u.value)?.nome||u.label};const [ac,rs]=await Promise.all([postReq('/api/conto/listbyparams',{...req,loadAllByZona:false}),postReq('/api/vocecassa/listbyparams',{...req,loadMovimentiGroupedRF:true})]);if(!Array.isArray(ac)||!Array.isArray(rs)||rs.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error();return {title:u.label,accounts:ac.filter(x=>x&&x.isdummy!==true&&x.isdummy!==1&&x.value!=null),rows:rs};}catch(_){return {title:u.label,error:true,accounts:[],rows:[]};}}));
    if(!isCurrent(run,c)||unit.value)return;const used=new Set(result.flatMap(g=>g.accounts.map(a=>String(a.value)))),extra=accounts.filter(a=>!used.has(String(a.value))),extraIds=new Set(extra.map(a=>String(a.value)));const groupRows=summaryGroups[0]?.rows||[];
    summaryGroups=[...result,...(extra.length?[{title:result.some(g=>g.error)?'Conti non attribuiti':'Altri conti',accounts:extra,rows:groupRows.filter(r=>extraIds.has(String(r.idconto)))}]:[])];$l('ledgerAccountsStatus').textContent='';renderAccounts();
  }
  const ledgerColumns=TableColumnControls.create({table:document.querySelector('.ledger-table'),columns:[
    {key:'date',label:'Data',value:r=>r.data_operazione||''},
    {key:'description',label:'Descrizione',value:r=>r.descrizione||''},
    {key:'type',label:'Tipologia',value:r=>r.e_descrizionetipo||r.u_descrizionetipo||''},
    {key:'category',label:'Categoria',value:r=>category(r)},
    {key:'income',label:'Entrata',kind:'number',value:r=>{const n=amount(r.e_importo);return n!==null&&n!==0?n:null;}},
    {key:'expense',label:'Uscita',kind:'number',value:r=>{const n=amount(r.u_importo);return n!==null&&n!==0?n:null;}},
    {key:'notes',label:'Note',value:r=>r.note||''}
  ],onChange:()=>{if(ready)render();}});
  function render(){
    list.replaceChildren();let income=0,expense=0,complete=true;
    const openings=rows.filter(isOpening);
    const movements=rows.filter(r=>!isOpening(r)&&r.is_saldo_totale!==true);
    renderAccounts();
    const q=$l('ledgerSearch').value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('it');
    movements.forEach(r=>{const values=amounts(r);if(!values)complete=false;else{income+=values.e;expense+=values.u;}});
    const filtered=ledgerColumns.apply(movements).filter(r=>!q||String([r.descrizione,r.note,r.e_descrizionetipo,r.u_descrizionetipo,category(r),date(r.data_operazione)].join(' ')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('it').includes(q));
    filtered.forEach(r=>{const tr=document.createElement('tr');const e=amount(r.e_importo),u=amount(r.u_importo);
      cell(tr,date(r.data_operazione),'ledger-date');cell(tr,r.descrizione);cell(tr,r.e_descrizionetipo||r.u_descrizionetipo);cell(tr,category(r));cell(tr,e!==null&&e!==0?fmtEUR(e):'—','ledger-in');cell(tr,u!==null&&u!==0?fmtEUR(u):'—','ledger-out');const note=document.createElement('td');note.className='ledger-notes-cell';const noteWrap=document.createElement('div');noteWrap.className='ledger-notes-content';const text=document.createElement('span');text.className='ledger-note-text';text.textContent=r.note||'—';noteWrap.append(text);addActions(noteWrap,r);note.append(noteWrap);tr.append(note);list.append(tr);
    });
    $l('ledgerIncome').textContent=complete?fmtEUR(income/100):'—';$l('ledgerExpense').textContent=complete?fmtEUR(expense/100):'—';
    // Somma i saldi dei conti solo quando il Tool restituisce esattamente
    // un saldo iniziale numerico per ciascun conto della selezione.
    const expected=account.value?[account.value]:accounts.map(a=>String(a.value));
    let openingCents=null;
    if(expected.length&&new Set(expected).size===expected.length&&openings.length===expected.length){
      const values=expected.map(id=>{const matching=openings.filter(r=>String(r.idconto)===id);return matching.length===1?amounts(matching[0]):null;});
      if(values.every(Boolean))openingCents=values.reduce((sum,v)=>sum+v.e-v.u,0);
    }
    $l('ledgerOpening').textContent=openingCents!==null?fmtEUR(openingCents/100):'—';
    const closing=openingCents!==null&&complete?openingCents+income-expense:null;$l('ledgerClosing').textContent=closing!==null?fmtEUR(closing/100):'—';$l('ledgerClosing').classList.toggle('positive',closing!==null&&closing>0);$l('ledgerClosing').classList.toggle('negative',closing!==null&&closing<0);
    status.textContent=movements.length?(q&&!list.children.length?'Nessuna operazione corrisponde alla ricerca.':''):'Nessuna operazione per la selezione corrente.';
    if(!complete)status.textContent+=' Totali non disponibili: alcuni importi mancano o non sono validi.';
    if(openingCents===null)status.textContent+=account.value?' Saldo iniziale non disponibile o non univoco per il conto selezionato.':' Saldi non disponibili: manca un saldo iniziale valido e univoco per ogni conto.';
    if(isLocked()){const p=document.createElement('span');p.textContent=' Esito modifica non confermato. Verifica sul Tool Bilancio prima di continuare. ';const b=document.createElement('button');b.type='button';b.textContent='Ho verificato sul Tool';b.onclick=()=>{try{localStorage.removeItem(lockKey());render();}catch(_){}};status.append(p,b);}
    syncStatus(!list.children.length?'empty':'warning');
  }
  const lockKey=()=> 'ab_ledger_uncertain:'+key()+':'+year.value+':'+unit.value;
  function isLocked(){try{return localStorage.getItem(lockKey())==='1';}catch(_){return true;}}
  function allowed(r){
    if(readOnlyRole()||!state.years.some(y=>String(y.value)===year.value))return false;
    if(!Number.isSafeInteger(Number(r.id))||Number(r.id)<=0||!Number.isSafeInteger(Number(r.idconto))||Number(r.idconto)<=0)return false;
    if(isOpening(r)||r.is_saldo_totale||r.isdummy||r.is_raccolta_fondi||r.is_movimento_rf||r.idRaccoltaFondi||r.idconto_movimento||r.consolidata||r.conto_no_longer_active)return false;
    const req=reqForSelection(Number(r.idconto));
    if(state.incarico?.tipoIncarico===3&&(!req.codiceUnita||String(r.unita_codice||'')!==String(req.codiceUnita)))return false;
    return true;
  }
  function addActions(container,r){
    if(!allowed(r))return;const wrap=document.createElement('div');wrap.className='ledger-row-actions';
    const icons={Modifica:'M12 20h9 M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z',Elimina:'M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 10v6 M14 10v6'};
    for(const [name,fn,cls] of [['Modifica',openEdit,''],['Elimina',openDelete,'ledger-delete']]){
      const b=document.createElement('button');b.type='button';b.className=cls;b.disabled=busy||isLocked();b.setAttribute('aria-label',name+' operazione '+(r.descrizione||''));b.title=name;
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','2');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',icons[name]);svg.append(path);b.append(svg);b.onclick=()=>fn(r);wrap.append(b);
    }container.append(wrap);
  }
  function dialogClose(id){if(!busy)$l(id).close();}
  function typeOptions(){
    const dir=$l('leDirection').value,sel=$l('leType'),old=sel.value;sel.replaceChildren();option(sel,'','— Seleziona tipologia —');
    const level=state.incarico?.tipoIncarico===1?'z':'g';
    editTypes[dir].filter(t=>t.selezionabile!==false&&(!t.gruppoZona||t.gruppoZona===level)).forEach(t=>option(sel,t.value,t.label));sel.value=old;
  }
  let editHiddenCategory=false,editCategoryTouched=false;
  const ledgerDescriptionPicker=window.mountDescriptionPicker({input:$l('leDescription'),direction:()=>$l('leDirection').value,
    yearId:()=>((state.allYears||[]).find(y=>String(y.value)===year.value)?.value ?? (String(state.year?.value)===year.value?state.year.value:year.value)),
    unitCode:()=>canChooseUnit()?($l('leUnit').value||state.incarico?.codiceUnita||''):categoryUnitCode(),
    types:dir=>editTypes[dir].filter(t=>t.selezionabile!==false&&(!t.gruppoZona||t.gruppoZona===(state.incarico?.tipoIncarico===1?'z':'g'))),categories:()=>visibleCategories(categories),getType:()=>$l('leType').value,getCategory:()=>$l('leCategory').value,
    apply:d=>{if(![...$l('leType').options].some(o=>String(o.value)===String(d.typeId)))throw Error('La tipologia non è disponibile nel contesto.');$l('leType').value=String(d.typeId);$l('leCategory').value=d.categoryId||'';$l('leCategory').dispatchEvent(new Event('change',{bubbles:true}));$l('leType').dispatchEvent(new Event('change',{bubbles:true}));$l('leStatus').textContent='';},
    error:err=>{$l('leStatus').textContent=err.message||String(err);},saved:()=>{$l('leStatus').textContent='Descrizione salvata e aggiunta alla mappatura.';}});
  $l('leCategory').addEventListener('change',()=>{editCategoryTouched=true;});
  async function openEdit(row){
    if(busy||isLocked()||!allowed(row))return;actionRow={...row};const d=$l('ledgerEditDialog');$l('leStatus').textContent='Caricamento tipologie…';$l('leSave').disabled=true;d.showModal();
    const run=version,c=key(),y=year.value;
    try{const [i,o]=await Promise.all([api('/api/vocecassa/tipi_entrata?all=false&rendicontoId='+encodeURIComponent(y),{method:'GET'}),api('/api/vocecassa/tipi_uscita?all=false&rendicontoId='+encodeURIComponent(y),{method:'GET'})]);if(!d.open||!isCurrent(run,c)||y!==year.value)return;if(!Array.isArray(i)||!Array.isArray(o))throw Error();editTypes={i,o};
      $l('leDate').value=String(row.data_operazione||'').slice(0,10);$l('leDescription').value=row.descrizione||'';$l('leNote').value=row.note||'';
      const dir=Number(row.e_importo)>0?'i':'o';$l('leDirection').value=dir;$l('leAmount').value=dir==='i'?row.e_importo:row.u_importo;typeOptions();$l('leType').value=String(dir==='i'?row.e_idtipo:row.u_idtipo);
      $l('leAccount').replaceChildren();for(const a of accounts)option($l('leAccount'),a.value,a.label||a.value);$l('leAccount').value=String(row.idconto);
      $l('leCategory').replaceChildren();option($l('leCategory'),'','— Nessuna —');for(const a of visibleCategories(categories))option($l('leCategory'),a.value,a.label||a.value);$l('leCategory').value=String(row.idcategoria||'');editHiddenCategory=!!row.idcategoria&&!$l('leCategory').value&&categories.some(c=>String(c.value)===String(row.idcategoria)&&!visibleCategories(categories).includes(c));editCategoryTouched=false;
      $l('leUnit').replaceChildren();const choices=state.incarico?.dati?.unita||[];option($l('leUnit'),'','— Nessuna —');for(const u of choices)option($l('leUnit'),String(u.cun)+String(u.prog),u.nome||String(u.cun)+String(u.prog));
      if(row.unita_codice&&![...$l('leUnit').options].some(x=>x.value===String(row.unita_codice)))option($l('leUnit'),row.unita_codice,row.unitaFullName||row.unita_nome||row.unita_codice);
      $l('leUnit').value=row.unita_codice||'';$l('leUnit').disabled=!canChooseUnit();
      if(!$l('leType').value||!$l('leAccount').value||(row.idcategoria&&!$l('leCategory').value&&!editHiddenCategory)){ $l('leStatus').textContent='Conto, categoria o tipologia non disponibili nel contesto: modifica non consentita.';return; }
      $l('leStatus').textContent=editHiddenCategory?'La categoria esistente è nascosta: sarà mantenuta se non scegli una nuova categoria.':'';$l('leSave').disabled=false;ledgerDescriptionPicker.refresh();
    }catch(e){if(d.open)$l('leStatus').textContent='Impossibile caricare le tipologie. Riprova.';}
  }
  function openDelete(row){if(busy||isLocked()||!allowed(row))return;actionRow={...row};$l('ledgerDeleteText').textContent='Eliminare l’operazione «'+(row.descrizione||'')+'»? L’azione è irreversibile.';$l('ledgerDeleteStatus').textContent='';$l('ledgerDeleteDialog').showModal();$l('ledgerDeleteConfirm').focus();}
  function formRow(){
    const r=actionRow,dir=$l('leDirection').value,ty=editTypes[dir].find(x=>String(x.value)===$l('leType').value),acc=accounts.find(x=>String(x.value)===$l('leAccount').value),cat=categories.find(x=>String(x.value)===$l('leCategory').value);
    const date=$l('leDate').value,desc=$l('leDescription').value.trim(),v=Number($l('leAmount').value),yr=(state.allYears||[]).find(y=>String(y.value)===year.value);
    if(!r||!ty||!acc||!date||!desc||!Number.isFinite(v)||v<=0)throw Error('Compila tutti i campi obbligatori.');
    if((yr?.start&&date<String(yr.start).slice(0,10))||(yr?.end&&date>String(yr.end).slice(0,10)))throw Error('La data deve rientrare nell’anno selezionato.');
    if((acc.data_inizio_attivita&&date<String(acc.data_inizio_attivita).slice(0,10))||(acc.data_fine_attivita&&date>String(acc.data_fine_attivita).slice(0,10)))throw Error('Data fuori dal periodo di attività del conto.');
    const uc=$l('leUnit').value,u=(state.incarico?.dati?.unita||[]).find(x=>String(x.cun)+String(x.prog)===uc);
    const out={...r,idconto:Number(acc.value),conto:acc.label,data_operazione:date+'T00:00:00.000Z',descrizione:desc,idcategoria:cat?Number(cat.value):(editHiddenCategory&&!editCategoryTouched?r.idcategoria:null),categoria:cat?.label||(editHiddenCategory&&!editCategoryTouched?r.categoria||null:null),note:$l('leNote').value,unita_codice:uc||null,unita_nome:u?.nome||(uc===String(r.unita_codice||'')?r.unita_nome:null),unita_codice_orig:r.unita_codice||null};
    out.e_importo=dir==='i'?v:null;out.u_importo=dir==='o'?v:null;
    const previousDir=Number(r.e_importo)>0?'i':'o',previousType=previousDir==='i'?r.e_idtipo:r.u_idtipo;
    if(dir!==previousDir||String(previousType)!==String(ty.value)){
      if(ty.codice==='C.2'&&Number(String(yr?.label||'').split('-')[1])>=25)throw Error('Tipologia C.2 non selezionabile per questo anno.');
      for(const d of ['i','o']){const prefix=d==='i'?'e':'u';out[prefix+'_idtipo']=d===dir?Number(ty.value):null;out[prefix+'_descrizionetipo']=d===dir?ty.label:null;out[prefix+'_codicetipo']=d===dir?(ty.codice||null):null;out[d==='i'?'tipoEntrataMinisteroId':'tipoUscitaMinisteroId']=d===dir?(ty.voceMinisteroId??null):null;}
    }
    return out;
  }
  async function mutate(kind){
    const out=$l(kind==='save'?'leStatus':'ledgerDeleteStatus');if(busy||isLocked()||!actionRow||!allowed(actionRow))return;
    let edited;try{if(kind==='save')edited=formRow();}catch(e){out.textContent=e.message;return;}
    busy=true;const c=key(),run=version,y=year.value,lock=lockKey(),row={...actionRow},req=reqForSelection(Number(row.idconto));out.textContent='Verifica permessi…';$l('leSave').disabled=true;$l('ledgerDeleteConfirm').disabled=true;
    try{
      const editable=editableResult(await postReq('/api/rendiconto/checkifnoteditable',{...req,contoid:0}));
      if(!isCurrent(run,c)||year.value!==y||!allowed(row))throw Error('Contesto cambiato: nessuna operazione inviata.');
      if(!editable)throw Error('Anno non modificabile: nessuna operazione inviata.');
      try{localStorage.setItem(lock,'1');}catch(e){throw Error('Impossibile registrare lo stato di sicurezza: nessuna operazione inviata.');}
      const result=await api(kind==='save'?'/api/vocecassa/save':'/api/vocecassa/delete',{body:kind==='save'?{req,vocecassa:edited}:{req,voceCassaToDeleteId:Number(row.id)}});
      if(typeof result==='string'&&!/^\d+$/.test(result)){localStorage.removeItem(lock);out.textContent='Il Tool ha rifiutato la richiesta: '+result;return;}
      if(kind==='save'?(!result||typeof result!=='object'||Number(result.id)!==Number(row.id)):Number(result)!==Number(row.id))throw Error('Risposta non confermata');
      const refresh=await postReq('/api/vocecassa/listbyparams',{...reqForSelection(account.value?Number(account.value):0),loadMovimentiGroupedRF:true});
      if(!isCurrent(run,c)||year.value!==y||!Array.isArray(refresh))throw Error('Aggiornamento non confermato');
      const saved=refresh.find(x=>Number(x.id)===Number(row.id));
      if(kind==='delete'?!!saved:(!saved||String(saved.descrizione)!==edited.descrizione||String(saved.note||'')!==edited.note||Number(saved.idconto)!==edited.idconto||String(saved.data_operazione||'').slice(0,10)!==edited.data_operazione.slice(0,10)||Number(saved.e_idtipo||saved.u_idtipo)!==Number(edited.e_idtipo||edited.u_idtipo)||Math.abs(Number(saved.e_importo||saved.u_importo)-Number(edited.e_importo||edited.u_importo))>0.001||String(saved.idcategoria||'')!==String(edited.idcategoria||'')||String(saved.unita_codice||'')!==String(edited.unita_codice||'')))throw Error('Modifica non verificata');
      localStorage.removeItem(lock);rows=refresh.slice().sort((a,b)=>String(b.data_operazione||'').localeCompare(String(a.data_operazione||'')));ready=true;busy=false;$l(kind==='save'?'ledgerEditDialog':'ledgerDeleteDialog').close();actionRow=null;await loadContext(true);
    }catch(e){out.textContent=isLocked()?'Esito non confermato. Verifica sul Tool prima di riprovare.':e.message;}
    finally{busy=false;$l('leSave').disabled=false;$l('ledgerDeleteConfirm').disabled=false;}
  }
  $l('leDirection').addEventListener('change',()=>{typeOptions();$l('leType').value='';});
  $l('ledgerEditForm').addEventListener('submit',e=>{e.preventDefault();mutate('save');});
  $l('ledgerDeleteConfirm').onclick=()=>mutate('delete');$l('leCancel').onclick=()=>dialogClose('ledgerEditDialog');$l('ledgerDeleteCancel').onclick=()=>dialogClose('ledgerDeleteDialog');
  for(const id of ['ledgerEditDialog','ledgerDeleteDialog'])$l(id).addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  function isCurrent(run,c){return run===version&&c===key()&&!screen.classList.contains('hidden');}
  async function loadRows(run,c){
    clear();status.textContent='Caricamento delle operazioni…';syncStatus('loading');
    try{const req=reqForSelection(account.value?Number(account.value):0);req.loadMovimentiGroupedRF=true;const result=await postReq('/api/vocecassa/listbyparams',req);if(!isCurrent(run,c))return;if(!Array.isArray(result)||result.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error();rows=result.slice().sort((a,b)=>String(b.data_operazione||'').localeCompare(String(a.data_operazione||'')));ready=true;if(!account.value){summaryGroups=[{title:'',accounts:[...accounts],rows:[...rows]}];$l('ledgerAccountsStatus').textContent=canChooseUnit()&&!unit.value?'Caricamento dei conti per unità…':'';if(canChooseUnit()&&!unit.value)loadGroupSummaries(run,c);}else if(canChooseUnit()&&!unit.value&&$l('ledgerAccountsStatus').textContent)loadGroupSummaries(run,c);render();}
    catch(err){if(isCurrent(run,c)){clear();status.textContent='Impossibile caricare la prima nota. Verifica la connessione e riprova cambiando selezione.';syncStatus('error');}}
  }
  async function loadContext(preserveAccount=false){
    if(!state.user||!year.value||screen.classList.contains('hidden'))return;
    const selected=preserveAccount?account.value:'';const run=++version,c=key();context=c;summaryGroups=[];$l('ledgerAccountsRows').replaceChildren();$l('ledgerAccountsStatus').textContent='Caricamento conti…';clear();status.textContent='Caricamento di conti e operazioni…';syncStatus('loading');account.disabled=true;account.replaceChildren();option(account,'','Tutti i conti');accounts=[];categories=[];
    const req=reqForSelection(0);try{const [ac,cat]=await Promise.all([postReq('/api/conto/listbyparams',{...req,loadAllByZona:false}),postReq('/api/vocecassa/categorie',req).catch(()=>[])]);if(!isCurrent(run,c))return;if(!Array.isArray(ac)||!Array.isArray(cat))throw Error();accounts=ac.filter(x=>x&&x.isdummy!==true&&x.isdummy!==1&&x.value!=null);categories=cat;accounts.sort((a,b)=>String(a.label||'').localeCompare(String(b.label||''),'it'));for(const a of accounts)option(account,a.value,a.label||a.value);account.disabled=false;await loadRows(run,c);if(selected&&isCurrent(run,c)&&[...account.options].some(o=>o.value===selected)){account.value=selected;await loadRows(++version,c);}}
    catch(e){if(isCurrent(run,c)){clear();status.textContent='Impossibile caricare conti e categorie. Verifica la connessione e riprova cambiando selezione.';syncStatus('error');}}
  }
  function close(){if($l('ledgerEditDialog').open)$l('ledgerEditDialog').close();if($l('ledgerDeleteDialog').open)$l('ledgerDeleteDialog').close();actionRow=null;version++;ready=false;rows=[];accounts=[];categories=[];context=null;list.replaceChildren();$l('ledgerAccountsRows').replaceChildren();summaryGroups=[];resetTotals();status.textContent='';syncStatus('empty');screen.classList.add('hidden');document.querySelector('.wrap').inert=false;const b=$l('btnLedger');if(state.user&&!b.disabled)b.focus({preventScroll:true});}
  window.ledgerUpdate=()=>{$l('btnLedger').disabled=!(state.user&&state.year);if(!screen.classList.contains('hidden')&&context!==key())close();};
  window.ledgerSessionLost=()=>{if(!screen.classList.contains('hidden'))close();window.ledgerUpdate();};
  $l('btnLedger').onclick=()=>{if(!state.user||!state.year)return;marker=Date.now().toString(36)+Math.random().toString(36).slice(2);history.pushState({...history.state,abaLedger:marker},'');document.querySelector('.wrap').inert=true;screen.classList.remove('hidden');$l('ledgerSearch').value='';initialize();screen.focus({preventScroll:true});loadContext();};
  $l('ledgerBack').onclick=()=>{if(history.state?.abaLedger===marker)history.back();else close();};
  window.addEventListener('popstate',()=>{if(!screen.classList.contains('hidden')&&history.state?.abaLedger!==marker)close();});
  $l('ledgerReload').addEventListener('click',()=>loadContext(true));$l('ledgerSearch').addEventListener('input',()=>{if(ready&&!screen.classList.contains('hidden'))render();});
  year.addEventListener('change',()=>loadContext());unit.addEventListener('change',()=>loadContext());account.addEventListener('change',()=>{renderAccounts();loadRows(++version,key());});
  screen.addEventListener('keydown',e=>{if(e.key==='Escape'||(e.altKey&&e.key==='ArrowLeft')){e.preventDefault();$l('ledgerBack').click();return;}if(e.key==='Tab'){const a=[...screen.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled),.ledger-table-wrap[tabindex]')].filter(x=>x.tabIndex>=0&&x.getClientRects().length);if(a.length&&e.shiftKey&&document.activeElement===a[0]){e.preventDefault();a[a.length-1].focus();}else if(a.length&&!e.shiftKey&&document.activeElement===a[a.length-1]){e.preventDefault();a[0].focus();}}});
  window.ledgerUpdate();
})();
