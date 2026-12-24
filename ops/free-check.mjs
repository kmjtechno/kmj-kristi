// One fixed public question. Read the scoped credential only through stdin.
import {createInterface} from 'node:readline'
import {inspectPlan} from './models.mjs'
import {probeNative} from '../probe.js'
export async function check(token,request=fetch,probe=probeNative){
  const status=await inspectPlan(token,request)
  if(status!=='PLAN_ONLY_ADMISSION_UNVERIFIED')return status
  let retryablePost=false
  const trackedRequest=async(url,opts)=>{
    const res=await request(url,opts)
    if(opts?.method==='POST' && [429,502,503].includes(res?.status)) retryablePost=true
    return res
  }
  for(let attempt=0;attempt<2;attempt++){
    retryablePost=false
    try{return await probe(token,trackedRequest)?'ANSWER_VERIFIED':'ANSWER_MISMATCH'}
    catch{if(attempt===0 && retryablePost) continue; return 'NATIVE_ADMISSION_OR_GENERATION_BLOCKED'}
  }
}
if(import.meta.main){
  const lines=createInterface({input:process.stdin})
  let status='INPUT_UNAVAILABLE'
  try{status=await check((await lines[Symbol.asyncIterator]().next()).value)}
  catch{}finally{lines.close()}
  console.log('KRISTI_FREE_CHECK='+status)
  if(status!=='ANSWER_VERIFIED')process.exitCode=1
}
