// 主插件接线：事件能生成邀请，HTTP 动作能让用户同意或暂不；不改卡。
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import { mkdtempSync } from 'node:fs'
import { TIDY_ACCEPT_TEXT, tidyAcceptText } from '../procedures/tidy-invite.js'

// apply() 会写用户主目录的 boot.log；测试只写临时主目录。
const sandboxHome = mkdtempSync(path.join(os.tmpdir(), 'pm-tidy-route-'))
process.env.HOME = sandboxHome
process.env.USERPROFILE = sandboxHome
const { apply, __test } = await import('../index.js')

const listeners = new Map()
const routes = []
const ctx = {
  on(name, fn) {
    if (!listeners.has(name)) listeners.set(name, [])
    listeners.get(name).push(fn)
    return () => { const list = listeners.get(name) || []; const at = list.indexOf(fn); if (at >= 0) list.splice(at, 1) }
  },
  effect(fn) { try { return fn() } catch { return undefined } },
  inject() {},
  get() { return undefined },
  logger: { info() {} },
  webServer: { register(route) { routes.push(route); return () => {} } },
}
const emit = (name, ...args) => { for (const fn of [...(listeners.get(name) || [])]) fn(...args) }
const mainRoute = () => routes.find(route => route.path === '/dsh-heipm/api')
const headers = { host: '127.0.0.1:11054', origin: 'http://127.0.0.1:11054', 'sec-fetch-site': 'same-origin' }
async function post(payload, peer = { principal: { kind: 'owner' } }) {
  let text = ''
  const req = { method: 'POST', headers, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(payload)) } }
  const res = { statusCode: 0, setHeader() {}, end(chunk) { text += chunk } }
  await mainRoute().handler(req, res, peer)
  return { status: res.statusCode, body: JSON.parse(text) }
}
const messages = []
const session = { id: 'route-session', header: { delegationDepth: 0, cwd: 'D:/dsh-Workspace/demo-project' } }
const agent = { id: session.id, session, followup(message) { messages.push(message) } }
const work = () => [
  emit('session/event', session, { type: 'turn/start', data: { turn: 1 } }),
  emit('tools/result', { agent, name: 'run_code', arguments: { code: 'await tools.ops_write_file({ path: "a", content: "b" })' }, callId: 'c1' }, { isError: false, value: {} }),
  emit('session/event', session, { type: 'assistant/message', data: { turn: 1, step: 1, message: { role: 'assistant', content: [{ type: 'text', text: 'OK' }] } } }),
  emit('session/event', session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } }),
]

apply(ctx)
assert.ok(mainRoute(), 'main route registered')
assert.ok(__test.tidyFor(ctx), 'tidy tracker registered on the main context')
emit('agent/created', { agent, source: 'fresh' })

work()
let pending = await post({ action: 'tidy.pending' })
assert.equal(pending.status, 200); assert.equal(pending.body.ok, true); assert.equal(pending.body.invites.length, 1)
const firstId = pending.body.invites[0].id
const declined = await post({ action: 'tidy.respond', id: firstId, decision: 'decline' })
assert.deepEqual(declined.body, { ok: true, resolved: true, declined: true }); assert.equal(messages.length, 0)
assert.equal((await post({ action: 'tidy.pending' })).body.invites.length, 0)

emit('session/event', session, { type: 'turn/start', data: { turn: 2 } })
emit('tools/result', { agent, name: 'run_code', arguments: { code: 'await tools.ops_write_file({ path: "c", content: "d" })' }, callId: 'c2' }, { isError: false, value: {} })
emit('session/event', session, { type: 'assistant/message', data: { turn: 2, step: 1, message: { role: 'assistant', content: [{ type: 'text', text: '已完成。' }] } } })
emit('session/event', session, { type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } })
pending = await post({ action: 'tidy.pending' })
assert.equal(pending.body.invites.length, 1)
const accepted = await post({ action: 'tidy.respond', id: pending.body.invites[0].id, decision: 'accept' })
assert.deepEqual(accepted.body, { ok: true, resolved: true, accepted: true })
const acceptedText = tidyAcceptText({ turn: 2, workspace: 'D:/dsh-Workspace/demo-project' })
assert.equal(messages.length, 1); assert.equal(messages[0].content[0].text, acceptedText); assert.equal(messages[0].source.kind, 'user')
assert.ok(acceptedText.includes('`D:/dsh-Workspace/demo-project`')); assert.match(acceptedText, /全库整理/); assert.match(acceptedText, /授权你自行判断并直接完成整理/); assert.match(acceptedText, /新建、优化、重命名、合并和删除/); assert.match(acceptedText, /不需要再向用户展示提案、逐项请示或等待确认/); assert.match(acceptedText, /完成后用简短中文向用户汇报/); assert.equal(acceptedText.includes('未经我明确确认'), false)
assert.equal((await post({ action: 'tidy.pending' })).body.invites.length, 0)

/* 同意后 Agent 自行整理并简述，这一轮结束不再邀请。 */
emit('session/event', session, { type: 'turn/start', data: { turn: 3 } })
emit('session/event', session, { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: acceptedText }] } })
emit('session/event', session, { type: 'assistant/message', data: { turn: 3, step: 1, message: { role: 'assistant', content: [{ type: 'text', text: '已自行整理并汇报。' }] } } })
emit('session/event', session, { type: 'turn/end', data: { turn: 3, reason: { kind: 'completed' } } })
assert.equal((await post({ action: 'tidy.pending' })).body.invites.length, 0)
emit('session/event', session, { type: 'turn/start', data: { turn: 4 } })
emit('tools/result', { agent, name: 'run_code', arguments: { code: 'await tools.ops_write_file({ path: "e", content: "f" })' }, callId: 'c4' }, { isError: false, value: {} })
emit('session/event', session, { type: 'assistant/message', data: { turn: 4, step: 1, message: { role: 'assistant', content: [{ type: 'text', text: 'OK' }] } } })
emit('session/event', session, { type: 'turn/end', data: { turn: 4, reason: { kind: 'completed' } } })
pending = await post({ action: 'tidy.pending' })
assert.equal(pending.body.invites.length, 1); assert.equal(pending.body.invites[0].turn, 4); assert.equal(pending.body.invites[0].clickable, true); assert.equal(pending.body.invites[0].expiresAt, null)
emit('session/event', session, { type: 'turn/start', data: { turn: 5 } })
emit('session/event', session, { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '先处理另一个问题' }] } })
const locked = (await post({ action: 'tidy.pending' })).body.invites[0]
assert.equal(locked.id, pending.body.invites[0].id); assert.equal(locked.clickable, false)
assert.deepEqual((await post({ action: 'tidy.respond', id: locked.id, decision: 'accept' })).body, { ok: true, resolved: false, reason: 'locked' })
assert.equal(messages.length, 1)

const forbidden = await post({ action: 'tidy.pending' }, { principal: { kind: 'anonymous' } })
assert.equal(forbidden.status, 403)
const invalid = await post({ action: 'tidy.respond', id: 'missing', decision: 'accept' })
assert.deepEqual(invalid.body, { ok: true, resolved: false, reason: 'expired' }); assert.equal(messages.length, 1)
console.log('tidy-route: all checks passed')
