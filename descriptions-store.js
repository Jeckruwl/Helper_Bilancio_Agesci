/* Archivio locale delle descrizioni; non modifica categorie o voci nel Tool. */
(function(root){
  'use strict';
  const PREFIX='ab_descriptions_v1:';
  const id=value=>String(value??'');
  const normalize=value=>String(value??'').trim();
  function contextKey(context){
    if(context?.userId==null||context?.yearId==null)throw new Error('Contesto non disponibile.');
    return PREFIX+JSON.stringify([context.userId,context.yearId,context.role??null,context.access??null,context.region??null,context.zone??null,context.group??null,context.roleUnit??null,context.unitCode??null]);
  }
  function createStore(storage,context,resources,newId){
    if(!storage||!resources||typeof newId!=='function')throw new Error('Archivio non configurato.');
    const key=contextKey(context);
    function read(){
      let raw;try{raw=storage.getItem(key);}catch(e){throw new Error('Impossibile leggere le descrizioni sul dispositivo.');}
      if(raw==null)return {version:1,revision:0,items:[]};
      try{const data=JSON.parse(raw);if(data.version!==1||!Number.isSafeInteger(data.revision)||data.revision<0||!Array.isArray(data.items))throw Error();return data;}catch(e){throw new Error('Archivio descrizioni non leggibile: nessuna modifica effettuata.');}
    }
    function check(input){
      const name=normalize(input.name),direction=input.direction,mode=input.mode,typeId=id(input.typeId),categoryId=id(input.categoryId);
      if(!name)throw new Error('Inserisci la descrizione.');
      if(name.length>255)throw new Error('Descrizione troppo lunga.');
      if(!['i','o'].includes(direction)||!['scout','ministero'].includes(mode))throw new Error('Seleziona entrata o uscita e il tipo di elenco.');
      const all=resources(),types=direction==='i'?all.income:all.expense;
      const type=(types||[]).find(t=>id(t.value)===typeId&&t.selezionabile!==false&&((t.voceMinisteroId!=null||!!t.gruppoZona)===(mode==='scout')));
      if(!type||!typeId)throw new Error('Seleziona una tipologia disponibile.');
      const category=categoryId?(all.categories||[]).find(c=>id(c.value)===categoryId):null;
      if(categoryId&&!category)throw new Error('La categoria non è disponibile nel contesto.');
      return {name,direction,mode,typeId,typeLabel:normalize(type.label),categoryId:categoryId||null,categoryLabel:category?normalize(category.label):null};
    }
    function save(next,expected){
      const current=read();if(current.revision!==expected)throw new Error('Le descrizioni sono cambiate: ricarica e riprova.');
      const value={version:1,revision:expected+1,items:next};
      try{storage.setItem(key,JSON.stringify(value));}catch(e){throw new Error('Impossibile salvare le descrizioni sul dispositivo.');}
      return value;
    }
    const comparable=x=>String(x??'').trim().normalize('NFC').toLocaleLowerCase('it');
    const signature=x=>JSON.stringify([comparable(x.name),x.direction,x.mode,id(x.typeId),id(x.categoryId)]);
    function planImport(payload,mode,revision){
      const current=read();if(current.revision!==revision)throw new Error('Le descrizioni sono cambiate: ricarica e riprova.');
      if(!payload||payload.format!=='helper-bilancio-descrizioni'||payload.version!==1||!Array.isArray(payload.items))throw new Error('File non valido: seleziona un JSON esportato dalla mappatura delle descrizioni.');
      if(!['merge','replace'].includes(mode))throw new Error('Seleziona una modalità di importazione.');
      if(payload.items.length>5000)throw new Error('Il file contiene troppe descrizioni (massimo 5000).');
      const ids=new Map(),names=new Map(),incoming=[];let skipped=0;
      for(const raw of payload.items){
        if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.id!=='string'||!raw.id.trim()||raw.id.length>200||typeof raw.name!=='string'||typeof raw.typeLabel!=='string'||(raw.categoryId!=null&&typeof raw.categoryLabel!=='string'))throw new Error('Il file contiene una descrizione incompleta o non valida.');
        let value;try{value=check(raw);}catch(err){throw new Error('«'+raw.name.slice(0,80)+'»: '+err.message);}
        if(comparable(raw.typeLabel)!==comparable(value.typeLabel)||(value.categoryId&&comparable(raw.categoryLabel)!==comparable(value.categoryLabel)))throw new Error('«'+raw.name.slice(0,80)+'»: la tipologia o la categoria non corrisponde a quella del contesto. Nessuna modifica effettuata.');
        const item={id:raw.id,...value},sig=signature(item),nameKey=item.direction+'|'+comparable(item.name);
        const previousId=ids.get(item.id),previousName=names.get(nameKey);
        if(previousId||previousName){if((previousId&&previousId!==sig)||(previousName&&previousName!==sig))throw new Error('Il file contiene descrizioni o identificativi in conflitto. Nessuna modifica effettuata.');skipped++;continue;}
        ids.set(item.id,sig);names.set(nameKey,sig);incoming.push(item);
      }
      if(mode==='replace')return {items:incoming,added:incoming.length,skipped,replaced:current.items.length};
      const result=current.items.slice(),existingIds=new Map(current.items.map(x=>[id(x.id),x])),existingNames=new Map(current.items.map(x=>[x.direction+'|'+comparable(x.name),x]));let added=0;
      for(const item of incoming){const byId=existingIds.get(item.id),byName=existingNames.get(item.direction+'|'+comparable(item.name));if(byId||byName){if((byId&&signature(byId)!==signature(item))||(byName&&signature(byName)!==signature(item)))throw new Error('«'+item.name+'»: conflitto con una descrizione esistente. Nessuna modifica effettuata.');skipped++;continue;}result.push(item);existingIds.set(item.id,item);existingNames.set(item.direction+'|'+comparable(item.name),item);added++;}
      return {items:result,added,skipped,replaced:0};
    }
    return {
      key,
      read,
      planImport,
      importItems(payload,mode,revision){const plan=planImport(payload,mode,revision);return {...plan,data:save(plan.items,revision)};},
      create(input,revision){const current=read();if(current.revision!==revision)throw new Error('Le descrizioni sono cambiate: ricarica e riprova.');const item={id:id(newId()),...check(input)};if(!item.id||current.items.some(x=>x.id===item.id))throw new Error('Identificativo descrizione non valido.');return save([...current.items,item],revision);},
      update(itemId,input,revision){const current=read();if(current.revision!==revision)throw new Error('Le descrizioni sono cambiate: ricarica e riprova.');if(!current.items.some(x=>x.id===id(itemId)))throw new Error('Descrizione non trovata.');const next={id:id(itemId),...check(input)};return save(current.items.map(x=>x.id===next.id?next:x),revision);},
      remove(itemId,revision){const current=read();if(current.revision!==revision)throw new Error('Le descrizioni sono cambiate: ricarica e riprova.');if(!current.items.some(x=>x.id===id(itemId)))throw new Error('Descrizione non trovata.');return save(current.items.filter(x=>x.id!==id(itemId)),revision);}
    };
  }
  const api={contextKey,createStore};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.DescriptionStore=api;
})(globalThis);
