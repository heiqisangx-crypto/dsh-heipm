import assert from 'node:assert/strict'
import { openStore, saveCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { observeUsage } from '../procedures/observe.js'
import { openQuestDb, addRequirement, addItem, setItemsState } from '../quest-store.js'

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
  assert.equal(ledger.measuredSteps(project,exec,b),2,'reading another card keeps this card steps')
  state('t2','r1-i2','running')
  assert.equal(scope(),'requirement:r1')
  state('t3','r2-i1','running')
  assert.equal(scope(),'session:session-one')
  state('t4','r2-i1','awaiting')
  state('t3','r2-i1','running')
  assert.equal(scope(),'requirement:r1')
  const quests = openQuestDb(':memory:')
  try {
    const req = addRequirement(quests,'batch').id
    const parent = addItem(quests,req,'parent').id
    const first = addItem(quests,req,'first',null,parent).id
    const second = addItem(quests,req,'second').id
    const other = addItem(quests,addRequirement(quests,'other').id,'third').id
    const worker = {id:'batch-worker'}
    const unit = ()=>ledger.scope(project,worker.id).unit
    function batch(callId,itemIds,state,reason) {
      const result = setItemsState(quests,itemIds,state,reason)
      const args = {op:'set_state',itemIds,state}
      if (reason !== undefined) args.reason = reason
      const notify = ()=>observe({agent:worker,callId,name:'quest_write',arguments:args},
        {value:{ok:true,result}})
      notify()
      return notify
    }
    const replay = batch('start',[first,second,first,parent,'r99-i1'],'running')
    assert.equal(unit(),'requirement:'+req)
    const count = ()=>db.prepare('SELECT count(*) n FROM task_signal WHERE session=?').get(worker.id).n
    assert.equal(count(),2)
    batch('failed',[parent,'r99-i1'],'running')
    assert.equal(count(),2)
    batch('more',[other],'running')
    assert.equal(unit(),'session:'+worker.id)
    batch('finish',[first,other],'awaiting')
    assert.equal(unit(),'task:'+second)
    replay()
    assert.equal(unit(),'task:'+second)
    assert.equal(count(),5)
    observe({agent:worker,callId:'example',name:'read'},{isError:false})
    assert.equal(ledger.summary(project,unit()).find(r=>r.session===worker.id).calls,1)
    batch('last',[second],'done')
    assert.equal(unit(),'session:'+worker.id)
    assert.equal(scope(),'requirement:r1')
    // 挂起只说明任务暂缓：作为信号释放活跃范围，但固定流程成功仍记成功。
    batch('pause',[second],'suspended','用户要求先搁置')
    assert.equal(unit(),'session:'+worker.id)
    assert.equal(count(),7)
    assert.equal(quests.prepare('SELECT state FROM item WHERE id=?').get(second).state,'suspended')
    const afterPause = backend.report({project,card:'beta',result:'success'},{agent:worker,callId:'success-after-pause'})
    assert.equal(afterPause.result,'success')
    assert.equal(afterPause.health.success,1,'suspending a task does not turn successful card use into failure')
    batch('resume',[second],'open')
    assert.equal(unit(),'session:'+worker.id)
    batch('restart',[second],'running')
    assert.equal(unit(),'task:'+second)
    assert.equal(count(),9)
  } finally { quests.close() }
  const delayed = {agent:{id:'delayed'}}
  let serial = 0
  const emit = (kind,info)=>ledger.event(project,{...delayed,callId:String(++serial)},kind,info)
  const turn = (n,unit='work')=>ledger.bind(project,delayed.agent.id,unit,n)
  turn(2)
  emit('read',b)
  for (let i=0;i<11;i++) emit('step')
  turn(3)
  for (let i=0;i<4;i++) emit('step')
  const report = backend.report({project,card:'beta',result:'success'},{...delayed,callId:'late'})
  assert.equal(report.actual,11)
  assert.equal(ledger.measuredSteps(project,delayed,b),null)
  assert.equal(ledger.measureSteps(project,delayed,b).reason,'closed')
  emit('read',b)
  turn(4)
  emit('step')
  assert.equal(ledger.measuredSteps(project,delayed,b),null)
  assert.equal(ledger.measureSteps(project,delayed,b).reason,'no-steps')
  emit('read',b)
  emit('step')
  emit('read',b)
  emit('step')
  emit('find')
  emit('step')
  assert.equal(ledger.measuredSteps(project,delayed,b),3,'all steps after the first unresolved read count until report; find does not split them')
  turn(5)
  emit('read',backend.lookup('alpha'))
  emit('step')
  assert.equal(ledger.measuredSteps(project,delayed,b),3,'steps from later turns stay outside the old report window')
  turn(5,'other')
  turn(5)
  emit('step')
  assert.equal(ledger.measuredSteps(project,delayed,backend.lookup('alpha')),2,'unit-end does not split steps from the same turn')
  emit('read',b)
  emit('step')
  emit('read',backend.lookup('alpha'))
  assert.equal(ledger.measuredSteps(project,delayed,b),1,'beta starts at its own read, not another card read')
  assert.equal(ledger.measuredSteps(project,delayed,backend.lookup('alpha')),3,'alpha keeps counting across a later beta read')
  emit('skip',b)
  assert.equal(ledger.measuredSteps(project,delayed,b),null)
  assert.equal(ledger.measureSteps(project,delayed,b).reason,'closed')
  assert.deepEqual(ledger.measureSteps(project,{agent:{id:'fresh-agent'}},b),{actual:null,reason:'no-anchor'})
  assert.deepEqual(ledger.measureSteps(project,{},b),{actual:null,reason:'no-session'})
} finally { db.close() }
console.log('procedures ledger: OK')
