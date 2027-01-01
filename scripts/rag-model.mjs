import {evaluateModel} from './model-adapter.mjs'
import {docs} from '../public/evidence/corpus.mjs'
const question=process.argv.slice(2).join(' '),baseUrl=process.env.LLM_BASE_URL,model=process.env.LLM_MODEL
if(!question||!baseUrl||!model){console.error('Set LLM_BASE_URL and LLM_MODEL and pass a question');process.exit(2)}
const result=await evaluateModel({question,docs,model,baseUrl,key:process.env.LLM_API_KEY});console.log(JSON.stringify(result,null,2));if(!['review-required','insufficient'].includes(result.status))process.exitCode=1
