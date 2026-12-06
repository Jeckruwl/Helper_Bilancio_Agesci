/* Ricevute temporanee: nessun invio al Tool, nessuna persistenza del file. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id),picker=$('receiptPicker');
  let selected=null,pending=null;
  function clear(){selected=null;$('receiptSelected').textContent='';$('receiptCameraInput').value='';$('receiptFileInput').value='';}
  window.receiptClear=clear;
  $('receiptChoose').onclick=()=>{ $('receiptRemove').hidden=!selected;picker.showModal(); };
  $('receiptPickerClose').onclick=()=>picker.close();
  $('receiptRemove').onclick=()=>{clear();picker.close();};
  $('receiptCamera').onclick=()=>$('receiptCameraInput').click();
  $('receiptFile').onclick=()=>$('receiptFileInput').click();
  for(const id of ['receiptCameraInput','receiptFileInput'])$(id).addEventListener('change',e=>{const file=e.target.files?.[0];if(!file)return;selected=file;$('receiptSelected').textContent='Ricevuta selezionata';picker.close();e.target.value='';});
  function extension(file){const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/heic':'heic','image/heif':'heif','application/pdf':'pdf'};return types[file.type.toLowerCase()]||(file.name.match(/\.([a-z0-9]{1,8})$/i)||[])[1]?.toLowerCase()||'file';}
  function makeFile(file,voce){
    const date=String(voce.data_operazione||'').slice(0,10),type=voce.e_importo!=null?'entrata':'uscita';
    const value=Number(type==='entrata'?voce.e_importo:voce.u_importo).toFixed(2).replace('.','-');
    const desc=String(voce.descrizione||'operazione').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60).replace(/-+$/,'')||'operazione';
    return new File([file],[voce.receiptCode,date,type,value,desc].join('_')+'.'+extension(file),{type:file.type||'application/octet-stream',lastModified:file.lastModified});
  }
  window.receiptNextCode=async req=>{
    const query={...req,contoid:0,loadMovimentiGroupedRF:true};
    const result=await postReq('/api/vocecassa/listbyparams',query);
    if(!Array.isArray(result)||result.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error('Impossibile verificare i codici nella prima nota. Nessuna operazione inviata.');
    let highest=0;for(const r of result){for(const m of String(r.note||'').matchAll(/(?:^|[^A-Za-z0-9])R(\d{3})(?!\d)/gi))highest=Math.max(highest,Number(m[1]));}
    const scope=JSON.stringify([req.rendicontoid,req.creg,req.czona,req.ord,req.codiceUnita]);const key='ab_receipt_sequence:'+scope;
    let local=Number(localStorage.getItem(key)||0);if(!Number.isInteger(local)||local<0)throw Error('Contatore ricevute locale non valido.');
    const next=Math.max(local,highest)+1;if(next>999)throw Error('Esauriti i codici ricevuta R001–R999.');
    localStorage.setItem(key,String(next));return 'R'+String(next).padStart(3,'0');
  };
  window.receiptSnapshot=()=>selected;
  window.receiptCanSave=()=>!pending;
  function fallback(text){$('receiptRecoveryText').textContent=text;$('receiptRecovery').hidden=false;}
  async function share(){if(!pending)return;try{await navigator.share({files:[pending]});pending=null;$('receiptRecovery').hidden=true;}catch(e){fallback(e?.name==='AbortError'?'Condivisione annullata.':'Condivisione non disponibile automaticamente.');}}
  window.receiptAfterSave=(file,voce)=>{
    if(!file)return;
    const m=String(voce.note||'').match(/(?:^|[^A-Za-z0-9])(R\d{3})$/);if(!m)throw Error('Codice ricevuta non disponibile.');
    pending=makeFile(file,{...voce,receiptCode:m[1]});if(selected===file)clear();
    let supported=false;try{supported=!!navigator.share&&!!navigator.canShare&&navigator.canShare({files:[pending]});}catch(_){}
    $('receiptRetry').hidden=!supported;
    if(supported)share();else fallback('Condivisione file non disponibile.');
  };
  $('receiptRetry').onclick=share;
  $('receiptDownload').onclick=()=>{if(!pending)return;const url=URL.createObjectURL(pending),a=document.createElement('a');a.href=url;a.download=pending.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);pending=null;$('receiptRecovery').hidden=true;};
  $('receiptDismiss').onclick=()=>{pending=null;$('receiptRecovery').hidden=true;};
})();
