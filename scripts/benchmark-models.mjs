import {evaluateModel} from './model-adapter.mjs'
import {docs} from '../public/evidence/corpus.mjs'
import {cases} from '../public/evidence/eval-fixtures.mjs'
const names=String(process.env.LLM_MODELS||process.env.LLM_MODEL||'').split(',').map(x=>x.trim()).filter(Boolean)
if(!process.env.LLM_BASE_URL||!names.length){console.error('Set LLM_BASE_URL and LLM_MODELS (comma separated); optionally LLM_API_KEY and per-million USD prices JSON LLM_PRICES.');process.exit(2)}
const prices=JSON.parse(process.env.LLM_PRICES||'{}'),out=[]
for(const model of names){let results=[];for(const c of cases){const p=prices[model]||{};const r=await evaluateModel({question:c.question,docs,model,baseUrl:process.env.LLM_BASE_URL,key:process.env.LLM_API_KEY,inputPricePerMillion:p.input,outputPricePerMillion:p.output,now:new Date()});results.push({expected:c.expected,status:r.status,citationMatch:c.expected===null?r.status==='insufficient':r.status==='review-required'&&r.claims.some(x=>x.sourceId===c.expected),latencyMs:r.latencyMs,estimatedCost:r.estimatedCost,network:r.network})}const calls=results.filter(x=>x.network);out.push({model,caseCount:results.length,citationMatchRate:results.filter(x=>x.citationMatch).length/results.length,meanNetworkLatencyMs:calls.length?calls.reduce((n,x)=>n+x.latencyMs,0)/calls.length:null,estimatedCost:calls.length&&calls.every(x=>x.estimatedCost!==null)?calls.reduce((n,x)=>n+x.estimatedCost,0):null,results,warning:'Citation match is not semantic accuracy; live source freshness and human review required.'})}
console.log(JSON.stringify(out,null,2))
