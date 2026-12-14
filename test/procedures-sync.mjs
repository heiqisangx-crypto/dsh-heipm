import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore, saveCard, lookupCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'

const root = fileURLToPath(new URL('../.dsh/PROJECT/', import.meta.url))
mkdirSync(root, { recursive: true })
const work = mkdtempSync(join(root, 'sync-'))
const dir = join(work, 'export')
const db = openStore(':memory:')
try {
  const api = createBackend(db, join(work, 'snapshots'))
  const body = '# 工具-gitea\n\n> **锚点**：gitea / docker\n\n## 首选\n\n1. 查 healthcheck\n'
  saveCard(db, { name: 'gitea', body, reviewed: true })

  const first = api.editCard(work, { op: 'export', dir })
  assert.equal(first.total, 1)
  assert.equal(readFileSync(join(dir, 'gitea.md'), 'utf8'), body)

  assert.deepEqual(api.editCard(work, { op: 'changes', dir }).rows, [], 'fresh export has no changes')

  // External edit is detected but never applied without confirmation.
  writeFileSync(join(dir, 'gitea.md'), body.replace('查 healthcheck', '查 healthcheck 并看 docker events'), 'utf8')
  const pending = api.editCard(work, { op: 'changes', dir }).rows
  assert.deepEqual(pending.map(row => row.kind), ['edited'])
  const dry = api.editCard(work, { op: 'apply', dir })
  assert.equal(dry.confirmed, false)
  assert.equal(lookupCard(db, 'gitea').rev, 1, 'dry run must not write')

  const applied = api.editCard(work, { op: 'apply', dir, confirm: true })
  assert.deepEqual([applied.confirmed, applied.imported, applied.created], [true, 1, 0])
  assert.equal(lookupCard(db, 'gitea').rev, 2)
  assert.match(lookupCard(db, 'gitea').body, /docker events/)
  assert.deepEqual(api.editCard(work, { op: 'changes', dir }).rows, [], 'after apply the file matches')

  // A database edit after export makes the file stale instead of silently overwriting.
  writeFileSync(join(dir, 'gitea.md'), '# 工具-gitea\n\n## 首选\n\n1. 文件侧改动\n', 'utf8')
  api.editCard(work, {
    op: 'set', name: 'gitea', reviewed: true, rev: 2, field: 'summary', value: '库侧先改',
  })
  assert.deepEqual(api.editCard(work, { op: 'changes', dir }).rows.map(row => row.kind), ['stale'])
  const blocked = api.editCard(work, { op: 'apply', dir, confirm: true })
  assert.deepEqual([blocked.imported, blocked.created], [0, 0], 'stale files are skipped')
  assert.equal(lookupCard(db, 'gitea').rev, 3)
  assert.doesNotMatch(lookupCard(db, 'gitea').body, /文件侧改动/)

  // New files become new cards.
  writeFileSync(join(dir, '新卡.md'), '# 新卡\n\n## 验证\n\n- 通过\n', 'utf8')
  assert.deepEqual(api.editCard(work, { op: 'changes', dir }).rows.map(row => row.kind).sort(), ['new', 'stale'])
  const created = api.editCard(work, { op: 'apply', dir, confirm: true })
  assert.equal(created.created, 1)
  assert.equal(lookupCard(db, '新卡').rev, 1)
  assert.throws(() => api.editCard(work, { op: 'export' }), /dir/)
} finally {
  db.close()
  rmSync(work, { recursive: true, force: true })
}
console.log('file sync: OK')
