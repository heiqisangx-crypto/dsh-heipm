import assert from 'node:assert/strict'
import {openStore,saveCard} from '../procedures/store.js'
import {createBackend} from '../procedures/backend.js'
import {createMetrics} from '../procedures/metrics.js'
import {observationSummary} from '../procedures/observation.js'

const db=openStore(':memory:')
try {
  const backend=createBackend(db), exec={agent:{id:'s'},callId:'1'}, project='p'
  const fixture=saveCard(db,{name:'fixture',body:'# fixture',reviewed:true})
  const metrics=createMetrics(db)
  backend.ledger.event(project,exec,'find',{outcome:'match'})
  backend.ledger.event(project,{...exec,callId:'2'},'shadow',{outcome:'1',steps:40})
  backend.ledger.event(project,{...exec,callId:'3'},'read',{id:'x',rev:1})
  backend.ledger.event(project,{...exec,callId:'4'},'report',{outcome:'success',steps:2})
  backend.ledger.event(project,{...exec,callId:'5'},'retry',{})
  backend.ledger.event(project,{...exec,callId:'6'},'error',{outcome:'2',reason:'pwsh:INVALID_ARGS:enum:mode'})
  metrics.record({session:'s',seq:1,provider:'a',model:'m',turn:1,step:1,inputTokens:10,outputTokens:5,cacheReadTokens:3,cacheWriteTokens:null})
  metrics.record({session:'s',seq:2,provider:'a',model:'m',turn:1,step:2,inputTokens:20,outputTokens:5,cacheReadTokens:null,cacheWriteTokens:1,interrupted:true})
  const empty=observationSummary(db,'nobody')
  assert.deepEqual(empty.byModel,[])
  const summary=observationSummary(db,project)
  assert.deepEqual({...summary.usage},{
    active_searches:1,automatic_candidates:1,reads:1,adopted:1,successes:1,failures:0,
    skips:0,retries:1,errors_observed:1,corrections:0,
  })
  assert.deepEqual(summary.byModel.map(r=>({...r})),[
    {provider:'a',model:'m',calls:2,interrupted:1,input_tokens:30,output_tokens:10,cache_read_tokens:3},
  ])
  assert.deepEqual(empty.skipReasons,[])
  assert.deepEqual(empty.skipByCard,[])
  backend.ledger.event(project,{...exec,callId:'7'},'skip',{id:fixture.id,rev:fixture.rev,outcome:'skip',reason:'不适用本轮任务'})
  backend.ledger.event(project,{...exec,callId:'8'},'skip',{id:fixture.id,rev:fixture.rev,outcome:'skip',reason:'不适用本轮任务'})
  backend.ledger.event(project,{...exec,callId:'9'},'skip',{id:fixture.id,rev:fixture.rev,outcome:'skip',reason:'缺少工具'})
  const withSkips=observationSummary(db,project)
  assert.equal(withSkips.usage.skips,3)
  assert.deepEqual(withSkips.skipReasons.map(row=>({...row})),[
    {reason:'不适用本轮任务',count:2},
    {reason:'缺少工具',count:1},
  ])
  assert.deepEqual(withSkips.skipByCard.map(row=>({...row})),[
    {id:fixture.id,card:'fixture',count:3},
  ])
  console.log('model/stage observation summary: OK')
} finally { db.close() }
