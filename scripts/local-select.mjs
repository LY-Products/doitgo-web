import {selectionPrompt,resolveSelection} from './source-selection.mjs'
import {loadPipeline} from './neural-retrieval.mjs'
import {docs} from '../public/evidence/corpus.mjs'
const q=process.argv.slice(2).join(' '),p=selectionPrompt(q,docs)
if(!p){console.log(JSON.stringify({status:'insufficient',claims:[]}));process.exit(0)}
const model=process.env.LOCAL_LLM_MODEL||'onnx-community/Qwen2.5-0.5B-Instruct',gen=await loadPipeline('text-generation',model,{dtype:'q4'})
try{const out=await gen(p.messages,{max_new_tokens:8,do_sample:false,return_full_text:false});let raw=out[0]?.generated_text;if(Array.isArray(raw))raw=raw.at(-1)?.content;const r=resolveSelection(raw,p);console.log(JSON.stringify(r,null,2));if(r.status==='invalid')process.exitCode=1}finally{await gen.dispose()}
