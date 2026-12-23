import assert from 'node:assert/strict'
import {languageFor as f} from "../integrations/wa-console.mjs"
const owner='+919999999999', jid=owner.slice(1)+'@s.whatsapp.net'
function check(key={},text='status',ts=100){return f(owner,{key:{remoteJid:jid,id:'id',fromMe:false,...key},messageTimestamp:ts,message:{conversation:text}},100)}
assert.equal(check(),'en')
assert.equal(check({},'स्थिति'),'hi')
assert.equal(check({remoteJid:'123@lid',remoteJidAlt:jid}),'en')
for(const key of [{remoteJid:'123@g.us',remoteJidAlt:jid},{remoteJid:'123@lid'},{fromMe:true},{participant:jid},{remoteJid:'919999999991@s.whatsapp.net'}])assert.equal(check(key),null)
assert.equal(check({},'exec'),null)
assert.equal(check({},'status',1),null)
console.log('WA_FILTER_PASS')
import {normalizeSender,askSender} from '../integrations/wa-console.mjs'
for(const n of ['9999999999','91 99999-99999',' +91 (99999) 99999 '])assert.equal(normalizeSender(n),owner)
for(const n of ['','+','abc','+919999999999@lid','+1234567890123456'])assert.equal(normalizeSender(n),null)
const answers=['','abc','9999999998','NO','9999999999','YES']
assert.equal(await askSender(async()=>answers.shift()),owner)
assert.equal(await askSender(async()=>'Q'),null)
console.log('WA_INPUT_PASS')
import {selectVersion} from '../integrations/wa-console.mjs'
const live=async()=>({isLatest:true,version:[2,3000,1111111111]})
const fallback=async()=>new Response('const version = [2, 3000, 1222222222]')
assert.equal((await selectVersion(live,async()=>{throw Error()})).source,'WEB')
assert.equal((await selectVersion(async()=>({isLatest:false}),fallback)).source,'BAILEYS')
assert.equal((await selectVersion(live,fallback,1111111111)).version[2],1222222222)
await assert.rejects(selectVersion(live,fallback,1222222222))
await assert.rejects(selectVersion(async()=>{throw Error()},async()=>new Response('not a version')))
console.log('WA_VERSION_PASS')
