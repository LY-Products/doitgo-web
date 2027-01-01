import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {eligible,suspectedInjection,hybridRetrieve} from '../public/evidence/hybrid.mjs'
const require=createRequire(import.meta.url)
export const EMBEDDING_MODEL='Xenova/multilingual-e5-small'
export async function loadPipeline(task,model,options={}){
 const resolved=process.env.TRANSFORMERS_MODULE||require.resolve('@huggingface/transformers')
 const lib=await import(pathToFileURL(resolved).href), pipeline=lib.pipeline||lib.default?.pipeline
 if(typeof pipeline!=='function')throw Error('Transformers pipeline unavailable')
 return pipeline(task,model,{device:'cpu',...options})
}
function unit(v){if(!Array.isArray(v)&&!ArrayBuffer.isView(v))throw Error('invalid embedding');const a=Array.from(v);if(!a.length||a.length>4096||a.some(x=>!Number.isFinite(x)))throw Error('invalid embedding');const n=Math.hypot(...a);if(n===0)throw Error('zero embedding');return a.map(x=>x/n)}
export function dot(a,b){if(a.length!==b.length)throw Error('embedding dimension mismatch');return a.reduce((v,x,i)=>v+x*b[i],0)}
export async function createSemanticIndex(docs,{embed,now=new Date()}={}){
 if(!Array.isArray(docs)||typeof embed!=='function')throw Error('invalid index arguments')
 const seen=new Set(),sources=docs.filter(d=>eligible(d,now)&&!seen.has(d.id)&&seen.add(d.id)).slice(0,1000)
 const vectors=sources.length?await embed(sources.map(d=>'passage: '+d.title+' '+d.text+' '+(d.tags||''))):[]
 if(vectors.length!==sources.length)throw Error('embedding count mismatch')
 const rows=sources.map((doc,i)=>({doc,vector:unit(vectors[i])}));if(rows.some(r=>r.vector.length!==rows[0].vector.length))throw Error('embedding dimension mismatch')
 return {rows,dimension:rows[0]?.vector.length||0}
}
export async function semanticRetrieve(question,index,{embed,now=new Date(),limit=3,minCosine=.80,minMargin=.025}={}){
 if(typeof question!=='string'||!question.trim()||question.length>500||suspectedInjection(question))return []
 const rows=index.rows.filter(r=>eligible(r.doc,now));if(!rows.length)return []
 const vectors=await embed(['query: '+question]);if(vectors.length!==1)throw Error('query embedding count mismatch')
 const q=unit(vectors[0]),lex=hybridRetrieve(question,rows.map(r=>r.doc),{now,mode:'lexical',limit:5}),lmap=new Map(lex.map(x=>[x.id,x.score]))
 const ranked=rows.map(({doc,vector})=>({...doc,expired:false,semanticScore:dot(q,vector),lexicalScore:lmap.get(doc.id)||0})).map(x=>({...x,score:.7*x.semanticScore+.3*x.lexicalScore})).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id))
 const semanticSorted=[...ranked].sort((a,b)=>b.semanticScore-a.semanticScore);const margin=semanticSorted[0].semanticScore-(semanticSorted[1]?.semanticScore??0)
 const allowed=ranked.filter(x=>x.lexicalScore>0||(x.semanticScore>=minCosine&&margin>=minMargin&&x.id===semanticSorted[0].id));return allowed.slice(0,Math.max(1,Math.min(5,limit)))
}
export async function neuralEmbedder(){
 const pipe=await loadPipeline('feature-extraction',EMBEDDING_MODEL,{dtype:'q8'})
 return {embed:async texts=>{const tensor=await pipe(texts,{pooling:'mean',normalize:true});return tensor.tolist()},dispose:()=>pipe.dispose()}
}
