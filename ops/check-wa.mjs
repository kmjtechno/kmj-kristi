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
