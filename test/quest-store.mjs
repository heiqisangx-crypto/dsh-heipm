// Quest store test: schema, CRUD, rollup state, revision, migration round-trip.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { migrateQuest } from '../scripts/migrate-quest.mjs'
import {
  openQuestDb, readTree, addRequirement, addItem, addItems,
  setItemState, setItemsState, setItemEvidence, removeNode, importRequirements, getRevision,
} from '../quest-store.js'

const dir = await mkdtemp(path.join(tmpdir(), 'quest-store-'))
const db = openQuestDb(path.join(dir, 'quest.db'))
let passed = 0
const ok = (name, fn) => { fn(); passed += 1 }

ok('legacy migration preserves states and refuses to replace existing data', () => {
  const file = path.join(dir, 'migration.db')
  const input = '一、示例\r\n\t[ ] A\r\n\t[~] B\r\n\t[O] C\r\n\t[√] D'
  assert.throws(() => migrateQuest('', file), /no requirement/)
  assert.throws(() => migrateQuest('一、示例\n[ ] A\n\t[ ] B', file), /nested/)
  assert.equal(migrateQuest(input, file), 0)
  const migrated = openQuestDb(file)
  try {
    const [req] = readTree(migrated).requirements
    assert.equal(req.title, '示例')
    assert.deepEqual(req.items.map(i => [i.title, i.state]), [
      ['A', 'open'], ['B', 'running'], ['C', 'awaiting'], ['D', 'done'],
    ])
    setItemEvidence(migrated, req.items[0].id, 'keep')
    const before = readTree(migrated)
    assert.throws(() => migrateQuest(input, file), /not empty/)
    assert.deepEqual(readTree(migrated), before)
  } finally { migrated.close() }
})

ok('an empty store reads as an empty tree', () => {
  const tree = readTree(db)
  assert.equal(tree.requirements.length, 0)
  assert.equal(tree.counts.total, 0)
  assert.equal(getRevision(db), 0)
})

let req
ok('adding a requirement assigns seq 1 and a stable id', () => {
  req = addRequirement(db, '项目初始化')
  assert.equal(req.id, 'r1')
  assert.equal(req.seq, 1)
  assert.equal(req.title, '项目初始化')
  assert.equal(req.state, 'empty')
})

let item
ok('adding an item derives its id from the requirement', () => {
  item = addItem(db, 'r1', '建任务清单', 'cmd.ts:1')
  assert.equal(item.id, 'r1-i1')
  assert.equal(item.state, 'open')
  assert.equal(item.evidence, 'cmd.ts:1')
})

ok('a second requirement gets seq 2', () => {
  const second = addRequirement(db, '面板')
  assert.equal(second.seq, 2)
})

ok('the requirement rolls up to running', () => {
  setItemState(db, item.id, 'running')
  const tree = readTree(db)
  assert.equal(tree.requirements[0].state, 'running')
  assert.equal(tree.counts.running, 1)
})

ok('all items done rolls the requirement to done', () => {
  setItemState(db, item.id, 'done')
  const tree = readTree(db)
  assert.equal(tree.requirements[0].state, 'done')
  assert.equal(tree.counts.done, 1)
})

ok('an unknown state is rejected', () => {
  assert.throws(() => setItemState(db, item.id, 'bogus'), /Unknown task state/)
})

ok('evidence can be replaced', () => {
  setItemEvidence(db, item.id, 'npm test -> 324')
  const tree = readTree(db)
  assert.equal(tree.requirements[0].items[0].evidence, 'npm test -> 324')
})

ok('every write bumps the revision', () => {
  const before = getRevision(db)
  setItemState(db, item.id, 'open')
  assert.equal(getRevision(db), before + 1)
})

ok('removing an item keeps the requirement', () => {
  addItem(db, 'r1', '临时')
  const tree = readTree(db)
  const temp = tree.requirements[0].items.find(entry => entry.title === '临时')
  removeNode(db, temp.id)
  assert.equal(readTree(db).requirements[0].items.length, 1)
})

ok('removing a requirement removes its items', () => {
  removeNode(db, 'r1')
  const tree = readTree(db)
  assert.equal(tree.requirements.length, 1)
  assert.equal(tree.requirements[0].id, 'r2')
  assert.equal(tree.counts.total, 0)
})

ok('migration imports a parsed tree verbatim', () => {
  const result = importRequirements(db, [
    { id: 'r1', seq: 1, title: '项目初始化', items: [
      { id: 'r1-i1', title: '建清单', state: 'done', evidence: 'x' },
      { id: 'r1-i2', title: '建概况', state: 'open' },
    ] },
    { id: 'r2', seq: 2, title: '面板', items: [
      { id: 'r2-i1', title: '三栏', state: 'awaiting' },
    ] },
  ])
  assert.equal(result.requirements, 2)
  assert.equal(result.items, 3)
  const tree = readTree(db)
  assert.equal(tree.counts.total, 3)
  assert.equal(tree.counts.done, 1)
  assert.equal(tree.counts.awaiting, 1)
  assert.equal(tree.requirements[0].state, 'open')
})

