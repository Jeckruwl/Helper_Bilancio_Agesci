/* Ordinamento e filtri locali: non modificano l'archivio né i totali. */
(function(){
'use strict';
const el=id=>document.getElementById(id),dialog=el('tableColumnDialog'),input=el('tableColumnFilter');
const normal=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('it').trim();
let active=null;
function close(){if(dialog.open)dialog.close();const trigger=active?.trigger;active=null;if(trigger?.isConnected)trigger.focus({preventScroll:true});}
el('tableColumnCancel').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
el('tableColumnForm').onsubmit=e=>{e.preventDefault();if(!active)return;active.owner.setFilter(active.column.key,input.value);close();};
el('tableColumnClear').onclick=()=>{if(!active)return;active.owner.setFilter(active.column.key,'');close();};
for(const [id,dir] of [['tableSortAsc','ascending'],['tableSortDesc','descending'],['tableSortClear',null]])el(id).onclick=()=>{if(!active)return;active.owner.setSort(dir?active.column.key:null,dir);close();};
function create({table,columns,onChange}){
 const filters=new Map();let sortKey=null,direction=null;const headers=[...table.querySelectorAll('thead tr:last-child th')];
 const owner={setFilter(key,value){const v=String(value||'').trim();if(v)filters.set(key,v);else filters.delete(key);sync();onChange();},setSort(key,dir){sortKey=key;direction=dir;sync();onChange();},apply(items){let view=items.filter(item=>columns.every(col=>!filters.has(col.key)||normal(col.text?col.text(item):col.value(item)).includes(normal(filters.get(col.key)))));if(!sortKey)return view;const col=columns.find(c=>c.key===sortKey),sign=direction==='ascending'?1:-1;return view.map((item,index)=>({item,index})).sort((a,b)=>{const x=col.value(a.item),y=col.value(b.item),empty=v=>v===null||v===undefined||v===''||(typeof v==='number'&&!Number.isFinite(v));if(empty(x)||empty(y))return empty(x)===empty(y)?a.index-b.index:empty(x)?1:-1;const cmp=col.kind==='number'?Number(x)-Number(y):String(x).localeCompare(String(y),'it',{numeric:true,sensitivity:'base'});return cmp*sign||a.index-b.index;}).map(x=>x.item);},hasFilters(){return filters.size>0;}};
 function sync(){columns.forEach((col,i)=>{const th=headers[i],button=th?.querySelector('.table-column-trigger');if(!button)return;th.setAttribute('aria-sort',sortKey===col.key?direction:'none');button.classList.toggle('has-filter',filters.has(col.key));button.querySelector('.table-column-state').textContent=(sortKey===col.key?(direction==='ascending'?'↑':'↓'):'')+(filters.has(col.key)?' •':'');button.setAttribute('aria-label',col.label+': filtra e ordina'+(filters.has(col.key)?', filtro attivo':'')+(sortKey===col.key?', ordine '+(direction==='ascending'?'crescente':'decrescente'):''));});}
 columns.forEach((col,i)=>{const th=headers[i];if(!th)return;const b=document.createElement('button');b.type='button';b.className='table-column-trigger';const title=document.createElement('span'),state=document.createElement('span');title.textContent=col.label;state.className='table-column-state';state.setAttribute('aria-hidden','true');b.append(title,state);b.onclick=()=>{active={owner,column:col,trigger:b};el('tableColumnTitle').textContent=col.label;input.value=filters.get(col.key)||'';input.placeholder=col.placeholder||'Cerca nella colonna';dialog.showModal();input.focus();};th.replaceChildren(b);});sync();return owner;
}
window.TableColumnControls={create};
})();
