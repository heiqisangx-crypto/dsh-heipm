import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createMetrics,observeMetrics} from '../procedures/metrics.js'
const db=new DatabaseSync(':memory:')
try {
  const metrics=createMetrics(db)
  let listener
  observeMetrics({on:(event,fn)=>{assert.equal(event,'session/event');listener=fn}},metrics)
  const session={id:'events',isOwnSeq:seq=>seq===4}
  listener(session,{type:'assistant/message',surfaceOp:'append',seq:4,data:{message:{source:{provider:'live',model:'m'}} ,turn:1,step:1}})
  listener(session,{type:'assistant/message',surfaceOp:{op:'replace'},seq:5,data:{message:{source:{provider:'live',model:'m'}},turn:1,step:1,usage:{inputTokens:9}}})
  assert.equal(metrics.summary('events').length,1)
  assert.equal(metrics.summary('events')[0].input_tokens,null)
  const row={session:'s1',seq:1,provider:'p',model:'m',turn:1,step:2,inputTokens:100,outputTokens:20,cacheReadTokens:50,cacheWriteTokens:5,interrupted:false}
  assert.equal(metrics.record(row),true)
  assert.equal(metrics.record(row),false,'session/seq idempotent')
  metrics.record({...row,seq:2,step:3,inputTokens:null,outputTokens:10,cacheReadTokens:null,cacheWriteTokens:null,interrupted:true})
  metrics.record({...row,seq:3,provider:'p2',model:'m2',turn:2,step:1,inputTokens:7,outputTokens:2,cacheReadTokens:1,cacheWriteTokens:0})
  assert.deepEqual(metrics.summary('s1').map(row=>({...row})),[
    {provider:'p',model:'m',turn:1,calls:2,interrupted:1,input_tokens:100,output_tokens:30,cache_read_tokens:50,cache_write_tokens:5},
    {provider:'p2',model:'m2',turn:2,calls:1,interrupted:0,input_tokens:7,output_tokens:2,cache_read_tokens:1,cache_write_tokens:0},
  ])
  assert.deepEqual(metrics.summary('other'),[])
  assert.throws(()=>metrics.record({...row,seq:4,inputTokens:-1}),/token/)
  assert.deepEqual(metrics.summary('empty').length,0)
  metrics.record({...row,session:'nulls',seq:1,inputTokens:null,outputTokens:null,cacheReadTokens:null,cacheWriteTokens:null})
  assert.deepEqual({...metrics.summary('nulls')[0]}, {provider:'p',model:'m',turn:1,calls:1,interrupted:0,input_tokens:null,output_tokens:null,cache_read_tokens:null,cache_write_tokens:null})
  const columns=db.prepare('PRAGMA table_info(session_metrics)').all().map(x=>x.name)
  assert.ok(!columns.some(x=>/path|body|prompt|text|raw/i.test(x)))
  console.log('session metrics privacy/idempotence/aggregation: OK')
} finally { db.close() }
