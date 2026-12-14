import assert from 'node:assert/strict'
import { openStore, saveCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { checkReadiness } from '../procedures/readiness.js'
import { findCards } from '../procedures/tools.js'

assert.match(checkReadiness(),/scans=2; rev=2; efficiency=200/)
const db = openStore(':memory:')
try {
  const backend = createBackend(db)
  const project = 'one', exec = {agent:{id:'session'}}
  const add = name=>saveCard(db,{name,body:'# fixture',reviewed:true})
  add('alpha')
  let scans = 0
  function find(word,limit=5) {
    return backend.retrieve(project,exec,word,limit,()=>{
      scans++
      return findCards('.',word,limit,backend)
    })
  }
  for (const n of [1,50,100]) {
    for (let turn=1;turn<=n;turn++) {
      backend.ledger.bind(project,exec.agent.id,'unit',turn)
      const hit = find('fixture')
      assert.equal(hit.cards[0].card,'alpha')
      hit.cards.length = 0
    }
    assert.equal(scans,1)
  }
  assert.equal(find('absent').total,0)
  assert.equal(find('fixture').total,1)
  assert.equal(scans,3)
  backend.ledger.event(project,exec,'step',{outcome:'error'})
  find('fixture')
  assert.equal(scans,4)
  add('beta')
  assert.equal(find('fixture').total,2)
  assert.equal(find('fixture',1).shown,1)
  assert.equal(scans,6)
  backend.ledger.bind(project,exec.agent.id,'different',101)
  find('fixture',1)
  assert.equal(scans,7)
} finally { db.close() }
console.log('retrieval replay: OK')
