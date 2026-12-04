// Quest tool test: definition shape, execute paths, and the register/dispose contract.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { openQuestDb, readTree } from '../quest-store.js'
import { readQuestTool, writeQuestTool, registerQuestTools } from '../quest-tools.js'

const dir = await mkdtemp(path.join(tmpdir(), 'quest-tools-'))
const db = openQuestDb(path.join(dir, 'quest.db'))
const getDb = () => db
let passed = 0
// 这里的用例几乎都是 async：必须 await，否则断言在 db 关掉之后才跑。
const ok = async (name, fn) => { await fn(); passed += 1 }

const read = readQuestTool(getDb)
const write = writeQuestTool(getDb)

await ok('the read tool is named quest_read', () => {
  assert.equal(read.name, 'quest_read')
  assert.equal(typeof read.execute, 'function')
  assert.equal(read.parameters.type, 'object')
})

await ok('the write tool is named quest_write and lists every op', () => {
  assert.equal(write.name, 'quest_write')
  const ops = write.parameters.properties.op.enum
  assert.deepEqual(ops, ['add_req', 'add_item', 'set_state', 'set_evidence', 'remove'])
})

await ok('the execution context reaches getDb', async () => {
  const seen = []
  const tool = readQuestTool((projectPath, exec) => { seen.push([projectPath, exec]); return db })
  await tool.execute({}, { agent: 'session-1' })
  assert.deepEqual(seen, [[undefined, { agent: 'session-1' }]])
})

await ok('adding a requirement returns its id', async () => {
  const out = await write.execute({ op: 'add_req', title: '登录页' })
  assert.equal(out.ok, true)
  assert.equal(out.result.id, 'r1')
  assert.equal(out.result.seq, 1)
})

await ok('adding an item returns its id', async () => {
  const out = await write.execute({ op: 'add_item', requirementId: 'r1', title: '生成接口' })
  assert.equal(out.ok, true)
  assert.equal(out.result.id, 'r1-i1')
})

await ok('summary mode lists requirements without items', async () => {
  const out = await read.execute({})
  assert.equal(out.mode, 'summary')
  assert.equal(out.requirements.length, 1)
  assert.equal(out.requirements[0].title, '登录页')
  assert.equal(out.requirements[0].items, undefined, 'summary must stay small: no items')
  assert.equal(out.requirements[0].leaves, 1)
})

await ok('requirement mode returns the subtree with ids', async () => {
  const out = await read.execute({ mode: 'requirement', requirementId: 'r1' })
  assert.equal(out.mode, 'requirement')
  assert.equal(out.requirement.items[0].title, '生成接口')
  assert.equal(out.requirement.items[0].id, 'r1-i1')
})

await ok('requirement mode without an id is rejected', async () => {
  await assert.rejects(read.execute({ mode: 'requirement' }), /requirementId/)
})

await ok('an unknown requirement id is rejected', async () => {
  await assert.rejects(read.execute({ mode: 'requirement', requirementId: 'r99' }), /没有这个需求/)
})

await ok('setting a state returns the new state', async () => {
  const out = await write.execute({ op: 'set_state', itemId: 'r1-i1', state: 'running' })
  assert.equal(out.ok, true)
  assert.equal(out.result.state, 'running')
})

await ok('evidence is stored and read back', async () => {
  await write.execute({ op: 'set_evidence', itemId: 'r1-i1', evidence: 'npm test -> 20 ok' })
  const out = await read.execute({ mode: 'requirement', requirementId: 'r1', withEvidence: true })
  assert.equal(out.requirement.items[0].evidence, 'npm test -> 20 ok')
  const lean = await read.execute({ mode: 'requirement', requirementId: 'r1' })
  assert.equal(lean.requirement.items[0].evidence, undefined, 'evidence stays out unless asked')
})

await ok('remove deletes a node', async () => {
  const out = await write.execute({ op: 'remove', itemId: 'r1-i1' })
  assert.equal(out.ok, true)
  assert.equal(readTree(db).counts.total, 0)
})

await ok('an unknown op is refused', async () => {
  await assert.rejects(() => write.execute({ op: 'bogus' }), /Unknown op/)
})

