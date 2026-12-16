import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { openStore, saveCard, lookupCard, transaction } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'

const projectRoot = fileURLToPath(new URL('../.dsh/PROJECT/', import.meta.url))
mkdirSync(projectRoot, { recursive: true })
const directory = mkdtempSync(join(projectRoot, 'feedback-'))
const db = openStore(':memory:')
try {
  const backend = createBackend(db, directory)
  const cardA = saveCard(db, { name: 'a', body: '# Sample\nScope: general\n> **首发步数**：10\n## 流程\n- start\n## 验券\n- check', reviewed: true })
  saveCard(db, { name: 'bb', body: '# Other', reviewed: true })
  const add = (kind, note, extra = {}) => backend.addNote({ project: 'P1', kind, date: '2026-12-01', note, ...extra })
  add('pit', '新坑：先跑生成脚本')
  add('toolbug', 'proc_report 返回空结果', { tool: 'proc_report' })
  add('cardfix', '修复卡片里的错误步骤', { card: 'a' })
  let items = backend.listFeedback().items
  assert.equal(items.length, 3)
  assert.ok(items.every(item => item.status === 'open'))
  const pit = items.find(item => item.kind === 'pit')
  const tb = items.find(item => item.kind === 'toolbug')
  const fix = items.find(item => item.kind === 'cardfix')
  assert.equal(tb.tool, 'proc_report')
  assert.equal(fix.cardName, 'a')
  assert.equal(fix.cardId, cardA.id)
  assert.ok(tb.seq > 0)
  assert.match(tb.createdAt, /T.*Z$/)
  assert.deepEqual(tb.history.map(e => e.action), ['create'])

  assert.throws(() => backend.updateFeedback(tb.seq, 'resolve', { detail: '' }), /处理说明/)
  let next = backend.updateFeedback(tb.seq, 'start', {})
  assert.equal(next.status, 'in_progress')
  assert.deepEqual(next.history.map(e => e.action), ['create', 'start'])
  assert.throws(() => backend.updateFeedback(tb.seq, 'start', {}), /待处理/)
  next = backend.updateFeedback(tb.seq, 'resolve', { detail: 'fixed in v1.2' })
  assert.equal(next.status, 'resolved')
  assert.equal(next.resolution, 'fixed in v1.2')
  assert.equal(next.resolvedBy, 'user')
  assert.ok(next.resolvedAt)
  next = backend.updateFeedback(tb.seq, 'reopen', {})
  assert.equal(next.status, 'open')
  assert.equal(next.resolution, '')
  assert.equal(next.resolvedAt, null)
  assert.deepEqual(next.history.map(e => e.action), ['create', 'start', 'resolve', 'reopen'])
  assert.throws(() => backend.updateFeedback(tb.seq, 'reopen', {}), /已归档/)
  assert.throws(() => backend.updateFeedback(tb.seq, 'dismiss', { detail: '' }), /原因/)
  next = backend.updateFeedback(tb.seq, 'dismiss', { detail: 'not reproducible' })
  assert.equal(next.status, 'dismissed')

  assert.equal(backend.listNotes('P1').total, 1)
  backend.updateFeedback(pit.seq, 'dismiss', { detail: 'noise' })
  assert.equal(backend.listNotes('P1').total, 0)
  backend.updateFeedback(pit.seq, 'reopen', {})
  assert.equal(backend.listNotes('P1').total, 1)

  const fields = backend.fields('a').card
  const saved = backend.mutate('P1', { op: 'save', name: 'a', rev: 1, reviewed: true, scope: 'global', card: fields, feedbackSeq: fix.seq })
  assert.equal(saved.rev, 2)
  assert.equal(saved.feedbackResolved, true)
  let resolved = backend.listFeedback().items.find(item => item.id === fix.id)
  assert.equal(resolved.status, 'resolved')
  assert.equal(resolved.resolvedBy, 'card')
  assert.equal(resolved.linkedRev, 2)
  assert.equal(resolved.history.at(-1).action, 'resolve')
  assert.equal(resolved.history.at(-1).actor, 'card')

  add('cardfix', '第二条待修反馈', { card: 'a' })
  const fix2 = backend.listFeedback().items.find(item => item.note === '第二条待修反馈')
  const bbRev = lookupCard(db, 'bb').rev
  assert.throws(() => backend.mutate('P1', { op: 'save', name: 'bb', rev: 1, reviewed: true, scope: 'global', card: backend.fields('bb').card, feedbackSeq: fix2.seq }), /不一致/)
  assert.equal(lookupCard(db, 'bb').rev, bbRev, 'failed card save must roll back the card version')
  assert.equal(backend.listFeedback().items.find(item => item.id === fix2.id).status, 'open', 'mismatched feedback must stay open')

  const inbox = backend.listNotes('P1')
  const line = inbox.items.find(item => item.text.includes('新坑'))
  transaction(db, () => backend.resolveNote('P1', { line: line.line, text: line.text, path: inbox.path }, { id: cardA.id, rev: 1 }))
  const archive = backend.listFeedback().items.find(item => item.kind === 'pit' && item.status === 'resolved' && item.seq == null)
  assert.ok(archive, 'resolved pit must remain visible in history')
  assert.equal(archive.cardName, 'a')
  assert.equal(archive.linkedRev, 1)
  assert.equal(archive.history.at(-1).actor, 'card')
  assert.equal(backend.listNotes('P1').total, 0)
  console.log('procedure feedback: OK')
} finally {
  db.close()
  rmSync(directory, { recursive: true, force: true })
}

// Existing installations have the original notes schema; startup must upgrade in place.
const oldDb = openStore(':memory:')
try {
  oldDb.exec("CREATE TABLE notes(seq INTEGER PRIMARY KEY, project TEXT NOT NULL, kind TEXT NOT NULL, card TEXT NOT NULL, note TEXT NOT NULL, text TEXT NOT NULL, UNIQUE(project,kind,card,note)) STRICT")
  oldDb.prepare('INSERT INTO notes(project,kind,card,note,text) VALUES(?,?,?,?,?)').run('P2', 'toolbug', '', '旧库里的工具问题', '- [2026-10-01] 旧库里的工具问题')
  const upgraded = createBackend(oldDb, directory)
  const oldItem = upgraded.listFeedback().items.find(item => item.note === '旧库里的工具问题')
  assert.ok(oldItem, 'old note must be visible after migration')
  assert.equal(oldItem.kind, 'toolbug')
  assert.equal(oldItem.status, 'open')
  assert.equal(oldItem.tool, '')
  assert.equal(oldItem.createdAt, '2026-10-01T00:00:00.000Z')
  assert.equal(upgraded.updateFeedback(oldItem.seq, 'start', {}).status, 'in_progress')
  upgraded.addNote({ project: 'P2', kind: 'pit', date: '2026-12-16', note: '迁移后的新坑' })
  assert.equal(upgraded.listNotes('P2').total, 1)
  console.log('procedure feedback migration: OK')
} finally {
  oldDb.close()
}
