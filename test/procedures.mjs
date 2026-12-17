import assert from 'node:assert/strict'
import path from 'node:path'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { apply, inject, name } from '../procedures/index.js'
import { registerCommands, registerFindTool, registerInboxAddTool, registerInboxListTool, registerReportTool } from '../procedures/tools.js'

const sections = []
const registered = []
const provided = []
const skills = []
const ctx = {
  provide: (name, value) => { provided.push({ name, value }); return () => {} },
  systemPrompt: { section: section => { sections.push(section); return () => {} } },
  commands: { register: definition => { registered.push(definition); return () => {} } },
  skills: { register: skill => { skills.push(skill); return () => {} } },
}

apply(ctx,{storage:'file'})

assert.equal(name, 'heipm-procedures')
assert.deepEqual(inject, ['systemPrompt', 'commands', 'skills'])
assert.deepEqual(provided.map(entry => entry.name), ['heipmProcedures'])
assert.equal(provided[0].value.section, 'heipm:procedures')
assert.equal(sections.length, 1)
const section = sections[0]
assert.equal(section.name, 'heipm:procedures')
assert.equal(section.order, 9000)
assert.equal(section.interpolate, false)
assert.equal(section.complete, undefined)
const original = readFileSync(new URL('../procedures/prompt.md',import.meta.url),'utf8').trim()
assert.ok(Buffer.byteLength(section.text) < Buffer.byteLength(original))
assert.match(section.text,/每一轮用户消息开工前/)
assert.match(section.text,/## 交差：附「经验卡」块/)
assert.match(section.text,/\| 经验卡 \| 结果 \| 步数（使用率） \|/)
assert.match(section.text,/\| 检索词 \| 命中 \|/, 'retrieval gets its own markdown table')
assert.ok(section.text.includes('| proc_find("<本轮短 tag>") | N 张 |'), 'retrieval table has one proc_find row')
assert.match(section.text,/每次 proc_find 一行/)
assert.ok(!section.text.includes('**经验卡** · 检索：'), 'retrieval must not stay on the one-line header')
assert.match(section.text,/缺基线就把本次步数记为「首发步数」/)
assert.match(section.text,/统计与结算块给用户看/)
for (const phrase of ['proc_find','proc_report','proc_inbox_add','procedures-writing','没有例外','短 tag','经验卡','明确验收','挂起不改变流程成败','即使任务/需求因故挂起','照常经 `proc_card` 建卡']) {
  assert.ok(section.text.includes(phrase), `missing phrase: ${phrase}`)
}
assert.ok(!section.text.includes('普通问答跳过'), 'proc_find is mandatory on every turn: no Q&A exemption')
assert.match(section.text, /inbox 只是待整理、不是知识卡/)
assert.match(section.text, /kind:'cardfix' \+ card/)
assert.match(section.text, /知识卡待办必须本轮自己收口/)
assert.match(section.text, /不等用户说修复/)
assert.match(section.text, /toolbug 留给插件侧/)
assert.match(section.text, /读了卡或命中适用流程但未采用/)
assert.ok(!section.text.includes('不许搬原文'), 'rule 2 stays deleted: four sessions showed no correlation with behaviour')
assert.ok(!section.text.includes('任务清单'), 'task list belongs to the quest-list sub-plugin, not here')
const stages = ['需求核对','代码实现','实机验证','新阻塞']
for (const stage of stages) {
  const line = section.text.split('\n').find(s => s.includes(stage))
  assert.match(line ?? '', /先用 proc_find 查/, `missing proactive lookup: ${stage}`)
}
assert.match(section.text,/同阶段同题复用/)
assert.match(section.text,/未命中.*换.*一次/)
assert.match(section.text,/叫停.*停止.*汇报.*不继续/)

assert.equal(skills.length, 1, 'exactly one skill registered')
assert.equal(skills[0].name, 'procedures-writing')
assert.ok(skills[0].description && skills[0].description.length > 10, 'skill needs a description')
assert.ok(skills[0].content.includes('一张卡写四条'), 'skill carries card-writing rules')
assert.ok(skills[0].content.includes('首发步数'), 'skill carries baseline-steps rule')
assert.ok(skills[0].content.includes('不等用户') && skills[0].content.includes('feedbackSeq'), 'skill carries same-turn cardfix flow')

assert.deepEqual(registered.map(entry => entry.name), ['proc-audit', 'proc-review', 'proc-scan', 'proc-stats', 'proc-probe', 'proc-find'])

const tempRoot = await mkdtemp(path.join(tmpdir(), 'dsh-heipm-procedures-'))
const tempProject = path.join(tempRoot, 'project')
const tempCards = path.join(tempProject, '.dsh', 'dsh-heipm', 'procedures')
await mkdir(tempCards, { recursive: true })
await mkdir(path.join(tempCards, 'scripts'), { recursive: true })
await writeFile(path.join(tempCards, 'scripts', 'sample.mjs'), 'console.log("ok")\n')
await writeFile(path.join(tempCards, '工具-样例.md'), '# 工具-样例\nScope: general\n> **锚点**：sample-anchor\n> **首发步数**：5\n> **脚本**：`scripts/sample.mjs --check`\n\n## 流程\n\n1. 先取样例 → 产物：sample.json\n2. 再跑校验 → 判据：`node check.mjs` 退出码 0\n\n## 验券\n\n- `node check.mjs` → 期望：退出码 0\n')
const cardCtx = {
  get: name => (name === 'workspaceRegistry'
    ? { list: () => [{ id: 'w-temp', path: tempProject, sessionIds: ['sess-x'] }] }
    : undefined),
}
process.on('exit', () => {
  try { rmSync(tempRoot, { recursive: true, force: true }) } catch {}
})

async function runCommand(name, ctx, agentId, rawInput = '') {
  const captured = []
  await registerCommands({ register: definition => { captured.push(definition); return () => {} } }, ctx)
  const command = captured.find(entry => entry.name === name)
  return command.handler({ rawInput, attachments: [], agent: { id: agentId } })
}

for (const entry of registered) {
  if (entry.name === 'proc-stats' || entry.name === 'proc-find') continue
  assert.ok(entry.description.length > 0, `missing description: ${entry.name}`)
  assert.ok(entry.input && entry.input.hint, `missing input hint: ${entry.name}`)
  const result = await runCommand(entry.name, cardCtx, 'sess-x')
  assert.equal(result.kind, 'success', `${entry.name} must succeed`)
  assert.ok(!result.text.includes('复制到输入框'), `${entry.name} must not ask the user to copy anything`)
  assert.ok(!result.text.includes(`${path.sep}templates${path.sep}tools${path.sep}`),
    `${entry.name} must not print the script command: ${result.text.slice(0, 80)}`)
  assert.ok(!result.text.includes('.dsh/procedures-tools'), `stale project-local path: ${entry.name}`)
  assert.ok(result.text.length > 20, `${entry.name} must return the script output: ${result.text.slice(0, 80)}`)
}

const findCommand = registered.find(entry => entry.name === 'proc-find')
assert.ok(findCommand.description.length > 0 && findCommand.input?.hint, 'proc-find needs a description and input hint')
const findCommandRun = await runCommand('proc-find', cardCtx, 'sess-x', 'sample-anchor')
assert.equal(findCommandRun.kind, 'success', 'proc-find must succeed with a keyword')
const findCommandJson = JSON.parse(findCommandRun.text)
assert.equal(findCommandJson.total, 1, 'proc-find must return the same search result as the agent tool')
assert.equal(findCommandJson.cards[0].card, '工具-样例')
assert.ok(findCommandRun.text.includes('\n'), 'proc-find output must be multiline so the UI can expand it')
const findCommandUsage = await runCommand('proc-find', cardCtx, 'sess-x', '')
assert.equal(findCommandUsage.kind, 'error', 'proc-find without a keyword must show usage')
assert.ok(findCommandUsage.text.includes('用法'), 'proc-find must explain the keyword syntax')

assert.ok((await runCommand('proc-audit', cardCtx, 'sess-x')).text.includes('卡库体检'),
  'proc-audit must return the audit report')
assert.ok((await runCommand('proc-review', cardCtx, 'sess-x')).text.includes('卡库评审'),
  'proc-review must return the review report')
assert.ok((await runCommand('proc-scan', cardCtx, 'sess-x')).text.includes('个会话'),
  'proc-scan defaults to list and must return the workspace table')
assert.ok((await runCommand('proc-probe', cardCtx, 'sess-x')).text.includes('探针启动'),
  'proc-probe must return the probe log')

const statsSessions = path.join(tempRoot, 'sessions')
await mkdir(statsSessions, { recursive: true })
const statsRun = await runCommand('proc-stats', cardCtx, 'sess-x', '--sessions ' + statsSessions)
assert.equal(statsRun.kind, 'success', 'proc-stats must succeed on an empty session root')
assert.ok(statsRun.text.includes('卡库使用指标'), `proc-stats must return the metrics report: ${statsRun.text.slice(0, 80)}`)
assert.ok(statsRun.text.includes('**汇总**'), `proc-stats must render markdown by default: ${statsRun.text.slice(0, 120)}`)

const auditWithArgs = await runCommand('proc-audit', cardCtx, 'sess-x', '--max-bytes 4096')
assert.equal(auditWithArgs.kind, 'success', 'extra arguments must be forwarded')

const missingDir = await runCommand('proc-audit', { get: () => ({
  list: () => [{ id: 'w1', path: path.join(path.sep, 'definitely-missing-project'), sessionIds: ['sess-x'] }],
}) }, 'sess-x')
assert.equal(missingDir.kind, 'error', 'a missing card dir must surface as an error, not a silent success')
assert.ok(missingDir.text.includes('找不到卡库目录'), `unexpected error text: ${missingDir.text.slice(0, 120)}`)

const registry = {
  get: name => (name === 'workspaceRegistry'
    ? { list: () => [{ id: 'w1', path: path.join(path.sep, 'work', 'alpha'), sessionIds: ['sess-a'] }] }
    : undefined),
}
const projectScoped = await runCommand('proc-review', registry, 'sess-a')
assert.equal(projectScoped.kind, 'error', 'an unregistered project dir must be reported, not guessed')
const fallbackCwd = process.cwd()
process.chdir(tempProject)
const fallbackScoped = await runCommand('proc-review', registry, 'sess-other')
process.chdir(fallbackCwd)
assert.equal(fallbackScoped.kind, 'success', 'an unrelated session must fall back to the current directory card dir')
assert.ok(fallbackScoped.text.includes('卡库评审'), 'the fallback run must still produce a report')

// ---- proc_report：卡跑通/跑不通都要留痕 ----
const reported = []
const reportCtx = { tools: { register: definition => { reported.push(definition); return () => {} } } }
assert.equal(typeof registerReportTool(reportCtx), 'function', 'proc_report must return an unregister function')
const reportTool = reported.find(entry => entry.name === 'proc_report')
assert.ok(reportTool, 'proc_report must register')
assert.ok(reportTool.description.length > 20, 'proc_report needs a description')

const eventsPath = path.join(tempCards, '_stats', 'events.jsonl')
const okRun = await reportTool.execute(
  { card: '工具-样例', result: 'success', steps: 3, perfect: true, projectPath: tempProject },
  { agent: { id: 'sess-x' } },
)
assert.equal(okRun.ok, true)
assert.equal(okRun.health.total, 1)
assert.equal(okRun.health.verdict, 'ok')
assert.ok(existsSync(eventsPath), 'proc_report must append events.jsonl')
assert.equal(reportTool.output.render({}, okRun)[0].text, JSON.stringify(okRun), 'proc_report output must be compact JSON')

await assert.rejects(
  reportTool.execute({ card: '工具-样例', result: 'fail', projectPath: tempProject }, {}),
  /reason/,
  'a fail without reason must be rejected',
)
await assert.rejects(
  reportTool.execute({ card: '不存在的卡', result: 'success', projectPath: tempProject }, {}),
  /没有这张卡/,
  'an unknown card must be rejected instead of polluting stats',
)
await assert.rejects(
  reportTool.execute({ card: '工具-样例', result: 'meh', projectPath: tempProject }, {}),
  /result/,
  'an invalid result must be rejected',
)

// ---- inbox 工具：记一行 / 列一遍 ----
const inboxRegistered = []
const inboxCtx = { tools: { register: definition => { inboxRegistered.push(definition); return () => {} } } }
assert.equal(typeof registerInboxAddTool(inboxCtx), 'function', 'proc_inbox_add must register')
assert.equal(typeof registerInboxListTool(inboxCtx), 'function', 'proc_inbox_list must register')
const addTool = inboxRegistered.find(entry => entry.name === 'proc_inbox_add')
const listTool = inboxRegistered.find(entry => entry.name === 'proc_inbox_list')
assert.ok(addTool && listTool, 'both inbox tools must register')

const firstAdd = await addTool.execute({ note: '改了不生效 → 先看有没有重启', projectPath: tempProject }, {})
assert.equal(firstAdd.ok, true)
assert.equal(firstAdd.duplicate, false)
assert.match(firstAdd.hint, /本轮结束前必须分流/, 'pit must be triaged before the turn ends')
assert.equal(addTool.output.render({}, firstAdd)[0].text, JSON.stringify(firstAdd), 'proc_inbox_add output must be compact JSON')
const inboxPath = path.join(tempCards, '_inbox.md')
assert.ok(existsSync(inboxPath), 'proc_inbox_add must create _inbox.md')
assert.ok(readFileSync(inboxPath, 'utf8').includes('## 待整理'), 'seed must carry the heading')

const secondAdd = await addTool.execute({ note: '改了不生效 → 先看有没有重启', projectPath: tempProject }, {})
assert.equal(secondAdd.duplicate, true, 'same note twice must not duplicate')
assert.equal(secondAdd.line, firstAdd.line)

const datedAdd = await addTool.execute({ note: '第二条', date: '2026-01-02', projectPath: tempProject }, {})
assert.equal(datedAdd.duplicate, false)
assert.ok(datedAdd.text.includes('[2026-01-02]'), 'explicit date must be used')

const listed = await listTool.execute({ projectPath: tempProject }, {})
assert.equal(listed.total, 2)
assert.ok(listed.items[0].text.includes('改了不生效'), 'newest stays after the older note')
assert.equal(listed.items[1].line, datedAdd.line, 'list must report real file line numbers')
assert.equal(listTool.output.render({}, listed)[0].text, JSON.stringify(listed), 'proc_inbox_list output must be compact JSON')

// 积压提示：未超限不提，超限必须带 hint
assert.equal(datedAdd.pending, 2, 'add must report pending count')
assert.match(datedAdd.hint, /本轮结束前必须分流/, 'each new pit carries the same-turn triage instruction')
assert.ok(!datedAdd.hint.includes('上限'), 'under-limit pit must not carry the backlog warning')
for (let i = 0; i < 30; i++) await addTool.execute({ note: '灌水 ' + i, projectPath: tempProject }, {})
const overAdd = await addTool.execute({ note: '超限之后的一条', projectPath: tempProject }, {})
assert.equal(overAdd.ok, true, 'over the limit must still be written, never rejected')
assert.ok(overAdd.pending > 30, 'pending must exceed the limit')
assert.ok(typeof overAdd.hint === 'string' && overAdd.hint.includes('上限'), 'over-limit add must carry a hint')

await assert.rejects(addTool.execute({ note: '   ' }, {}), /note/, 'empty note must be rejected')
await assert.rejects(addTool.execute({ note: 'x', date: '2026/01/02', projectPath: tempProject }, {}), /YYYY-MM-DD/, 'bad date must be rejected')

// ---- inbox 判重：强指纹 + 锚点都对上才合并，只共享锚点不合并 ----
const noteA = 'git pull 报 Could not connect ...:3000 → origin 指向本机 Radmin IP 26.153.150.211，端口 3000 无监听，先 netstat|grep :3000'
const noteB = 'git pull 报 Failed to connect to 26.153.150.211:3000 → 该 IP 是本机 Radmin 网卡，属对端不可达，不是认证问题'
const firstNote = await addTool.execute({ note: noteA, date: '2026-12-10', projectPath: tempProject }, {})
assert.equal(firstNote.ok, true)
const beforeTwin = await listTool.execute({ projectPath: tempProject }, {})
const twinNote = await addTool.execute({ note: noteB, date: '2026-12-12', projectPath: tempProject }, {})
const afterTwin = await listTool.execute({ projectPath: tempProject }, {})
assert.equal(twinNote.duplicate, true, 'a reworded note sharing the fingerprint is a duplicate')
assert.equal(twinNote.merged, true, 'it merges into the existing line instead of adding a new one')
assert.equal(afterTwin.total, beforeTwin.total, 'merging must not grow the inbox')
assert.ok(readFileSync(inboxPath, 'utf8').includes('2026-12-12 又见'), 'the merge stamps the second sighting')

await addTool.execute({ note: 'git 提交信息格式要统一', projectPath: tempProject }, {})
const anchorOnly = await addTool.execute({ note: 'git 分支命名用 feature 前缀', projectPath: tempProject }, {})
assert.equal(anchorOnly.duplicate, false, 'sharing only the anchor word must not merge')

// ---- 三种出口：新坑 / 卡待修 / 工具 bug ----
const fixAdd = await addTool.execute({ kind: 'cardfix', card: '工具-样例', note: '--check 返回 1 时先跑 --probe', projectPath: tempProject }, {})
assert.ok(fixAdd.target.endsWith('工具-样例.md'), 'cardfix targets the card file')
assert.equal(fixAdd.card.name, '工具-样例', 'cardfix returns the card name for same-turn repair')
assert.ok(fixAdd.card.body.includes('# 工具-样例'), 'cardfix returns the full card body')
assert.match(fixAdd.hint, /本轮立即修复/, 'cardfix tells the agent to repair now, not wait for the user')
assert.ok(readFileSync(path.join(tempCards, '工具-样例.md'), 'utf8').includes('> **待修**：--check 返回 1 时先跑 --probe'),
  'cardfix writes a 待修 line into the card header')

const bugAdd = await addTool.execute({ kind: 'toolbug', note: 'proc_report 返回 invalid output', projectPath: tempProject }, {})
assert.ok(bugAdd.target.endsWith('_toolbugs.md'), 'toolbug targets _toolbugs.md')
assert.ok(readFileSync(path.join(tempProject, '.dsh', 'dsh-heipm', '_toolbugs.md'), 'utf8').includes('invalid output'),
  'toolbug records the report outside the card library')

const beforeBug = await listTool.execute({ projectPath: tempProject }, {})
await addTool.execute({ kind: 'toolbug', note: '另一个工具问题', projectPath: tempProject }, {})
const afterBug = await listTool.execute({ projectPath: tempProject }, {})
assert.equal(afterBug.total, beforeBug.total, 'toolbug must not touch the inbox')


const fail1 = await reportTool.execute({ card: '工具-样例', result: 'fail', reason: '锚点对不上', projectPath: tempProject }, {})
assert.equal(fail1.health.streak, 1)
assert.equal(fail1.health.verdict, 'ok', 'one fail after a success is not suspect yet')
const fail2 = await reportTool.execute({ card: '工具-样例', result: 'fail', reason: '还是对不上', projectPath: tempProject }, {})
assert.equal(fail2.health.streak, 2)
assert.equal(fail2.health.verdict, 'suspect', 'two consecutive fails must mark the card suspect')
assert.ok(fail2.hint.includes('疑似失效'), 'a suspect card must carry a warning in the reply')

const viaSession = await reportTool.execute({ card: '工具-样例', result: 'success', projectPath: tempProject }, {})
assert.equal(viaSession.ok, true, 'success must clear the streak')
assert.equal(viaSession.health.streak, 0, 'a success resets the streak')
assert.equal(viaSession.health.verdict, 'ok', 'a success brings the card back to ok')
assert.match(viaSession.stepsReason, /文件模式/, 'file mode must explain why steps were not measured automatically')
assert.match(viaSession.hint, /未计步/, 'the missing-steps reason must reach the hint')
assert.equal('actual' in viaSession, false, 'an unmeasured report must not invent zero steps')

// ---- 基线：慢了要点名，快了自动降基线 ----
await writeFile(path.join(tempCards, '工具-基线.md'), '# 工具-基线\n\n> **首发步数**：5\n')
const overSteps = await reportTool.execute({ card: '工具-基线', result: 'success', steps: 20, projectPath: tempProject }, {})
assert.equal(overSteps.baseline, 5, 'baseline comes from the card header')
assert.equal(overSteps.actual, 20)
assert.equal(overSteps.delta, 15)
assert.ok(overSteps.hint.includes('基线'), 'over-baseline steps must prompt an explanation')
assert.equal('baselineUpdated' in overSteps, false, 'a slower run omits baselineUpdated entirely')
assert.deepEqual(Object.entries(overSteps).filter(([, v]) => v === null).map(([k]) => k), [],
  'no output field may be null: the host output schema types are strict')

const fasterSteps = await reportTool.execute({ card: '工具-基线', result: 'success', steps: 3, projectPath: tempProject }, {})
assert.deepEqual(fasterSteps.baselineUpdated, { from: 5, to: 3 }, 'a faster success lowers the baseline')
assert.ok(fasterSteps.hint.includes('首发步数'), 'the auto-update is reported back to the caller')
assert.ok(readFileSync(path.join(tempCards, '工具-基线.md'), 'utf8').includes('**首发步数**：3'),
  'the card file is rewritten in place, without asking the agent')

await writeFile(path.join(tempCards, '工具-无基线.md'), '# 工具-无基线\n\n## 流程\n- run\n')
const seeded = await reportTool.execute({ card: '工具-无基线', result: 'success', steps: 4, projectPath: tempProject }, {})
assert.deepEqual(seeded.baselineUpdated, { from: null, to: 4 }, 'a missing baseline is seeded from a successful report')
assert.ok(seeded.hint.includes('首发步数'), 'the seeded baseline is reported back to the caller')
assert.ok(readFileSync(path.join(tempCards, '工具-无基线.md'), 'utf8').includes('**首发步数**：4'),
  'the missing baseline line is written into the card')

// ---- proc_find：只回卡名 + 触发 + 锚点 ----
const found = []
const findCtx = { tools: { register: definition => { found.push(definition); return () => {} } } }
assert.equal(typeof registerFindTool(findCtx), 'function', 'proc_find must return an unregister function')
const findTool = found.find(entry => entry.name === 'proc_find')
assert.ok(findTool, 'proc_find must register')
assert.ok(findTool.description.length > 20, 'proc_find needs a description')
for (const stage of stages) assert.ok(findTool.description.includes(stage), stage)

const hit = await findTool.execute({ keyword: 'sample-anchor', projectPath: tempProject }, {})
assert.equal(hit.total, 1, 'the sample card must be found by its anchor')
assert.equal(findTool.output.render({}, hit)[0].text, JSON.stringify(hit), 'proc_find output must be compact JSON')
assert.equal(hit.cards[0].card, '工具-样例')
assert.ok(!('trigger' in hit.cards[0]) && !('anchors' in hit.cards[0]), 'search results omit index-only metadata')
assert.equal('reasons' in hit.cards[0], false, 'reasons live in applicability only')
assert.ok(!('content' in hit.cards[0]), 'proc_find must not return the card body')
assert.deepEqual(hit.cards[0].flow, ['先取样例 → 产物：sample.json', '再跑校验 → 判据：`node check.mjs` 退出码 0'],
  'a card with a flow section hands back its steps')
assert.deepEqual(hit.cards[0].checks, ['`node check.mjs` → 期望：退出码 0'],
  'a card with checks hands back the machine criterion')
assert.ok(hit.hint.includes('flow'), 'a flow hit tells the agent to follow it rather than open the card')

const legacy = await findTool.execute({ keyword: '工具-基线', projectPath: tempProject }, {})
assert.equal(hit.cards[0].script.file, 'scripts/sample.mjs', 'the script path is parsed out of the header')
assert.equal(hit.cards[0].script.exists, true, 'an existing script reports exists=true')
assert.ok(hit.cards[0].script.path.replace(/\\/g, '/').endsWith('scripts/sample.mjs'), 'the absolute path is handed back so the agent need not glob')

assert.equal(legacy.cards[0].flow, undefined, 'a card without a flow section gains no empty field')
assert.equal(legacy.cards[0].script, undefined, 'a card without a script line gains no script field')
assert.ok(!legacy.hint.includes('flow'), 'the flow hint only appears when a hit really has steps')

const miss = await findTool.execute({ keyword: 'zzz-nothing-here', projectPath: tempProject }, {})
assert.equal(miss.total, 0)
assert.match(miss.hint, /未命中.*换/)
assert.doesNotMatch(miss.hint, /没覆盖|自己解决/)

await assert.rejects(findTool.execute({ keyword: '' }, {}), /keyword/, 'an empty keyword must be rejected')

console.log('ok   procedures sub-plugin registers one fixed section and five commands plus proc_report')