await ok('add_item without a requirement id is refused', async () => {
  await assert.rejects(() => write.execute({ op: 'add_item', title: 'x' }), /requirementId/)
})

await ok('set_state without a valid state is refused', async () => {
  await assert.rejects(() => write.execute({ op: 'set_state', itemId: 'r1-i1', state: 'nope' }), /valid state/)
})

await ok('registering without a tools service returns null, not a no-op', () => {
  // 返回空函数会被调用方当成"已注册"，轮询补注册就永远不跑了。
  assert.equal(registerQuestTools({}, getDb), null)
  assert.equal(registerQuestTools(null, getDb), null)
})

await ok('a later retry registers once the tools service appears', () => {
  const mounted = []
  const ctx = { tools: { register: (def) => { mounted.push(def.name); return () => {} } }, logger: { warn: () => {} } }
  assert.equal(mounted.length, 0)
  const dispose = registerQuestTools(ctx, getDb)
  assert.equal(typeof dispose, 'function')
  assert.deepEqual(mounted, ['quest_read', 'quest_write'])
  dispose()
})

await ok('registering mounts both tools and dispose unmounts them', () => {
  const mounted = []
  const offs = []
  const ctx = {
    tools: { register: (def) => { mounted.push(def.name); const off = () => {}; offs.push(off); return off } },
    logger: { warn: () => {} },
  }
  const dispose = registerQuestTools(ctx, getDb)
  assert.deepEqual(mounted, ['quest_read', 'quest_write'])
  dispose()
  assert.equal(offs.length, 0 + 2)
})

await ok('add_item nests under a parent task', async () => {
  const req = await write.execute({ op: 'add_req', title: '嵌套示例' })
  const parent = await write.execute({ op: 'add_item', requirementId: req.result.id, title: '父步骤' })
  const child = await write.execute({ op: 'add_item', requirementId: req.result.id, title: '子步骤', parentId: parent.result.id })
  assert.equal(child.result.parentId, parent.result.id)
  const flat = await read.execute({ mode: 'requirement', requirementId: req.result.id })
  assert.equal(flat.requirement.items.length, 1, 'leafOnly keeps only the leaf')
  assert.equal(flat.requirement.items[0].title, '子步骤')
  const tree = await read.execute({ mode: 'requirement', requirementId: req.result.id, leafOnly: false })
  const found = tree.requirement
  assert.equal(found.items.length, 1, 'the child must not appear at the top level')
  assert.equal(found.items[0].children[0].title, '子步骤')
  await assert.rejects(() => write.execute({ op: 'set_state', itemId: parent.result.id, state: 'done' }), /subtasks/)
})

await ok('done requirements are hidden from summary unless asked', async () => {
  const req = await write.execute({ op: 'add_req', title: '会被完成的' })
  const leaf = await write.execute({ op: 'add_item', requirementId: req.result.id, title: '收尾' })
  await write.execute({ op: 'set_state', itemId: leaf.result.id, state: 'done' })
  const lean = await read.execute({})
  assert.equal(lean.requirements.find(entry => entry.id === req.result.id), undefined, 'done requirement hidden by default')
  const all = await read.execute({ includeDone: true })
  assert.ok(all.requirements.find(entry => entry.id === req.result.id), 'includeDone brings it back')
})

await ok('leafOnly pages through leaves with counters', async () => {
  const req = await write.execute({ op: 'add_req', title: '很多叶子' })
  for (const title of ['a', 'b', 'c', 'd']) {
    await write.execute({ op: 'add_item', requirementId: req.result.id, title })
  }
  const first = await read.execute({ mode: 'requirement', requirementId: req.result.id, limit: 2 })
  assert.equal(first.requirement.items.length, 2, 'limit caps the leaves')
  assert.equal(first.requirement.page.total, 4)
  assert.equal(first.requirement.page.returned, 2)
  assert.equal(first.requirement.page.remaining, 2)
  assert.equal(first.requirement.page.nextOffset, 2)

  const second = await read.execute({
    mode: 'requirement',
    requirementId: req.result.id,
    limit: 2,
    offset: first.requirement.page.nextOffset,
  })
  assert.equal(second.requirement.items.length, 2, 'second page returns the rest')
  assert.equal(second.requirement.page.remaining, 0)
  assert.equal(second.requirement.page.nextOffset, null)
  assert.notEqual(second.requirement.items[0].id, first.requirement.items[0].id)

  const capped = await read.execute({ mode: 'requirement', requirementId: req.result.id, limit: 500 })
  assert.equal(capped.requirement.page.limit, 100, 'limit is capped at 100')
  assert.ok(capped.notice && capped.notice.includes('上限 100'), 'capped limit must be reported')
})

