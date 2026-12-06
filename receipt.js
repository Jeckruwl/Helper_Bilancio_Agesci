/* Ricevute temporanee: nessun invio al Tool, nessuna persistenza locale. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id),picker=$('receiptPicker'),dialog=$('receiptShareDialog');
  let selected=null,pending=null,shared=false;
  function clear(){selected=null;$('receiptSelected').textContent='';$('receiptCameraInput').value='';$('receiptFileInput').value='';}
  window.receiptClear=clear;
  $('receiptChoose').onclick=()=>{ $('receiptRemove').hidden=!selected;picker.showModal(); };
  $('receiptPickerClose').onclick=()=>picker.close();
  $('receiptRemove').onclick=()=>{clear();picker.close();};
  $('receiptCamera').onclick=()=>$('receiptCameraInput').click();
  $('receiptFile').onclick=()=>$('receiptFileInput').click();
  for(const id of ['receiptCameraInput','receiptFileInput'])$(id).addEventListener('change',e=>{
    const file=e.target.files?.[0];if(!file)return;
    selected=file;$('receiptSelected').textContent='Ricevuta selezionata';picker.close();e.target.value='';
  });
  function extension(file){
    const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/heic':'heic','image/heif':'heif','application/pdf':'pdf'};
    const mime=file.type.toLowerCase();if(types[mime])return types[mime];
    const ext=(file.name.match(/\.([a-z0-9]{1,8})$/i)||[])[1]?.toLowerCase();
    return ext||'file';
  }
  function makeFile(file,voce){
    const date=String(voce.data_operazione||'').slice(0,10),type=voce.e_importo!=null?'entrata':'uscita';
    const value=Number(type==='entrata'?voce.e_importo:voce.u_importo).toFixed(2).replace('.','-');
    const desc=String(voce.descrizione||'operazione').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60).replace(/-+$/,'')||'operazione';
    return new File([file],[date,type,value,desc].join('_')+'.'+extension(file),{type:file.type||'application/octet-stream',lastModified:file.lastModified});
  }
  window.receiptSnapshot=()=>selected;
  window.receiptAfterSave=(file,voce)=>{
    if(!file)return;
    pending=makeFile(file,voce);if(selected===file)clear();shared=false;
    $('receiptFilename').textContent='Nome proposto: '+pending.name;
    $('receiptShareStatus').textContent='';
    let supported=false;try{supported=!!navigator.share&&!!navigator.canShare&&navigator.canShare({files:[pending]});}catch(_){}
    $('receiptShare').hidden=!supported;
    if(!supported)$('receiptShareStatus').textContent='Condivisione file non disponibile: puoi scaricare la ricevuta.';
    dialog.showModal();
  };
  $('receiptShare').onclick=async()=>{
    if(!pending)return;
    try{await navigator.share({files:[pending]});shared=true;$('receiptShareStatus').textContent='Condivisione avviata. Verifica il salvataggio nella destinazione scelta.';}
    catch(e){$('receiptShareStatus').textContent=e?.name==='AbortError'?'Condivisione annullata. Puoi riprovare o scaricare la ricevuta.':'Impossibile condividere la ricevuta. Puoi riprovare o scaricarla.';}
  };
  $('receiptDownload').onclick=()=>{
    if(!pending)return;const url=URL.createObjectURL(pending),a=document.createElement('a');a.href=url;a.download=pending.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);shared=true;$('receiptShareStatus').textContent='Download avviato. Verifica che il file sia stato salvato.';
  };
  function done(){if(!shared&&!confirm('La ricevuta non è stata condivisa né scaricata. Vuoi chiudere e perderla?'))return;pending=null;dialog.close();}
  $('receiptDone').onclick=done;dialog.addEventListener('cancel',e=>{e.preventDefault();done();});
})();
