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
    return {
      key,
      read,
      create(input,revision){const current=read();if(current.revision!==revision)throw new Error('Le descrizioni sono cambiate: ricarica e riprova.');const item={id:id(newId()),...check(input)};if(!item.id||current.items.some(x=>x.id===item.id))throw new Error('Identificativo descrizione non valido.');return save([...current.items,item],revision);},
      update(itemId,input,revision){const current=read();if(current.revision!==revision)throw new Error('Le descrizioni sono cambiate: ricarica e riprova.');if(!current.items.some(x=>x.id===id(itemId)))throw new Error('Descrizione non trovata.');const next={id:id(itemId),...check(input)};return save(current.items.map(x=>x.id===next.id?next:x),revision);},
      remove(itemId,revision){const current=read();if(current.revision!==revision)throw new Error('Le descrizioni sono cambiate: ricarica e riprova.');if(!current.items.some(x=>x.id===id(itemId)))throw new Error('Descrizione non trovata.');return save(current.items.filter(x=>x.id!==id(itemId)),revision);}
    };
  }
  const api={contextKey,createStore};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.DescriptionStore=api;
})(globalThis);
