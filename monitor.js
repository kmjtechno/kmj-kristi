export const mission='f489341d-c5ee-4e45-b5ee-80dfbe2e3296'
export async function snapshot(read){
  const [plan,fleet]=await Promise.all([
    read('mission_status',{mission,device:'kmj-codebridge-elite',project:'kmj-codebridge'}),
    read('list_devices',{})
  ])
  if(plan.id!==mission || !Array.isArray(plan.tasks)|| !Array.isArray(fleet.devices))
    throw Error('Invalid status')
  return {at:Date.now(),total:plan.tasks.length,completed:plan.tasks.filter(t=>t.state==='succeeded').length,
    online:fleet.devices.filter(d=>d.online===true).length,devices:fleet.devices.length}
}
export function monitor(read){
  let current=null
  async function refresh(){
    try{current=await snapshot(read)}catch{current=null}
  }
  void refresh()
  const timer=setInterval(refresh,90000)
  timer.unref()
  return {current:()=>current,close:()=>clearInterval(timer)}
}
