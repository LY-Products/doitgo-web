// Optional OpenAI-compatible inference. Run explicitly with your own model endpoint.
// No automatic network calls from the website. No secrets are stored in the repository.
import {retrieve,preparePrompt,validateClaims} from '../public/evidence/core.mjs'
import {docs} from '../public/evidence/corpus.mjs'
const query=process.argv.slice(2).join(' '), base=process.env.LLM_BASE_URL, model=process.env.LLM_MODEL
if(!query||!base||!model){console.error('Usage: LLM_BASE_URL=... LLM_MODEL=... node scripts/rag-model.mjs "질문"');process.exit(2)}
const url=new URL(base.replace(/\/$/,'')+'/chat/completions')
if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))throw new Error('Use HTTPS or a local model endpoint')
const hits=retrieve(query,docs).filter(h=>!h.expired), prompt=preparePrompt(query,hits)
if(!prompt){console.log(JSON.stringify({status:'insufficient',claims:[]}));process.exit(0)}
const headers={'Content-Type':'application/json'};if(process.env.LLM_API_KEY)headers.Authorization='Bearer '+process.env.LLM_API_KEY
const response=await fetch(url,{method:'POST',headers,body:JSON.stringify({model,messages:prompt.messages,temperature:0}),signal:AbortSignal.timeout(30000),redirect:'error'})
if(!response.ok)throw new Error('Model request failed: HTTP '+response.status)
const raw=await response.json()
const result=validateClaims(raw.choices?.[0]?.message?.content,hits);console.log(JSON.stringify(result,null,2));if(result.status==='invalid')process.exitCode=1