await ok('requirement mode hides done leaves unless asked', async () => {
  const req = await write.execute({ op: 'add_req', title: '混合叶子' })
  const keep = await write.execute({ op: 'add_item', requirementId: req.result.id, title: '待做' })
  const gone = await write.execute({ op: 'add_item', requirementId: req.result.id, title: '已完成' })
  await write.execute({ op: 'set_state', itemId: gone.result.id, state: 'done' })

  const lean = await read.execute({ mode: 'requirement', requirementId: req.result.id })
  assert.equal(lean.requirement.items.length, 1, 'done leaves are skipped by default')
  assert.equal(lean.requirement.items[0].id, keep.result.id)
  assert.equal(lean.requirement.page.total, 1, 'page total counts pending leaves only')
  assert.equal(lean.requirement.page.hiddenDone, 1, 'hidden done leaves must be counted')
  assert.equal(lean.requirement.leaves, 2, 'overall leaf count stays intact')
  assert.equal(lean.requirement.done, 1)

  const all = await read.execute({ mode: 'requirement', requirementId: req.result.id, includeDone: true })
  assert.equal(all.requirement.items.length, 2, 'includeDone brings done leaves back')
  assert.equal(all.requirement.page.hiddenDone, 0)
})

await ok('pending mode lists unfinished leaves across requirements', async () => {
  const a = await write.execute({ op: 'add_req', title: '清单A' })
  const a1 = await write.execute({ op: 'add_item', requirementId: a.result.id, title: 'a1' })
  const a2 = await write.execute({ op: 'add_item', requirementId: a.result.id, title: 'a2' })
  await write.execute({ op: 'set_state', itemId: a2.result.id, state: 'done' })
  const b = await write.execute({ op: 'add_req', title: '清单B' })
  const b1 = await write.execute({ op: 'add_item', requirementId: b.result.id, title: 'b1' })

  const out = await read.execute({ mode: 'pending' })
  assert.equal(out.mode, 'pending')
  const mine = out.items.filter(item => item.req === a.result.id || item.req === b.result.id)
  assert.equal(mine.length, 2, 'only unfinished leaves of those requirements')
  assert.deepEqual(mine.map(item => item.id).sort(), [a1.result.id, b1.result.id].sort())
  assert.equal(mine.find(item => item.id === a1.result.id).req, a.result.id, 'each leaf names its requirement')
  assert.ok(out.page.hiddenDone >= 1, 'hidden done leaves are counted')
  assert.equal(out.leaves, out.page.total, 'top-level count matches the page total')

  const all = await read.execute({ mode: 'pending', includeDone: true })
  const mineAll = all.items.filter(item => item.req === a.result.id || item.req === b.result.id)
  assert.equal(mineAll.length, 3, 'includeDone brings finished leaves back')

  const paged = await read.execute({ mode: 'pending', limit: 1 })
  assert.equal(paged.items.length, 1, 'limit caps the flat list')
  assert.equal(paged.page.remaining, paged.page.total - 1)
  assert.equal(paged.page.nextOffset, 1)
})

await ok('rendered text stays compact (no pretty-print bloat)', async () => {
  const out = await read.execute({})
  const text = read.output.render({}, out)[0].text
  assert.equal(text.includes('\n'), false, 'render must not pretty-print')
  assert.equal(text, JSON.stringify(out), 'render must match the compact serialization')
})

await ok('summary reports how many requirements are shown or hidden', async () => {
  const lean = await read.execute({})
  assert.equal(typeof lean.requirementsTotal, 'number')
  assert.equal(lean.requirementsTotal, lean.requirementsShown + lean.doneHidden)
  assert.equal(lean.requirementsShown, lean.requirements.length)
})

db.close()
await rm(dir, { recursive: true, force: true })
console.log(`quest-tools: ${passed} ok`)