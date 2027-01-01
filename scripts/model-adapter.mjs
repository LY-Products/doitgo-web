// Explicit online adapter, no tools, no redirects, bounded response and time.
import {preparePrompt,validateClaims} from '../public/evidence/core.mjs'
import {hybridRetrieve,suspectedInjection} from '../public/evidence/hybrid.mjs'
const boundedNumber=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max?n:null
export async function evaluateModel({question,docs,model,baseUrl,key,now=new Date(),timeoutMs=30000,inputPricePerMillion,outputPricePerMillion,fetchImpl=fetch}){
 const hits=hybridRetrieve(question,docs,{now}),prompt=preparePrompt(question,hits)
 if(!prompt||suspectedInjection(question))return {status:'insufficient',claims:[],latencyMs:0,usage:null,estimatedCost:null,network:false}
 if(typeof model!=='string'||!model.trim())throw new Error('model required')
 const url=new URL(baseUrl.replace(/\/$/,'')+'/chat/completions')
 if(url.username||url.password||url.search||url.hash||!(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))))throw new Error('invalid endpoint')
 const headers={'Content-Type':'application/json'};if(key)headers.Authorization='Bearer '+key
 const start=performance.now();let response
 try{response=await fetchImpl(url,{method:'POST',headers,body:JSON.stringify({model,messages:prompt.messages,temperature:0,max_tokens:600}),signal:AbortSignal.timeout(timeoutMs),redirect:'error'})}catch{return {status:'network-error',claims:[],latencyMs:performance.now()-start,usage:null,estimatedCost:null,network:true}}
 const latencyMs=()=>Math.round((performance.now()-start)*100)/100
 if(!response.ok)return {status:'http-error',httpStatus:response.status,claims:[],latencyMs:latencyMs(),usage:null,estimatedCost:null,network:true}
 let raw;try{const reader=response.body.getReader();let size=0,parts=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();throw Error('too large')}parts.push(value)}const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length}raw=JSON.parse(new TextDecoder().decode(bytes))}catch{return {status:'invalid',claims:[],latencyMs:latencyMs(),usage:null,estimatedCost:null,network:true}}
 const result=validateClaims(raw.choices?.[0]?.message?.content,hits)
 // Never promote exact-citation validation to factual accuracy; never render model-supplied links.
 if(result.claims?.some(c=>suspectedInjection(c.summary)||suspectedInjection(c.quote)))return {status:'invalid',claims:[],latencyMs:latencyMs(),usage:null,estimatedCost:null,network:true}
 const input=boundedNumber(raw.usage?.prompt_tokens,1e9),output=boundedNumber(raw.usage?.completion_tokens,1e9)
 const usage=input===null||output===null?null:{input,output}
 const estimatedCost=usage&&boundedNumber(inputPricePerMillion,1e6)!==null&&boundedNumber(outputPricePerMillion,1e6)!==null?(input*inputPricePerMillion+output*outputPricePerMillion)/1e6:null
 return {...result,latencyMs:latencyMs(),usage,estimatedCost,network:true}
}