ok('reopening the same file keeps the data', () => {
  db.close()
  const again = openQuestDb(path.join(dir, 'quest.db'))
  const tree = readTree(again)
  assert.equal(tree.counts.total, 3)
  again.close()
})

// —— 嵌套任务：中间节点状态纯派生，叶子才是事实 ——
const db2 = openQuestDb(path.join(dir, 'nested.db'))
let mid, leafA, leafB
ok('a nested requirement starts empty', () => {
  addRequirement(db2, '嵌套需求')
  assert.equal(readTree(db2).requirements[0].state, 'empty')
})

ok('subtasks nest one level down', () => {
  mid = addItem(db2, 'r1', '父任务')
  leafA = addItem(db2, 'r1', '子任务A', undefined, mid.id)
  leafB = addItem(db2, 'r1', '子任务B', undefined, mid.id)
  assert.equal(leafA.parentId, mid.id)
  const root = readTree(db2).requirements[0].items
  // 只有 mid 在顶层，两个叶子挂在它下面。
  assert.equal(root.length, 1)
  assert.equal(root[0].id, mid.id)
  assert.deepEqual(root[0].children.map(child => child.id), [leafA.id, leafB.id])
  assert.equal(root[0].leaves, 2)
})

ok('an intermediate node cannot be toggled', () => {
  assert.throws(() => setItemState(db2, mid.id, 'done'), /subtasks cannot be toggled/)
})

ok('a mid node reports partial progress', () => {
  setItemState(db2, leafA.id, 'done')
  const node = readTree(db2).requirements[0].items.find(entry => entry.id === mid.id)
  assert.equal(node.state, 'open')
  assert.equal(node.doneLeaves, 1)
})

ok('a mid node completes only when every leaf is done', () => {
  setItemState(db2, leafB.id, 'done')
  const node = readTree(db2).requirements[0].items.find(entry => entry.id === mid.id)
  assert.equal(node.state, 'done')
  assert.equal(node.doneLeaves, 2)
})

ok('reopening one leaf reopens the whole chain', () => {
  setItemState(db2, leafB.id, 'open')
  const tree = readTree(db2)
  assert.equal(tree.requirements[0].items.find(entry => entry.id === mid.id).state, 'open')
  assert.equal(tree.requirements[0].state, 'open')
})

ok('counts skip intermediate nodes', () => {
  const tree = readTree(db2)
  assert.equal(tree.counts.total, 2)
  assert.equal(tree.counts.done, 1)
  assert.equal(tree.counts.open, 1)
})

ok('a third level nests under a subtask', () => {
  const grand = addItem(db2, 'r1', '孙任务', undefined, leafA.id)
  const root = readTree(db2).requirements[0].items
  assert.equal(root.length, 1)
  assert.equal(root[0].children[0].children[0].id, grand.id)
  // leafA 现在有子节点，不再是叶子：叶子只剩 leafB 与 grand。
  assert.equal(root[0].leaves, 2)
  assert.equal(root[0].doneLeaves, 0)
  assert.equal(readTree(db2).counts.total, 2)
})

ok('adding under an unknown parent is refused', () => {
  assert.throws(() => addItem(db2, 'r1', '孤儿', undefined, 'nope'), /Unknown parent/)
})

ok('adding under a parent of another requirement is refused', () => {
  const other = addRequirement(db2, '另一个需求')
  assert.throws(() => addItem(db2, other.id, '串门', undefined, leafB.id), /another requirement/)
})

db2.close()

// —— 已挂起：旧库补列、必填原因、自动时间、任意来源状态、派生优先级、批量 ——
ok('an old database gains suspension columns without losing existing rows', () => {
  const file = path.join(dir, 'old-schema.db')
  const legacy = new DatabaseSync(file)
  legacy.exec(`
    CREATE TABLE requirement (id TEXT PRIMARY KEY, seq INTEGER NOT NULL, title TEXT NOT NULL, sort INTEGER NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE item (
      id TEXT PRIMARY KEY, requirement_id TEXT NOT NULL REFERENCES requirement(id) ON DELETE CASCADE,
      parent_id TEXT NULL, title TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', evidence TEXT NULL,
      sort INTEGER NOT NULL, line_no INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO requirement VALUES ('r1', 1, '旧库需求', 1, '2026-01-01T00:00:00.000Z');
    INSERT INTO item VALUES ('r1-i1', 'r1', NULL, '旧任务', 'running', NULL, 1, NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
  `)
  legacy.close()
  const upgraded = openQuestDb(file)
  try {
    const columns = upgraded.prepare('PRAGMA table_info(item)').all().map(column => column.name)
    assert.ok(columns.includes('suspend_reason'))
    assert.ok(columns.includes('suspended_at'))
    const tree = readTree(upgraded)
    assert.equal(tree.requirements[0].items[0].title, '旧任务')
    assert.equal(tree.requirements[0].items[0].state, 'running')
    assert.equal(tree.counts.suspended, 0)
  } finally { upgraded.close() }
})

