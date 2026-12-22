import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {modelFabric} from './adapters.js'

export const digest=text=>createHash('sha256').update(text).digest('hex')
const pins={
  'model-attribution.js':'b4ba1ea0e4b380fcb72c7d59f4708969a2bb8cc1f9e080c5d58fb3210789d6ca',
  'native-modelfabric-generation.js':'86df6d9654ba41bd7729758540575c2e23da49639bf34f27c2cb5c9262a3ad3d',
  'native-modelfabric-worker-model.js':'c396c9da39ca31cf8d111296b1ef9a981ffc99872008e359e47584847ad2351b'
}
export async function codingAnswer(question,env=process.env,request=fetch) {
  const authorized=()=>env.KRISTI_APPROVED_CODING_SHA256===digest(question)
  if (!authorized() || !env.KRISTI_CODEBRIDGE_ROOT) throw Error('Unapproved')
  const dir=resolve(env.KRISTI_CODEBRIDGE_ROOT,'src')
  for(const [name,pin] of Object.entries(pins)){
    const source=readFileSync(resolve(dir,name),'utf8').replaceAll('\r\n','\n').trimEnd()+'\n'
    if(digest(source)!==pin) throw Error('Unreviewed CodeBridge source')
  }
  const url=pathToFileURL(resolve(dir,'native-modelfabric-worker-model.js'))
  const {createNativeModelFabricWorkerModel}=await import(url.href)
  return modelFabric(createNativeModelFabricWorkerModel,{
    token:env.CODEBRIDGE_KMJ_MODELFABRIC_TOKEN,authorized,request
  },authorized)(question)
}
