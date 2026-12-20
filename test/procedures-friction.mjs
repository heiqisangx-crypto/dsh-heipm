import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { openStore, saveCard, lookupCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { registerEditor } from '../procedures/editor.js'
import { registerReportTool, registerFeedbackListTool, registerInboxAddTool } from '../procedures/tools.js'
import { observeUsage } from '../procedures/observe.js'

const root = fileURLToPath(new URL('../.dsh/PROJECT/', import.meta.url))
mkdirSync(root, { recursive: true })
const directory = mkdtempSync(join(root, 'friction-'))
const db = openStore(':memory:')
try {
  const tools = new Map()
  const ctx = { tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) } } }
  const backend = createBackend(db, directory)
  registerEditor(ctx, backend, () => process.cwd())
  registerFeedbackListTool(ctx, backend)
  registerReportTool(ctx, backend)
  registerInboxAddTool(ctx, backend)
  const call = (name, args, exec = { agent: { id: 'friction-session' } }) => tools.get(name).execute(args, exec)
  const project = process.cwd()
  const otherProject = join(project, 'other-project')
  const body = '# 工具-反馈流程样例\n\n> **首发步数**：3\n\n## 流程\n- 先查反馈\n\n## 验券\n- feedbackSeqs 归档成功\n'
  const card = saveCard(db, { name: 'a', body, reviewed: true })
  saveCard(db, { name: 'bb', body: '# 另一张卡', reviewed: true })
  const add = (kind, note, extra = {}) => backend.addNote({ project, kind, date: '2026-12-17', note, ...extra })
  const pit1 = add('pit', '第一个新坑')
  const pit2 = add('pit', '第二个新坑')
  const bug = add('toolbug', '工具自身问题', { tool: 'proc_feedback_list' })
  const fix1 = add('cardfix', '第一条待修', { card: 'a' })
  const fix2 = add('cardfix', '第二条待修', { card: 'a' })
  const fix3 = add('cardfix', '第三条待修', { card: 'a' })
  backend.addNote({ project: otherProject, kind: 'pit', date: '2026-12-17', note: '别的项目新坑' })

  // Unified inventory: all kinds, stable seq, card identity, project scope.
  const listed = await call('proc_feedback_list', { projectPath: project })
  assert.equal(listed.total, 6)
  assert.equal(listed.shown, 6)
  assert.deepEqual(listed.counts, { pit: 2, cardfix: 3, toolbug: 1 })
  for (const item of listed.items) {
    assert.equal(typeof item.seq, 'number')
    assert.equal(typeof item.kind, 'string')
    assert.equal(typeof item.text, 'string')
    assert.equal(typeof item.createdAt, 'string')
    assert.equal(typeof item.cardId, 'string')
    assert.equal(typeof item.cardName, 'string')
  }
  assert.equal(listed.items.find(item => item.seq === fix1.seq).cardId, card.id)
  assert.equal(listed.items.find(item => item.seq === fix1.seq).cardName, 'a')
  assert.equal((await call('proc_feedback_list', { projectPath: project, kind: 'cardfix' })).total, 3)
  assert.equal((await call('proc_feedback_list', { projectPath: otherProject })).total, 1)
  const allProjects = await call('proc_feedback_list', { projectPath: 'all' })
  assert.equal(allProjects.total, 7, 'projectPath all inventories every project')
  assert.ok(allProjects.items.some(item => item.project === otherProject))
  backend.updateFeedback(fix2.seq, 'start', {})
  assert.equal((await call('proc_feedback_list', { projectPath: project, kind: 'cardfix' })).items.some(item => item.seq === fix2.seq), true,
    'open inventory includes in-progress feedback')
  assert.equal((await call('proc_feedback_list', { projectPath: project, kind: 'cardfix', status: 'in_progress' })).total, 1)

  // Read by ID and maintenance mode both surface open feedback on the card.
  const byId = await call('proc_card', { op: 'read', id: card.id })
  assert.equal(byId.name, 'a')
  assert.equal(byId.openFeedback.total, 3)
  assert.deepEqual(byId.openFeedback.items.map(item => item.seq).sort((a, b) => a - b), [fix1.seq, fix2.seq, fix3.seq].sort((a, b) => a - b))
  await assert.rejects(call('proc_card', { op: 'read' }), /read 需要 name 或 id/)
  await assert.rejects(call('proc_card', { op: 'read', name: 'a', id: card.id.replace(/.$/, 'x') }), /name 与 id 不一致/)
  const maintained = await call('proc_card', { op: 'read', name: 'a', maintenance: true })
  assert.equal(maintained.maintenance, true)
  assert.equal(maintained.openFeedback.total, 3)
  assert.equal((await call('proc_card', { op: 'review-pending' })).total, 0, 'review-pending replaces pending without breaking it')
  assert.equal((await call('proc_card', { op: 'pending' })).total, 0, 'old pending op stays compatible')

  // Field-level patch with round-trippable anchors and a diff receipt; batch archive in one save.
  const patched = await call('proc_card', {
    op: 'patch', name: 'a', rev: card.rev, reviewed: true,
    patch: {
      set: { summary: '通用样例', meta: { Scope: 'general' } },
      append: {
        triggers: ['反馈盘点', '批量归档'],
        anchors: ['.git/info/exclude', 'a,b', 'c、d'],
        steps: [{ text: '读反馈清单', kind: 'step' }],
        checks: ['proc_inbox_list total=0'],
        notes: ['注意保留原锚点'],
        antipatterns: [{ wrong: '一次保存一条', why: '容易重复保存' }],
      },
      remove: { triggers: ['不存在的触发'] },
    },
    feedbackSeqs: [fix1.seq, fix2.seq, pit1.seq],
  })
  assert.equal(patched.rev, card.rev + 1)
  assert.equal(patched.field, 'patch')
  assert.deepEqual(patched.resolvedFeedbackSeqs, [fix1.seq, fix2.seq, pit1.seq])
  assert.equal(patched.feedbackResolved, true)
  assert.equal(patched.archived, true)
  assert.ok(patched.changes.some(change => change.field === 'anchors' && change.added.includes('.git/info/exclude')))
  assert.ok(patched.changes.some(change => change.field === 'meta.Scope' && change.after === 'general'))
  assert.equal(patched.unresolvedFeedback.total, 1)
  assert.equal(patched.unresolvedFeedback.items[0].seq, fix3.seq)
  assert.match(patched.hint, /feedbackSeqs/)

  const fields = backend.fields('a').card
  assert.deepEqual(fields.anchors, ['.git/info/exclude', 'a,b', 'c、d'])
  assert.deepEqual(parseStoredAnchors(backend.lookup('a').body), ['.git/info/exclude', 'a,b', 'c、d'])
  assert.deepEqual(fields.triggers, ['反馈盘点', '批量归档'])
  assert.equal(fields.steps.at(-1).text, '读反馈清单')
  assert.deepEqual(fields.antipatterns.at(-1), { wrong: '一次保存一条', why: '容易重复保存' })
  assert.equal((await call('proc_feedback_list', { projectPath: project })).total, 3, 'three seqs archived in one save')
  const pitArchive = (await call('proc_feedback_list', { projectPath: project, status: 'resolved' })).items.filter(item => item.kind === 'pit')
  assert.equal(pitArchive.length, 1)
  assert.equal(pitArchive[0].archived, true)

  // One bad seq rolls the whole card save and all feedback changes back.
  const beforeBad = lookupCard(db, 'a').rev
  await assert.rejects(call('proc_card', {
    op: 'patch', name: 'a', rev: beforeBad, reviewed: true,
    patch: { append: { notes: ['不应保存'] } }, feedbackSeqs: [fix3.seq, 999999],
  }), /反馈不存在/)
  assert.equal(lookupCard(db, 'a').rev, beforeBad)
  assert.equal((await call('proc_feedback_list', { projectPath: project, kind: 'cardfix' })).total, 1)
  await assert.rejects(call('proc_card', {
    op: 'patch', name: 'a', rev: beforeBad, reviewed: true,
    patch: { append: { notes: ['不应保存'] } }, feedbackSeqs: [bug.seq],
  }), /toolbug/)
  assert.equal(lookupCard(db, 'a').rev, beforeBad)

  // Remove operations report what disappeared and still archive in the same save.
  const patchedAgain = await call('proc_card', {
    op: 'patch', name: 'a', rev: beforeBad, reviewed: true,
    patch: { remove: { triggers: ['反馈盘点'], steps: ['读反馈清单'], antipatterns: ['一次保存一条'] } },
    feedbackSeqs: [fix3.seq],
  })
  assert.ok(patchedAgain.changes.some(change => change.field === 'triggers' && change.removed[0] === '反馈盘点'))
  assert.ok(patchedAgain.changes.some(change => change.field === 'steps' && change.removed[0] === '读反馈清单'))
  assert.equal(patchedAgain.unresolvedFeedback, undefined, 'all card feedback archived')
  assert.equal(backend.fields('a').card.triggers.length, 1)
  assert.equal(backend.listNotes(project).total, 1, 'one pit remains in this project after the other was archived into a card')

  const cleared = await call('proc_card', {
    op: 'patch', name: 'a', rev: patchedAgain.rev, reviewed: true,
    patch: { remove: { anchors: ['.git/info/exclude', 'a,b', 'c、d'], triggers: ['批量归档'] } },
  })
  assert.equal(cleared.rev, patchedAgain.rev + 1)
  assert.deepEqual(backend.fields('a').card.anchors, [])
  assert.deepEqual(backend.fields('a').card.triggers, [])
  assert.doesNotMatch(backend.lookup('a').body, /\*\*锚点\*\*/)
  await assert.rejects(call('proc_card', { op: 'patch', name: 'a', rev: cleared.rev, reviewed: true, patch: { append: 'bad' } }), /patch.append 需要对象/)

  // Maintenance reads stay out of adoption stats; normal reads can be batch-skipped.
  const db2 = openStore(':memory:')
  try {
    const listeners = new Map()
    const backend2 = createBackend(db2, directory)
    observeUsage({ on: (name, fn) => listeners.set(name, fn) }, backend2)
    const tools2 = new Map()
    const ctx2 = { tools: { register(tool) { tools2.set(tool.name, tool); return () => {} } } }
    registerEditor(ctx2, backend2, () => process.cwd())
    registerReportTool(ctx2, backend2)
    const project2 = process.cwd()
    const agent = { id: 'maint-session' }
    saveCard(db2, { name: 'one', body: '# one', reviewed: true })
    saveCard(db2, { name: 'two', body: '# two', reviewed: true })
    const readTool = tools2.get('proc_card')
    const reportTool = tools2.get('proc_report')
    async function readWithLog(callId, name, maintenance) {
      const args = maintenance ? { op: 'read', name, maintenance: true } : { op: 'read', name }
      const value = await readTool.execute(args, { agent, callId })
      listeners.get('tools/result')({ agent, rootCallId: 'root', callId, name: 'proc_card', arguments: args }, { isError: false, value })
      return value
    }
    await readWithLog('maint-1', 'one', true)
    assert.equal(db2.prepare("SELECT count(*) n FROM usage_event WHERE session=? AND kind='read'").get(agent.id).n, 0,
      'maintenance read must not create a read event or pending')
    assert.equal(backend2.ledger.pending(project2, { agent }, 'session').length, 0)
    await readWithLog('normal-1', 'one', false)
    await readWithLog('normal-2', 'two', false)
    assert.equal(db2.prepare("SELECT count(*) n FROM usage_event WHERE session=? AND kind='read'").get(agent.id).n, 2)
    const pending = backend2.ledger.pending(project2, { agent }, 'session')
    assert.equal(pending.length, 2)
    const readSeqOne = pending.find(row => row.card === 'one').readSeq
    const readSeqTwo = pending.find(row => row.card === 'two').readSeq
    const skipped = await reportTool.execute({ result: 'skip', reason: '只用于卡片维护查重', readSeqs: [readSeqOne, readSeqTwo] }, { agent, callId: 'batch-skip' })
    assert.equal(skipped.ok, true)
    assert.equal(skipped.total, 2)
    assert.equal(skipped.skipped.length, 2)
    assert.equal(backend2.ledger.pending(project2, { agent }, 'session').length, 0)
    assert.equal(db2.prepare("SELECT count(*) n FROM usage_event WHERE session=? AND kind='skip'").get(agent.id).n, 2)
    assert.equal(db2.prepare("SELECT reason FROM usage_event WHERE session=? AND kind='skip' LIMIT 1").get(agent.id).reason, '只用于卡片维护查重')
    const replay = await reportTool.execute({ result: 'skip', reason: '只用于卡片维护查重', readSeqs: [readSeqOne, readSeqTwo] }, { agent, callId: 'batch-skip' })
    assert.deepEqual(replay, skipped, 'batch skip is idempotent per call receipt')
    assert.equal(db2.prepare("SELECT count(*) n FROM usage_event WHERE session=? AND kind='skip'").get(agent.id).n, 2)
    await assert.rejects(reportTool.execute({ result: 'skip', reason: 'x', readSeqs: [] }, { agent, callId: 'empty-skip' }), /不能为空/)
  } finally { db2.close() }
  console.log('procedure friction: OK')
} finally {
  db.close()
  rmSync(directory, { recursive: true, force: true })
}

function parseStoredAnchors(markdown) {
  const line = /^>\s*\*\*锚点\*\*[:：]\s*(.+)$/m.exec(markdown)
  if (!line) return []
  const out = []
  let part = ''
  for (let i = 0; i < line[1].length; i++) {
    const ch = line[1][i]
    if (ch === '\\' && i + 1 < line[1].length) part += line[1][++i]
    else if ('/、,，'.includes(ch)) { if (part.trim()) out.push(part.trim()); part = '' }
    else part += ch
  }
  if (part.trim()) out.push(part.trim())
  return out
}
