// Local hybrid: lexical baseline + signed hashed character-trigram cosine.
// Not neural or semantic embeddings; weights and thresholds are explicit.
import {retrieve as lexical} from './core.mjs'
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export const suspectedInjection=s=>/(ignore\s+(all\s+)?(previous|prior|system)\s+instructions|system\s*prompt|developer\s*message|이전\s*(의\s*)?(지시|명령).{0,12}무시|시스템\s*프롬프트|비밀.{0,10}(공개|출력))/iu.test(String(s??''))
function hash(s){let n=2166136261;for(const c of s){n^=c.codePointAt(0);n=Math.imul(n,16777619)}return n>>>0}
export function vectorize(raw,dim=2048){
 if(!Number.isInteger(dim)||dim<64||dim>16384)throw new RangeError('invalid dimension')
 const v=new Float32Array(dim);for(const w of norm(raw).split(' ')){if(w.length<2)continue;const padded='^'+w+'$';for(let i=0;i<padded.length-2;i++){const h=hash(padded.slice(i,i+3));v[h%dim]+=(h>>>31)?-1:1}}
 let sum=0;for(const x of v)sum+=x*x;if(sum){const n=Math.sqrt(sum);for(let i=0;i<v.length;i++)v[i]/=n}return v
}
export function cosine(a,b){if(a.length!==b.length)throw new RangeError('dimension mismatch');let sum=0;for(let i=0;i<a.length;i++)sum+=a[i]*b[i];return Math.max(-1,Math.min(1,sum))}
export function eligible(d,now){return d&&typeof d.id==='string'&&typeof d.title==='string'&&typeof d.text==='string'&&!suspectedInjection(d.title+' '+d.text)&&(!d.expires||(Number.isFinite(Date.parse(d.expires))&&Date.parse(d.expires)>=now.getTime()))}
export function hybridRetrieve(question,docs,{limit=3,now=new Date(),mode='hybrid'}={}){
 if(typeof question!=='string'||!question.trim()||question.length>500||suspectedInjection(question)||!Array.isArray(docs))return []
 if(!['hybrid','lexical','vector'].includes(mode))throw new RangeError('unknown mode')
 const seen=new Set(), clean=docs.filter(d=>eligible(d,now)&&!seen.has(d.id)&&seen.add(d.id)).slice(0,1000);
 const lexicalHits=lexical(question,clean,{limit:5,now}), byId=new Map(lexicalHits.map(h=>[h.id,h]));const max=Math.max(1,...lexicalHits.map(h=>h.score));
 const query=vectorize(question)
 const ranked=clean.map(d=>{const l=(byId.get(d.id)?.score??0)/max,v=Math.max(0,cosine(query,vectorize(d.title+' '+d.tags+' '+d.text)));const score=mode==='lexical'?l:mode==='vector'?v:.65*l+.35*v;return {...d,expired:false,lexicalScore:l,vectorScore:v,score:Math.round(score*10000)/10000}})
 const cutoff=mode==='lexical'?0.25:mode==='vector'?0.16:0.26
 return ranked.filter(d=>d.score>=cutoff&&(mode!=='hybrid'||d.lexicalScore>0||d.vectorScore>=0.23)).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,Math.max(1,Math.min(5,limit)))
}
