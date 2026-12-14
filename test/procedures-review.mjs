import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore, sharedCards } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { importLegacy } from '../procedures/import.js'

const root = fileURLToPath(new URL('../.dsh/PROJECT/', import.meta.url))
mkdirSync(root, { recursive: true })
const project = mkdtempSync(join(root, 'review-'))
const dir = join(project, '.dsh', 'dsh-heipm', 'procedures')
mkdirSync(dir, { recursive: true })

writeFileSync(join(dir, 'clean.md'), '# Clean fix\n> **锚点**：alpha\n\n## 流程\n- run the build\n')
writeFileSync(join(dir, 'leaky.md'), `# Leaky fix\n\n日志：C:\\Users\\someone\\AppData\\local.log\nkey: sk-abcdefghijklmnopqrstuvwx\n`)
const db = openStore(':memory:')
try {
  const api = createBackend(db, join(project, 'snapshots'))
  assert.equal(api.editCard(project, { op: 'pending' }).total, 0, 'no private cards before import')
  importLegacy(db, [project])
  const list = api.editCard(project, { op: 'pending' })
  assert.equal(list.total, 2)
  assert.equal(list.risky, 1)
  assert.equal('body' in list.items[0], false, 'triage list must not ship bodies')
  const clean = list.items.find(item => item.name === 'clean')
  const leaky = list.items.find(item => item.name === 'leaky')
  assert.equal(clean.risky, false)
  assert.equal(leaky.risky, true)
  assert.equal(leaky.home, true)
  assert.equal(leaky.secret, true)

  const detail = api.editCard(project, { op: 'inspect', id: leaky.id, rev: leaky.rev })
  assert.match(detail.body, /sk-abc/)
  assert.equal(detail.paths.length, 1)

  assert.throws(() => api.editCard(project, { op: 'publish', id: clean.id, rev: clean.rev }), /核对/)
  assert.equal(sharedCards(db).length, 0, 'a refused publish must not leak the card')

  const scrubbed = '# Leaky fix\n\n日志：已脱敏\n'
  const published = api.editCard(project, { op: 'publish', id: leaky.id, rev: leaky.rev, reviewed: true, body: scrubbed })
  assert.equal(published.published, true)
  assert.equal(sharedCards(db).length, 1)
  assert.equal(sharedCards(db)[0].body, scrubbed)
  assert.doesNotMatch(JSON.stringify(sharedCards(db)), /sk-abc|C:\\\\Users/)

  assert.throws(() => api.editCard(project, { op: 'publish', id: leaky.id, rev: leaky.rev, reviewed: true }), /Stale/)
  const after = api.editCard(project, { op: 'pending' })
  assert.equal(after.total, 1)
  assert.equal(after.items[0].name, 'clean')

  const verbatim = api.editCard(project, { op: 'publish', id: clean.id, rev: clean.rev, reviewed: true })
  assert.equal(verbatim.published, true)
  assert.equal(sharedCards(db).length, 2)
  assert.equal(api.editCard(project, { op: 'pending' }).total, 0)
  assert.throws(() => api.editCard(project, { op: 'publish', id: 'nope', rev: 1, reviewed: true }), /Stale/)
  assert.throws(() => api.editCard(project, { op: 'publish', id: clean.id, rev: clean.rev, reviewed: true, body: 'no heading' }), /Invalid|Stale/)

  // Rejecting drops the draft, keeps the source file, and leaves an audit line.
  writeFileSync(join(dir, 'drop.md'), '# 不要的卡\n\n## 流程\n\n1. 测试\n')
  importLegacy(db, [project])
  const before = api.editCard(project, { op: 'pending' })
  assert.equal(before.total, 1)
  assert.throws(() => api.editCard(project, { op: 'reject', id: before.items[0].id, rev: 99 }), /Stale/)
  const dropped = api.editCard(project, { op: 'reject', id: before.items[0].id, rev: before.items[0].rev, reason: '不通用' })
  assert.equal(dropped.rejected, true)
  assert.equal(api.editCard(project, { op: 'pending' }).total, 0)
  assert.equal(sharedCards(db).some(card => card.name === 'drop'), false, 'rejected draft is not shared')
  assert.equal(db.prepare('SELECT count(*) n FROM rejections').get().n, 1)
  assert.equal(readFileSync(join(dir, 'drop.md'), 'utf8').includes('不要的卡'), true, 'source file untouched')
  const again2 = importLegacy(db, [project])
  assert.equal(again2.skipped, 1, 'rejected card is not re-imported')
  assert.equal(api.editCard(project, { op: 'pending' }).total, 0)
} finally { db.close() }
console.log('private review: OK')
