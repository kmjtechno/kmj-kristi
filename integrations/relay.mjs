// The client only reaches the fixed local counts socket. No model or database access.
import {createConnection} from 'node:net'
import {fileURLToPath} from 'node:url'
import {pipeline} from 'node:stream/promises'

export function clientProfile(client){
  const server={command:process.execPath,args:[fileURLToPath(import.meta.url)]}
  const include=['kristi_status']
  if(client==='openclaw')return {mcp:{servers:{kristi:{...server,toolFilter:{include}}}}}
  if(client==='hermes')return {mcp_servers:{kristi:{...server,trust:'untrusted',tools:{include,resources:false,prompts:false}}}}
  throw Error('Unknown client')
}
export async function relay(path,input,output,connect=createConnection){
  const socket=connect({path,allowHalfOpen:true})
  try{
    await Promise.all([pipeline(input,socket),pipeline(socket,output)])
  }finally{socket.destroy()}
}
if(import.meta.main){
  try{
    if(process.argv.length===2)await relay('/run/kmj-kristi-status/owner.sock',process.stdin,process.stdout)
    else if(process.argv.length===3)console.log(JSON.stringify(clientProfile(process.argv[2])))
    else throw Error()
  }catch{console.error('Kristi status unavailable');process.exitCode=1}
}
