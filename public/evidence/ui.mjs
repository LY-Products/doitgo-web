import {retrieve,preparePrompt,validateClaims,chunkText} from './core.mjs'
import {docs,example} from './corpus.mjs'
const q=document.getElementById('query'), output=document.getElementById('results'), prompt=document.getElementById('prompt'), model=document.getElementById('model'), status=document.getElementById('status')
let hits=[]
q.value=example
function el(tag,text){const n=document.createElement(tag);if(text)n.textContent=text;return n}
function search(){
 const local=document.getElementById('local');hits=retrieve(q.value,[...docs,...(local?chunkText(local.value):[])])
 output.replaceChildren();model.value='';status.textContent=''
 if(!hits.length){output.append(el('p','일치하는 근거가 부족합니다. 추측 대신 질문 또는 자료를 보완해 주세요.'));prompt.value='';return}
 for(const h of hits){const card=el('article');card.append(el('h3',h.title),el('p',h.expired?'기한 경과 · 원문 재확인 필요':'근거 검색 결과 · 관련도 '+h.score),el('p',h.text));if(h.url){const a=el('a','원문 확인');a.href=h.url;a.target='_blank';a.rel='noopener noreferrer';card.append(a)}output.append(card)}
 prompt.value=JSON.stringify(preparePrompt(q.value,hits.filter(h=>!h.expired)),null,2)
}
document.querySelector('form').addEventListener('submit',e=>{e.preventDefault();search()})
document.getElementById('check').addEventListener('click',()=>{const result=validateClaims(model.value,hits);status.textContent=result.status==='review-required'?'인용 ID와 검색 자료 문구 일치 확인. 요약의 사실성·타당성은 사람 검토가 필요합니다.':result.status==='insufficient'?'모델이 근거 부족으로 답변을 보류했습니다.':'검증 실패: 인용 ID·문구·형식 또는 기한을 확인하세요.';for(const c of result.claims)status.append(el('p',c.title+' — '+c.quote+' / 검토할 해석: '+c.summary))})
search()
