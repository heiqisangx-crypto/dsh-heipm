import assert from 'node:assert/strict'
import {createHandoff,routeChanged} from '../procedures/handoff.js'

const listeners={},pending={count:0}
const ctx={on:(name,fn)=>{listeners[name]=fn}}
const backend={ledger:{pending:()=>{pending.count++;return [{card:'secret title'}]}}}
const handoff=createHandoff(ctx,backend)
const session={seq:12,header:{},deriveMessages:()=>session.history,history:[],requestHeader:()=>session.header}
const payload={agent:{id:'s1',session},modelSelection:{provider:'a',model:'m',reasoningEffort:'low'}}
const created=event=>listeners['agent/created'](event)
created({agent:payload.agent,source:'startup'})
assert.equal(handoff(payload,'project','task:r1-i2'),null)
created({agent:payload.agent,source:'resume'})
session.header={config:{provider:'a',model:'m',reasoningEffort:'high'}}
const resumed=handoff({...payload,modelSelection:{...payload.modelSelection,reasoningEffort:'high'}},'project','task:r1-i2')
assert.equal(resumed.role,'user')
assert.equal(resumed.source.form,'snapshot')
assert.match(resumed.content[0].text,/恢复后/)
assert.match(resumed.content[0].text,/task:r1-i2/)
assert.match(resumed.content[0].text,/暂停或待验收事项：不得自动续跑或代为验收/)
assert.ok(Buffer.byteLength(resumed.content[0].text)<=700)
assert.doesNotMatch(resumed.content[0].text,/secret title|project\\|D:\\/)
session.history.push(resumed)
assert.equal(handoff({...payload,modelSelection:{...payload.modelSelection,reasoningEffort:'high'}},'project','task:r1-i2'),null,'durable key prevents duplicate')
created({agent:payload.agent,source:'compact'})
const compacted=handoff({...payload,modelSelection:{...payload.modelSelection,reasoningEffort:'high'}},'project','task:r1-i2')
assert.match(compacted.content[0].text,/压缩后/)
session.history.push(compacted)
created({agent:payload.agent,source:'compact'})
assert.equal(handoff({...payload,modelSelection:{...payload.modelSelection,reasoningEffort:'high'}},'project','task:r1-i2'),null,'same compact boundary is idempotent')
session.seq++
created({agent:payload.agent,source:'compact'})
assert.ok(handoff({...payload,modelSelection:{...payload.modelSelection,reasoningEffort:'high'}},'project','task:r1-i2'))
created({agent:payload.agent,source:'resume'})
listeners['agent/disposed']({agent:payload.agent})
assert.equal(handoff(payload,'project','task:r1-i2'),null,'disposed start is cleared')
session.header={config:{provider:'a',model:'m'}}
const switched=handoff({...payload,modelSelection:{provider:'b',model:'m'}},'project','task:r1-i2')
assert.match(switched.content[0].text,/模型路由变化/)
session.history.push(switched)
assert.equal(handoff({...payload,modelSelection:{provider:'b',model:'m'}},'project','task:r1-i2'),null,'route notice dedupes')
session.header={config:{provider:'b',model:'m',reasoningEffort:'high'}}
assert.equal(handoff({...payload,modelSelection:{provider:'b',model:'m',reasoningEffort:'low'}},'project','task:r1-i2'),null,'effort-only change is ignored')
assert.equal(handoff({...payload,agent:{...payload.agent,session:{...session,header:{delegationDepth:1}}}},'project','task:r1-i2'),null)
assert.equal(pending.count,4)
assert.equal(routeChanged({provider:'a',model:'m',reasoningEffort:'low'},{config:{provider:'a',model:'m',reasoningEffort:'high'}}),false)
assert.equal(routeChanged({provider:'a',model:'m'},{config:{provider:'b',model:'m'}}),true)
assert.equal(routeChanged({provider:'a',model:'m'},undefined),false)
console.log('handoff restore/compact boundaries: OK')
