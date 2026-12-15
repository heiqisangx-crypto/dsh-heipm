import assert from 'node:assert/strict'
import { openStore, saveCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { observeUsage } from '../procedures/observe.js'
import { registerReportTool } from '../procedures/tools.js'

function setup() {
  const db = openStore(':memory:')
  const backend = createBackend(db)
  const listeners = new Map()
  observeUsage({ on: (name, fn) => listeners.set(name, fn) }, backend)
  const project = process.cwd()
  const agent = { id: 'pending-session' }
  for (const name of ['steps-card', 'other-card']) saveCard(db, { name, body: '# ' + name, reviewed: true })
  function emit(callId, name, value, { isError = false, args = {} } = {}) {
    listeners.get('tools/result')({ agent, rootCallId: 'root', callId, name, arguments: args }, { isError, value })
  }
  function hit(callId, card, mode) {
    emit(callId, 'proc_find', { total: 1, cards: [{ card, mode }] }, { args: { keyword: 'test' } })
  }
  function read(callId, card) {
    const row = backend.lookup(card)
    emit(callId, 'proc_card', { id: row.id, rev: row.rev }, { args: { op: 'read', name: card } })
  }
  function pending(range = 'session') {
    return backend.ledger.pending(project, { agent }, range).map(row => ({ ...row }))
  }
  return { db, backend, project, agent, hit, read, pending }
}

// steps 命中才产生待处理；summary/旧 hit 不算，且 summary 不能取消已有待处理。
{
  const s = setup()
  try {
    s.hit('summary-1', 'steps-card', 'summary')
    s.hit('legacy-1', 'steps-card', undefined)
    s.hit('steps-1', 'steps-card', 'steps')
    assert.deepEqual(
      s.db.prepare("SELECT outcome FROM usage_event WHERE session=? AND kind='hit' ORDER BY seq").all(s.agent.id).map(row => row.outcome),
      ['summary', null, 'steps'],
      'hit must remember the proc_find mode',
    )
    assert.equal(s.pending().length, 1, 'only the steps hit is pending')
    assert.equal(s.pending()[0].source, 'hit')
    assert.ok(Number.isInteger(s.pending()[0].readSeq))
    s.hit('summary-2', 'steps-card', 'summary')
    assert.equal(s.pending().length, 1, 'a summary hit must not clear an existing pending hit')
    assert.equal(s.pending()[0].source, 'hit')
    s.read('read-1', 'steps-card')
    assert.equal(s.pending()[0].source, 'read', 'reading replaces the hit origin')
    s.backend.report({ project: s.project, card: 'steps-card', result: 'success' }, { agent: s.agent, callId: 'report-1' })
    assert.equal(s.pending().length, 0, 'report clears pending')
  } finally { s.db.close() }
}

// hit 可以直接报 success/fail；之后再次 steps 命中会重新进入 pending。
{
  const s = setup()
  try {
    s.hit('h1', 'steps-card', 'steps')
    assert.equal(s.pending().length, 1)
    s.backend.report(
      { project: s.project, card: 'steps-card', result: 'success', readSeq: s.pending()[0].readSeq },
      { agent: s.agent, callId: 'success-with-readSeq' },
    )
    assert.equal(s.pending().length, 0)
    s.hit('h2', 'steps-card', 'steps')
    assert.equal(s.pending().length, 1, 'a later steps hit reopens pending after report')
    s.backend.report({ project: s.project, card: 'steps-card', result: 'fail', reason: '缺步骤' }, { agent: s.agent, callId: 'fail-without-read' })
    assert.equal(s.pending().length, 0, 'a steps hit may report fail without reading the card')
    s.hit('h3', 'steps-card', 'steps')
    assert.equal(s.pending().length, 1)
  } finally { s.db.close() }
}

// skip 必须先读正文；读完后再按新的 readSeq 报 skip。
{
  const s = setup()
  try {
    s.hit('h1', 'steps-card', 'steps')
    const hitPending = s.pending()[0]
    assert.throws(
      () => s.backend.report(
        { project: s.project, card: 'steps-card', result: 'skip', reason: '本轮不适用', readSeq: hitPending.readSeq },
        { agent: s.agent, callId: 'skip-before-read' },
      ),
      /skip.*read/i,
      'skip must not accept an unread steps hit',
    )
    assert.throws(
      () => s.backend.report(
        { project: s.project, card: 'steps-card', result: 'skip', reason: '本轮不适用' },
        { agent: s.agent, callId: 'skip-without-readSeq' },
      ),
      /阅读记录不存在|待确认/,
      'skip without a pending readSeq stays rejected',
    )
    assert.equal(s.pending().length, 1, 'rejected skip leaves the hit pending')
    assert.equal(s.db.prepare("SELECT count(*) n FROM usage_event WHERE kind='skip'").get().n, 0)
    s.read('read-1', 'steps-card')
    const readPending = s.pending()[0]
    assert.equal(readPending.source, 'read')
    assert.ok(readPending.readSeq > hitPending.readSeq)
    s.backend.report(
      { project: s.project, card: 'steps-card', result: 'skip', reason: '本轮不适用', readSeq: readPending.readSeq },
      { agent: s.agent, callId: 'skip-after-read' },
    )
    assert.equal(s.pending().length, 0)
    assert.equal(s.db.prepare("SELECT reason FROM usage_event WHERE kind='skip'").get().reason, '本轮不适用')
  } finally { s.db.close() }
}

// 同一次调用的重复 hit 不重复入队；session/unit 范围保持原语义。
{
  const s = setup()
  try {
    s.backend.ledger.bind(s.project, s.agent.id, 'unit-a', 0)
    s.hit('same-call', 'steps-card', 'steps')
    s.hit('same-call', 'steps-card', 'steps')
    assert.equal(s.db.prepare("SELECT count(*) n FROM usage_event WHERE kind='hit'").get().n, 1, 'same call records one hit')
    assert.equal(s.pending('session').length, 1)
    assert.equal(s.pending('unit').length, 1)
    s.backend.ledger.bind(s.project, s.agent.id, 'unit-b', 1)
    assert.equal(s.pending('unit').length, 0)
    assert.equal(s.pending('session').length, 1, 'session range keeps pending from an older unit')
  } finally { s.db.close() }
}

// proc_report 输出能看到来源，并能据此完成核对。
{
  const s = setup()
  try {
    const tools = []
    registerReportTool({ tools: { register(tool) { tools.push(tool); return () => {} } } }, s.backend)
    const report = tools.find(tool => tool.name === 'proc_report')
    s.hit('h1', 'steps-card', 'steps')
    const listed = await report.execute({ result: 'pending' }, { agent: s.agent, callId: 'pending-1' })
    assert.equal(listed.pending.length, 1)
    assert.equal(listed.pending[0].source, 'hit')
    assert.match(listed.hint, /steps/)
    await assert.rejects(
      report.execute(
        { card: 'steps-card', result: 'skip', reason: '本轮不适用', readSeq: listed.pending[0].readSeq },
        { agent: s.agent, callId: 'skip-1' },
      ),
      /skip.*read/i,
    )
    const ok = await report.execute(
      { card: 'steps-card', result: 'success', readSeq: listed.pending[0].readSeq },
      { agent: s.agent, callId: 'report-1' },
    )
    assert.equal(ok.ok, true)
    assert.equal(s.pending().length, 0)
  } finally { s.db.close() }
}

// steps 命中锚点也能自动计步；缺首发步数时，成功上报把本次步数记成首发步数。
{
  const s = setup()
  try {
    s.hit('h1', 'steps-card', 'steps')
    s.backend.ledger.event(s.project, { agent: s.agent, callId: 'step-1' }, 'step', { outcome: 'ok' })
    s.backend.ledger.event(s.project, { agent: s.agent, callId: 'step-2' }, 'step', { outcome: 'ok' })
    const hitPending = s.pending()[0]
    const reply = s.backend.report(
      { project: s.project, card: 'steps-card', result: 'success', readSeq: hitPending.readSeq },
      { agent: s.agent, callId: 'report-steps' },
    )
    assert.equal(reply.actual, 2, 'a steps hit anchors automatic step measurement')
    assert.deepEqual(reply.baselineUpdated, { from: null, to: 2 }, 'a missing baseline is seeded from this run')
    assert.equal(s.backend.fields('steps-card').card.meta['首发步数'], '2')
    assert.equal(s.backend.lookup('steps-card').rev, 2)
    assert.equal(s.pending().length, 0)
  } finally { s.db.close() }
}

// 失败不上报步数基线的首次值；缺基线只由成功上报补记。
{
  const s = setup()
  try {
    s.hit('h1', 'steps-card', 'steps')
    s.backend.ledger.event(s.project, { agent: s.agent, callId: 'step-1' }, 'step', { outcome: 'ok' })
    const hitPending = s.pending()[0]
    s.backend.report(
      { project: s.project, card: 'steps-card', result: 'fail', reason: '缺步骤', readSeq: hitPending.readSeq },
      { agent: s.agent, callId: 'fail-steps' },
    )
    assert.equal(s.backend.fields('steps-card').card.meta['首发步数'], undefined)
    assert.equal(s.backend.lookup('steps-card').rev, 1)
    assert.equal(s.pending().length, 0)
  } finally { s.db.close() }
}

// 同一窗口又读了别的卡：步数归属不明，不强行按 hit 自动计步。
{
  const s = setup()
  try {
    s.hit('h1', 'steps-card', 'steps')
    s.read('other-read', 'other-card')
    s.backend.ledger.event(s.project, { agent: s.agent, callId: 'step-1' }, 'step', { outcome: 'ok' })
    const hitPending = s.pending().find(row => row.card === 'steps-card')
    const reply = s.backend.report(
      { project: s.project, card: 'steps-card', result: 'success', readSeq: hitPending.readSeq },
      { agent: s.agent, callId: 'report-mixed' },
    )
    assert.equal(reply.actual, null, 'mixed reads in the window mean the steps cannot be attributed')
    assert.equal(reply.baselineUpdated, null)
  } finally { s.db.close() }
}

console.log('procedures pending: OK')
