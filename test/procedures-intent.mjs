import assert from 'node:assert/strict'
import { openStore, saveCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { findCards } from '../procedures/tools.js'
import { CLARIFY_QUESTION } from '../procedures/intent.js'

const db = openStore(':memory:')
try {
  const b = createBackend(db)
  const add = (name, title, type, header, step='action') => saveCard(db, {
    name, reviewed: true, body: `# ${title}\n> **主类型**：${type}\n${header}\n## 流程\n- ${step}`,
  })
  const scope = 'Scope: stack\n> **引擎**：cocos@^3.8'
  const p = { projectKey: 'demo', platform: 'windows', engine: 'cocos', version: '3.8.8', tools: ['gdmcp'] }
  // 五场景夹具：打包 / 模式问答 / 模拟器测试 / 分包故障 / 查重
  add('package-flow', '微信小游戏 分包 打包 发布', '流程', scope, 'pack-wechat')
  add('package-trouble', '微信小游戏 分包 打包 报错 失败', '排障', scope, 'fix-build')
  add('mode-reference', '游戏模式 问答 区别', '说明', scope, 'explain-mode')
  add('mode-flow', '游戏模式 切换 流程', '流程', scope, 'switch-mode')
  add('sim-verify', '模拟器 测试 验证 步骤', '验证', scope, 'verify-sim')
  add('sim-operation', '模拟器 启动 操作', '操作', scope, 'start-sim')
  add('sub-fault', '分包 故障 报错 失败 排查', '排障', scope, 'fix-sub')
  add('sub-flow', '分包 打包 流程', '流程', scope, 'pack-sub')
  add('dup-a', '分包 查重 样本 A', '流程', scope, 'dup-a')
  add('release-policy', '发布清单 步骤 约束', '约束', scope, 'check-list')
  add('godot-bad', '微信小游戏 分包 打包 报错 失败', '流程', 'Scope: stack\n> **引擎**：godot@4', 'wrong-engine')
  add('other-project', '微信小游戏 分包 打包 报错 失败', '流程', 'Scope: project:other', 'wrong-project')
  const run = (keyword, options = {}) => findCards('.', keyword, 5, b, p, options)

  const scenarios = [
    { name: '打包', query: '微信小游戏 分包 打包', expect: 'package-flow', type: '流程', intent: 'howto' },
    { name: '模式问答', query: '游戏模式 问答 区别', expect: 'mode-reference', type: '说明', intent: 'reference' },
    { name: '模拟器测试', query: '模拟器 测试 验证', expect: 'sim-verify', type: '验证', intent: 'verify' },
    { name: '分包故障', query: '分包 故障 报错 失败', expect: 'sub-fault', type: '排障', intent: 'troubleshoot' },
  ]
  const metrics = []
  for (const s of scenarios) {
    const got = run(s.query)
    assert.equal(got.intent.key, s.intent, s.name + ' intent')
    assert.equal(got.intent.preferredTypes[0], s.type, s.name + ' preferred type')
    assert.equal(got.cards[0]?.card, s.expect, s.name + ' top hit')
    assert.equal(got.cards[0]?.primaryType, s.type, s.name + ' top type')
    assert.equal(got.cards[0]?.applicability.verdict, 'applicable')
    assert.match(got.cards[0]?.recommendation ?? '', /按用途优先/, s.name + ' recommendation reason')
    assert.ok(got.cards.every(c => c.applicability.verdict === 'applicable'))
    assert.ok(!got.cards.some(c => c.card === 'godot-bad' || c.card === 'other-project'), s.name + ' no wrong engine/project recall')
    assert.ok(Array.isArray(got.cards[0].flow), s.name + ' applicable card keeps flow')
    if (s.name === '打包') {
      assert.ok(got.excluded.some(e => e.card === 'godot-bad' && e.reasons.includes('技术栈不匹配')), s.name + ' excluded reports wrong engine')
      assert.ok(got.excluded.some(e => e.card === 'other-project' && e.reasons.includes('项目不匹配')), s.name + ' excluded reports wrong project')
    }
    metrics.push({ name: s.name, leader: got.cards[0].card, type: got.cards[0].primaryType, bytes: Buffer.byteLength(JSON.stringify(got)), returned: got.cards.length })
  }
  // 场景 5：查重是维护检索，不按用途加权、不展示推荐原因。
  const dup = run('分包 查重', { maintenance: true })
  assert.equal(dup.intent.key, 'maintenance')
  assert.equal(dup.cards[0]?.card, 'dup-a')
  assert.ok(dup.cards.every(c => !('recommendation' in c)))
  assert.match(dup.hint, /维护检索/)
  // 意图不明：不猜、不强行排序，提示先问用户。
  const unclear = run('分包')
  assert.equal(unclear.intent.key, 'unknown')
  assert.equal(unclear.intent.clarify, CLARIFY_QUESTION)
  assert.match(unclear.hint, /意图不明确/)
  assert.match(unclear.hint, /先问用户/)
  assert.ok(unclear.cards.length > 0 && unclear.cards.every(c => !('recommendation' in c)))
  // 阶段兜底：关键词无明显意图时按 stage 选优先卡型。
  const byStage = run('分包', { stage: 'error' })
  assert.equal(byStage.intent.key, 'troubleshoot')
  assert.equal(byStage.cards[0]?.card, 'sub-fault')
  assert.equal(byStage.cards[0]?.primaryType, '排障')
  // 意图优先卡型缺席时回退关键词相关性，而不是返回空。
  const noPreferred = run('发布清单 步骤')
  assert.equal(noPreferred.intent.key, 'howto')
  assert.ok(noPreferred.cards.length > 0)
  assert.equal(noPreferred.cards[0]?.card, 'release-policy')
  assert.equal(noPreferred.cards[0]?.primaryType, '约束')
  assert.match(noPreferred.cards[0]?.recommendation ?? '', /未命中优先卡型/)
  assert.match(noPreferred.hint, /未命中优先卡型，已回退关键词相关性/)
  // 检索结果仅是资料：不出现授权/权限字段，漏命中也不授予任何决定权。
  const resultKeys = Object.keys(run(scenarios[0].query))
  for (const forbidden of ['permission', 'permissions', 'grant', 'allow', 'authorized', 'publishAllowed']) {
    assert.ok(!resultKeys.includes(forbidden), 'no authority field: ' + forbidden)
  }
  assert.ok(!resultKeys.includes('decision'), 'no user decision override field')
  const miss = run('不存在的关键词xyz')
  assert.deepEqual(miss.cards, [])
  assert.match(miss.hint, /未命中/)
  for (const forbidden of ['permission', 'permissions', 'grant', 'allow', 'authorized', 'publishAllowed']) assert.ok(!(forbidden in miss))
  // 放行标准：四个明确定意图场景首选命中正确，无跨环境误召回，首包不超过 6 KB。
  assert.ok(metrics.every(m => m.bytes <= 6000), 'per-query context stays bounded: ' + JSON.stringify(metrics))
  console.log('intent scenarios:', metrics.map(m => `${m.name}->${m.leader}(${m.type},${m.bytes}B)`).join(' | '))
  console.log('intent-stage retrieval: OK')
} finally { db.close() }
