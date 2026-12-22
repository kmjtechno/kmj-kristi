// One fixed public question. Read the scoped credential only through stdin.
import {createInterface} from 'node:readline'
import {inspectPlan} from './models.mjs'
import {probeNative} from '../probe.js'
export async function check(token,request=fetch){
  const status=await inspectPlan(token,request)
  if(status!=='PLAN_ONLY_ADMISSION_UNVERIFIED')return status
  try{return await probeNative(token,request)?'ANSWER_VERIFIED':'ANSWER_MISMATCH'}
  catch{return 'NATIVE_ADMISSION_OR_GENERATION_BLOCKED'}
}
if(import.meta.main){
  const lines=createInterface({input:process.stdin})
  let status='INPUT_UNAVAILABLE'
  try{status=await check((await lines[Symbol.asyncIterator]().next()).value)}
  catch{}finally{lines.close()}
  console.log('KRISTI_FREE_CHECK='+status)
  if(status!=='ANSWER_VERIFIED')process.exitCode=1
}
