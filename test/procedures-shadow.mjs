import assert from 'node:assert/strict'
import {openStore,saveCard} from '../procedures/store.js'
import {createBackend} from '../procedures/backend.js'
import {observeShadow} from '../procedures/shadow.js'
const db=openStore(':memory:')
try {
  const b=createBackend(db), records=[], history=[]
  saveCard(db,{name:'scene',body:'# 修复 场景刷新\nScope: general\n## 流程\n- secret',reviewed:true})
  let hook
  const ctx={on:(event,f)=>{assert.equal(event,'agent/pre-step');hook=f}}
  const payload={agent:{id:'session',session:{header:{cwd:process.cwd()},deriveMessages:()=>history}},signal:{aborted:false}}
  const user=text=>({role:'user',source:{kind:'user'},content:[{type:'text',text}]})
  const msg={kind:'accept',messages:[user('之前讨论 old/path.js'),user('修复 procedures/tools.js')],startsRequestSeries:true}
  const run=(decision=msg)=>hook(payload,async()=>decision)
  observeShadow(ctx,b,(_,kind,data)=>records.push({kind,...data}))
  for(const d of [{kind:'reject'},{messages:[]},...['停止修复','列进度','什么是测试','你好'].map(t=>({messages:[user(t)]}))]) assert.equal(await run(d),d)
  assert.equal(records.length,0)
  assert.equal(await run(),msg)
  assert.equal(records.length,1)
  assert.equal(records[0].stage,'implementation')
  assert.doesNotMatch(JSON.stringify(records),/secret|scene|场景/)
  observeShadow(ctx,b,()=>{},{enabled:true})
  const sent=await run()
  assert.equal(sent.messages.length,3); assert.equal(sent.messages[0],msg.messages[0]); assert.equal(sent.messages[1],msg.messages[1]); assert.equal(sent.startsRequestSeries,true)
  assert.doesNotMatch(JSON.stringify(sent),/secret/)
  history.push(sent.messages.at(-1)); assert.equal(await run(),msg)
  assert.deepEqual(b.ledger.pending(process.cwd(),payload,'session'),[])
  payload.signal.aborted=true; history.length=0; assert.equal(await run(),msg)
  console.log('shadow + opt-in pre-step replay: OK')
} finally { db.close() }
