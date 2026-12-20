// 完成整理邀请：只对可信完成信号放行，同意/拒绝都不直接改卡。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createTidyInvites, observeTidy, looksFinal, tidyAcceptText } from '../procedures/tidy-invite.js'

function setup(options = {}) {
  const listeners = new Map()
  const ctx = {
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, [])
      listeners.get(name).push(fn)
      return () => { const list = listeners.get(name) || []; const at = list.indexOf(fn); if (at >= 0) list.splice(at, 1) }
    },
  }
  let clock = 1_000_000
  let calls = 0
  const tracker = createTidyInvites({ now: () => clock, ...options })
  const off = observeTidy(ctx, tracker)
  const emit = (name, ...args) => { for (const fn of [...(listeners.get(name) || [])]) fn(...args) }
  const makeAgent = (id, { delegationDepth = 0, throwOnFollowup = false, cwd = 'D:/dsh-Workspace/demo-project' } = {}) => {
    const messages = []
    const session = { id, header: { delegationDepth, cwd } }
    const agent = {
      id, session,
      followup(message) { if (throwOnFollowup) throw new Error('offline'); messages.push(message) },
    }
    emit('agent/created', { agent })
    return { agent, session, messages }
  }
  const startTurn = (session, { turn = 1, prompt } = {}) => {
    emit('session/event', session, { type: 'turn/start', data: { turn } })
    if (prompt !== undefined) emit('session/event', session, { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: prompt }] } })
  }
  const tool = (agent, name, args, result = { isError: false, value: { ok: true } }) => {
    emit('tools/result', { agent, name, arguments: args, callId: 'call-' + (++calls) }, result)
  }
  const assistant = (session, text, turn = 1) => emit('session/event', session, { type: 'assistant/message', data: { turn, step: 1, message: { role: 'assistant', content: [{ type: 'text', text }] } } })
  const endTurn = (session, { turn = 1, reason = 'completed' } = {}) => emit('session/event', session, { type: 'turn/end', data: { turn, reason: { kind: reason } } })
  const work = agent => tool(agent, 'run_code', { code: "await tools.ops_write_file({ path: 'a.txt', content: 'x' })" })
  return { tracker, emit, off, makeAgent, startTurn, tool, assistant, endTurn, work, advance: ms => { clock += ms } }
}

const cases = []
function test(name, fn) { cases.push([name, fn]) }

test('pure chat never invites', () => {
  const h = setup(); const { session } = h.makeAgent('chat')
  h.startTurn(session, { prompt: '你好' }); h.assistant(session, '你好，有什么可以帮你？'); h.endTurn(session)
  assert.equal(h.tracker.pending().length, 0)
})

test('read-only research never invites', () => {
  const h = setup(); const { agent, session } = h.makeAgent('read')
  h.startTurn(session, { prompt: '查一下引用' })
  h.tool(agent, 'run_code', { code: 'const r = await tools.ops_grep({ pattern: "x" })' })
  h.assistant(session, '查到 3 处引用。'); h.endTurn(session)
  assert.equal(h.tracker.pending().length, 0)
})

test('substantive work with plain OK invites', () => {
  const h = setup(); const { agent, session } = h.makeAgent('work')
  h.startTurn(session, { prompt: '修一下登录页' }); h.work(agent); h.assistant(session, 'OK'); h.endTurn(session)
  const pending = h.tracker.pending()
  assert.equal(pending.length, 1); assert.equal(pending[0].sessionId, 'work'); assert.equal(pending[0].trigger, 'work'); assert.equal(pending[0].turn, 1); assert.equal(pending[0].clickable, true); assert.equal(pending[0].expiresAt, null)
})

test('intermediate progress does not invite', () => {
  const h = setup(); const { agent, session } = h.makeAgent('progress')
  h.startTurn(session); h.work(agent); h.assistant(session, '已写入第一部分，接下来继续处理剩余页面。'); h.endTurn(session)
  assert.equal(h.tracker.pending().length, 0)
})

