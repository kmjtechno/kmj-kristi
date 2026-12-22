// Installed outside the repository by the owner. Never import project code.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

export const files=Object.freeze(['cli.js','core.js','native.js','skills.js','adapters.js','dashboard.js'])
const limit=64*1024
function requireCondition(ok){if(!ok) throw Error('FORMAT_REFUSED')}
function load(path){
  const fd=fs.openSync(path,fs.constants.O_NOFOLLOW|fs.constants.O_RDONLY|fs.constants.O_NONBLOCK)
  try {
    const s=fs.fstatSync(fd)
    requireCondition(s.isFile() && s.nlink===1 && s.size>0 && s.size<=limit)
    const data=Buffer.alloc(s.size)
    requireCondition(fs.readSync(fd,data)===s.size && !data.includes(0))
    requireCondition(Buffer.from(data.toString()).equals(data))
    return {data,s}
  } finally {fs.closeSync(fd)}
}
// Only the absence of a final line terminator is repairable. Avoid changing
// significant whitespace in JS strings, templates, regular expressions or ASI.
export function processFiles(root,mode){
  requireCondition(['fix','verify'].includes(mode))
  const set=files.map(name=>{
    const path=join(root,name)
    const {data,s}=load(path)
    requireCondition(data.length<limit || data.at(-1)===10)
    if(mode==='verify'){
      requireCondition(data.at(-1)===10)
      execFileSync(process.execPath,['--input-type=module','--check'],{
        input:data,stdio:['pipe','ignore','ignore'],env:{},timeout:2000})
    }
    return {path,data,s}
  })
  if(mode==='fix') for(const {path,data,s} of set) {
    if(data.at(-1)===10) continue
    const fd=fs.openSync(path,fs.constants.O_NOFOLLOW|fs.constants.O_WRONLY|fs.constants.O_APPEND|fs.constants.O_NONBLOCK)
    try {
      const now=fs.fstatSync(fd)
      requireCondition(now.isFile()&&now.nlink===1&&now.dev===s.dev&&now.ino===s.ino&&now.size===s.size&&now.ctimeMs===s.ctimeMs)
      requireCondition(fs.writeSync(fd,'\n')===1)
    } finally {fs.closeSync(fd)}
  }
}
export function run(mode){
  const root=fs.realpathSync(process.cwd())
  requireCondition(/^\/var\/lib\/kmj-kristi-agent\/isolated-worktrees\/kmj-kristi\/repair_[a-f0-9]{32}$/.test(root))
  const git=(...args)=>execFileSync('/usr/bin/git',['--no-optional-locks','-c','core.hooksPath=/dev/null',...args],
    {encoding:'utf8',env:{GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',PATH:'/usr/bin:/bin'},stdio:['ignore','pipe','ignore'],timeout:3000,maxBuffer:8192}).trim()
  requireCondition(git('rev-parse','--show-toplevel')===root && git('rev-parse','--abbrev-ref','HEAD')==='HEAD')
  requireCondition(/^\/srv\/kmj-kristi-dev-[a-f0-9]{12}\/\.git$/.test(git('rev-parse','--path-format=absolute','--git-common-dir')))
  git('ls-files','--error-unmatch','--',...files)
  if(mode==='fix')requireCondition(!git('status','--porcelain','--untracked-files=all'))
  processFiles(root,mode)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{run(process.argv[2]);console.log('KRISTI_FORMAT_GATE=PASS')}
  catch{console.error('KRISTI_FORMAT_GATE=REFUSED');process.exitCode=1}
}
