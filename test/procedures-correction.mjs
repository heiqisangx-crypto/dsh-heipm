import assert from 'node:assert/strict'
import { observeErrors } from '../procedures/correction.js'

const listeners=new Map(),events=[]
const ctx={on:(name,fn)=>listeners.set(name,fn)}
const record=(agent,kind,data)=>events.push({agent,kind,data})
observeErrors(ctx,record,true)
const exec=n=>({name:'pwsh',callId:n,agent:{id:'s'},arguments:{mode:'secret'},definition:{parameters:{properties:{mode:{enum:['safe','strict']}}}}})
const failure={isError:true,error:{message:'raw secret enum secret',info:{code:'INVALID_ARGS',reason:'sensitive'}}}
const result=async (call,next=async()=>({kind:'accept',value:{ok:false},additionalContexts:[]}))=>listeners.get('tools/post-execute')(exec(call),failure,next)
listeners.get('tools/result')(exec('1'),failure)
assert.equal(events[0].kind,'error')
assert.equal(events.some(e=>e.kind==='correction'),false)
const original={kind:'accept',value:{ok:false},additionalContexts:[]}
const second=await result('2',async()=>original)
assert.equal(second.value,original.value)
assert.equal(second.additionalContexts.length,1)
assert.equal(second.additionalContexts[0].role,'user')
assert.equal(events.filter(e=>e.kind==='correction').length,1)
assert.doesNotMatch(JSON.stringify(events)+JSON.stringify(second),/secret|safe|strict|sensitive/)
assert.ok(Object.values(events[0].data).every(v=>['string','number','boolean'].includes(typeof v)))
for(const code of ['USER_ABORT','APPROVAL_DENIED','EXECUTION_ERROR']) {
 const before=events.length
 await listeners.get('tools/post-execute')(exec(code),{isError:true,error:{info:{code}}},async()=>original)
 assert.equal(events.length,before)
}
const valid=exec('valid');valid.arguments.mode='safe'
listeners.get('tools/result')(valid,failure)
assert.equal(events.length,3)
let thrown=false
try{await listeners.get('tools/post-execute')(exec('throw'),failure,async()=>{throw Error('next')})}catch{thrown=true}
assert.equal(thrown,true)
const ptc=await listeners.get('tools/post-execute')({name:'run_code',callId:'ptc',agent:{id:'s'},arguments:{code:'private'}},failure,async()=>original)
assert.equal(ptc.additionalContexts.length,1)
console.log('correction observer chain: OK')
