/* Grafo descrizioni: canvas e interazioni del grafo originale. */
(function(){
'use strict';
const el=id=>document.getElementById(id);
  const screen=el('mappingScreen'),board=el('mapBoard'),svg=el('mapLines'),viewport=el('mapViewport'),extent=el('mapExtent');
  let data=null,selected=null,marker=null,zoom=1,pinching=null,camera={x:0,y:0},pan=null,layer='i',views={},selectedNodes=new Set(),selectionDrag=null;
  const gridSize=20, descriptionsPerColumn=30, horizontalStep=385, columnStep=1215;
  const snapValue=n=>Math.round(n/gridSize)*gridSize;
  const snapEnabled=()=>true;
  let messageTimer=null;
  function message(s){
    clearTimeout(messageTimer);const box=el('mapMessage');box.classList.remove('map-message-fade');box.textContent=s;
    if(s)messageTimer=setTimeout(()=>{box.classList.add('map-message-fade');messageTimer=setTimeout(()=>{box.textContent='';box.classList.remove('map-message-fade');},350);},1800);
  }
  const confirmDialog=el('mapConfirmDialog');let pendingConfirm=null,confirmMarker=null,confirmChoice=false,confirmReturning=false;
  function confirmMapping(text,action){
    if(pendingConfirm||confirmDialog.open)return;
    pendingConfirm={action,focus:document.activeElement};confirmChoice=false;
    el('mapConfirmText').textContent=text;
    confirmMarker=Date.now().toString(36)+Math.random().toString(36).slice(2);
    history.pushState({...history.state,abaMapConfirm:confirmMarker},'');
    confirmDialog.showModal();el('mapConfirmAccept').focus();
  }
  function finishConfirm(accepted){
    if(!pendingConfirm)return;const pending=pendingConfirm;pendingConfirm=null;confirmReturning=false;confirmMarker=null;
    if(confirmDialog.open)confirmDialog.close();
    if(accepted)pending.action();
    if(pending.focus?.isConnected)pending.focus.focus({preventScroll:true});else if(!screen.classList.contains('hidden'))screen.focus({preventScroll:true});
  }
  function dismissConfirm(accepted){
    if(!pendingConfirm||confirmReturning)return;confirmChoice=accepted;
    if(history.state?.abaMapConfirm===confirmMarker){confirmReturning=true;history.back();}else finishConfirm(accepted);
  }
  el('mapConfirmCancel').onclick=()=>dismissConfirm(false);el('mapConfirmAccept').onclick=()=>dismissConfirm(true);
  confirmDialog.addEventListener('cancel',e=>{e.preventDefault();dismissConfirm(false);});
  window.addEventListener('popstate',()=>{if(pendingConfirm&&history.state?.abaMapConfirm!==confirmMarker)finishConfirm(confirmReturning&&confirmChoice);});

  const id=x=>String(x??'');
  const typeValue=(mode,value)=>mode+'|'+id(value);
  let rightTab='category';
  function allTypes(){return ['scout','ministero'].flatMap(mode=>DescriptionsGraph.types(layer,mode).map(t=>({kind:'type',dir:layer,value:typeValue(mode,t.value),label:t.label})));}
  function allCats(){return visibleCategories().map(c=>({kind:'category',dir:layer,value:id(c.value),label:c.label}));}
  function allDescriptions(){return DescriptionsGraph.get().items.filter(d=>d.direction===layer).map(d=>({kind:'description',dir:layer,value:id(d.id),label:d.name}));}
  const nodeKey=n=>n.kind+':'+(n.dir||'')+':'+id(n.value)+(n.instance?'#'+n.instance:'');
  function resolve(n){
    if(!n||!['type','category','description'].includes(n.kind)||!['i','o'].includes(n.dir))return null;
    let item;if(n.kind==='type'){const [mode,...rest]=id(n.value).split('|');item=DescriptionsGraph.types(n.dir,mode).find(t=>id(t.value)===rest.join('|'));}
    else if(n.kind==='category')item=visibleCategories().find(c=>id(c.value)===id(n.value));
    else item=DescriptionsGraph.get().items.find(d=>d.direction===n.dir&&id(d.id)===id(n.value));
    return {...n,label:item?(item.label||item.name):n.label||'Non disponibile',available:!!item};
  }
  function key(){return DescriptionsGraph.contextKey()+':graph-layout-v1';}
  function read(){
    const raw=localStorage.getItem(key());let layout={nodes:[]};if(raw){layout=JSON.parse(raw);if(!layout||!Array.isArray(layout.nodes))throw Error('Disposizione del grafo non leggibile.');}
    const links=[],descs=DescriptionsGraph.get().items,nodes=layout.nodes.filter(n=>n.kind!=='description'||descs.some(d=>id(d.id)===id(n.value)&&d.direction===n.dir));
    const ensure=(node,x,y)=>{if(!nodes.some(n=>nodeKey(n)===nodeKey(node)))nodes.push({...node,x,y});};
    for(const [i,d] of descs.entries()){
      const dir=d.direction,t={kind:'type',dir,value:typeValue(d.mode,d.typeId),label:d.typeLabel},desc={kind:'description',dir,value:id(d.id),label:d.name};
      ensure(desc,horizontalStep,i*100);const dn=nodes.find(n=>nodeKey(n)===nodeKey(desc));
      const typeNode=nodes.find(n=>n.kind==='type'&&n.dir===dir&&id(n.value)===t.value&&nodeKey(n)===dn.typeNodeKey);
      if(!typeNode)ensure(t,0,i*100);links.push({dir,from:nodeKey(typeNode||t),to:nodeKey(desc),description:d.id,kind:'type'});
      if(d.categoryId){const c={kind:'category',dir,value:id(d.categoryId),label:d.categoryLabel},categoryNode=nodes.find(n=>n.kind==='category'&&n.dir===dir&&id(n.value)===c.value&&nodeKey(n)===dn.categoryNodeKey);if(!categoryNode)ensure(c,horizontalStep*2,i*100);links.push({dir,from:nodeKey(desc),to:nodeKey(categoryNode||c),description:d.id,kind:'category'});}
    }
    return {nodes,links};
  }
  function write(next){try{localStorage.setItem(key(),JSON.stringify({nodes:next.nodes}));return true;}catch(e){message('Impossibile salvare la disposizione del grafo.');return false;}}
  // I duplicati sono copie visive: le descrizioni restano uniche nell'archivio.
  function orderGraph(directions){
    const source=DescriptionsGraph.get().items,orderedDirs=new Set(directions),other=data.nodes.filter(n=>!orderedDirs.has(n.dir)),result=[...other];
    for(const dir of directions){
      const items=source.filter(d=>d.direction===dir),old=data.nodes.filter(n=>n.dir===dir),groups=new Map(),used=new Set();
      for(const d of items){const key=typeValue(d.mode,d.typeId);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(d);}
      let column=0;const makeNode=(kind,value,label,x,y,instance)=>({kind,dir,value:id(value),label,x,y,...(instance?{instance}: {})});
      // Misura card reali prima di distribuire le righe, evitando sovrapposizioni di testi lunghi.
      function height(kind,label){const b=document.createElement('div'),l=document.createElement('div');b.className='map-node map-node-'+kind;b.style.visibility='hidden';l.className='map-node-label';l.textContent=label||'';b.append(l);board.append(b);const h=b.offsetHeight||65;b.remove();return h;}
      const largest=Math.max(65,...items.map(d=>height('description',d.name)),...old.map(n=>height(n.kind,resolve(n)?.label)));const step=Math.ceil((largest+30)/gridSize)*gridSize;
      const usedLogical=new Set();
      // Le tipologie restano raggruppate, ma condividono lo stesso colonnato
      // finché contiene meno di 30 descrizioni.
      const ordered=[];for(const entries of groups.values()){entries.sort((a,b)=>a.name.localeCompare(b.name,'it'));ordered.push(...entries);}
      for(let start=0;start<ordered.length;start+=descriptionsPerColumn){
        const block=ordered.slice(start,start+descriptionsPerColumn),x=column*columnStep,instance=column?'col'+column:null,types=new Map(),cats=new Map();
        for(const [j,d] of block.entries()){
          const tv=typeValue(d.mode,d.typeId);if(!types.has(tv))types.set(tv,{value:tv,label:d.typeLabel,indices:[]});types.get(tv).indices.push(j);
          if(d.categoryId){const ck=id(d.categoryId);if(!cats.has(ck))cats.set(ck,{id:ck,label:d.categoryLabel,indices:[]});cats.get(ck).indices.push(j);}
        }
        for(const t of types.values()){
          const y=snapValue(t.indices.reduce((sum,i)=>sum+i,0)/t.indices.length*step);
          t.node=makeNode('type',t.value,t.label,x,y,instance);result.push(t.node);usedLogical.add('type:'+dir+':'+t.value);
        }
        // Ogni copia è posta sulla riga di una descrizione: così non si sovrappone
        // ad altre categorie e copre al massimo quattro righe in entrambe le direzioni.
        for(const c of cats.values()){
          c.nodes=[];
          for(const index of c.indices){
            if(c.nodes.some(n=>Math.abs(n.y-index*step)<=4*step))continue;
            const copy=c.nodes.length,catInstance=copy?'col'+column+'-cat'+copy:instance;
            const node=makeNode('category',c.id,c.label,x+horizontalStep*2,index*step,catInstance);
            c.nodes.push(node);result.push(node);
          }
          usedLogical.add('category:'+dir+':'+c.id);
        }
        for(const [j,d] of block.entries()){
          const dn=makeNode('description',d.id,d.name,x+horizontalStep,j*step);dn.typeNodeKey=nodeKey(types.get(typeValue(d.mode,d.typeId)).node);
          if(d.categoryId){const candidates=cats.get(id(d.categoryId)).nodes;const nearest=candidates.reduce((best,n)=>Math.abs(n.y-dn.y)<Math.abs(best.y-dn.y)?n:best);dn.categoryNodeKey=nodeKey(nearest);}
          result.push(dn);used.add(id(d.id));
        }
        column++;
      }
      // Conserva le schede manuali non collegate, senza trasformarle in descrizioni.
      let extra=0;for(const n of old){if(n.kind==='description'&&used.has(id(n.value)))continue;const logical=n.kind+':'+dir+':'+id(n.value);if(usedLogical.has(logical))continue;if(n.instance)continue;result.push({...n,x:column*columnStep+(n.kind==='category'?horizontalStep*2:n.kind==='description'?horizontalStep:0),y:extra++*step});}
    }
    return {...data,nodes:result};
  }
  function applyOrdering(directions){const next=orderGraph(directions);if(!write(next))return false;data=read();selected=null;selectedNodes.clear();render();fit();return true;}
  function point(clientX,clientY){const r=viewport.getBoundingClientRect();return {x:(clientX-r.left-camera.x)/zoom,y:(clientY-r.top-camera.y)/zoom};}
  function sizing(){
    board.style.transform=`translate(${camera.x}px, ${camera.y}px) scale(${zoom})`;
    // La griglia vive nelle stesse coordinate del grafo, non dello schermo.
    // Livelli annidati a fattore 5: la scala è scelta nel dominio logaritmico.
    // I punti minori sfumano prima di diventare troppo fitti; i maggiori
    // rimangono ancorati alle coordinate del mondo e diventano il livello successivo.
    const ratio=5,minPixels=8,level=Math.ceil(Math.log(minPixels/(gridSize*zoom))/Math.log(ratio));
    const minor=gridSize*zoom*Math.pow(ratio,level),major=minor*ratio;
    const phase=Math.max(0,Math.min(1,Math.log(minor/minPixels)/Math.log(ratio)));
    const pos=`${camera.x}px ${camera.y}px`;
    viewport.style.backgroundPosition=`${pos}, ${pos}`;
    viewport.style.backgroundSize=`${major}px ${major}px, ${minor}px ${minor}px`;
    viewport.style.setProperty('--map-grid-minor-opacity',`${(phase*70).toFixed(2)}%`);
    viewport.style.setProperty('--map-grid-major-opacity',`${(70+phase*10).toFixed(2)}%`);
    viewport.style.setProperty('--map-dot-minor-radius',`${Math.max(1,Math.min(1.8,minor*.075))}px`);
    viewport.style.setProperty('--map-dot-major-radius',`${Math.max(1.3,Math.min(2.4,minor*.1))}px`);
    el('mapZoomReset').textContent=(zoom<.01?Number((zoom*100).toFixed(1)):Math.round(zoom*100))+'%';
  }
  function setZoom(value,clientX,clientY){
    const next=Math.max(.001,Math.min(4,value));if(next===zoom)return;
    const rect=viewport.getBoundingClientRect(),x=clientX==null?rect.width/2:clientX-rect.left,y=clientY==null?rect.height/2:clientY-rect.top;
    const bx=(x-camera.x)/zoom,by=(y-camera.y)/zoom;zoom=next;camera={x:x-bx*zoom,y:y-by*zoom};sizing();
  }
  function fit(){
    const nodes=(data?.nodes||[]).filter(n=>n.dir===layer).filter(resolve),rect=viewport.getBoundingClientRect();
    const leftPanel=el('mapTypes').closest('.map-side')?.getBoundingClientRect(),rightPanel=el('mapCategories').closest('.map-side')?.getBoundingClientRect();
    const x0=leftPanel?Math.max(0,leftPanel.right-rect.left+12):20,x1=rightPanel?Math.min(rect.width,rightPanel.left-rect.left-12):rect.width-20;
    const toolbar=screen.querySelector('.map-toolbar')?.getBoundingClientRect();
    const y0=Math.min(rect.height-40,Math.max(110,(screen.querySelector('.map-local-note')?.getBoundingClientRect().bottom||0)-rect.top+12)),y1=toolbar?.height?Math.min(rect.height-65,toolbar.top-rect.top-12):rect.height-65;
    if(!nodes.length){zoom=1;camera={x:(x0+x1)/2-320,y:(y0+y1)/2-200};sizing();return;}
    const left=Math.min(...nodes.map(n=>Number(n.x)||0)),top=Math.min(...nodes.map(n=>Number(n.y)||0)),right=Math.max(...nodes.map(n=>(Number(n.x)||0)+190)),bottom=Math.max(...nodes.map(n=>(Number(n.y)||0)+100));
    zoom=Math.max(.001,Math.min(1,Math.max(1,x1-x0)/(right-left),Math.max(1,y1-y0)/(bottom-top)));
    camera={x:(x0+x1)/2-(left+right)*zoom/2,y:(y0+y1)/2-(top+bottom)*zoom/2};sizing();
  }
  function switchLayer(next){
    if(next===layer)return;
    views[layer]={zoom,camera:{...camera}};layer=next;selected=null;selectedNodes.clear();cancelSelection();pan=null;pinching=null;
    el('mapSearchTypes').value='';message('');render();
    if(views[layer]){zoom=views[layer].zoom;camera={...views[layer].camera};sizing();}else fit();
  }
  function updateLayerButtons(){['i','o'].forEach(dir=>{const button=el(dir==='i'?'mapLayerIn':'mapLayerOut');button.classList.toggle('on',dir===layer);button.setAttribute('aria-pressed',String(dir===layer));});}
  el('mapLayerIn').onclick=()=>switchLayer('i');el('mapLayerOut').onclick=()=>switchLayer('o');
  el('mapZoomIn').onclick=()=>setZoom(zoom*1.25);
  el('mapZoomOut').onclick=()=>setZoom(zoom/1.25);
  el('mapZoomReset').onclick=()=>setZoom(1);
  el('mapFit').onclick=fit;
  el('mapSort').onclick=()=>{try{DescriptionsGraph.refresh();data=read();if(applyOrdering([layer]))message('Colonnati ordinati.');}catch(err){message(err.message);}};
  viewport.addEventListener('wheel',e=>{e.preventDefault();if(e.deltaY!==0)setZoom(zoom*(e.deltaY<0?1.12:1/1.12),e.clientX,e.clientY);},{passive:false});
  viewport.addEventListener('keydown',e=>{
    if(e.target.closest('.map-new-draft'))return;
    const step=60;if(e.key==='ArrowLeft')camera.x+=step;else if(e.key==='ArrowRight')camera.x-=step;else if(e.key==='ArrowUp')camera.y+=step;else if(e.key==='ArrowDown')camera.y-=step;else if(e.key==='+'||e.key==='='){setZoom(zoom*1.25);e.preventDefault();return;}else if(e.key==='-'){setZoom(zoom/1.25);e.preventDefault();return;}else return;e.preventDefault();sizing();
  });
  function syncSelection(){board.querySelectorAll('.map-node').forEach(n=>n.classList.toggle('map-selected',selectedNodes.has(n.dataset.key)));}
  function cancelSelection(){if(selectionDrag?.box)selectionDrag.box.remove();selectionDrag=null;}
  function updateSelection(e){
    if(!selectionDrag)return;const r=viewport.getBoundingClientRect(),x0=selectionDrag.x,y0=selectionDrag.y,x1=e.clientX,y1=e.clientY;
    selectionDrag.moved=selectionDrag.moved||Math.hypot(x1-x0,y1-y0)>4;
    const left=Math.min(x0,x1),right=Math.max(x0,x1),top=Math.min(y0,y1),bottom=Math.max(y0,y1);
    Object.assign(selectionDrag.box.style,{left:(left-r.left)+'px',top:(top-r.top)+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
    if(!selectionDrag.moved)return;
    selectedNodes=new Set(selectionDrag.base);
    board.querySelectorAll('.map-node').forEach(node=>{const b=node.getBoundingClientRect();if(b.left<=right&&b.right>=left&&b.top<=bottom&&b.bottom>=top)selectedNodes.add(node.dataset.key);});syncSelection();
  }
  viewport.addEventListener('pointerdown',e=>{
    if(e.button!==0||pinching||e.target.closest('.map-new-draft'))return;
    if(e.shiftKey&&!e.target.closest('.map-port,.map-node-remove')){
      e.preventDefault();selected=null;board.querySelectorAll('.map-port[aria-pressed="true"]').forEach(p=>p.setAttribute('aria-pressed','false'));
      const box=document.createElement('div');box.className='map-selection-box';viewport.append(box);
      selectionDrag={id:e.pointerId,x:e.clientX,y:e.clientY,base:new Set(selectedNodes),box,moved:false,target:e.target.closest('.map-node')?.dataset.key};viewport.setPointerCapture(e.pointerId);updateSelection(e);return;
    }
    if(e.target.closest('.map-node,.map-link-hit'))return;
    pan={id:e.pointerId,x:e.clientX,y:e.clientY,cx:camera.x,cy:camera.y,moved:false};viewport.setPointerCapture(e.pointerId);
  });
  viewport.addEventListener('pointermove',e=>{if(selectionDrag&&selectionDrag.id===e.pointerId){updateSelection(e);return;}if(!pan||pinching||pan.id!==e.pointerId)return;pan.moved=pan.moved||Math.hypot(e.clientX-pan.x,e.clientY-pan.y)>4;camera={x:pan.cx+e.clientX-pan.x,y:pan.cy+e.clientY-pan.y};sizing();});
  function endPointer(e){
    if(selectionDrag&&selectionDrag.id===e.pointerId){
      const d=selectionDrag;if(e.type==='pointercancel')selectedNodes=d.base;else if(!d.moved&&d.target){selectedNodes=new Set(d.base);if(selectedNodes.has(d.target))selectedNodes.delete(d.target);else selectedNodes.add(d.target);}
      cancelSelection();syncSelection();return;
    }
    if(pan&&pan.id===e.pointerId){if(e.type!=='pointercancel'&&!pan.moved){selectedNodes.clear();syncSelection();}pan=null;}
  }
  viewport.addEventListener('pointerup',endPointer);viewport.addEventListener('pointercancel',endPointer);
  viewport.addEventListener('touchstart',e=>{if(e.touches.length===2){const [a,b]=e.touches;pan=null;if(selectionDrag){selectedNodes=selectionDrag.base;cancelSelection();syncSelection();}pinching={distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),zoom};e.preventDefault();}},{passive:false});
  viewport.addEventListener('touchmove',e=>{if(pinching && e.touches.length===2){const [a,b]=e.touches,dist=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);if(pinching.distance>0)setZoom(pinching.zoom*dist/pinching.distance,(a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2);e.preventDefault();}},{passive:false});
  viewport.addEventListener('touchend',e=>{if(e.touches.length<2)pinching=null;});viewport.addEventListener('touchcancel',()=>{pinching=null;});
  function add(n,x,y){if(data.nodes.some(a=>nodeKey(a)===nodeKey(n)))return;const count=data.nodes.filter(a=>a.kind===n.kind&&a.dir===layer).length;const p={...n,x:x??(n.kind==='type'?0:n.kind==='description'?horizontalStep:horizontalStep*2),y:y??(25+count*85)};if(snapEnabled()){p.x=snapValue(p.x);p.y=snapValue(p.y);}const next={...data,nodes:[...data.nodes,p]};if(write(next)){data=next;render();}}
  function remove(n){
    if(data.links.some(l=>l.from===nodeKey(n)||l.to===nodeKey(n))){message('La scheda è collegata a una descrizione. Modifica prima il collegamento.');return;}
    const next={...data,nodes:data.nodes.filter(x=>nodeKey(x)!==nodeKey(n))};if(write(next)){data=next;selected=null;render();}
  }
  function removeSelected(keys){
    const chosen=data.nodes.filter(n=>keys.has(nodeKey(n))&&n.dir===layer);
    const removable=chosen.filter(n=>!data.links.some(l=>l.from===nodeKey(n)||l.to===nodeKey(n)));
    const blocked=chosen.length-removable.length;
    if(removable.length){const removing=new Set(removable.map(nodeKey)),next={...data,nodes:data.nodes.filter(n=>!removing.has(nodeKey(n)))};if(!write(next))return;data=next;selected=null;for(const k of removing)selectedNodes.delete(k);render();}
    if(blocked)message(blocked===1?'Una scheda è collegata a una descrizione e non può essere rimossa.':`${blocked} schede sono collegate a descrizioni e non possono essere rimosse.`);
  }
  screen.addEventListener('keydown',e=>{
    if(e.key!=='Backspace'||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||!selectedNodes.size||confirmDialog.open)return;
    if(e.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),.map-new-draft'))return;
    e.preventDefault();const keys=new Set(selectedNodes);
    confirmMapping(keys.size===1?'Rimuovere la scheda selezionata dal grafo?':'Rimuovere le schede selezionate dal grafo? Le schede collegate resteranno nel grafo.',()=>removeSelected(keys));
  });
  function connect(a,b){
    if(!a||!b||!resolve(a)?.available||!resolve(b)?.available||a.dir!==b.dir){message('Le schede devono essere disponibili nello stesso grafo.');return;}
    const desc=a.kind==='description'?a:b.kind==='description'?b:null,other=desc===a?b:a;
    if(!desc||!['type','category'].includes(other.kind)){message('Collega una descrizione a una tipologia oppure a una categoria.');return;}
    const current=DescriptionsGraph.get(),item=current.items.find(d=>id(d.id)===id(desc.value));if(!item){message('Descrizione non disponibile.');return;}
    try{const update={...item};if(other.kind==='type'){const [mode,...parts]=other.value.split('|');update.mode=mode;update.typeId=parts.join('|');}else update.categoryId=other.value;DescriptionsGraph.update(update,current.revision);data=read();selected=null;write(data);message('Collegamento salvato.');render();}catch(e){message(e.message);}
  }
  function removeLink(l){
    if(l.kind==='type'){message('La tipologia è obbligatoria: collega una nuova tipologia per sostituirla.');return;}
    try{const current=DescriptionsGraph.get(),d=current.items.find(x=>id(x.id)===id(l.description));if(!d)throw Error('Descrizione non disponibile.');DescriptionsGraph.update({...d,categoryId:null},current.revision);data=read();write(data);render();}catch(e){message(e.message);}
  }
  function linkCount(n){const keys=new Set(data.nodes.filter(x=>x.kind===n.kind&&x.dir===n.dir&&id(x.value)===id(n.value)).map(nodeKey));return data.links.filter(l=>keys.has(l.from)||keys.has(l.to)).length;}
  function palette(container,items,query){
    container.replaceChildren();items.filter(n=>n.label.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim())).forEach(n=>{
      const b=document.createElement('button');b.type='button';b.className='map-palette-item map-palette-'+n.kind;const label=document.createElement('span');label.className='map-palette-label';label.textContent=n.label;const badge=document.createElement('span');badge.className='map-link-count';badge.textContent=String(linkCount(n));badge.setAttribute('aria-hidden','true');b.append(label,badge);b.setAttribute('aria-label',n.label+', '+badge.textContent+' collegamenti');b.title='Tocca per aggiungere al centro del grafo o trascina con il mouse';b.onclick=e=>{
        const touch=e.pointerType==='touch'||b._touchIntent||(e.detail===0&&window.matchMedia?.('(pointer:coarse)').matches);b._touchIntent=false;if(!touch){add(n);fit();return;}
        if(data.nodes.some(a=>nodeKey(a)===nodeKey(n)))return;
        // Misura la scheda effettiva: etichette lunghe possono aumentarne l'altezza.
        const probe=document.createElement('div'),probeLabel=document.createElement('div');probe.className='map-node '+('map-node-'+n.kind);probe.style.visibility='hidden';probe.style.pointerEvents='none';probeLabel.className='map-node-label';probeLabel.textContent=n.label;probe.append(probeLabel);board.append(probe);const width=probe.offsetWidth||190,height=probe.offsetHeight||65;probe.remove();
        const r=viewport.getBoundingClientRect(),p=point(r.left+r.width/2,r.top+r.height/2);add(n,p.x-width/2,p.y-height/2);
      };
      let start=null,ghost=null;
      b.addEventListener('pointerdown',e=>{b._suppressClick=false;b._touchIntent=e.pointerType==='touch';start={x:e.clientX,y:e.clientY,id:e.pointerId,moved:false,touch:e.pointerType==='touch'};if(!start.touch)b.setPointerCapture(e.pointerId);});
      b.addEventListener('pointermove',e=>{if(!start||e.pointerId!==start.id)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;if(Math.hypot(dx,dy)>10)start.moved=true;if(start.moved&&!start.touch){if(!ghost){ghost=document.createElement('div');ghost.className='map-drag-preview map-drag-'+n.kind;ghost.textContent=n.label;document.body.append(ghost);}ghost.style.left=e.clientX+'px';ghost.style.top=e.clientY+'px';}});
      b.addEventListener('pointercancel',()=>{ghost?.remove();ghost=null;start=null;b._touchIntent=false;});
      b.addEventListener('pointerup',e=>{ghost?.remove();ghost=null;if(!start)return;const moved=start.moved||Math.hypot(e.clientX-start.x,e.clientY-start.y)>10;start=null;if(moved&&e.pointerType==='touch'){b._suppressClick=true;setTimeout(()=>b._suppressClick=false,700);return;}if(moved){b._drag=true;setTimeout(()=>b._drag=false,0);const rect=viewport.getBoundingClientRect();if(e.clientX>=rect.left&&e.clientX<=rect.right&&e.clientY>=rect.top&&e.clientY<=rect.bottom){const p=point(e.clientX,e.clientY);add(n,p.x-95,p.y-20);}}});
      b.addEventListener('click',e=>{if(b._drag||b._suppressClick){b._suppressClick=false;e.stopImmediatePropagation();e.preventDefault();}},true);container.append(b);
    });
  }
  function render(){
    updateLayerButtons();
    palette(el('mapTypes'),allTypes(),el('mapSearchTypes').value);palette(el('mapCategories'),rightTab==='category'?allCats():allDescriptions(),el('mapSearchCategories').value);board.querySelectorAll('.map-node').forEach(n=>n.remove());svg.replaceChildren();
    const valid=data.nodes.filter(n=>n.dir===layer).filter(resolve),nodeElements=new Map();selectedNodes=new Set([...selectedNodes].filter(k=>valid.some(n=>nodeKey(n)===k)));sizing();svg.setAttribute('viewBox','0 0 1 1');
    function drawLines(preview){svg.replaceChildren();data.links.filter(l=>l.dir===layer).forEach(l=>{const a=valid.find(n=>nodeKey(n)===l.from),b=valid.find(n=>nodeKey(n)===l.to);if(!a||!b)return;line(Number(a.x)+190,Number(a.y)+36,Number(b.x),Number(b.y)+36,false,l,a,b,!resolve(a).available||!resolve(b).available);});if(preview){const n=preview.node;line(Number(n.x)+(n.kind==='category'?0:190),Number(n.y)+36,preview.x,preview.y,true);}}
    function line(x1,y1,x2,y2,preview,link,a,b,unavailable=false){
      const path=document.createElementNS('http://www.w3.org/2000/svg','path'),curve=Math.max(40,Math.abs(x2-x1)*.45),d=`M ${x1} ${y1} C ${x1+(x2>=x1?curve:-curve)} ${y1}, ${x2-(x2>=x1?curve:-curve)} ${y2}, ${x2} ${y2}`;
      path.setAttribute('d',d);path.setAttribute('class','map-link'+(preview?' map-link-preview':'')+(unavailable?' map-link-unavailable':''));svg.append(path);
      if(!preview){const hit=document.createElementNS('http://www.w3.org/2000/svg','path');hit.setAttribute('d',d);hit.setAttribute('class','map-link-hit');hit.setAttribute('tabindex','0');hit.setAttribute('role','button');hit.setAttribute('aria-label','Elimina collegamento '+resolve(a).label+' e '+resolve(b).label);hit.addEventListener('pointerdown',e=>{if(!e.shiftKey)e.stopPropagation();});const del=e=>{if(e?.shiftKey)return;confirmMapping('Eliminare questo collegamento?',()=>removeLink(link));};hit.addEventListener('click',del);hit.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();del();}});svg.append(hit);}
    }
    valid.forEach(n=>{const item=resolve(n),box=document.createElement('div');box.className='map-node '+('map-node-'+n.kind);box.style.left=n.x+'px';box.style.top=n.y+'px';box.dataset.key=nodeKey(n);box.classList.toggle('map-selected',selectedNodes.has(nodeKey(n)));box.classList.toggle('map-unavailable',!item.available);nodeElements.set(nodeKey(n),box);
      const label=document.createElement('div');label.className='map-node-label';label.textContent=item.label;label.title='Trascina per spostare';box.append(label);if(!item.available){const warning=document.createElement('span');warning.className='map-unavailable-note';warning.textContent='Non disponibile nel contesto';box.append(warning);}
      function addPort(left){
        const port=document.createElement('button');port.type='button';port.className='map-port'+(left?' map-port-left':'');port.setAttribute('aria-pressed',String(!!selected&&nodeKey(selected)===nodeKey(n)));port.setAttribute('aria-label','Collega '+item.label);port.title=item.available?'Trascina sul punto dell’altra scheda oppure tocca due punti':'Voce non disponibile';port.disabled=!item.available;
        port.onclick=()=>{if(selected&&nodeKey(selected)!==nodeKey(n))connect(selected,n);else{selected=selected?null:n;message(selected?'Seleziona il punto dell’altro nodo.':'');render();}};
        let ps=null;port.addEventListener('pointerdown',e=>{e.stopPropagation();if(pinching)return;ps={x:e.clientX,y:e.clientY};port.setPointerCapture(e.pointerId);});port.addEventListener('pointermove',e=>{if(!ps||pinching)return;if(Math.hypot(e.clientX-ps.x,e.clientY-ps.y)>8){const p=point(e.clientX,e.clientY);drawLines({node:n,x:p.x,y:p.y});}});port.addEventListener('pointercancel',()=>{ps=null;drawLines();});port.addEventListener('pointerup',e=>{if(!ps)return;const moved=Math.hypot(e.clientX-ps.x,e.clientY-ps.y)>8;ps=null;drawLines();if(moved){const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.map-port');const dest=valid.find(x=>nodeKey(x)===target?.closest('.map-node')?.dataset.key);if(dest)connect(n,dest);else message('Trascina il collegamento sul punto di un’altra scheda.');port._drag=true;setTimeout(()=>port._drag=false,0);}});port.addEventListener('click',e=>{if(port._drag){e.stopImmediatePropagation();e.preventDefault();}},true);box.append(port);
      }
      addPort(n.kind==='category');if(n.kind==='description')addPort(true);
      const del=document.createElement('button');del.type='button';del.className='map-node-remove';del.textContent='×';del.setAttribute('title','Rimuovi nodo');del.setAttribute('aria-label','Rimuovi nodo '+item.label);del.onclick=()=>{confirmMapping('Rimuovere la scheda dal grafo?',()=>remove(n));};box.append(del);board.append(box);
      let drag=null,frame=null;
      function moveNode(x,y){if(!drag)return;const p=point(x,y),dx=p.x-drag.worldX,dy=p.y-drag.worldY;drag.items.forEach(item=>{item.node.x=snapEnabled()?snapValue(item.x+dx):item.x+dx;item.node.y=snapEnabled()?snapValue(item.y+dy):item.y+dy;const target=nodeElements.get(nodeKey(item.node));if(target){target.style.left=item.node.x+'px';target.style.top=item.node.y+'px';}});drawLines();}
      function autoPan(){if(!drag)return;const r=viewport.getBoundingClientRect(),margin=35;
        const speed=(v,min,max)=>v<min+margin?Math.min(20,(min+margin-v)*.3):v>max-margin?-Math.min(20,(v-(max-margin))*.3):0;
        if(drag.moved&&!pinching){const dx=speed(drag.x,r.left,r.right),dy=speed(drag.y,r.top,r.bottom);if(dx||dy){camera.x+=dx;camera.y+=dy;sizing();moveNode(drag.x,drag.y);}}
        frame=requestAnimationFrame(autoPan);
      }
      label.addEventListener('pointerdown',e=>{if(pinching||e.shiftKey||e.button!==0)return;if(!selectedNodes.has(nodeKey(n))){selectedNodes=new Set([nodeKey(n)]);syncSelection();}const p=point(e.clientX,e.clientY),items=valid.filter(item=>selectedNodes.has(nodeKey(item))).map(node=>({node,x:Number(node.x)||0,y:Number(node.y)||0}));drag={temporary:items.length===1,worldX:p.x,worldY:p.y,items,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};label.setPointerCapture(e.pointerId);frame=requestAnimationFrame(autoPan);});
      label.addEventListener('pointermove',e=>{if(!drag||pinching)return;drag.x=e.clientX;drag.y=e.clientY;drag.moved=drag.moved||Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>3;moveNode(e.clientX,e.clientY);});
      function stopDrag(save){if(!drag)return;const temporary=drag.temporary;drag=null;if(temporary)selectedNodes.clear();if(frame!==null)cancelAnimationFrame(frame);frame=null;if(save){if(!write(data))data=read();}else data=read();render();}
      label.addEventListener('pointercancel',()=>stopDrag(false));label.addEventListener('pointerup',()=>stopDrag(true));
    });
    drawLines();

  }
  el('mapSearchTypes').addEventListener('input',()=>{if(data)palette(el('mapTypes'),allTypes(),el('mapSearchTypes').value);});
  el('mapSearchCategories').addEventListener('input',()=>{if(data)palette(el('mapCategories'),rightTab==='category'?allCats():allDescriptions(),el('mapSearchCategories').value);});
  for(const [name,tab] of [['mapTabCategories','category'],['mapTabDescriptions','description']]){const button=el(name);button.onclick=()=>{rightTab=tab;for(const [other,value] of [['mapTabCategories','category'],['mapTabDescriptions','description']]){const active=value===tab;el(other).setAttribute('aria-selected',String(active));el(other).tabIndex=active?0:-1;}el('mapCategories').setAttribute('aria-labelledby',name);el('mapSearchCategories').setAttribute('aria-label',tab==='category'?'Cerca categoria':'Cerca descrizione');el('mapSearchCategories').value='';render();};button.addEventListener('keydown',ev=>{if(ev.key!=='ArrowLeft'&&ev.key!=='ArrowRight')return;ev.preventDefault();const next=el(name==='mapTabCategories'?'mapTabDescriptions':'mapTabCategories');next.click();next.focus();});}
  el('btnMapping').onclick=()=>{try{DescriptionsGraph.refresh();data=read();selected=null;layer=DescriptionsGraph.preferredDirection();views={};selectedNodes.clear();cancelSelection();zoom=1;camera={x:0,y:0};el('mapSearchTypes').value='';el('mapSearchCategories').value='';message('');marker=Date.now().toString(36)+Math.random().toString(36).slice(2);history.pushState({...history.state,abaMapping:marker},'');el('categoriesScreen').inert=true;screen.classList.remove('hidden');render();if(localStorage.getItem(DescriptionsGraph.contextKey()+':graph-autosort')){if(applyOrdering(['i','o']))localStorage.removeItem(DescriptionsGraph.contextKey()+':graph-autosort');else fit();}else fit();screen.focus();}catch(e){el('categoriesStatus').textContent=e.message;}};
  el('mapExport').onclick=()=>{try{const payload={format:'helper-bilancio-descrizioni',version:1,exportedAt:new Date().toISOString(),items:DescriptionsGraph.get().items,nodes:data.nodes,links:data.links};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)+'\n'],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='mappatura-descrizioni.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);message('Esportazione avviata.');}catch(e){message(e.message);}};
  el('mapClose').onclick=()=>{if(history.state?.abaMapping===marker)history.back();else close();};
  function close(){finishConfirm(false);cancelSelection();selectedNodes.clear();screen.classList.add('hidden');el('categoriesScreen').inert=false;el('btnMapping').focus();}
  window.closeDescriptionsGraph=()=>{if(!screen.classList.contains('hidden'))close();};
  window.addEventListener('popstate',()=>{if(!screen.classList.contains('hidden')&&history.state?.abaMapping!==marker)close();});
  screen.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();el('mapClose').click();}});
})();
