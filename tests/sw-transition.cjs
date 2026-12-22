// La cache precedente resta disponibile alle schede ancora aperte; la shell nuova ha priorità.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const handlers={},removed=[],current=new Map([['./index.html','new-page'],['https://example.test/shared.js','new-script']]),old=new Map([['https://example.test/shared.js','old-script'],['https://example.test/bank-import-v10.js?v=16','old-bank']]);
const maps={'agesci-bilancio-helper-v154':current,'agesci-bilancio-helper-v153':old,'agesci-bilancio-helper-v152':new Map()};
const caches={keys:async()=>Object.keys(maps),delete:async k=>{removed.push(k);delete maps[k];},open:async k=>({match:async r=>maps[k].get(typeof r==='string'?r:r.url),put:async()=>{}}),match:async r=>{for(const m of Object.values(maps)){const v=m.get(typeof r==='string'?r:r.url);if(v)return v;}}};
const self={location:{origin:'https://example.test'},addEventListener:(k,f)=>handlers[k]=f,clients:{claim:async()=>{}}};
vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,caches,URL,Promise,fetch:async()=>{throw Error('offline')}});
(async()=>{let task;handlers.activate({waitUntil:p=>task=p});await task;assert.deepEqual(removed,['agesci-bilancio-helper-v152']);assert(maps['agesci-bilancio-helper-v153']);
async function request(url,mode='cors'){let response;handlers.fetch({request:{method:'GET',url,mode},respondWith:p=>response=p});return response;}
assert.equal(await request('https://example.test/shared.js'),'new-script');assert.equal(await request('https://example.test/bank-import-v10.js?v=16'),'old-bank');assert.equal(await request('https://example.test/','navigate'),'new-page');console.log('Aggiornamento PWA: cache precedente e precedenza versione corrente OK');})().catch(e=>{console.error(e);process.exit(1)});
