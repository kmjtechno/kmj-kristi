import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {responder} from '../integrations/wa-console.mjs'
const owner='+919999999999',remoteJid=owner.slice(1)+'@s.whatsapp.net'
const db=new DatabaseSync(':memory:'),sent=[]
const fresh=()=>responder(owner,db,x=>x,(to,m)=>sent.push([to,m.text]))
const reply=fresh()
const item=(id,key={},text='status')=>({key:{id,remoteJid,fromMe:false,...key},messageTimestamp:100,message:{conversation:text}})
for(const key of [{fromMe:true},{remoteJid:'123@g.us'},{remoteJid:'123@s.whatsapp.net'},{participant:remoteJid}])assert.equal(await reply(item('1',key),100),false)
assert.equal(await reply(item('1',{},'exec'),100),false)
assert.equal(await reply(item('1'),100),true)
assert.equal(await reply(item('2'),102),false)
assert.equal(await fresh()(item('1'),110),false)
assert.equal(await reply(item('3',{remoteJid:'123@lid',remoteJidAlt:remoteJid},'स्थिति'),111),true)
assert.equal(await reply(item('4'),300),false)
assert.deepEqual(sent,[[remoteJid,'en'],[remoteJid,'hi']])
db.close()
console.log('OWNER_REPLY_FIXTURES_PASS')