test('a final question waits for the user and does not invite', () => {
  const h = setup(); const { agent, session } = h.makeAgent('ask')
  h.startTurn(session); h.work(agent); h.assistant(session, '已生成候选，要现在应用吗？'); h.endTurn(session)
  assert.equal(h.tracker.pending().length, 0)
})

test('failed and aborted turns never invite', () => {
  for (const reason of ['error', 'aborted', 'blocked', 'max-tokens']) {
    const h = setup(); const { agent, session } = h.makeAgent('bad-' + reason)
    h.startTurn(session); h.work(agent); h.assistant(session, '任务完成。'); h.endTurn(session, { reason })
    assert.equal(h.tracker.pending().length, 0, reason)
  }
})

test('goal completion is a strong signal even without writes', () => {
  const h = setup(); const { agent, session } = h.makeAgent('goal')
  h.startTurn(session); h.emit('goal/changed', { agent, change: { operation: 'complete', goal: { phase: 'complete' } } })
  h.assistant(session, '目标已完成。'); h.endTurn(session)
  const pending = h.tracker.pending(); assert.equal(pending.length, 1); assert.equal(pending[0].trigger, 'goal')
})

test('tasks moved to awaiting acceptance invite', () => {
  const h = setup(); const { agent, session } = h.makeAgent('tasks')
  h.startTurn(session); h.tool(agent, 'quest_write', { op: 'set_state', state: 'awaiting', itemId: 'r1-i1' }, { isError: false, value: { ok: true, result: { updated: 1, failed: [] } } })
  h.assistant(session, '已完成，等待验收。'); h.endTurn(session)
  const pending = h.tracker.pending(); assert.equal(pending.length, 1); assert.equal(pending[0].trigger, 'tasks')
})

test('subagent sessions are ignored', () => {
  const h = setup(); const { agent, session } = h.makeAgent('sub', { delegationDepth: 1 })
  h.startTurn(session); h.work(agent); h.assistant(session, '子任务完成。'); h.endTurn(session)
  assert.equal(h.tracker.pending().length, 0)
})

test('knowledge-only edits do not re-invite', () => {
  const h = setup(); const { agent, session } = h.makeAgent('knowledge')
  h.startTurn(session, { prompt: '写一张卡' }); h.tool(agent, 'proc_card', { op: 'update', name: 'demo' }); h.assistant(session, 'OK'); h.endTurn(session)
  assert.equal(h.tracker.pending().length, 0)
})

test('natural tidy request is not invited again', () => {
  const h = setup(); const { agent, session } = h.makeAgent('natural')
  h.startTurn(session, { prompt: '整理知识卡，另外把工具移到 .dsh/dsh-heipm/tools' }); h.work(agent); h.assistant(session, '整理完成。'); h.endTurn(session)
  assert.equal(h.tracker.pending().length, 0)
})

test('decline removes the invite and sends nothing', () => {
  const h = setup(); const { agent, session, messages } = h.makeAgent('decline')
  h.startTurn(session); h.work(agent); h.assistant(session, '完成。'); h.endTurn(session)
  const invite = h.tracker.pending()[0]
  const result = h.tracker.respond(invite.id, 'decline')
  assert.deepEqual(result, { resolved: true, declined: true }); assert.equal(h.tracker.pending().length, 0); assert.equal(messages.length, 0)
})

