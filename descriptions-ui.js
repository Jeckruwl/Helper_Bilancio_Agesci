/* Descrizioni e grafo condividono lo stesso archivio locale. */
(function(){
'use strict';
const e=id=>document.getElementById(id), eq=(a,b)=>String(a??'')===String(b??'');
let store=null,data=null,editing=null,removing=null,layer='o',tab='category',chosen=null,descMarker=null,mapMarker=null;
const context=()=>({userId:state.user?.userInfo?.codiceSocio,yearId:state.year?.value,role:state.incarico?.tipoIncarico,access:state.incarico?.accessoTipo,region:state.incarico?.dati?.creg,zone:state.incarico?.dati?.czona,group:state.incarico?.dati?.ord,roleUnit:state.incarico?.codiceUnita,unitCode:categoryUnitCode()});
function types(dir,mode){let all=(dir==='i'?state.tipiE:state.tipiU).filter(t=>t.selezionabile!==false&&(mode==='scout'?isScout(t):!isScout(t)));if(mode==='scout'){let level=state.incarico?.tipoIncarico===1?'z':'g',matching=all.filter(t=>t.gruppoZona===level);if(matching.length)all=matching;else if(all.some(t=>t.gruppoZona==='g'||t.gruppoZona==='z'))all=[];}return all;}
const resources=()=>({income:[...types('i','scout'),...types('i','ministero')],expense:[...types('o','scout'),...types('o','ministero')],categories:visibleCategories()});
function ensure(){const key=DescriptionStore.contextKey(context());if(!store||store.key!==key)throw Error('Il contesto è cambiato. Chiudi e riapri le descrizioni.');}
function start(){store=DescriptionStore.createStore(localStorage,context(),resources,()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));data=store.read();}
function refresh(){ensure();data=store.read();renderList();}
function error(target,err){e(target).textContent=err.message||String(err);}
function typeOf(d){return types(d.direction,d.mode).find(t=>eq(t.value,d.typeId));}
function categoryOf(d){return visibleCategories().find(c=>eq(c.value,d.categoryId));}
function cell(row,text){let c=document.createElement('td');c.textContent=text;row.append(c);return c;}
function renderList(){
  const rows=e('descriptionsRows');rows.replaceChildren();const search=e('categoriesSearch').value.trim().toLocaleLowerCase();
  for(const d of data.items){
    if(![d.name,d.typeLabel,d.categoryLabel].some(v=>String(v||'').toLocaleLowerCase().includes(search)))continue;
    const row=document.createElement('tr');row.className='description-row';
    cell(row,d.name).className=d.direction==='i'?'description-income':'description-expense';
    const type=cell(row,typeOf(d)?.label||d.typeLabel+' (non disponibile)');type.dataset.label='Voce modello D';
    const category=cell(row,d.categoryId?(categoryOf(d)?.label||d.categoryLabel+' (non disponibile)'):'—');category.dataset.label='Categoria';
    const actionCell=cell(row,'');actionCell.className='description-actions-cell';const actions=document.createElement('div');actions.className='category-actions';
    for(const [label,path,fn,cls] of [['Modifica','M12 20h9 M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z',()=>openEdit(d),''],['Elimina','M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 10v6 M14 10v6',()=>openDelete(d),'category-danger']]){
      const b=document.createElement('button');b.type='button';b.className='btn '+cls;b.setAttribute('aria-label',label+' '+d.name);b.title=label;b.onclick=fn;
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
      const shape=document.createElementNS('http://www.w3.org/2000/svg','path');shape.setAttribute('d',path);svg.append(shape);b.append(svg);actions.append(b);
    }
    actionCell.append(actions);rows.append(row);
  }
  if(!rows.children.length){const row=document.createElement('tr'),empty=cell(row,'Nessuna descrizione trovata.');empty.colSpan=4;empty.className='categories-empty';rows.append(row);}
}
function populate(item){const dir=e('descriptionDirection').value,mode=e('descriptionMode').value;fillSelect(e('descriptionType'),types(dir,mode),'— Seleziona tipologia —');fillSelect(e('descriptionCategory'),visibleCategories(),'— Nessuna —');if(item){e('descriptionType').value=item.typeId;e('descriptionCategory').value=item.categoryId||'';if(!e('descriptionType').value||item.categoryId&&!e('descriptionCategory').value)e('descriptionStatus').textContent='Una voce associata non è disponibile: seleziona un valore valido prima di salvare.';}}
function syncToggles(){for(const [field,group] of [['descriptionDirection','descriptionDirectionToggle'],['descriptionMode','descriptionModeToggle']])for(const b of e(group).querySelectorAll('button')){const active=b.dataset.value===e(field).value;b.classList.toggle('on',active);b.setAttribute('aria-pressed',String(active));}}
function openEdit(item){try{ensure();editing=item||null;e('descriptionTitle').textContent=item?'Modifica descrizione':'Aggiungi descrizione';e('descriptionDirection').value=item?.direction||'o';e('descriptionMode').value=item?.mode||'scout';e('descriptionName').value=item?.name||'';e('descriptionStatus').textContent='';syncToggles();populate(item);e('descriptionDialog').showModal();}catch(err){error('categoriesStatus',err);}}
function openDelete(d){removing=d;e('descriptionDeleteText').textContent='Eliminare «'+d.name+'»?';e('descriptionDeleteStatus').textContent='';e('descriptionDeleteDialog').showModal();}
e('btnManageCategories').onclick=()=>{try{start();e('categoriesSearch').value='';e('categoriesStatus').textContent='';renderList();descMarker=String(Date.now())+Math.random();history.pushState({...history.state,abaDescriptions:descMarker},'');document.querySelector('.wrap').inert=true;e('categoriesScreen').classList.remove('hidden');e('categoriesScreen').focus();}catch(err){showMsg('loginMsg',err.message,'warn');}};
function closeDescriptions(){e('descriptionDialog').close();e('descriptionDeleteDialog').close();e('categoriesScreen').classList.add('hidden');document.querySelector('.wrap').inert=false;e('btnManageCategories').focus();}
e('categoriesBack').onclick=()=>{if(history.state?.abaDescriptions===descMarker)history.back();else closeDescriptions();};
e('categoriesScreen').addEventListener('keydown',ev=>{if(ev.key==='Escape')e('categoriesBack').click();});e('categoriesAdd').onclick=()=>openEdit(null);e('categoriesSearch').oninput=()=>renderList();e('descriptionCancel').onclick=()=>e('descriptionDialog').close();for(const [field,group] of [['descriptionDirection','descriptionDirectionToggle'],['descriptionMode','descriptionModeToggle']])for(const b of e(group).querySelectorAll('button'))b.addEventListener('click',()=>{if(e(field).value===b.dataset.value)return;const category=e('descriptionCategory').value;e(field).value=b.dataset.value;syncToggles();e('descriptionStatus').textContent='';populate();e('descriptionCategory').value=category;});
e('descriptionForm').onsubmit=ev=>{ev.preventDefault();try{ensure();const input={direction:e('descriptionDirection').value,name:e('descriptionName').value,mode:e('descriptionMode').value,typeId:e('descriptionType').value,categoryId:e('descriptionCategory').value};data=editing?store.update(editing.id,input,data.revision):store.create(input,data.revision);e('descriptionDialog').close();renderList();}catch(err){error('descriptionStatus',err);}};
e('descriptionDeleteCancel').onclick=()=>e('descriptionDeleteDialog').close();e('descriptionDeleteConfirm').onclick=()=>{try{ensure();data=store.remove(removing.id,data.revision);e('descriptionDeleteDialog').close();renderList();}catch(err){error('descriptionDeleteStatus',err);}};
 window.DescriptionsGraph={refresh:()=>{refresh();return data;},get:()=>{ensure();return data;},types,update:(item,revision)=>{ensure();data=store.update(item.id,item,revision);renderList();return data;},contextKey:()=>{ensure();return store.key;},closeDescriptions:()=>closeDescriptions()};
 window.categoriesSessionLost=()=>{window.closeDescriptionsGraph?.();if(!e('categoriesScreen').classList.contains('hidden'))closeDescriptions();};
 window.addEventListener('popstate',()=>{if(!e('categoriesScreen').classList.contains('hidden')&&history.state?.abaDescriptions!==descMarker)closeDescriptions();});
 window.refreshDescriptionChoices=()=>{try{const key=DescriptionStore.contextKey(context());const current=DescriptionStore.createStore(localStorage,context(),resources,()=>String(Math.random()));const items=current.read().items.filter(d=>d.direction===state.tipo);fillSelect(e('fDescriptionPreset'),items.map(d=>({value:d.id,label:d.name})),'— Scrivi liberamente —');}catch(err){fillSelect(e('fDescriptionPreset'),[],'— Scrivi liberamente —');}};
 e('btnAdd').addEventListener('click',()=>window.refreshDescriptionChoices());
 e('fDescriptionPreset').addEventListener('change',()=>{try{const current=DescriptionStore.createStore(localStorage,context(),resources,()=>String(Math.random())),d=current.read().items.find(x=>x.id===e('fDescriptionPreset').value&&x.direction===state.tipo);if(!d)return;if(!typeOf(d)||d.categoryId&&!categoryOf(d)){showMsg('saveMsg','La descrizione contiene una voce non disponibile nel contesto: correggila prima di usarla.','warn');return;}setVoceMode(d.mode);e('fTipo').value=d.typeId;e('fCat').value=d.categoryId||'';e('fDesc').value=d.name;updatePayloadPreview();}catch(err){showMsg('saveMsg',err.message,'err');}});
 // I vecchi collegamenti diretti non limitano più la compilazione e non vengono cancellati.
 window.TypeMapping={apply:(dir,source,type,category)=>({type,category,allowed:null}),compatible:()=>true,activeLinks:()=>[]};
 window.resetManualMapping=()=>{const sel=e('fCat'),old=sel.value;fillSelect(sel,visibleCategories(),'— Nessuna —');sel.value=old;};
 window.refreshManualMapping=()=>window.resetManualMapping();
})();
