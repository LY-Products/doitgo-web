import {test} from 'node:test'
import assert from 'node:assert/strict'
import {validBackupManifest} from '../lib/backup-manifest.ts'
const make=()=>({app:'DOITGO',version:2,documents:[{id:'d',name:'sample.pdf',path:'documents/0',type:'application/pdf'}],signatures:[],activity:[],settings:[],folders:[],versions:[]})
const entries=()=>({'documents/0':new Uint8Array([1,2,3])})
test('valid backup',()=>assert.equal(validBackupManifest(make(),entries()),true))
test('legacy PAPERLY v1',()=>{const m=make();m.app='PAPERLY';m.version=1;delete m.folders;delete m.versions;assert.equal(validBackupManifest(m,entries()),true)})
const cases=[
 ['duplicate document ID',m=>m.documents.push({...m.documents[0],path:'documents/1'})],
 ['duplicate archive path',m=>m.documents.push({...m.documents[0],id:'d2'})],
 ['path traversal',m=>m.documents[0].path='documents/../manifest.json'],
 ['wrong folder',m=>m.documents[0].path='signatures/0'],
 ['missing file',m=>m.documents[0].path='documents/1'],
 ['null entry',m=>m.documents.push(null)],
 ['invalid content type',m=>m.documents[0].type=42],
 ['invalid version',m=>m.version=3],
 ['duplicate settings key',m=>m.settings=[{key:'x'},{key:'x'}]],
 ['duplicate activity id',m=>m.activity=[{id:'a'},{id:'a'}]],
 ['malformed folder',m=>m.folders=[{id:'f',name:2}]],
 ['malformed versions',m=>m.versions={}],
 ['empty ID',m=>m.documents[0].id=' '],
]
for(const [name,mutate] of cases)test(name,()=>{const m=make();mutate(m);assert.equal(validBackupManifest(m,entries()),false)})
test('inherited entry rejected',()=>assert.equal(validBackupManifest(make(),Object.create(entries())),false))
