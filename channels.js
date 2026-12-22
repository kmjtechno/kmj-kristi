// Dedicated, owner-only profiles only. A local MCP client cannot authenticate a
// remote messaging sender. Restrict inbound sessions in the client before use.
// https://github.com/openclaw/openclaw/blob/main/docs/tools/mcp.md
// https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/reference/mcp-config-reference.md
import {lstatSync,realpathSync} from 'node:fs'
import {isAbsolute,join,normalize} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'

function privateHome(dir){
  if(typeof process.getuid!=='function'||process.getuid()===0)
    throw Error('Run as the non-root POSIX owner of the mission database')
  if(!dir||!isAbsolute(dir)||/[\x00-\x1f$]/.test(dir)||realpathSync(dir)!==normalize(dir))
    throw Error('Provide a canonical absolute state directory')
  for(const name of ['', 'missions.db','missions.db-wal','missions.db-shm']){
    const s=lstatSync(join(dir,name),{throwIfNoEntry:false})
    if(!s && name.startsWith('missions.db-'))continue
    if(!s || s.uid!==process.getuid() || (s.mode&0o077)!==0 ||
        (name ? !s.isFile()||s.nlink!==1 : !s.isDirectory()))
      throw Error('Refusing missing, shared, linked or foreign mission state')
  }
  return dir
}

// Output only a fragment. Never replace a profile or copy bearer tokens.
// JSON objects are valid flow-style YAML for the Hermes config.yaml.
export function profile(client,dir){
  const server={command:process.execPath,args:[fileURLToPath(import.meta.url),'serve',privateHome(dir)]}
  const include=['kristi_status']
  if(client==='openclaw')return {mcp:{servers:{kristi:{...server,toolFilter:{include}}}}}
  if(client==='hermes')return {mcp_servers:{kristi:{...server,trust:'untrusted',
    tools:{include,resources:false,prompts:false}}}}
  throw Error('Choose openclaw or hermes')
}
if(import.meta.main){
  try{
    const [client,dir,...extra]=process.argv.slice(2)
    if(extra.length)throw Error('Unexpected arguments')
    if(client==='serve'){
      process.umask(0o077)
      // Check again at launch. Do not inherit OAuth, model credentials or NODE_OPTIONS.
      const child=spawnSync(process.execPath,[fileURLToPath(new URL('./cli.js',import.meta.url)),'mcp'],{
        env:{KRISTI_HOME:privateHome(dir)},stdio:'inherit'})
      process.exitCode=child.status??1
    }else console.log(JSON.stringify(profile(client,dir),null,2))
  }catch{console.error('Kristi requires an existing private state directory owned by this non-root user. Usage: node channels.js openclaw|hermes /absolute/state');process.exitCode=1}
}