{
const db3 = openQuestDb(path.join(dir, 'suspended.db'))
let mid3, leafA, leafB
ok('a requirement, a parent and two leaves are ready for suspension rules', () => {
  addRequirement(db3, '挂起规则')
  mid3 = addItem(db3, 'r1', '阶段')
  leafA = addItem(db3, 'r1', '等接口', undefined, mid3.id)
  leafB = addItem(db3, 'r1', '其余工作', undefined, mid3.id)
})
ok('suspending requires a nonblank reason and writes nothing otherwise', () => {
  const before = getRevision(db3)
  assert.throws(() => setItemState(db3, leafA.id, 'suspended'), /requires a reason/)
  assert.throws(() => setItemState(db3, leafA.id, 'suspended', '   '), /requires a reason/)
  assert.equal(getRevision(db3), before)
})
let suspendedAtA, suspendReasonA
ok('suspending a leaf trims the reason and records an ISO time', () => {
  const before = Date.now()
  const receipt = setItemState(db3, leafA.id, 'suspended', ' 等接口联调 ')
  const after = Date.now()
  assert.equal(receipt.state, 'suspended')
  assert.equal(receipt.suspendReason, '等接口联调')
  assert.ok(Date.parse(receipt.suspendedAt) >= before && Date.parse(receipt.suspendedAt) <= after)
  suspendedAtA = receipt.suspendedAt
  suspendReasonA = receipt.suspendReason
  const tree = readTree(db3)
  const node = tree.requirements[0].items[0].children.find(child => child.id === leafA.id)
  assert.equal(node.state, 'suspended')
  assert.equal(node.suspendReason, suspendReasonA)
  assert.equal(node.suspendedAt, suspendedAtA)
  assert.deepEqual(tree.counts, { total: 2, open: 1, running: 0, awaiting: 0, done: 0, suspended: 1 })
  assert.equal(tree.requirements[0].items[0].state, 'open', 'open outranks suspended on the parent')
  assert.equal(tree.requirements[0].state, 'open')
})
ok('a parent and requirement show suspended only when every unfinished leaf is suspended', () => {
  setItemState(db3, leafB.id, 'suspended', '等待排期')
  let tree = readTree(db3)
  let parent = tree.requirements[0].items[0]
  assert.equal(parent.state, 'suspended')
  assert.equal(tree.requirements[0].state, 'suspended')
  assert.equal(tree.counts.suspended, 2)
  assert.equal(tree.counts.done, 0)
  assert.equal(parent.doneLeaves, 0)
  assert.equal(parent.leaves, 2)
  setItemState(db3, leafB.id, 'running')
  tree = readTree(db3)
  parent = tree.requirements[0].items[0]
  assert.equal(parent.state, 'running', 'running outranks suspended')
  setItemState(db3, leafB.id, 'awaiting')
  tree = readTree(db3)
  parent = tree.requirements[0].items[0]
  assert.equal(parent.state, 'awaiting', 'awaiting outranks suspended')
  const awake = parent.children.find(child => child.id === leafB.id)
  assert.equal('suspendReason' in awake, false)
  assert.equal(awake.suspendedAt, undefined, 'leaving suspended clears its metadata')
})
ok('a done leaf can be suspended directly; evidence stays and completion is revoked', () => {
  setItemEvidence(db3, leafB.id, '用户确认可以交付')
  setItemState(db3, leafB.id, 'done')
  let tree = readTree(db3)
  let parent = tree.requirements[0].items[0]
  assert.equal(parent.state, 'suspended', 'done + suspended leaves are not complete')
  assert.equal(parent.doneLeaves, 1)
  assert.equal(parent.leaves, 2)
  assert.equal(tree.requirements[0].state, 'suspended')
  const back = setItemState(db3, leafB.id, 'suspended', '用户要求先挂起已完成任务')
  assert.equal(back.state, 'suspended')
  tree = readTree(db3)
  parent = tree.requirements[0].items[0]
  const parked = parent.children.find(child => child.id === leafB.id)
  assert.equal(parked.evidence, '用户确认可以交付')
  assert.equal(parked.suspendReason, '用户要求先挂起已完成任务')
  assert.ok(parked.suspendedAt)
  assert.equal(tree.counts.done, 0)
  assert.equal(tree.counts.suspended, 2)
  assert.equal(parent.doneLeaves, 0)
})
ok('restoring from suspended defaults to open, clears reason and time, and keeps evidence', () => {
  const restored = setItemState(db3, leafB.id, 'open')
  assert.deepEqual(restored, { id: leafB.id, state: 'open' })
  const tree = readTree(db3)
  const parent = tree.requirements[0].items[0]
  const node = parent.children.find(child => child.id === leafB.id)
  assert.equal(node.state, 'open')
  assert.equal(node.evidence, '用户确认可以交付')
  assert.equal('suspendReason' in node, false)
  const raw = db3.prepare('SELECT suspend_reason, suspended_at FROM item WHERE id = ?').get(leafB.id)
  assert.equal(raw.suspend_reason, null)
  assert.equal(raw.suspended_at, null)
  assert.equal(parent.state, 'open')
  assert.equal(tree.counts.suspended, 1)
})
db3.close()

const db4 = openQuestDb(path.join(dir, 'suspended-batch.db'))
ok('batch suspend requires a reason, writes only valid leaves once, and clears on leaving', () => {
  addRequirement(db4, '批量挂起')
  const one = addItem(db4, 'r1', '一')
  const two = addItem(db4, 'r1', '二')
  const before = getRevision(db4)
  assert.throws(() => setItemsState(db4, [one.id, two.id], 'suspended'), /requires a reason/)
  assert.throws(() => setItemsState(db4, [one.id, two.id], 'suspended', '  '), /requires a reason/)
  assert.equal(getRevision(db4), before)
  const batch = setItemsState(db4, [one.id, two.id, 'r99-i9'], 'suspended', ' 一起暂缓 ')
  assert.equal(batch.updated, 2)
  assert.deepEqual(batch.failed.map(entry => entry.id), ['r99-i9'])
  assert.equal(getRevision(db4), before + 1)
  let tree = readTree(db4)
  assert.equal(tree.counts.suspended, 2)
  assert.equal(tree.requirements[0].state, 'suspended')
  assert.equal(tree.requirements[0].items[0].suspendReason, '一起暂缓')
  assert.ok(tree.requirements[0].items[0].suspendedAt)
  assert.equal(tree.requirements[0].items[0].suspendedAt, tree.requirements[0].items[1].suspendedAt)
  setItemsState(db4, [two.id], 'done')
  tree = readTree(db4)
  assert.equal(tree.counts.done, 1)
  assert.equal(tree.counts.suspended, 1)
  assert.equal(tree.requirements[0].state, 'suspended')
  assert.equal('suspendReason' in tree.requirements[0].items[1], false)
})
db4.close()
}

