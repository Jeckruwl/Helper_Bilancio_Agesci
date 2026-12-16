// L'app usa il grafo attuale; le interazioni sono coperte dai test browser descriptions-graph-*.
const assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
assert.match(html,/<script src="mapping\.js\?v=200"><\/script>/);
assert(sw.includes('./mapping.js?v=200'));
assert.deepEqual(fs.readdirSync('.').filter(x=>/^mapping(?:-.*)?\.js$/.test(x)),['mapping.js']);
assert.match(fs.readFileSync('mapping.js','utf8'),/DescriptionsGraph/);
console.log('Solo il grafo attuale è incluso nell’app: OK');
