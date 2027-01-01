import {neuralEmbedder,createSemanticIndex,semanticRetrieve,EMBEDDING_MODEL} from './neural-retrieval.mjs'
import {docs} from '../public/evidence/corpus.mjs'
import {preparePrompt,validateClaims} from '../public/evidence/core.mjs'
import {evaluateModel} from './model-adapter.mjs'
const question=process.argv.slice(2).join(' ');if(!question){console.error('Usage: node scripts/neural-rag.mjs "question"');process.exit(2)}
const n=await neuralEmbedder();try{const index=await createSemanticIndex(docs,n),hits=await semanticRetrieve(question,index,n);console.log(JSON.stringify({model:EMBEDDING_MODEL,dimension:index.dimension,results:hits,prompt:preparePrompt(question,hits)},null,2))}finally{await n.dispose()}
