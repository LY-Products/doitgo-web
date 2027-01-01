import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
for(const file of ['index.html','ui.mjs','core.mjs','corpus.mjs','hybrid.mjs']){const data=readFileSync('out/evidence/'+file,'utf8');assert.ok(data.length>100,file)}
assert.match(readFileSync('out/evidence/index.html','utf8'),/하이브리드/)
assert.match(readFileSync('out/app/index.html','utf8'),/\/evidence\/index\.html/)
console.log('PASS actual static export evidence files and workspace link')
