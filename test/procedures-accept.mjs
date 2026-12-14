import assert from 'node:assert/strict'
import { openStore, saveCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { findCards } from '../procedures/tools.js'

const db = openStore(':memory:')
try {
  const api = createBackend(db)
  const project='test', unit='task:r1-i1', exec={agent:{id:'one'},callId:'first'}
  const a = saveCard(db,{name:'a',body:'# sample',reviewed:true})
  saveCard(db,{name:'bb',body:'# sample',reviewed:true})
  api.ledger.bind(project,'one',unit,1)
  const first = ()=>findCards('.','sample',1,api).cards[0].card
  api.report({project,card:'a',reason:'failed',result:'fail'},exec)
  assert.equal(first(),'a')
  for (const text of ['done','继续修改','方案可以','测试通过','awaiting','']) {
    assert.throws(()=>api.accept(project,unit,text),/Explicit/)
  }
  assert.equal(db.prepare('SELECT count(*) n FROM reviews').get().n,0)
  const accept = ()=>api.accept(project,unit,'panel-confirmed')
  assert.equal(accept().actions[0].reason,'verify-flow')
  assert.equal(first(),'bb')
  assert.equal(accept().repeated,true)
  assert.equal(api.accept('other',unit,'explicit-command').actions.length,0)
  const report = {...exec,callId:'again'}
  api.report({project,card:'a',reason:'retry',result:'fail'},report)
  db.exec(`CREATE TRIGGER force_error BEFORE INSERT ON recommendations BEGIN SELECT RAISE(ABORT,'interrupted'); END`)
  assert.throws(accept,/interrupted/)
  assert.equal(db.prepare("SELECT count(*) n FROM reviews WHERE state='failed'").get().n,1)
  db.exec('DROP TRIGGER force_error')
  const recovered = createBackend(db)
  assert.equal(recovered.accept(project,unit,'explicit-command').repeated,true)
  assert.equal(db.prepare('SELECT count(*) n FROM recommendations').get().n,2)
  api.report({project,card:'a',reason:'retry',result:'fail'},{...exec,callId:'third'})
  saveCard(db,{...a,name:'a',body:'# sample revised',reviewed:true})
  assert.equal(accept().actions[0].reason,'version-changed')
  assert.equal(first(),'a')
} finally { db.close() }
console.log('acceptance replay: OK')
