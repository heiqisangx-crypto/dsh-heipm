import assert from 'node:assert/strict'
import {openStore,saveCard} from '../procedures/store.js'
import {createBackend} from '../procedures/backend.js'
import {findCards} from '../procedures/tools.js'
const db = openStore(':memory:')
try {
  const b = createBackend(db)
  const add = (name,title,header,reviewed=true) => saveCard(db,{name,reviewed,body:`# ${title}\n${header}\n## 流程\n- action`})
  const p = {projectKey:'demo',engine:'godot'}
  const find = (q,env=p) => findCards('.',q,1,b,env).cards[0]
  add('foreign','编辑器 场景 不刷新','Scope: project:other')
  add('specific','编辑器 场景 不刷新','Scope: project:demo\n> **引擎**：godot')
  assert.equal(find('Unity 编辑器 场景 不刷新',{engine:'unity'}),undefined)
  assert.deepEqual(find('编辑器 场景 不刷新').flow,['action'])
  add('fragment','弟子招募','Scope: project:demo')
  assert.equal(find('招募表演 入场 待机 天品闪光').card,'fragment')
  assert.equal(find('招募表演 入场 待机 天品闪光',{}),undefined)
  add('old','unverified','> **锚点**：hidden\n> **脚本**：private/path')
  const old = find('unverified')
  assert.equal(old.mode,'summary')
  for (const field of ['flow','trigger','checks','anchors','script']) assert.ok(!(field in old))
  add('excluded','alpha beta gamma','Scope: project:other')
  add('allowed','alpha beta','Scope: general')
  assert.equal(find('alpha beta gamma').card,'allowed')
  for(let n=0;n<205;n++) add('wrong'+n,'capped','Scope: project:other')
  add('hidden','capped','Scope: general',false)
  add('last','capped','Scope: general')
  assert.equal(find('capped').card,'last')
  console.log('all tiers + cap: OK')
} finally { db.close() }
