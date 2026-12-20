import assert from 'node:assert/strict'
import {mkdirSync, mkdtempSync, writeFileSync, rmSync, realpathSync} from 'node:fs'
import {resolve,join,dirname} from 'node:path'
import {openStore,saveCard} from '../procedures/store.js'
import {createBackend} from '../procedures/backend.js'
import {registerFindTool} from '../procedures/tools.js'
const base=resolve('.dsh/PROJECT')
mkdirSync(base,{recursive:true})
const root=mkdtempSync(join(base,'target-')), db=openStore(':memory:')
try {
  let tool
  const api=createBackend(db)
  registerFindTool({tools:{register:t=>{tool=t}}},api)
  const find=async(targetPath,tools=[]) => (await tool.execute({projectPath:root,keyword:'editor',targetPath},
    {agent:{id:'session'},toolStep:{declarations:tools.map(name=>({name}))}})).cards[0]
  const version=v=>writeFileSync(join(root,'project.godot'),`config/features=PackedStringArray("${v}")`)
  version('4.2')
  mkdirSync(join(root,'web'))
  writeFileSync(join(root,'web/package.json'),'{}')
  saveCard(db,{name:'editor',reviewed:true,body:'# editor\nScope: stack\n> **引擎**：godot@4.2\n> **工具依赖**：probe\n## 流程\n- action'})
  assert.deepEqual((await find('.')).missingPrerequisites,['probe'])
  assert.deepEqual((await find('.',['probe'])).flow,['action'])
  const web = await find('web',['probe'])
  assert.equal(web.mode,'summary')
  assert.ok(!('flow' in web))
  version('4.3')
  const stale = await tool.execute({projectPath:root,keyword:'editor',targetPath:'.'},
    {agent:{id:'session'},toolStep:{declarations:[{name:'probe'}]}})
  assert.equal(stale.cards.length,0)
  assert.ok(stale.excluded.some(e => e.card==='editor' && e.reasons.includes('版本不匹配')),
    'a known version outside the declared range is incompatible and only listed by name')
  console.log('profile cache + declared tools: OK')
} finally {
  db.close()
  if (dirname(realpathSync(root))===realpathSync(base)) rmSync(root,{recursive:true})
}
