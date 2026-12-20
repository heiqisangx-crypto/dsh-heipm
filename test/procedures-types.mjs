import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBackend } from '../procedures/backend.js'
import { openStore } from '../procedures/store.js'
import { readStructure } from '../procedures/structure.js'
import { cardSummary } from '../procedures/tools.js'

const work = mkdtempSync(join(tmpdir(), 'heipm-types-'))
const db = openStore(':memory:')
try {
  const api = createBackend(db, join(work, 'snapshots'))
  const name = '工具-分包检查'
  const edit = input => api.editCard(work, { name, reviewed: true, ...input })
  const body = '# 分包检查\n\n> **Scope**：general\n> **锚点**：subpackage\n'
  const old = edit({ op: 'create', body })
  assert.equal(api.fields(name).card.primaryType, undefined)
  assert.ok(api.search('subpackage', 5).length)
  const dir = join(work, 'export')
  edit({ op: 'export', dir })
  const file = join(dir, name + '.md')
  writeFileSync(file, body + '> **主类型**：验证\n')
  assert.equal(edit({ op: 'apply', dir }).confirmed, false)
  assert.equal(api.lookup(name).rev, 1)
  assert.equal(edit({ op: 'apply', dir, confirm: true }).imported, 1)
  assert.equal(api.inventory().items[0].typeGroup, '保障')
  assert.equal(api.fields(name).card.primaryType, '验证')
  assert.equal(readStructure(db, { id: old.id, rev: 1 }).primaryType, undefined)
  for (const [type, group] of Object.entries({ 流程:'执行', 操作:'执行', 验证:'保障', 排障:'保障', 约束:'指导', 说明:'指导' })) {
    edit({ op: 'set', field: 'meta.主类型', value: type, rev: api.lookup(name).rev })
    assert.equal(cardSummary(api.lookup(name).body).typeGroup, group)
    assert.equal(api.fields(name).card.primaryType, type)
    assert.equal(api.inventory().items[0].primaryType, type)
  }
  const rev = api.lookup(name).rev
  assert.throws(() => edit({ op:'set', field:'meta.主类型', value:['操作'], rev }), /主类型/)
  assert.throws(() => edit({ op:'patch', patch:{set:{meta:{主类型:'操作、流程'}}}, rev }), /主类型/)
  assert.throws(() => edit({ op:'update', id:old.id, rev, body:body + '> **主类型**：流程\n> **主类型**：操作' }), /主类型/)
  assert.equal(api.lookup(name).rev, rev)
  const form = api.fields(name).card
  form.meta.主类型 = null
  api.mutate(work, { op:'save', name, rev, card:form, scope:'global', reviewed:true })
  assert.equal(api.inventory().items[0].primaryType, undefined)
  assert.equal(api.fields(name).card.meta.Scope, 'general')
  assert.equal(api.fields(name).card.primaryType, undefined)
  assert.equal(api.lookup(name).id, old.id)
  assert.equal(readStructure(db, {id:old.id, rev:2}).primaryType, '验证')
  edit({ op:'save', name:'分包说明', card:{ title:'分包说明', meta:{ 主类型:'说明' } } })
  edit({ op:'export', dir })
  assert.match(readFileSync(join(dir, '分包说明.md'), 'utf8'), /主类型.*说明/)
  // 主类型单字段保存只动对应行，保留非规范元数据顺序、正文与换行。
  const layoutName = '自定义排版'
  const original = ['# 自定义排版', '', '> **工具依赖**：Demo', '> **触发**：alpha / beta', '> **锚点**：alpha / beta', '> **Scope**：tool', '', '## 流程', '', '1. 第一步', '   - 子项', '', '## 注意', '', '- 尾注', ''].join('\n')
  api.editCard(work, { op:'create', name:layoutName, reviewed:true, body:original })
  const layout = input => api.editCard(work, { name:layoutName, reviewed:true, ...input })
  layout({ op:'set', field:'meta.主类型', value:'流程', rev:api.lookup(layoutName).rev })
  const marker = '> **Scope**：tool\n'
  assert.equal(api.lookup(layoutName).body, original.replace(marker, marker + '> **主类型**：流程\n'))
  assert.equal(api.fields(layoutName).card.primaryType, '流程')
  assert.equal(api.fields(layoutName).card.meta.Scope, 'tool')
  layout({ op:'set', field:'meta.主类型', value:'排障', rev:api.lookup(layoutName).rev })
  assert.equal(api.lookup(layoutName).body, original.replace(marker, marker + '> **主类型**：排障\n'))
  layout({ op:'set', field:'meta.主类型', value:null, rev:api.lookup(layoutName).rev })
  assert.equal(api.lookup(layoutName).body, original)
  assert.equal(api.fields(layoutName).card.primaryType, undefined)
  const crlfName = '换行保真'
  const crlf = original.replaceAll('\n', '\r\n')
  api.editCard(work, { op:'create', name:crlfName, reviewed:true, body:crlf })
  api.editCard(work, { name:crlfName, reviewed:true, op:'set', field:'meta.主类型', value:'说明' })
  assert.equal(api.lookup(crlfName).body, crlf.replace('> **Scope**：tool\r\n', '> **Scope**：tool\r\n> **主类型**：说明\r\n'))
  // 只改元数据的 patch 同样保留原稿排版，包括一次改多个字段。
  layout({ op:'patch', patch:{ set:{ meta:{ 主类型:'验证', Scope:'project:demo' } } }, rev:api.lookup(layoutName).rev })
  assert.equal(api.lookup(layoutName).body, original.replace(marker, '> **Scope**：project:demo\n> **主类型**：验证\n'))
  assert.equal(api.fields(layoutName).card.primaryType, '验证')
  assert.equal(api.fields(layoutName).card.meta.Scope, 'project:demo')
  layout({ op:'patch', patch:{ set:{ meta:{ 主类型:null } } }, rev:api.lookup(layoutName).rev })
  assert.equal(api.lookup(layoutName).body, original.replace(marker, '> **Scope**：project:demo\n'))
  // 正式分页清单只返回摘要，不改版本。
  const beforeList = api.lookup(layoutName).rev
  const listed = api.editCard(work, { op:'list', limit:1 })
  assert.ok(listed.total >= 3)
  assert.equal(listed.cards.length, 1)
  assert.equal(typeof listed.cards[0].meta, 'object')
  assert.equal('body' in listed.cards[0], false)
  const rest = api.editCard(work, { op:'list', limit:200, offset:listed.nextOffset })
  assert.equal(listed.shown + rest.cards.length, listed.total)
  assert.equal(rest.nextOffset, null)
  assert.equal(api.lookup(layoutName).rev, beforeList)
} finally {
  db.close()
  rmSync(work, { recursive:true, force:true })
}
