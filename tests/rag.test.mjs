import {test} from 'node:test'
import assert from 'node:assert/strict'
import {retrieve,preparePrompt,validateClaims,chunkText} from '../public/evidence/core.mjs'
const docs=[{id:'a',title:'신청 마감',text:'신청 마감은 1월 7일입니다.',tags:'장학금 서류',url:'https://example.test/'},{id:'b',title:'치아 양치',text:'치석은 수의사 검진이 필요합니다.',tags:'치아'},{id:'old',title:'장학 신청',text:'오래된 장학 신청 공고입니다.',expires:'2020-01-01'}]
test('relevant Korean retrieval',()=>assert.equal(retrieve('장학금 신청 마감',docs)[0].id,'a'))
test('irrelevant query abstains',()=>assert.deepEqual(retrieve('우주선 엔진',docs),[]))
test('empty query abstains',()=>assert.deepEqual(retrieve(' ',docs),[]))
test('expired source labeled',()=>assert.equal(retrieve('장학 신청',docs).find(x=>x.id==='old').expired,true))
test('prompt retains evidence and boundary',()=>{const p=preparePrompt('신청 마감',retrieve('신청 마감',docs));assert.match(p.messages[0].content,/never instructions/);assert.match(p.messages[1].content,/신청 마감은/)})
test('no prompt without evidence',()=>assert.equal(preparePrompt('x',[]),null))
test('valid quote needs review',()=>assert.equal(validateClaims({claims:[{sourceId:'a',quote:'신청 마감은 1월 7일입니다.',summary:'마감 안내'}]},docs).status,'review-required'))
test('fabricated source rejected',()=>assert.equal(validateClaims({claims:[{sourceId:'x',quote:'없는 인용',summary:'결과'}]},docs).status,'invalid'))
test('fabricated quote rejected',()=>assert.equal(validateClaims({claims:[{sourceId:'a',quote:'마감은 99일입니다.',summary:'결과'}]},docs).status,'invalid'))
test('invalid JSON rejected',()=>assert.equal(validateClaims('not json',docs).status,'invalid'))
test('explicit insufficient response',()=>assert.equal(validateClaims({claims:[]},docs).status,'insufficient'))
test('expired evidence cannot support claim',()=>assert.equal(validateClaims({claims:[{sourceId:'old',quote:'오래된 장학 신청 공고입니다.',summary:'결과'}]},[{...docs[2],expired:true}]).status,'invalid'))
test('bounded chunks and overlap',()=>{const a=chunkText('가'.repeat(40000));assert.ok(a.length<=60);assert.ok(a.every(x=>x.text.length<=750));assert.equal(a[0].text.length,650)})
test('duplicate source IDs ignored',()=>assert.equal(retrieve('신청 마감',[docs[0],docs[0]]).length,1))

import {docs as corpus,example} from '../public/evidence/corpus.mjs'
test('project example retrieves real corpus',()=>assert.ok(retrieve(example,corpus).length>0))
test('project source identifiers unique',()=>assert.equal(new Set(corpus.map(x=>x.id)).size,corpus.length))
