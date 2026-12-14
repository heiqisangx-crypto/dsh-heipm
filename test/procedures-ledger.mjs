import assert from 'node:assert/strict'
import { openStore, saveCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { observeUsage } from '../procedures/observe.js'

const db = openStore(':memory:')
try {
  const backend = createBackend(db), listeners = new Map()
  const {ledger} = backend
  const project = process.cwd(), agent = {id:'session-one'}
  const a = saveCard(db,{name:'alpha',body:'# A\n> **首发步数**：8',reviewed:true})
  const b = saveCard(db,{name:'beta',body:'# B',reviewed:true})
  observeUsage({on:(name,fn)=>listeners.set(name,fn)},backend)
  ledger.bind(project,agent.id,'unit',0)
  listeners.get('agent/inbox/claimed')({agent,turn:100})
  assert.equal(ledger.scope(project,agent.id).turn,100)
  const observe = listeners.get('tools/result')
  const exec = {agent,rootCallId:'batch',arguments:{input:'private text'}}
  for (let i=0;i<2;i++) {
    observe({...exec,name:'proc_find',callId:'find'},{value:{total:2,cards:[{card:'alpha'},{card:'beta'}]}})
    observe({...exec,name:'proc_card',callId:'read',arguments:{op:'read'}},{value:backend.lookup('alpha')})
    observe({...exec,name:'run_code',callId:'batch'},{})
    observe({...exec,name:'read',callId:'a'},{isError:true})
    observe({...exec,name:'read',callId:'b'},{isError:false})
    const reported = backend.report({project,card:'alpha',result:'success',steps:4,reason:''},{...exec,callId:'reported'})
    assert.equal(reported.health.total,1)
    assert.equal(reported.baseline,8)
  }
  const summary = ledger.summary(project,'unit')
  const tools = summary.find(row=>!row.card)
  const alpha = summary.find(row=>row.card===a.id)
  const beta = summary.find(row=>row.card===b.id)
  assert.deepEqual([tools.searches,tools.calls,tools.errors],[1,2,1])
  assert.deepEqual([alpha.hits,alpha.reads,alpha.adopted,alpha.efficiency],[1,1,1,200])
  assert.deepEqual([beta.hits,beta.adopted,beta.efficiency],[1,0,null])
  assert.equal(ledger.summary('other','unit').length,0)
  ledger.bind(project,agent.id,'next',101)
  ledger.event(project,{...exec,callId:'zero'},'report',{...b,steps:0,baseline:4,outcome:'unknown'})
  assert.equal(ledger.summary(project,'next')[0].efficiency,null)
  assert.equal(ledger.summary(project,'next')[0].unknown,1)
  assert.equal(ledger.summary(project,'unit').length,3)
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM usage_event').all()),/private text/)
  const state = (callId,id,state)=>observe({agent,callId,name:'quest_write',arguments:{op:'set_state'}},
    {isError:false,value:{ok:true,result:{id,state}}})
  state('t1','r1-i1','running')
  const scope = ()=>ledger.scope(project,agent.id).unit
  assert.equal(scope(),'task:r1-i1')
  observe({...exec,name:'proc_card',callId:'rb',arguments:{op:'read'}},{value:backend.lookup('beta')})
  observe({agent,callId:'s1',name:'read'},{isError:true})
  observe({agent,callId:'s2',name:'read'},{isError:false})
  assert.equal(ledger.measuredSteps(project,exec,b),2)
  assert.equal(ledger.summary(project,scope()).find(r=>!r.card).retries,1)
  observe({...exec,name:'proc_card',callId:'ra',arguments:{op:'read'}},{value:backend.lookup('alpha')})
  assert.equal(ledger.measuredSteps(project,exec,b),null)
  state('t2','r1-i2','running')
  assert.equal(scope(),'requirement:r1')
  state('t3','r2-i1','running')
  assert.equal(scope(),'session:session-one')
  state('t4','r2-i1','awaiting')
  state('t3','r2-i1','running')
  assert.equal(scope(),'requirement:r1')
} finally { db.close() }
console.log('procedures ledger: OK')