test('accept wakes the same agent with self-directed tidy authorization and a brief-report request', () => {
  const h = setup(); const { agent, session, messages } = h.makeAgent('accept')
  h.startTurn(session); h.work(agent); h.assistant(session, 'OK'); h.endTurn(session)
  const invite = h.tracker.pending()[0]
  assert.equal(invite.workspace, 'D:/dsh-Workspace/demo-project'); assert.equal(invite.turn, 1)
  const result = h.tracker.respond(invite.id, 'accept')
  assert.deepEqual(result, { resolved: true, accepted: true }); assert.equal(h.tracker.pending().length, 0)
  assert.equal(messages.length, 1); const message = messages[0]
  assert.equal(message.role, 'user'); assert.equal(message.source.kind, 'user'); assert.equal(typeof message.id, 'string')
  const acceptedText = tidyAcceptText(invite)
  assert.equal(message.content[0].text, acceptedText)
  assert.match(acceptedText, /第 1 轮任务完成提醒：用户已点击同意，授权你自行判断并直接完成整理/); assert.ok(acceptedText.includes('`D:/dsh-Workspace/demo-project`'))
  assert.match(acceptedText, /只处理属于本工作区/); assert.match(acceptedText, /不要把“整理知识卡”理解为全库整理/)
  assert.match(acceptedText, /新建、优化、重命名、合并和删除/); assert.match(acceptedText, /优化包括主类型、Scope、工具依赖、引擎\/平台、正文、验证/)
  assert.match(acceptedText, /不需要再向用户展示提案、逐项请示或等待确认/); assert.match(acceptedText, /完成后用简短中文向用户汇报/); assert.equal(acceptedText.includes('未经我明确确认'), false)
  // 同意后的自动整理回合直接执行并汇报，结束不再邀请。
  h.startTurn(session, { turn: 2 }); h.tool(agent, 'proc_card', { op: 'update', name: 'demo' }); h.assistant(session, '已整理并汇报。', 2); h.endTurn(session, { turn: 2 })
  assert.equal(h.tracker.pending().length, 0)
  // 下一个真实任务完成后恢复邀请。
  h.startTurn(session, { turn: 3 }); h.work(agent); h.assistant(session, '下一项任务完成。', 3); h.endTurn(session, { turn: 3 })
  assert.equal(h.tracker.pending().length, 1)
})

test('expired invites resolve to nothing and disappear', () => {
  const h = setup({ ttlMs: 60_000 }); const { agent, session } = h.makeAgent('ttl')
  h.startTurn(session); h.work(agent); h.assistant(session, '完成。'); h.endTurn(session)
  const invite = h.tracker.pending()[0]; h.advance(60_001)
  assert.equal(h.tracker.pending().length, 0); assert.deepEqual(h.tracker.respond(invite.id, 'accept'), { resolved: false, reason: 'expired' })
})

test('a failed delivery keeps the invite and clears the skip flag', () => {
  const h = setup(); const { agent, session } = h.makeAgent('offline', { throwOnFollowup: true })
  h.startTurn(session); h.work(agent); h.assistant(session, '完成。'); h.endTurn(session)
  const invite = h.tracker.pending()[0]
  const result = h.tracker.respond(invite.id, 'accept')
  assert.equal(result.resolved, false); assert.equal(result.reason, 'send-failed'); assert.equal(h.tracker.pending().length, 1)
  h.startTurn(session, { turn: 2 }); h.work(agent); h.assistant(session, '另一项真实任务完成。', 2); h.endTurn(session, { turn: 2 })
  assert.equal(h.tracker.pending().length, 1)
})

test('a new user reply locks the previous invite without sending anything', () => {
  const h = setup(); const { agent, session, messages } = h.makeAgent('locked')
  h.startTurn(session, { turn: 1 }); h.work(agent); h.assistant(session, 'OK', 1); h.endTurn(session, { turn: 1 })
  const invite = h.tracker.pending()[0]; assert.equal(invite.turn, 1); assert.equal(invite.clickable, true); assert.equal(invite.expiresAt, null)
  h.startTurn(session, { turn: 2, prompt: '继续做另一件事' })
  const locked = h.tracker.pending()[0]; assert.equal(locked.id, invite.id); assert.equal(locked.clickable, false); assert.equal(typeof locked.lockedAt, 'number')
  assert.deepEqual(h.tracker.respond(invite.id, 'accept'), { resolved: false, reason: 'locked' }); assert.deepEqual(h.tracker.respond(invite.id, 'decline'), { resolved: false, reason: 'locked' })
  assert.equal(messages.length, 0); assert.equal(h.tracker.pending()[0].clickable, false)
})

