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
  const query = 'gacha reveal 视频 跳过 金框 结果卡'
  saveCard(db,{name:'test-gacha-reveal',body:'# gacha reveal\n\n> **触发**：跳过 金框\n\n视频',reviewed:true})
  saveCard(db,{name:'weak',body:'# 跳过',reviewed:true})
  saveCard(db,{name:'second',body:'# gacha 视频',reviewed:true})
  saveCard(db,{name:'hidden',body:'# '+query,reviewed:false})
  const partial = find(query+' GACHA')
  assert.deepEqual(partial.cards.map(c=>c.card),['test-gacha-reveal','second'])
  assert.deepEqual(partial.cards[0].matched,['gacha','reveal','视频','跳过','金框'])
  assert.deepEqual(partial.cards[0].missing,['结果卡'])
  assert.match(partial.hint,/部分匹配/)
  assert.equal(find('gacha reveal').total,1)
  assert.equal(find('跳过 未知 未知词 其他').total,0)
  assert.equal(find('gacha reveal 陌生词',1).shown,1)
  saveCard(db,{name:'recruit',body:'# 弟子招募',reviewed:true})
  saveCard(db,{name:'hidden-recruit',body:'# 招募表演 入场 待机 天品闪光',reviewed:false})
  const split = find('招募表演 入场 待机 天品闪光')
  assert.deepEqual(split.cards.map(c=>c.card),['recruit'])
  assert.deepEqual(split.cards[0].fragments,['招募'])
  assert.ok(split.cards[0].missing.includes('招募表演'))
  assert.match(split.hint,/低置信度/)
  assert.equal(find('招募表演').cards[0].card,'recruit')
  assert.equal(find('招募').cards[0].fragments,undefined)
  for (let i=0;i<4;i++) saveCard(db,{name:'common'+i,body:'# 动画',reviewed:true})
  assert.equal(find('动画时序').total,0)
  saveCard(db,{name:'exact',body:'# 招募表演',reviewed:true})
  assert.deepEqual(find('招募表演').cards.map(c=>c.card),['exact'])
} finally { db.close() }
console.log('retrieval replay: OK')
