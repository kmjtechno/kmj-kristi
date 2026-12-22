import {codingAnswer,digest} from './native.js'
export const question='In JavaScript, what string does ["KRISTI","READY"].join("_") return? Reply only with the string without quotes.'
export async function probeNative(token,request=fetch){
  if(!/^kmjmf_[a-zA-Z0-9]{48}$/.test(token))throw Error('NO_TOKEN')
  const answer=await codingAnswer(question,{
    CODEBRIDGE_KMJ_MODELFABRIC_TOKEN:token,
    KRISTI_APPROVED_CODING_SHA256:digest(question),
    KRISTI_CODEBRIDGE_ROOT:process.env.KRISTI_CODEBRIDGE_ROOT
  },request)
  return answer.text.trim()==='KRISTI_READY'
}