test('a later completed task replaces the locked card with a fresh clickable invite', () => {
  const h = setup(); const { agent, session } = h.makeAgent('replace')
  h.startTurn(session, { turn: 1 }); h.work(agent); h.assistant(session, 'OK', 1); h.endTurn(session, { turn: 1 })
  h.startTurn(session, { turn: 2, prompt: '继续' }); h.work(agent); h.assistant(session, '已完成。', 2); h.endTurn(session, { turn: 2 })
  const pending = h.tracker.pending(); assert.equal(pending.length, 1); assert.equal(pending[0].turn, 2); assert.equal(pending[0].clickable, true)
})

test('an unhandled invite stays available while no new user reply arrives', () => {
  const h = setup(); const { agent, session } = h.makeAgent('alive')
  h.startTurn(session, { turn: 1 }); h.work(agent); h.assistant(session, 'OK', 1); h.endTurn(session, { turn: 1 })
  h.advance(365 * 24 * 60 * 60 * 1000)
  const pending = h.tracker.pending(); assert.equal(pending.length, 1); assert.equal(pending[0].clickable, true)
})
test('auto reply authorizes self-directed tidy and reporting within the workspace task scope', () => {
  const explicit = tidyAcceptText({ turn: 7, workspace: 'D:/dsh-Workspace/demo project' })
  assert.match(explicit, /第 7 轮任务完成提醒：用户已点击同意，授权你自行判断并直接完成整理/); assert.ok(explicit.includes('`D:/dsh-Workspace/demo project`'))
  assert.match(explicit, /不要把“整理知识卡”理解为全库整理/); assert.match(explicit, /其他工作区\/其他项目的卡/); assert.match(explicit, /与本次任务无关的旧卡/); assert.match(explicit, /无法确认归属或相关性的卡只在汇报里列为疑点/)
  assert.match(explicit, /自行判断并直接完成知识卡的新建、优化、重命名、合并和删除/); assert.match(explicit, /该新建、改名、合并或删除的按证据自行决定/)
  assert.match(explicit, /不需要再向用户展示提案、逐项请示或等待确认/); assert.match(explicit, /先查重/); assert.match(explicit, /不会丢失有效知识/); assert.match(explicit, /完成后用简短中文向用户汇报/); assert.match(explicit, /各自一句话原因/); assert.match(explicit, /没有改动也直接说明无需整理/)
  assert.equal(explicit.includes('先只读盘点'), false); assert.equal(explicit.includes('未经我明确确认'), false)
  const fallback = tidyAcceptText({})
  assert.match(fallback, /本次任务完成提醒/); assert.ok(fallback.includes('`当前工作区`'))
})
test('manual tidy prompt is retired; completion invite carries curation', () => {
  const root = new URL('../', import.meta.url)
  for (const file of ['procedures/compact.md', 'procedures/SKILL.md', 'procedures/prompt.md', 'procedures/editor.js', 'procedures/tools.js', 'index.js']) {
    const source = readFileSync(new URL(file, root), 'utf8')
    assert.equal(/tidy_hint|registerTidyPromptTool|需要我帮你整理这次任务相关的知识卡吗/.test(source), false, file + ' still carries the retired manual prompt')
  }
})
test('plain final-message heuristic', () => {
  assert.equal(looksFinal('已完成修改，测试通过。'), true); assert.equal(looksFinal('OK'), true)
  assert.equal(looksFinal(''), false); assert.equal(looksFinal('要现在应用吗？'), false); assert.equal(looksFinal('下一步我会处理剩余模块'), false)
})

let failed = 0
for (const [name, fn] of cases) {
  try { fn(); console.log('ok   ' + name) } catch (error) { failed += 1; console.error('FAIL ' + name + ': ' + (error && error.stack || error)) }
}
if (failed) process.exit(1)
console.log('tidy-invite: ' + cases.length + ' ok')
