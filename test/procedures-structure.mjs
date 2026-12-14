import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore, saveCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { searchCards } from '../procedures/search.js'

const root = fileURLToPath(new URL('../.dsh/PROJECT/', import.meta.url))
mkdirSync(root, { recursive: true })
const project = mkdtempSync(join(root, 'structure-'))
const db = openStore(':memory:')
try {
  const api = createBackend(db, join(project, 'snapshots'))
  const body = `# 工具-gitea容器反复重启

> **触发**：Gitea 容器刚启动能访问 / 十几秒后打不开
> **锚点**：gitea / docker / restart
> **首发步数**：5

## 首选

1. 查 healthcheck 命令是否存在

## 别再来

| 弯路 | 为什么不通 |
| --- | --- |
| 只看 restart 次数 | 看不出发动机 |
`
  saveCard(db, { name: 'gitea', body, reviewed: true })
  saveCard(db, { name: 'private', body: '# gitea private note', reviewed: false })

  const read = api.editCard(project, { op: 'read', name: 'gitea' })
  assert.equal(read.card.title, '工具-gitea容器反复重启')
  assert.deepEqual(read.card.anchors, ['gitea', 'docker', 'restart'])
  assert.equal(read.card.steps.length, 1)
  assert.deepEqual(read.card.antipatterns, [{ wrong: '只看 restart 次数', why: '看不出发动机' }])

  const ids = keyword => searchCards(db, keyword).map(row => row.id)
  assert.equal(ids('gitea').length, 1, 'private version must not leak into search')
  assert.equal(ids('容器').length, 1, 'two-character query falls back to LIKE')
  assert.equal(ids('restart 引擎').length, 0, 'every word must match')
  assert.equal(ids('看不懂').length, 0)

  assert.throws(() => api.editCard(project, { op: 'set', name: 'gitea', field: 'title', value: 'x' }), /核对/)
  assert.throws(() => api.editCard(project, { op: 'set', name: 'gitea', reviewed: true, rev: 99, field: 'title', value: 'x' }), /Stale/)
  assert.throws(() => api.editCard(project, { op: 'set', name: 'gitea', reviewed: true, field: 'nope', value: 1 }), /不支持/)

  const renamed = api.editCard(project, { op: 'set', name: 'gitea', reviewed: true, rev: 1, field: 'title', value: '工具-gitea容器重启修复' })
  assert.equal(renamed.rev, 2)
  assert.equal(api.editCard(project, { op: 'read', name: 'gitea' }).card.title, '工具-gitea容器重启修复')

  api.editCard(project, { op: 'set', name: 'gitea', reviewed: true, rev: 2, field: 'anchors', value: ['gitea', '健康检查'] })
  assert.deepEqual(api.editCard(project, { op: 'read', name: 'gitea' }).card.anchors, ['gitea', '健康检查'])
  assert.equal(ids('健康检查').length, 1, 'edited tags reach the index')

  api.editCard(project, {
    op: 'set', name: 'gitea', reviewed: true, rev: 3, field: 'steps',
    value: [{ kind: 'blocked', text: '先看 docker events' }],
  })
  const after = api.editCard(project, { op: 'read', name: 'gitea' }).card
  assert.deepEqual(after.steps, [{ kind: 'blocked', text: '先看 docker events', body: [] }])
  assert.equal(ids('docker events').length, 1)

  api.editCard(project, { op: 'set', name: 'gitea', reviewed: true, rev: 4, field: 'meta.首发步数', value: '3' })
  assert.equal(api.editCard(project, { op: 'read', name: 'gitea' }).card.meta['首发步数'], '3')
  api.editCard(project, { op: 'set', name: 'gitea', reviewed: true, rev: 5, field: 'meta.首发步数', value: null })
  assert.equal(api.editCard(project, { op: 'read', name: 'gitea' }).card.meta['首发步数'], undefined)
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)

  // The panel form saves the whole card once.
  const fields = {
    title: '工具-表单新建', summary: '面板录入', meta: { 首发步数: '4' },
    triggers: ['表单'], anchors: ['form', 'panel'],
    steps: [{ kind: 'preferred', text: '先看表单' }],
    checks: ['保存后 rev+1'],
    antipatterns: [{ wrong: '整篇贴 Markdown', why: '解析会丢字段' }],
    notes: ['表单只提交一次'],
  }
  const createdCard = api.editCard(project, { op: 'save', name: 'form-card', reviewed: true, card: fields })
  assert.equal(createdCard.rev, 1)
  const formRead = api.editCard(project, { op: 'read', name: 'form-card' }).card
  assert.equal(formRead.title, '工具-表单新建')
  assert.deepEqual(formRead.antipatterns, [{ wrong: '整篇贴 Markdown', why: '解析会丢字段' }])
  assert.deepEqual(formRead.steps, [{ kind: 'preferred', text: '先看表单', body: [] }])
  assert.equal(ids('面板录入').length, 1, 'summary is searchable')

  const updated = api.editCard(project, {
    op: 'save', name: 'form-card', rev: 1, reviewed: true,
    card: { ...fields, title: '工具-表单改名', triggers: ['表单', '改名'] },
  })
  assert.equal(updated.rev, 2)
  assert.equal(api.editCard(project, { op: 'read', name: 'form-card' }).card.title, '工具-表单改名')
  assert.throws(() => api.editCard(project, { op: 'save', name: 'form-card', rev: 1, reviewed: true, card: fields }), /Stale/)
  assert.throws(() => api.editCard(project, { op: 'save', name: 'form-card', rev: 2, reviewed: true, card: { ...fields, title: '  ' } }), /title/)
} finally { db.close() }
console.log('structure access: OK')