const db5 = openQuestDb(path.join(dir, 'nested-items.db'))
ok('addItems hangs the tree under parentId and validates it', () => {
  addRequirement(db5, '批量挂载')
  const parent = addItem(db5, 'r1', '父节点')
  const other = addRequirement(db5, '另一个需求')
  const otherParent = addItem(db5, other.id, '别处父节点')
  const before = getRevision(db5)
  const out = addItems(db5, 'r1', [{ title: '子一', items: [{ title: '孙一' }] }, { title: '子二' }], parent.id)
  assert.equal(out.added, 3)
  assert.equal(out.parentId, parent.id)
  assert.deepEqual(out.failed, [])
  assert.equal(getRevision(db5), before + 1)
  const tree = readTree(db5)
  assert.equal(tree.requirements[0].items.length, 1)
  assert.equal(tree.requirements[0].items[0].id, parent.id)
  assert.deepEqual(tree.requirements[0].items[0].children.map(child => child.title), ['子一', '子二'])
  assert.deepEqual(tree.requirements[0].items[0].children[0].children.map(child => child.title), ['孙一'])
  assert.throws(() => addItems(db5, 'r1', [{ title: 'x' }], otherParent.id), /another requirement/)
  assert.throws(() => addItems(db5, 'r1', [{ title: 'x' }], 'r99-i9'), /Unknown parent/)
  assert.equal(getRevision(db5), before + 1, 'invalid parents write nothing')
})
db5.close()

ok('opening a fresh project database creates missing parent directories', () => {
  const nested = path.join(dir, 'fresh-project', '.dsh', 'dsh-heipm', 'quest.db')
  const fresh = openQuestDb(nested)
  try {
    assert.equal(readTree(fresh).requirements.length, 0)
    addRequirement(fresh, '空项目首次读取')
    assert.equal(readTree(fresh).requirements[0].title, '空项目首次读取')
  } finally { fresh.close() }
})

await rm(dir, { recursive: true, force: true })
console.log(`quest-store: ${passed} ok`)
