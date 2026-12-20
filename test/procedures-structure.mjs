import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore, saveCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { searchCards } from '../procedures/search.js'
import { parseCardMarkdown, renderCardMarkdown } from '../procedures/model.js'
import { readStructure } from '../procedures/structure.js'
import { applicabilitySummary } from '../procedures/tools.js'

const root = fileURLToPath(new URL('../.dsh/PROJECT/', import.meta.url))
mkdirSync(root, { recursive: true })
const project = mkdtempSync(join(root, 'structure-'))
const db = openStore(':memory:')
try {
  const api = createBackend(db, join(project, 'snapshots'))
  const scope = 'project:demo'
  const plain = `  Scope: ${scope}  `
  const structured = `> **Scope**：${scope}`
  for (const header of [plain, structured, `${plain}\r\n${structured}`]) {
    const card = parseCardMarkdown(`# Demo\r\n${header}\r\n## 注意\r\nScope: project:other`)
    assert.equal(card.meta.Scope, scope)
    assert.deepEqual(parseCardMarkdown(renderCardMarkdown(card)).meta, card.meta)
  }
  for (const text of ['', '> **适用范围**：仅本项目', '```md\nScope: project:fake\n```',
    '## 注意\n~~~\nScope: project:fake\n\n证据：demo\n~~~']) {
    assert.equal(parseCardMarkdown(text).meta.Scope, undefined)
  }
  const footer = parseCardMarkdown(`## 注意\n\nScope: ${scope}\n\n证据：demo`).meta
  assert.equal(footer.Scope, undefined)
  assert.equal(footer['Scope尾注（待复核）'], scope)
  const conflict = parseCardMarkdown(`${plain}\n> **Scope**：project:demo-alt`)
  assert.equal(conflict.meta.Scope, undefined)
  assert.deepEqual(JSON.parse(conflict.meta['Scope冲突（待复核）']), [scope, 'project:demo-alt'])
  assert.deepEqual(parseCardMarkdown(renderCardMarkdown(conflict)).meta, conflict.meta)
  const mixed = saveCard(db, {name:'mixed', reviewed:true, body:`# Mixed\n${plain}\n> **Scope**：project:demo-alt`})
  const restored = readStructure(db, mixed).meta
  assert.equal(restored.Scope, undefined)
  assert.equal(restored['Scope冲突（待复核）'], conflict.meta['Scope冲突（待复核）'])
  assert.equal(readStructure(db, mixed).applicability.status, 'needs-review')
  const conditions = (header, slug) => {
    const saved = saveCard(db, {name:`conditions-${slug}`, reviewed:true, body:`# Demo\n${header}`})
    return readStructure(db, saved).applicability
  }
  assert.equal(conditions('', 'bare').scope, 'unknown')
  const legacy = conditions('> **适用范围**：仅本项目\n> **前置依赖**：需要编辑器', 'legacy')
  assert.equal(legacy.status, 'needs-review')
  assert.equal(legacy.projectKey, null)
  assert.equal(legacy.prerequisites, '需要编辑器')
  assert.deepEqual(legacy.requiredTools, [])
  const principle = conditions('Scope: general\n> **通用原理**：重新读取状态\n## 注意\n- Godot 示例', 'general')
  assert.equal(principle.principle, '重新读取状态')
  assert.equal(principle.scope, 'general')
  assert.deepEqual(principle.engines, [])
  const stack = conditions('Scope: stack\n> **引擎**：Godot@4.2, Unity\n> **平台**：Windows', 'stack')
  assert.deepEqual(stack.engines, [{name:'godot',version:'4.2'}, {name:'unity',version:null}])
  assert.deepEqual(stack.platforms, ['windows'])
  assert.equal(stack.status, 'declared')
  assert.equal(conditions('Scope: tool\n> **工具依赖**：gdmcp', 'tool').scope, 'tool')

  const ranges = conditions('Scope: stack\n> **引擎**：cocos@>=3.8 <4, godot@^4.2', 'ranges')
  assert.equal(ranges.status, 'declared')
  assert.deepEqual(ranges.engines, [{name:'cocos',version:'>=3.8 <4'}, {name:'godot',version:'^4.2'}])
  assert.deepEqual(applicabilitySummary('# Ranges\nScope: stack\n> **引擎**：cocos@>=3.8 <4\n').engines, ['cocos@>=3.8 <4'])
  const feishu = conditions('Scope: tool\n> **工具依赖**：飞书', 'feishu-software')
  assert.equal(feishu.status, 'declared')
  assert.deepEqual(feishu.requiredTools, ['飞书'])
  assert.equal(conditions('Scope: tool\n> **工具依赖**：Feishu', 'feishu-en').status, 'declared')
  assert.deepEqual(applicabilitySummary('# Feishu\nScope: tool\n> **工具依赖**：飞书\n').requiredTools, ['飞书'], 'summary must display Unicode software names')
  assert.equal(applicabilitySummary('# Feishu\nScope: tool\n> **工具依赖**：飞书\n').status, 'declared')
  const projectCn = conditions('Scope: project:我的工作区\n> **工具依赖**：飞书', 'project-cn')
  assert.equal(projectCn.projectKey, '我的工作区')
  assert.equal(projectCn.status, 'declared')
  assert.equal(conditions('Scope: project:My Workspace', 'project-space').projectKey, 'My Workspace')
  for (const [i, text] of ['Scope: tool', 'Scope: general\n> **适用范围**：仅本项目',
    'Scope: stack\n> **引擎**：Unity\n> **排除项**：Unity',
    'Scope: tool\n> **工具依赖**：demo\n> **工具依赖**：other',
    'Scope: general\n```\n> **通用原理**：example\n```',
    'Scope: project:..', 'Scope: tool\n> **工具依赖**：未确认',
    'Scope: stack\n> **引擎**：godot@', 'Scope: general\n> **Scope尾注（待复核）**：project:x',
    'Scope: project:', 'Scope: global', '> **工具依赖**：gdmcp'].entries()) {
    assert.equal(conditions(text, `invalid-${i}`).status, 'needs-review')
  }
  const limited = conditions(`${plain}\n> **引擎**：godot\n> **工具依赖**：gdmcp\n> **排除项**：unity, linux`, 'limited')
  assert.equal(limited.projectKey, 'demo')
  assert.equal(limited.status, 'declared')
  assert.deepEqual(limited.requiredTools, ['gdmcp'])
  assert.deepEqual(limited.excludes, ['unity', 'linux'])

  const name = 'scope-demo'
  const row = saveCard(db, { name, reviewed:true, body:`# Demo\n${plain}\n> **首发步数**：8` })
  const drop = db.prepare("DELETE FROM version_meta WHERE card_id=? AND key='Scope'")
  assert.equal(drop.run(row.id).changes, 1)
  assert.equal(readStructure(db, {id:row.id,rev:1}).meta.Scope, scope)
  assert.equal(readStructure(db, row).applicability.projectKey, 'demo')
  assert.equal(drop.run(row.id).changes, 0, 'no read-time backfill')
  const edit = args => api.mutate(project, { scope:'global', name, reviewed:true, ...args })
  const check = () => {
    assert.equal(edit({op:'read'}).card.meta.Scope, scope)
    const latest = db.prepare('SELECT body FROM versions WHERE id=? ORDER BY rev DESC LIMIT 1').get(row.id)
    assert.equal(parseCardMarkdown(latest.body).meta.Scope, scope)
  }
  edit({op:'save', rev:1, card:{title:'Panel',meta:{}}}); check()
  drop.run(row.id)
  edit({op:'set', rev:2, field:'title', value:'Field'}); check()
  drop.run(row.id)
  assert.deepEqual(api.report({project,card:name,result:'success',steps:3}).baselineUpdated, {from:8,to:3})
  check()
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
