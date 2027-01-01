import {hybridRetrieve} from '../public/evidence/hybrid.mjs'
import {docs} from '../public/evidence/corpus.mjs'
import {cases} from '../public/evidence/eval-fixtures.mjs'
const now=new Date('2027-01-02T00:00:00+09:00');
export function evaluate(mode){let correct=0,rr=0,recall=0,neg=0,negativeCount=0,positiveCount=0;const latencies=[];for(const c of cases){let hits;for(let i=0;i<5;i++){const t=performance.now();hits=hybridRetrieve(c.question,docs,{mode,now});latencies.push(performance.now()-t)}if(c.expected===null){negativeCount++;if(!hits.length)neg++;continue}positiveCount++;const rank=hits.findIndex(x=>x.id===c.expected);if(rank===0)correct++;if(rank>=0){rr+=1/(rank+1);recall++}}latencies.sort((a,b)=>a-b);return {mode,positiveCount,negativeCount,top1:correct/positiveCount,mrr:rr/positiveCount,recallAt3:recall/positiveCount,abstention:neg/negativeCount,p50Ms:+latencies[Math.floor(latencies.length*.5)].toFixed(3),p95Ms:+latencies[Math.min(latencies.length-1,Math.floor(latencies.length*.95))].toFixed(3)}}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href)console.log(JSON.stringify(['lexical','vector','hybrid'].map(evaluate),null,2))
