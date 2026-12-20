import assert from 'node:assert/strict'
import { openStore, saveCard, deleteCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { findCards } from '../procedures/tools.js'
import { parseReferences, isDisabled } from '../procedures/references.js'

assert.deepEqual(parseReferences({ '引用': '必需=A、B；验证=C；条件=D@报错|失败，E@黑屏；脚本=scripts/a.mjs' }), [
  { kind: 'required', name: 'A' }, { kind: 'required', name: 'B' }, { kind: 'verify', name: 'C' },
  { kind: 'conditional', name: 'D', when: ['报错', '失败'] }, { kind: 'conditional', name: 'E', when: ['黑屏'] },
  { kind: 'script', name: 'scripts/a.mjs' },
])
assert.deepEqual(parseReferences({ '引用': '必需=A；乱写' }), [{ kind: 'required', name: 'A' }, { kind: 'invalid', raw: '乱写' }])
assert.equal(isDisabled({ '停用': '是' }), true)
assert.equal(isDisabled({ '状态': '停用' }), true)
assert.equal(isDisabled({ '停用': '否' }), false)

const db = openStore(':memory:')
try {
  const b = createBackend(db)
  const p = { projectKey: 'demo', platform: 'windows', engine: 'cocos', version: '3.8.8', tools: ['gdmcp'] }
  const add = (name, title, type, extra = '') => saveCard(db, {
    name, reviewed: true,
    body: `# ${title}\n> **主类型**：${type}\nScope: stack\n> **引擎**：cocos@^3.8${extra ? '\n' + extra : ''}\n## 流程\n- ${name} step\n## 验券\n- check ${name}`,
  })
  add('preflight', '分包 打包 前检查', '操作')
  add('after-verify', '打包 后 验证', '验证')
  add('sub-limit-trouble', '分包 超限 排查', '排障')
  add('sub-white-trouble', '分包 白屏 排查', '排障')
  add('wechat-package', '微信小游戏 分包 打包', '流程',
    '> **引用**：必需=preflight；验证=after-verify；条件=sub-limit-trouble@报错|失败、sub-white-trouble@黑屏；脚本=scripts/build.mjs')

  // r154-i23 回放：正常打包只展开必需引用与脚本，不展开全部异常或验证。
  const normal = findCards('.', '微信小游戏 分包 打包', 5, b, p)
  assert.equal(normal.intent.key, 'howto')
  const main = normal.cards.find(card => card.card === 'wechat-package')
  assert.ok(main && Array.isArray(main.references))
  assert.ok(main.references.some(ref => ref.kind === 'required' && ref.card === 'preflight' && ref.status === 'ok'))
  assert.ok(main.references.some(ref => ref.kind === 'script' && ref.name === 'scripts/build.mjs' && ref.run === false))
  assert.ok(main.references.find(ref => ref.card === 'preflight').flow.length > 0)
  assert.ok(!main.references.some(ref => ref.kind === 'verify'), 'normal path keeps verification refs closed')
  assert.ok(!main.references.some(ref => ref.kind === 'conditional'), 'normal path keeps troubleshooting refs closed')

  // 失败路径：条件引用按触发词展开，能直接定位专项排障卡。
  const failing = findCards('.', '微信小游戏 分包 打包 报错 失败', 5, b, p)
  assert.equal(failing.intent.key, 'troubleshoot')
  const failedMain = failing.cards.find(card => card.card === 'wechat-package')
  assert.ok(failedMain.references.some(ref => ref.kind === 'conditional' && ref.card === 'sub-limit-trouble' && ref.status === 'ok'))
  assert.ok(failedMain.references.find(ref => ref.card === 'sub-limit-trouble').flow.length > 0, 'troubleshooting target is locatable')
  assert.ok(!failedMain.references.some(ref => ref.card === 'sub-white-trouble'), 'only matching condition expands')
  const white = findCards('.', '微信小游戏 分包 打包 黑屏', 5, b, p)
  const whiteMain = white.cards.find(card => card.card === 'wechat-package')
  assert.ok(whiteMain.references.some(ref => ref.kind === 'conditional' && ref.card === 'sub-white-trouble'))
  assert.ok(!whiteMain.references.some(ref => ref.card === 'sub-limit-trouble'))

  // 验证阶段：验证引用才展开。
  const verifying = findCards('.', '微信小游戏 分包 打包 验证', 5, b, p)
  assert.equal(verifying.intent.key, 'verify')
  const verifiedMain = verifying.cards.find(card => card.card === 'wechat-package')
  assert.ok(verifiedMain.references.some(ref => ref.kind === 'verify' && ref.card === 'after-verify'))
  assert.ok(!verifiedMain.references.some(ref => ref.kind === 'conditional'))

  // 断链在展开时标记 broken，不抛错。
  add('broken-main', '断链 测试 卡', '流程', '> **引用**：必需=不存在的卡')
  const broken = findCards('.', '断链 测试 卡', 5, b, p).cards.find(card => card.card === 'broken-main')
  assert.equal(broken.references[0].status, 'broken')

  // 图检查：循环、断链、改名、停用（含已删除卡）。
  add('cycle-a', '循环 A', '流程', '> **引用**：必需=cycle-b')
  add('cycle-b', '循环 B', '流程', '> **引用**：必需=cycle-a')
  const renamed = add('new-name', '新名字 说明 卡', '说明')
  db.prepare('INSERT INTO aliases(name,id) VALUES(?,?)').run('old-name', renamed.id)
  add('rename-main', '改名 引用 测试 卡', '流程', '> **引用**：必需=old-name')
  add('disabled-target', '停用 目标 卡', '说明', '> **状态**：停用')
  add('disabled-main', '停用 引用 测试 卡', '流程', '> **引用**：必需=disabled-target')
  const deleted = add('deleted-target', '删除 目标 卡', '说明')
  deleteCard(db, { id: deleted.id, rev: deleted.rev })
  add('deleted-main', '删除 引用 测试 卡', '流程', '> **引用**：必需=deleted-target')

  const audit = b.editCard('.', { op: 'references' })
  assert.equal(audit.stats.cycles, 1)
  assert.ok(audit.cycles.some(cycle => cycle.includes('cycle-a') && cycle.includes('cycle-b')))
  assert.ok(audit.issues.some(issue => issue.type === 'broken' && issue.from === 'broken-main' && issue.name === '不存在的卡'))
  assert.ok(audit.issues.some(issue => issue.type === 'renamed' && issue.from === 'rename-main' && issue.name === 'old-name' && issue.resolved === 'new-name'))
  assert.ok(audit.issues.some(issue => issue.type === 'disabled' && issue.from === 'disabled-main' && issue.resolved === 'disabled-target'))
  assert.ok(audit.issues.some(issue => issue.type === 'disabled' && issue.from === 'deleted-main' && issue.resolved === 'deleted-target'))

  // 反向查找：找到引用者，按旧名也能回到当前卡。
  const reverse = b.editCard('.', { op: 'references', name: 'preflight' })
  assert.ok(reverse.target.backlinks.some(link => link.card === 'wechat-package' && link.kind === 'required'))
  const aliasReverse = b.editCard('.', { op: 'references', name: 'old-name' })
  assert.equal(aliasReverse.target.name, 'new-name')
  assert.ok(aliasReverse.target.backlinks.some(link => link.card === 'rename-main'))
  const forward = b.editCard('.', { op: 'references', name: 'wechat-package' }).target.forward
  assert.ok(forward.some(ref => ref.kind === 'required' && ref.status === 'ok'))
  assert.ok(forward.some(ref => ref.kind === 'script' && ref.status === 'script'))

  console.log('card references + graph audit: OK')
} finally { db.close() }
