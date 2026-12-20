import path from 'node:path'
import os from 'node:os'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { cardType, parseCardMarkdown } from './model.js'
import { deriveApplicability } from './applicability.js'
import { eligibility } from './eligibility.js'
import { inferIntent } from './intent.js'
import { parseReferences, expandReferences } from './references.js'
import { projectProfile } from './profile.js'

// Shared by search results and inventory. Never copy free-form instructions into labels.
export function cardSummary(body) {
  const { meta } = parseCardMarkdown(body)
  return { ...cardType(meta), applicability: applicabilitySummary(body, meta) }
}

export function applicabilitySummary(body, meta = parseCardMarkdown(body).meta) {
  const a = deriveApplicability(meta, body)
  const reasons = [...new Set(a.reasons)]
  const result = { scope:a.scope, status:a.status }
  const include = (key, values) => {
    const safe = values.filter(v => /^[\p{L}\p{N}_][\p{L}\p{N}_.+<>!=^~*|@ -]{0,63}$/u.test(v)).slice(0, 5)
    if (safe.length !== values.length) reasons.push('部分条件未展示')
    if (safe.length) result[key] = safe
  }
  if (a.projectKey) {
    if (a.projectKey.length <= 48) result.projectKey = a.projectKey
    else reasons.push('项目标识过长')
  }
  include('engines', a.engines.map(e => e.version ? `${e.name}@${e.version}` : e.name))
  include('platforms', a.platforms)
  include('requiredTools', a.requiredTools)
  include('excludes', a.excludes)
  const finalReasons = [...new Set(reasons)]
  result.verdict = finalReasons.includes('适用条件与排除项冲突') ? 'incompatible' : finalReasons.length ? 'unknown' : 'applicable'
  if (finalReasons.length) {
    result.status = 'needs-review'
    result.reasons = finalReasons
  }
  return result
}

const TOOLS_DIR = fileURLToPath(new URL('../templates/tools/', import.meta.url)).replace(/[\\/]$/, '')
const toolPath = name => path.join(TOOLS_DIR, name)

const COMMAND_TIMEOUT_MS = 60_000
const PROBE_WINDOW_MS = 8_000
const STATS_TIMEOUT_MS = 120_000

function projectOf(ctx, invocation) {
  const sessionId = invocation && invocation.agent ? String(invocation.agent.id) : ''
  try {
    const registry = ctx && typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : null
    if (!registry || typeof registry.list !== 'function') return null
    const workspaces = registry.list() || []
    const match = workspaces.find(workspace => sessionId
      && Array.from(workspace.sessionIds || [], String).includes(sessionId))
    return match && typeof match.path === 'string' ? match.path : null
  } catch {
    return null
  }
}

function cardsDir(ctx, invocation) {
  const project = projectOf(ctx, invocation)
  const base = project || process.cwd()
  return path.join(base, '.dsh', 'dsh-heipm', 'procedures')
}

function tokensOf(invocation) {
  const raw = invocation && typeof invocation.rawInput === 'string' ? invocation.rawInput : ''
  return raw.trim().split(/\s+/).filter(Boolean)
}

function runTool(script, args, timeoutMs = COMMAND_TIMEOUT_MS) {
  return new Promise(resolve => {
    execFile(
      process.execPath,
      [toolPath(script), ...args],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024, killSignal: 'SIGKILL' },
      (error, stdout, stderr) => {
        const output = String(stdout || '').trim()
        const detail = String(stderr || '').trim()
        if (output) {
          const code = error && typeof error.code === 'number' && !(error.killed || error.signal) ? error.code : 0
          resolve({ ok: true, text: code === 0 || code === 1 ? output : `${output}\n\n[退出码 ${code}]` })
          return
        }
        if (detail) {
          resolve({ ok: false, text: detail })
          return
        }
        if (error && error.code === 'ENOENT') {
          resolve({ ok: false, text: `找不到脚本：${toolPath(script)}` })
          return
        }
        resolve({ ok: false, text: (error && error.message) || '脚本没有产生输出' })
      },
    )
  })
}

export const PROCEDURE_COMMANDS = [
  {
    name: 'proc-audit',
    title: '卡片库静态体检',
    description: '列出结构缺段、断链、体积超限、触发词单一、结论偏旧等问题（只读，不读会话日志）',
    input: { hint: '直接回车即可，也可以补充 --max-bytes / --stale-days 等参数' },
    args: (dir, tokens) => ['--dir', dir, ...tokens],
    script: 'procedures-audit.mjs',
  },
  {
    name: 'proc-review',
    title: '卡片使用情况评审',
    description: '按分层复核期统计卡最近有没有被读过（需要读会话日志）',
    input: { hint: '直接回车即可，也可以补充 --days 30 / --grace 0 / --include-results' },
    args: (dir, tokens) => ['--procedures', dir, ...tokens],
    script: 'procedures-review.mjs',
  },
  {
    name: 'proc-scan',
    title: '挖历史会话',
    description: '从已有会话日志里挖「碰壁 → 正确姿势」，用来攒第一批卡（会读到本机路径）',
    input: { hint: '缺省执行 list 列出工作区；也可写 calls <正则> / user <正则> / say <正则>' },
    script: 'scan-sessions.mjs',
    args: (dir, tokens) => (tokens.length ? tokens : ['list']),
  },
  {
    name: 'proc-stats',
    title: '卡片使用指标',
    description: '算新鲜度 / 检索命中率 / 打开率 / 成功率 / 效率（读会话日志，只读，统计全部工作区）',
    input: { hint: '直接回车统计全部工作区；也可补充 --workspace <slug> / --days 90 / --min-steps 3 / --penalty 5 / --json' },
    args: (dir, tokens) => ['--procedures', dir, ...(tokens.includes('--json') || tokens.includes('--md') ? tokens : ['--md', ...tokens])],
    script: 'procedures-stats.mjs',
    timeoutMs: STATS_TIMEOUT_MS,
  },
  {
    name: 'proc-probe',
    title: '验证触发',
    description: '盯一段时间的新会话，验证 agent 到底有没有主动去读知识卡（会读到本机路径）',
    input: { hint: '直接回车扫当前项目；也可写 <工作区 slug>' },
    script: 'procedures-probe.mjs',
    timeoutMs: PROBE_WINDOW_MS,
  },
]

function probeArgs(dir, tokens, invocation, ctx, sessionsRoot) {
  const args = ['--once', '--replay']
  const explicit = tokens.find(token => !token.startsWith('-'))
  const slug = explicit || slugOf(projectOf(ctx, invocation), sessionsRoot)
  if (slug) args.unshift('--workspace', slug)
  return args
}

function slugOf(projectPath, sessionsRoot) {
  if (typeof projectPath !== 'string' || !projectPath) return null
  const wanted = projectPath.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
  let entries = []
  try {
    entries = readdirSync(sessionsRoot || path.join(os.homedir(), '.dsh', 'sessions'), { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
  } catch {
    return null
  }
  const match = entries.find(name => name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() === wanted)
  return match || null
}

export async function registerCommands(commands, ctx, backend) {
  const buildArgs = (entry, dir, tokens, invocation) => (entry.name === 'proc-probe'
    ? probeArgs(dir, tokens, invocation, ctx)
    : entry.args(dir, tokens, invocation))

  const registered = PROCEDURE_COMMANDS.map(entry => commands.register({
    name: entry.name,
    description: `${entry.title} · ${entry.description}`,
    ...(entry.input ? { input: entry.input } : {}),
    handler: async invocation => {
      const tokens = tokensOf(invocation)
      const run = dir => runTool(entry.script, buildArgs(entry, dir, tokens, invocation), entry.timeoutMs)
      const result = backend
        ? await backend.command(entry.name,projectOf(ctx,invocation) || process.cwd(),tokens,run)
        : await run(cardsDir(ctx, invocation))
      return { kind: result.ok ? 'success' : 'error', text: result.text }
    },
  }))
  registered.push(commands.register({
    name: 'proc-find',
    description: '搜卡 · 用短 tag 检索经验卡，输出与 agent 的 proc_find 完全相同的结果（只读）',
    input: { hint: '<短 tag 空格分隔>，可加 --limit N；例如：/proc-find 飞书 多行' },
    handler: async invocation => {
      const tokens = tokensOf(invocation)
      let limit = 5
      const words = []
      for (let i = 0; i < tokens.length; i++) {
        if (tokens[i] === '--limit') {
          const n = Number(tokens[++i])
          if (Number.isFinite(n)) limit = Math.max(1, Math.min(20, Math.floor(n)))
          continue
        }
        words.push(tokens[i])
      }
      const keyword = words.join(' ').trim()
      if (!keyword) return { kind: 'error', text: '用法：/proc-find <短 tag 空格分隔> [--limit N]；例如：/proc-find 飞书 多行' }
      try {
        const project = projectOf(ctx, invocation) || process.cwd()
        const dir = path.join(project, '.dsh', 'dsh-heipm', 'procedures')
        const profile = searchProfile(ctx, invocation?.agent, project, undefined, invocation?.toolStep)
        // 命令输出给人看：保留多行格式，DSH 前端才会提供展开/收起。
        return { kind: 'success', text: JSON.stringify(findCards(dir, keyword, limit, backend || undefined, profile), null, 2) }
      } catch (error) {
        return { kind: 'error', text: '搜卡失败：' + (error && error.message ? error.message : String(error)) }
      }
    },
  }))
  return registered
}

/** 任务完成自审后的固定询问：只返回话术，不改卡、不自动发送。 */
export function registerTidyPromptTool(ctx) {
  if (!ctx?.tools || typeof ctx.tools.register !== 'function') return null
  const text = '需要我帮你整理这次任务相关的知识卡吗？如果要，回复「要，帮我整理这次任务的知识卡」；需要先看改动方案也可以直接说。'
  let off = null
  try {
    off = ctx.tools.register({
      name: 'proc_tidy_hint',
      description: '真实任务已完成或交付后，自审发现值得整理但尚未收口的知识时调用。只返回一段固定询问，不修改卡片、不自动发送；把 question 原文放到最终答复末尾，请用户决定是否整理。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: { schema: { type: 'object' }, render: (_, value) => [{ type: 'text', text: JSON.stringify(value) }] },
      async execute() { return { question: text, reply: '要，帮我整理这次任务的知识卡', sent: false, changed: [] } },
    })
  } catch { return null }
  return typeof off === 'function' ? off : null
}

// ---- 流程卡结果上报（proc_report） ----
// 卡跑得通还是跑不通都要留痕；连续跑不通就标「疑似失效」，别让下个 agent 照抄坏卡。

const REPORT_RESULTS = ['success', 'fail', 'worse']
const HEALTH_WINDOW = 5
const SUSPECT_STREAK = 2

function eventsFile(dir) {
  return path.join(dir, '_stats', 'events.jsonl')
}

export function readEvents(file) {
  if (!existsSync(file)) return []
  const out = []
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const text = line.trim()
    if (!text) continue
    try { out.push(JSON.parse(text)) } catch {}
  }
  return out
}

/** 连续失败到阈值就视为失效；worse 只要最近出现过就提醒。 */
export function cardHealth(file, card, size = HEALTH_WINDOW) {
  const all = readEvents(file).filter(event => event && event.card === card && REPORT_RESULTS.includes(event.result))
  return eventHealth(all, card, size)
}
export function eventHealth(all, card, size = HEALTH_WINDOW) {
  const recent = all.slice(-size)
  let streak = 0
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].result === 'success') break
    streak++
  }
  const count = key => recent.filter(event => event.result === key).length
  const verdict = streak >= SUSPECT_STREAK ? 'suspect' : (count('worse') > 0 ? 'worse' : 'ok')
  return { card, total: all.length, recent: recent.length, success: count('success'), fail: count('fail'), worse: count('worse'), streak, verdict }
}

export function recordReport(dir, event) {
  const file = eventsFile(dir)
  mkdirSync(path.dirname(file), { recursive: true })
  appendFileSync(file, JSON.stringify(event) + '\n')
  return file
}

/** 项目目录：显式参数优先，其次本会话所在工作区，最后退回 cwd。 */
export function reportDir(ctx, exec, explicit) {
  if (typeof explicit === 'string' && explicit.trim()) return path.resolve(explicit.trim())
  const agent = exec && exec.agent
  try {
    const registry = ctx && typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : null
    if (registry && typeof registry.list === 'function' && agent && agent.id) {
      const hit = (registry.list() || []).find(space => Array.from(space.sessionIds || [], String).includes(String(agent.id)))
      if (hit && typeof hit.path === 'string') return hit.path
    }
  } catch {}
  return process.cwd()
}

// Capture where this ticket came from so another agent can reopen the exact session step.
export async function captureFeedbackOrigin(exec) {
  const sessionId = exec?.agent?.id ? String(exec.agent.id) : ''
  const origin = { sessionId, sessionSeq: null, turn: null, step: null, callId: exec?.callId ? String(exec.callId) : '' }
  const session = exec?.agent?.session
  if (!session) return origin
  try {
    let events = []
    if (typeof session.readEvents === 'function' && Number.isInteger(session.seq)) {
      const end = session.seq
      events = await session.readEvents(Math.max(0, end - 64), end)
    } else if (typeof session.snapshotEvents === 'function') {
      events = session.snapshotEvents().slice(-64)
    }
    for (let i = events.length - 1; i >= 0; i--) {
      const event = events[i]
      const data = event?.data
      if (data && Number.isInteger(data.turn) && Number.isInteger(data.step)) {
        origin.turn = data.turn
        origin.step = data.step
        origin.sessionSeq = Number.isInteger(event.seq) ? event.seq : null
        if (data.callId) origin.callId = String(data.callId)
        break
      }
    }
    if (origin.sessionSeq == null && Number.isInteger(session.seq)) origin.sessionSeq = session.seq
  } catch {}
  return origin
}

const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    card: { type: 'string', description: '卡名（文件名，不带 .md）' },
    result: { type: 'string', enum: REPORT_RESULTS, description: 'success=照卡解决；fail=照卡没解决；worse=照卡后问题变大' },
    reason: { type: 'string', description: 'fail/worse/skip 必填：fail/worse 写缺什么、为什么没成；skip 写卡为什么不适用/未采用' },
    steps: { type: 'number', description: '从开工到解决用掉的工具调用数' },
    perfect: { type: 'boolean', description: '全程没有失败命令、没有返工、用户没否定' },
    projectPath: { type: 'string', description: '项目绝对路径；缺省取当前会话所在工作区' },
  },
  required: ['card', 'result'],
  additionalProperties: false,
}

const REPORT_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    pending: { type: 'array', items: { type: 'object', properties: {
      card: { type: 'string' }, rev: { type: 'integer' }, readSeq: { type: 'integer' },
      source: { type: 'string', enum: ['hit', 'read'], description: 'hit=steps 命中未读；read=已读待确认' },
      unit: { type:'string' }, originTurn: { type:'integer' },
    } } },
    skipped: { type: 'array', items: { type: 'object', properties: {
      card: { type: 'string' }, readSeq: { type: 'integer' },
    } } },
    total: { type: 'number' },
    card: { type: 'string' },
    result: { type: 'string' },
    health: { type: 'object' },
    hint: { type: 'string' },
    baseline: { type: 'number' },
    actual: { type: 'number' },
    delta: { type: 'number' },
    baselineUpdated: { type: 'object' },
    stepsReason: { type: 'string' },
  },
}

export function registerReportTool(ctx, backend) {
  if (!ctx || !ctx.tools || typeof ctx.tools.register !== 'function') return null
  const feedback = backend?.ledger?.pending
  const tool = {
    name: 'proc_report',
    description: feedback ? '交付前用 result=pending 查命中或已读仍未确认的适用卡；按返回的 card、readSeq 逐张确认。steps 命中可直接报 success/fail；skip 须先 proc_card read 正文并写清原因。'
      : 'Record how a procedure card worked out: success / fail / worse. '
      + 'Call it whenever you followed a card, and ALWAYS when the card did not work — '
      + 'reports feed the suspect flag so the next agent does not copy a broken card.',
    parameters: feedback ? {
      ...REPORT_SCHEMA, required:['result'], properties:{...REPORT_SCHEMA.properties,
        result:{type:'string',enum:[...REPORT_RESULTS,'pending','skip']},
        scope:{type:'string',enum:['session','unit'],description:'pending 默认查本项目当前会话，unit 只查当前工作单元'},
        readSeq:{type:'integer',description:'核对时传 pending 返回的 readSeq；skip 必填，且须是 proc_card read 产生的序号'},
        readSeqs:{type:'array',items:{type:'integer'},description:'skip 批量核对：一次传多个 readSeq，只用于卡片维护/查重的读卡记录；与 readSeq 二选一'},
      },
    } : REPORT_SCHEMA,
    output: { schema: REPORT_OUTPUT, render: (args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args, exec) {
      const card = String(args.card || '').replace(/\.md$/, '').trim()
      const result = String(args.result || '').trim()
      const project = reportDir(ctx, exec, args.projectPath)
      if (feedback && result==='pending') {
        const pending = feedback(project,exec,args.scope ?? 'session').map(({id,...row})=>row)
        return {ok:true,pending,hint:pending.length ? '按原工作单元逐张核对，传 readSeq。steps 命中可直接报 success/fail；skip 须先读正文并写原因；结果未定保留待确认。' : '所查范围无待确认的适用卡。'}
      }
      if (feedback && result==='skip') {
        const reason = String(args.reason || '').trim()
        if (!reason) throw new Error('skip 必须写 reason：说明这张卡为什么不适用/未采用')
        if (Array.isArray(args.readSeqs)) {
          if (!args.readSeqs.length) throw new Error('readSeqs 不能为空')
          return backend.reportSkip({ project, readSeqs: args.readSeqs, reason }, exec)
        }
        if (!card) throw new Error('skip 需要 card 与 readSeq；或传 readSeqs 批量确认')
        return backend.report({card,result,project,readSeq:args.readSeq,reason},exec)
      }
      if (!card) throw new Error('proc_report 需要 card（卡名，不带 .md）')
      if (!REPORT_RESULTS.includes(result)) throw new Error('proc_report 的 result 只能是 ' + REPORT_RESULTS.join(' / '))
      const reason = String(args.reason || '').trim()
      if (result !== 'success' && !reason) throw new Error('失败或变差时必须写 reason：缺什么、为什么没成')
      if (backend) return reportResult(backend.report({ ...args, card, result, reason, project }, exec))
      const dir = path.join(project, '.dsh', 'dsh-heipm', 'procedures')
      if (!existsSync(dir) || !readdirSync(dir).some(file => file === card + '.md')) {
        throw new Error('卡库里没有这张卡：' + card + '（先建卡，或用 proc-audit 看现有卡名）')
      }
      /* 基线 = 卡里写的首发步数；用来判断「照卡却走了远路」。 */
      let baseline = null
      try {
        const text = readFileSync(path.join(dir, card + '.md'), 'utf8')
        const hit = /^>\s*\*\*首发步数\*\*[:：]\s*(\d+)/m.exec(text)
        if (hit) baseline = Number(hit[1])
      } catch {}
      const reportedSteps = args.steps === undefined || args.steps === null ? null : Number(args.steps)
      const actual = reportedSteps !== null && Number.isFinite(reportedSteps) ? reportedSteps : null
      const stepsReason = reportedSteps === null ? '未计步：当前为文件模式，无法自动读取调用记录；请显式传 steps。' : null
      const delta = baseline !== null && actual !== null ? actual - baseline : null
      const file = recordReport(dir, {
        date: new Date().toISOString().slice(0, 10),
        card,
        project: path.basename(project),
        session: exec && exec.agent && exec.agent.id ? String(exec.agent.id) : '',
        result,
        steps: actual,
        perfect: args.perfect === true,
        reason,
        note: '',
      })
      /* 成功且更快或还没基线：直接把卡里的首发步数写掉，不指望 agent 回头动手。 */
      let baselineUpdated = null
      if (result === 'success' && actual !== null && actual > 0 && (baseline === null || actual < baseline)) {
        try {
          const cardFile = path.join(dir, card + '.md')
          const before = readFileSync(cardFile, 'utf8')
          const line = /^>\s*\*\*首发步数\*\*[:：].*$/m
          const after = baseline !== null
            ? before.replace(/^(>\s*\*\*首发步数\*\*[:：]\s*)\d+/m, '$1' + actual)
            : line.test(before)
              ? before.replace(line, '> **首发步数**：' + actual)
              : before.replace(/^(#\s[^\r\n]*(?:\r?\n|$))/, match => match + '\n> **首发步数**：' + actual + '\n')
          if (after !== before) {
            writeFileSync(cardFile, after, 'utf8')
            baselineUpdated = { from: baseline, to: actual }
          }
        } catch {}
      }
      const health = cardHealth(file, card)
      return reportResult({card, result, health, baseline, actual, delta, baselineUpdated, stepsReason})
    },
  }
  function reportResult({card, result, health, baseline, actual, delta, baselineUpdated, stepsReason}) {
      let hint = health.verdict === 'suspect'
        ? '这张卡最近连续失败 ' + health.streak + ' 次，已标为疑似失效：下个 agent 别再照抄，先用 proc_inbox_add(kind:"cardfix", card) 记下并当轮修好。'
        : (health.verdict === 'worse' ? '这张卡最近让问题变大过，照做前先确认前提还成立。' : '')
      if (stepsReason) hint = (hint ? hint + ' ' : '') + stepsReason
      if (delta !== null && baseline > 0 && actual > Math.round(baseline * 1.5)) {
        hint = (hint ? hint + ' ' : '')
          + '本次走了 ' + actual + ' 步，卡里基线是 ' + baseline + ' 步（多 ' + delta + '）。'
          + '照卡却绕了远路，说明卡漏了关键一步：用 proc_inbox_add(kind:"cardfix", card) 记下缺口，按它返回的 card 与 feedbackSeq 在本轮立即 proc_card update 归档；否则下个人还会绕。'
      }
      if (baselineUpdated) {
        hint = (hint ? hint + ' ' : '')
          + (baselineUpdated.from === null
            ? '已把本次步数 ' + baselineUpdated.to + ' 记为「首发步数」，不用你再动手。'
            : '已把卡里「首发步数」从 ' + baselineUpdated.from + ' 改成 ' + baselineUpdated.to + '（这次更快），不用你再动手。')
      }
      /* 输出 schema 是严格类型：null 会被宿主判成 invalid output，没值就别带字段。 */
      const out = { ok: true, card, result, health, hint }
      if (baseline !== null && baseline !== undefined) out.baseline = baseline
      if (actual !== null && actual !== undefined) out.actual = actual
      if (delta !== null && delta !== undefined) out.delta = delta
      if (baselineUpdated) out.baselineUpdated = baselineUpdated
      if (stepsReason) out.stepsReason = stepsReason
      return out
  }
  let off = null
  try {
    off = ctx.tools.register(tool)
  } catch (error) {
    const message = error && error.message ? error.message : String(error)
    ctx.logger?.warn?.('dsh-heipm: proc_report registration failed: ' + message)
    try {
      const dir = path.join(os.homedir(), '.dsh', 'dsh-heipm')
      appendFileSync(path.join(dir, 'boot.log'), new Date().toISOString() + ' [register-failed] ' + message + '\n')
    } catch {}
    return null
  }
  return typeof off === 'function' ? off : null
}

// ---- 待整理（_inbox.md）----
// 记一行 / 列一遍走工具：模型不用自己找插入位置，也不会把格式写坏。

const INBOX_HEADING = '## 待整理'
const INBOX_SEED = [
  '# procedures · inbox',
  '> **收尾时只看这里**：有够格的（复发的 / 代价大的）→ 照 `card-template.md` 整理成正式卡并删掉那一行；只是小意外 → 留着下次。',
  '',
  INBOX_HEADING,
  '',
].join('\n')

function inboxFile(ctx, exec, explicit) {
  return path.join(reportDir(ctx, exec, explicit), '.dsh', 'dsh-heipm', 'procedures', '_inbox.md')
}

/** 只认 `## 待整理` 段里的 `- ` 行；遇到下一个 `##` 就停。 */
export function parseInbox(text) {
  const lines = String(text || '').split(/\r?\n/)
  const start = lines.findIndex(line => line.trim() === INBOX_HEADING)
  if (start < 0) return { lines, start: -1, items: [] }
  const items = []
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^##\s/.test(lines[index])) break
    if (/^\s*-\s+/.test(lines[index])) items.push({ line: index + 1, text: lines[index].trim() })
  }
  return { lines, start, items }
}

/* 判重的与门：报错指纹（IP/端口/文件名/错误类名/标识符/反引号）对上，且普通锚点也有交集，才算同一个坑。 */
const FP_STOP = new Set(['the', 'and', 'for', 'not', 'but', 'with', 'from', 'this', 'that', 'then', 'when', 'first', 'run', 'use', 'uses', 'used', 'set', 'get', 'got', 'now', 'one', 'two', 'was', 'are', 'can', 'has', 'had', 'you', 'your', 'its', 'out', 'into', 'after', 'before', 'only', 'also', 'must', 'should', 'would', 'could', 'may', 'might', 'will', 'shall', 'have', 'been', 'they', 'them', 'their', 'there', 'here', 'what', 'which', 'who', 'how', 'why', 'all', 'any', 'some', 'more', 'most', 'very', 'just', 'still', 'even', 'like', 'make', 'made', 'need', 'needs', 'see', 'look', 'way', 'ways', 'case', 'cases', 'thing', 'things'])

function fingerprints(text) {
  const strong = new Set()
  const weak = new Set()
  for (const m of text.matchAll(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g)) strong.add('ip:' + m[0])
  for (const m of text.matchAll(/:\s?(\d{2,5})\b/g)) strong.add('port:' + m[1])
  for (const m of text.matchAll(/\b[A-Za-z_][A-Za-z0-9_-]*\.(?:mjs|js|ts|gd|tscn|scn|json|md|png|yml|yaml)\b/g)) strong.add('file:' + m[0].toLowerCase())
  for (const m of text.matchAll(/\b[A-Z][a-zA-Z]*(?:Error|Exception)\b/g)) strong.add('err:' + m[0])
  for (const m of text.matchAll(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g)) strong.add('id:' + m[0])
  for (const m of text.matchAll(/\x60([^\x60]+)\x60/g)) {
    const v = m[1].trim().toLowerCase()
    if (v.length >= 3 && v.length <= 40) strong.add('code:' + v)
  }
  for (const m of text.matchAll(/\b[A-Za-z][A-Za-z0-9-]{2,}\b/g)) {
    const w = m[0].toLowerCase()
    if (!FP_STOP.has(w)) weak.add(w)
  }
  return { strong, weak }
}

/** 只有「强指纹有交集 + 弱锚点有交集」才返回，其它一律当新条目。 */
export function findTwin(items, note) {
  const next = fingerprints(note)
  if (!next.strong.size) return null
  for (const item of items) {
    const body = item.text.replace(/^-\s*\[\d{4}-\d{2}-\d{2}\]\s*/, '')
    const prev = fingerprints(body)
    const strong = [...next.strong].filter(x => prev.strong.has(x))
    if (!strong.length) continue
    const weak = [...next.weak].filter(x => prev.weak.has(x))
    if (weak.length) return { item, strong, weak }
  }
  return null
}

/** 三个工具共用同一套注册容错：拿不到 tools 服务就返回 null，不抛。 */
function registerToolSafely(ctx, tool, label) {
  if (!ctx || !ctx.tools || typeof ctx.tools.register !== 'function') return null
  let off = null
  try {
    off = ctx.tools.register(tool)
  } catch (error) {
    const message = error && error.message ? error.message : String(error)
    try { ctx.logger?.warn?.('dsh-heipm: ' + label + ' registration failed: ' + message) } catch {}
    try {
      const dir = path.join(os.homedir(), '.dsh', 'dsh-heipm')
      mkdirSync(dir, { recursive: true })
      appendFileSync(path.join(dir, 'boot.log'), new Date().toISOString() + ' [register-failed] ' + label + ': ' + message + '\n')
    } catch {}
    return null
  }
  return typeof off === 'function' ? off : null
}

// 待整理条目上限：超过就在返回里提示，但不拒收（拒收会逼 agent 绕开工具手写 md）
const INBOX_MAX = 30

const INBOX_ADD_SCHEMA = {
  type: 'object',
  properties: {
    note: { type: 'string', description: '一行笔记：现象 → 一句话解法；不用带日期、不用带「- 」前缀；尽量 ≤80 字，命令和关键值保留原样。一次写到位，别先随手记再回头重写。' },
    date: { type: 'string', description: '日期 YYYY-MM-DD，缺省今天' },
    kind: { type: 'string', enum: ['pit', 'cardfix', 'toolbug'], description: 'pit=新坑（默认，进 _inbox.md）；cardfix=现有卡要补/改（要传 card；返回 card 的 id/rev/body 与 feedbackSeq，必须本轮立即改卡归档）；toolbug=插件工具自身出错（只记录；反馈中心按 dsh-heipm / 其他插件分开提供处理提示词）' },
    card: { type: 'string', description: 'kind=cardfix 时的卡名（不带 .md）' },
    tool: { type: 'string', description: 'kind=toolbug 时的出错工具名（如 proc_report、quest_read 或其他插件工具），用于归属与筛选' },
    plugin: { type: 'string', enum: ['dsh-heipm', 'other'], description: 'kind=toolbug 时可选：问题归属。缺省按 tool 自动判断，proc_*/quest_* 归 dsh-heipm，其余归 other；不确定时再显式传' },
    projectPath: { type: 'string', description: '项目绝对路径；缺省取当前会话所在工作区' },
  },
  required: ['note'],
  additionalProperties: false,
}

const INBOX_LIST_SCHEMA = {
  type: 'object',
  properties: {
    projectPath: { type: 'string', description: '项目绝对路径；缺省取当前会话所在工作区' },
  },
  additionalProperties: false,
}

const INBOX_ADD_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    duplicate: { type: 'boolean' },
    path: { type: 'string' },
    line: { type: 'number' },
    text: { type: 'string' },
    seq: { type: 'number' },
    pending: { type: 'number' },
    merged: { type: 'boolean' },
    target: { type: 'string' },
    feedbackSeq: { type: 'number' },
    plugin: { type: 'string' },
    sessionId: { type: 'string' },
    sessionSeq: { type: 'integer' },
    turn: { type: 'integer' },
    step: { type: 'integer' },
    callId: { type: 'string' },
    card: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        id: { type: 'string' },
        rev: { type: 'number' },
        body: { type: 'string' },
      },
    },
    hint: { type: 'string' },
  },
}

const INBOX_LIST_OUTPUT = {
  type: 'object',
  properties: {
    total: { type: 'number' },
    path: { type: 'string' },
    items: { type: 'array', items: { type: 'object' } },
  },
}

export function registerInboxAddTool(ctx, backend) {
  const tool = {
    name: 'proc_inbox_add',
    description: 'Record a pitfall or card-fix ticket the moment you hit it. The returned ticket is NOT the end: cardfix must be fixed in this same turn via the returned card (id/rev/body) and feedbackSeq with proc_card update; pit must be triaged before this turn ends (enough evidence -> write/update a card and archive with inbox); toolbug is recorded for the plugin side and split into dsh-heipm vs other plugins (pass tool, and plugin when ambiguous). Idempotent: the same note twice does not duplicate.',
    parameters: INBOX_ADD_SCHEMA,
    output: { schema: INBOX_ADD_OUTPUT, render: (args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args, exec) {
      const note = String(args.note || '').replace(/^\s*[-*]\s+/, '').replace(/\s+/g, ' ').trim()
      if (!note) throw new Error('proc_inbox_add 需要 note（一行笔记）')
      const date = String(args.date || '').trim() || new Date().toISOString().slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date 必须是 YYYY-MM-DD')
      const kind = String(args.kind || 'pit').trim()
      const projectRoot = reportDir(ctx, exec, args.projectPath)
      const origin = await captureFeedbackOrigin(exec)
      if (backend) return backend.addNote({project:projectRoot,note,date,kind,card:args.card,tool:args.tool,plugin:args.plugin,origin})
      /* 三种出口：新坑进 inbox，卡待修进卡的「待修」行，工具 bug 进 _toolbugs.md。 */
      if (kind === 'toolbug') {
        const bugFile = path.join(projectRoot, '.dsh', 'dsh-heipm', '_toolbugs.md')
        mkdirSync(path.dirname(bugFile), { recursive: true })
        const entry = '- [' + date + '] ' + note
        const prev = existsSync(bugFile)
          ? readFileSync(bugFile, 'utf8').replace(/\s*$/, '\n')
          : '# 工具问题\n\n> 插件自身出错，不归项目卡库；修完删行。\n\n'
        writeFileSync(bugFile, prev + entry + '\n', 'utf8')
        return { ok: true, target: bugFile, text: entry, hint: '记进 _toolbugs.md：这是插件自身问题，只记录，留给插件侧处理；项目工作区的 agent 不用修，不占 inbox。' }
      }
      if (kind === 'cardfix') {
        const cardName = String(args.card || '').replace(/\.md$/, '').trim()
        if (!cardName) throw new Error('kind=cardfix 需要 card（卡名，不带 .md）')
        const cardFile = path.join(projectRoot, '.dsh', 'dsh-heipm', 'procedures', cardName + '.md')
        if (!existsSync(cardFile)) throw new Error('找不到卡：' + cardName)
        const cardText = readFileSync(cardFile, 'utf8')
        const fixLine = '> **待修**：' + note
        const nextText = /^>\s*\*\*待修\*\*/m.test(cardText)
          ? cardText.replace(/^(>\s*\*\*待修\*\*[:：]\s*)(.+)$/m, '$1$2；' + note)
          : cardText.replace(/^(#\s*.+\n)/m, '$1\n' + fixLine + '\n')
        writeFileSync(cardFile, nextText, 'utf8')
        return {
          ok: true, target: cardFile, line: fixLine,
          card: { name: cardName, body: cardText },
          hint: '必须在本轮立即修复，不要等用户说「修复」：直接改写 target 指向的卡片正文，改好后删掉卡头的「待修」行；当前是文件回退模式，没有 proc_card。',
        }
      }
      const file = inboxFile(ctx, exec, args.projectPath)
      mkdirSync(path.dirname(file), { recursive: true })
      const content = existsSync(file) ? readFileSync(file, 'utf8') : INBOX_SEED
      const parsed = parseInbox(content)
      if (parsed.start < 0) throw new Error('inbox 缺少「' + INBOX_HEADING + '」标题，先手动补一行')
      const tip = '本轮结束前必须分流这条新坑，不要等用户提醒：够格（复发 / 代价大 / 可复用流程）→ 按 procedures-writing 处理，并从 _inbox.md 删掉这一行（当前是文件回退模式，没有 proc_card）；不够格 → 保留并说明原因。'
      const duplicated = parsed.items.find(item => item.text.replace(/^-\s*\[\d{4}-\d{2}-\d{2}\]\s*/, '').trim() === note)
      if (duplicated) return { ok: true, duplicate: true, path: file, line: duplicated.line, text: duplicated.text, pending: parsed.items.length, hint: '与已有记录相同；又见一次说明它可能在复发。' + tip }
      /* 措辞不同也可能是同一个坑：强指纹与锚点都对上才合并，只对上强指纹的留给人工看。 */
      const twin = findTwin(parsed.items, note)
      if (twin) {
        const mergedLines = parsed.lines
        const at = twin.item.line - 1
        mergedLines[at] = mergedLines[at].replace(/\s*$/, '') + '（' + date + ' 又见）'
        writeFileSync(file, mergedLines.join('\n'), 'utf8')
        return {
          ok: true, duplicate: true, merged: true, path: file, line: twin.item.line,
          text: mergedLines[at], pending: parsed.items.length,
          hint: '和已有第 ' + twin.item.line + ' 行是同一个坑（共享 ' + twin.strong.slice(0, 3).join(' / ') + '），已并成一条，没有新增行。' + tip,
        }
      }
      const entry = '- [' + date + '] ' + note
      const lines = parsed.lines
      const at = parsed.items.length ? parsed.items[parsed.items.length - 1].line : parsed.start + 1
      lines.splice(at, 0, entry)
      writeFileSync(file, lines.join('\n'), 'utf8')
      const pending = parsed.items.length + 1
      const result = { ok: true, duplicate: false, path: file, line: at + 1, text: entry, pending }
      if (pending > INBOX_MAX) {
        result.hint = '待整理已 ' + pending + ' 条（上限 ' + INBOX_MAX + '）：先把其中几条整理成经验卡、删掉对应行，再继续记。' + tip
      } else {
        result.hint = tip
      }
      return result
    },
  }
  return registerToolSafely(ctx, tool, 'proc_inbox_add')
}

export function registerInboxListTool(ctx, backend) {
  const tool = {
    name: 'proc_inbox_list',
    description: 'Legacy pit-only inbox view with line numbers and a read-only snapshot. Prefer proc_feedback_list for all feedback kinds and stable seq values.',
    parameters: INBOX_LIST_SCHEMA,
    output: { schema: INBOX_LIST_OUTPUT, render: (args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args, exec) {
      if (backend) return backend.listNotes(reportDir(ctx,exec,args.projectPath))
      const file = inboxFile(ctx, exec, args.projectPath)
      if (!existsSync(file)) return { total: 0, path: file, items: [] }
      const parsed = parseInbox(readFileSync(file, 'utf8'))
      return { total: parsed.items.length, path: file, items: parsed.items }
    },
  }
  return registerToolSafely(ctx, tool, 'proc_inbox_list')
}

const FEEDBACK_LIST_SCHEMA = {
  type: 'object',
  properties: {
    projectPath: { type: 'string', description: '项目绝对路径；缺省取当前会话所在工作区；传 "all" 跨所有项目盘点' },
    status: { type: 'string', enum: ['open', 'in_progress', 'resolved', 'dismissed', 'all'], description: '默认 open：全部未办结反馈（含处理中）' },
    kind: { type: 'string', enum: ['all', 'pit', 'cardfix', 'toolbug'], description: '反馈类型；默认 all' },
    plugin: { type: 'string', enum: ['all', 'dsh-heipm', 'other'], description: '仅 kind=toolbug 时有意义：dsh-heipm=本插件工具问题，other=其他插件问题；默认 all' },
    limit: { type: 'integer', description: '最多返回多少条，默认 100，上限 200' },
  },
  additionalProperties: false,
}

export function registerFeedbackListTool(ctx, backend) {
  if (!backend || typeof backend.feedbackList !== 'function') return null
  const tool = {
    name: 'proc_feedback_list',
    description: '统一盘点反馈：默认列本项目未办结的 pit / cardfix / toolbug；传 projectPath:"all" 可跨项目盘点。toolbug 按 plugin 分为 dsh-heipm（本插件）与 other（其他插件），可用 plugin 参数单独筛选。返回稳定 seq、kind、plugin、tool、cardId、cardName、text、createdAt 及来源会话。把 seq 放进 proc_card 的 feedbackSeqs 即可随保存归档（pit 与 cardfix）；toolbug 留给插件侧，在反馈中心标记解决并写修复说明。查重/维护读卡请用 proc_card read 的 maintenance:true。',
    parameters: FEEDBACK_LIST_SCHEMA,
    output: { schema: { type: 'object' }, render: (args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args, exec) {
      const project = String(args.projectPath || '').trim().toLowerCase() === 'all' ? undefined : reportDir(ctx, exec, args.projectPath)
      const status = String(args.status || 'open')
      if (!FEEDBACK_LIST_SCHEMA.properties.status.enum.includes(status)) throw new Error('status 只能是 ' + FEEDBACK_LIST_SCHEMA.properties.status.enum.join(' / '))
      const kind = String(args.kind || 'all')
      if (!FEEDBACK_LIST_SCHEMA.properties.kind.enum.includes(kind)) throw new Error('kind 只能是 ' + FEEDBACK_LIST_SCHEMA.properties.kind.enum.join(' / '))
      const plugin = String(args.plugin || 'all')
      if (!FEEDBACK_LIST_SCHEMA.properties.plugin.enum.includes(plugin)) throw new Error('plugin 只能是 ' + FEEDBACK_LIST_SCHEMA.properties.plugin.enum.join(' / '))
      const limit = Math.max(1, Math.min(Number(args.limit) || 100, 200))
      const listed = backend.feedbackList({ project, status, kind, plugin })
      const items = listed.items.slice(0, limit)
      return {
        total: listed.total,
        shown: items.length,
        counts: listed.counts,
        items,
        hint: listed.total
          ? '归档 pit / cardfix：把对应 seq 放进 proc_card 的 feedbackSeqs（可多个）随本次保存一起提交；toolbug 按 plugin 分为 dsh-heipm / other，留给插件侧在反馈中心标记已解决并写修复说明。卡片维护/查重读卡传 maintenance:true，不进入采用统计。'
          : '当前筛选下没有反馈。',
      }
    },
  }
  return registerToolSafely(ctx, tool, 'proc_feedback_list')
}

// ---- 卡片检索（proc_find） ----
// 只回「卡名 + 触发条件 + 锚点」，不回正文：让"查一下"比"自己试"更便宜。

export const CARD_SKIP = new Set(['_inbox.md', 'INDEX.template.md', 'card-template.md', 'CLASSIFY.md'])

/* 取二级段落的正文：从 `## 名字` 到下一个 `##` 之前。 */
function sectionBody(text, name) {
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex(line => new RegExp('^##\\s*' + name + '\\s*$').test(line))
  if (start < 0) return []
  const body = []
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break
    body.push(line)
  }
  return body
}

/* 流程 / 验券只截前几行：命中时多给这一小截，比让 agent 再读全文便宜。 */
const CARD_FLOW_MAX = 6
const CARD_LINE_MAX = 80

function shortLines(lines, limit) {
  const out = []
  for (const line of lines) {
    const value = line.trim().replace(/^[-*]\s*/, '').replace(/^\d+\.\s*/, '')
    if (!value || value.startsWith('<')) continue
    out.push(value.length > CARD_LINE_MAX ? value.slice(0, CARD_LINE_MAX - 1) + '…' : value)
    if (out.length >= limit) break
  }
  return out
}

export function parseCard(file, text) {
  const head = /^#\s+(.+)$/m.exec(text)
  const trigger = /^>\s*\*\*触发\*\*[:：]\s*(.+)$/m.exec(text)
  const anchorLine = /^>\s*\*\*锚点\*\*[:：]\s*(.+)$/m.exec(text)
  const scriptLine = /^>\s*\*\*脚本\*\*[:：]\s*(.+)$/m.exec(text)
  return {
    name: file.replace(/\.md$/, ''),
    title: head ? head[1].trim() : file.replace(/\.md$/, ''),
    trigger: trigger ? trigger[1].trim() : '',
    anchors: anchorLine ? anchorLine[1].trim() : '',
    flow: shortLines(sectionBody(text, '流程'), CARD_FLOW_MAX),
    checks: shortLines(sectionBody(text, '验券'), CARD_FLOW_MAX),
    script: scriptLine ? scriptLine[1].trim() : '',
  }
}

/* 脚本行形如 `scripts/x.mjs --check`：取出路径，顺手看文件在不在。 */
function scriptInfo(dir, line) {
  const quoted = /\x60([^\x60]+)\x60/.exec(line)
  const file = (quoted ? quoted[1] : line).split(/\s+/)[0]
  const full = path.join(dir, file)
  let exists = false
  try { exists = existsSync(full) } catch {}
  /* file 相对卡库，path 是绝对路径；给全了 agent 就不用再 glob 找一次。 */
  return { file, path: full, exists, hint: line.length > 120 ? line.slice(0, 119) + '…' : line }
}

function chineseFragments(words) {
  const parts = new Set()
  const segmenter = new Intl.Segmenter('zh', {granularity:'word'})
  for (const word of words) {
    if (!/^\p{Script=Han}{3,32}$/u.test(word)) continue
    for (const {segment} of segmenter.segment(word)) {
      if ([...segment].length >= 2 && !words.includes(segment)) parts.add(segment)
      if (parts.size >= 8) return parts
    }
  }
  return parts
}

function cardFileReference(dir, name) {
  if (!name || /[\\/]/.test(name) || name.includes('..')) return null
  const file = path.join(dir, name + '.md')
  if (!existsSync(file)) return null
  try { return { name, body: readFileSync(file, 'utf8'), deleted: false } } catch { return null }
}

export function findCards(dir, keyword, limit = 5, backend, profile = {}, options = {}) {
  const words = [...new Set(String(keyword || '').toLowerCase().split(/[\s,，、]+/).filter(Boolean))]
  if (!words.length) return { total: 0, shown: 0, cards: [], hint: '给一个任务词，例如「拖动」「导出」「截图」' }
  const intent = inferIntent(keyword, options)
  const decisions = new Map()
  const excluded = new Map()
  function rememberExcluded(row, decision) {
    if (decision.mode !== 'exclude' || excluded.has(row.id) || excluded.size >= 20) return
    excluded.set(row.id, { card: row.name, verdict: 'incompatible', reasons: decision.reasons })
  }
  function search(term) {
    return backend.search(term, Infinity).filter(row => {
      if (!decisions.has(row.id)) decisions.set(row.id, eligibility(row.body,profile,keyword))
      const decision = decisions.get(row.id)
      if (decision.mode === 'exclude') { rememberExcluded(row, decision); return false }
      return true
    })
  }
  let files = []
  try {
    files = backend
      ? (backend.search ? search(words.join(' ')) : backend.cards())
      : readdirSync(dir).filter(file => file.endsWith('.md') && !CARD_SKIP.has(file))
  } catch (error) {
    if (backend) throw error
    return { total: 0, shown: 0, cards: [], hint: '卡库目录不存在：先建 procedures/ 或直接做任务' }
  }
  const hits = []
  const seen = new Set()
  let tier = 'exact'
  function collect(file, rare, fragments) {
    let text = ''
    if (!backend) {
      try { text = readFileSync(path.join(dir, file), 'utf8') } catch { return }
    }
    const card = backend ? parseCard(file.name + '.md',file.body) : parseCard(file, text)
    if (backend) card.id = file.id
    const hay = (card.name + ' ' + card.title + ' ' + card.trigger + ' ' + card.anchors).toLowerCase()
    const primary = words.filter(word => hay.includes(word))
    const pieces = fragments?.filter(part => hay.includes(part))
    if (pieces ? !pieces.length : !primary.length) return
    const body = (backend ? file.body : text).toLowerCase()
    const matched = words.filter(word => hay.includes(word) || body.includes(word))
    if (rare && matched.length < 2 && !primary.some(w => rare.has(w))) return
    const score = matched.length * (words.length + 1) + primary.length + (pieces?.length ?? 0)
    const raw = backend ? file.body : text
    const decision = decisions.get(card.id) ?? eligibility(raw,profile,keyword)
    if (decision.mode === 'exclude') {
      if (backend) rememberExcluded({ id: file.id ?? file.name, name: file.name }, decision)
      return
    }
    if (seen.has(card.id ?? card.name)) return
    seen.add(card.id ?? card.name)
    const type = cardType(parseCardMarkdown(raw).meta).primaryType ?? null
    hits.push({ ...card, raw, decision, tier, matched, pieces, score, type, weight:backend?.weight?.(file) ?? 0 })
  }
  for (const file of files) collect(file)
  const usable = () => hits.some(h => h.decision.mode === 'steps')
  const frequency = rows => rows.filter(r => decisions.get(r.id).mode === 'steps').length || rows.length
  if (!usable() && words.length > 1 && backend?.search) {
    tier = 'partial'
    const candidates = new Map()
    const rare = new Set()
    for (const word of words) {
      const rows = search(word)
      if (word.length >= 3 && frequency(rows) <= 3) rare.add(word)
      for (const row of rows) candidates.set(row.id,row)
    }
    for (const file of candidates.values()) collect(file,rare)
  }
  if (!usable() && backend?.search) {
    tier = 'fragment'
    const candidates = new Map()
    for (const part of chineseFragments(words)) {
      const rows = search(part)
      if (frequency(rows) > 3) continue
      for (const row of rows) {
        if (!candidates.has(row.id)) candidates.set(row.id,{row,parts:[]})
        candidates.get(row.id).parts.push(part)
      }
    }
    for (const {row,parts} of candidates.values()) collect(row,null,parts)
  }
  const best = hits[0]?.tier
  const ready = usable()
  const preferred = intent.preferredTypes
  const intentRank = hit => preferred.length ? (preferred.indexOf(hit.type) < 0 ? preferred.length : preferred.indexOf(hit.type)) : 0
  const ranked = hits.filter(h => h.tier === best || h.decision.mode === 'steps')
  ranked.sort((a,b) => Number(b.decision.mode==='steps') - Number(a.decision.mode==='steps') ||
    intentRank(a) - intentRank(b) ||
    b.score - a.score || b.weight - a.weight || a.name.length - b.name.length)
  const file = eventsFile(dir)
  const cards = ranked.slice(0, limit).map(hit => {
    const { applicability, ...classification } = cardSummary(hit.raw)
    const reasons = [...new Set([...(applicability.reasons ?? []), ...(hit.decision.reasons ?? [])])]
    applicability.verdict = hit.decision.verdict
    if (reasons.length) {
      applicability.reasons = reasons
      applicability.status = 'needs-review'
    }
    const card = { card: hit.name, ...classification, applicability, mode: hit.decision.mode }
    if (preferred.length) {
      const rank = preferred.indexOf(hit.type)
      card.recommendation = rank >= 0
        ? `按用途优先：${intent.label} · ${hit.type}卡（信号：${intent.signals.join('、')}）`
        : `按关键词相关性：未命中优先卡型 ${preferred.join(' > ')}`
    }
    if (hit.decision.missingPrerequisites?.length) card.missingPrerequisites = hit.decision.missingPrerequisites
    if (hit.pieces) card.fragments = hit.pieces
    if (hit.tier !== 'exact') {
      card.matched = hit.matched
      card.missing = words.filter(word => !hit.matched.includes(word))
    }
    if (hit.decision.mode !== 'steps') return card
    if (hit.flow.length) card.flow = hit.flow
    if (hit.checks.length) card.checks = hit.checks
    /* 声明了脚本才带字段；exists=false 说明卡和脚本已经脱节。 */
    if (hit.script) card.script = backend ? backend.script(hit.script,dir) : scriptInfo(dir, hit.script)
    card.verdict = (backend ? backend.health(hit.id,hit.name) : cardHealth(file, hit.name)).verdict
    const rawRefs = parseReferences(parseCardMarkdown(hit.raw).meta)
    if (rawRefs.length) {
      const references = expandReferences({
        source: hit.name, refs: rawRefs,
        resolve: name => backend?.reference ? backend.reference(name) : cardFileReference(dir, name),
        context: {
          query: keyword, signals: intent.signals,
          error: intent.key === 'troubleshoot' || options.stage === 'error',
          stageError: options.stage === 'error',
          verify: intent.key === 'verify' || options.stage === 'test',
          stageTest: options.stage === 'test',
          limit: 6,
        },
      })
      if (references.length) card.references = references
    }
    return card
  })
  const hasFlow = cards.some(card => Array.isArray(card.flow))
  const blocked = [...excluded.values()].slice(0, limit)
  const hasPreferred = preferred.length > 0 && cards.some(card => preferred.includes(card.primaryType))
  const intentHint = intent.key === 'maintenance'
    ? '维护检索：不按用途加权，不计命中或待确认。'
    : intent.key === 'unknown'
      ? `意图不明确：${intent.clarify} 可先问用户，再补充短 tag 重查；本次按关键词相关性。`
      : `意图：${intent.label}（优先 ${preferred.join(' > ')}；信号：${intent.signals.join('、')}）${preferred.length && cards.length && !hasPreferred ? '；未命中优先卡型，已回退关键词相关性' : ''}。`
  const baseHint = !ranked.length ? (blocked.length ? '没有适用于当前环境的候选；excluded 列出的卡与该环境不兼容，仅列卡名与原因，不可执行。换用更多、更短的 tag 重查。' : '未命中：换用更多、更短的 tag（动作词/对象词/报错词/命令名/别名，数量不限）或拆开后重查一次，别用整句或占位符；不代表库中没有相关卡。')
    : (cards[0]?.fragments ? '自动拆词补查，仅为低置信度候选，先核对适用范围。' : ranked[0].tier==='partial' ? '部分匹配，先核对适用范围。' : '')
      + (!ready ? '没有适用于当前环境的可靠候选，仅列待核对摘要。' : '')
      + (blocked.length ? 'incompatible 的卡已隐藏，只列卡名与原因，不给步骤。' : '')
      + (cards.some(c=>c.verdict && c.verdict!=='ok') ? '可疑卡先核对前提，不直接执行。' : '')
      + (hasFlow ? '命中带 flow / checks 的适用卡必须核对并照做；不采用用 proc_report skip 写原因。' : '按需读取相关卡。')
      + '实际采用后再调 proc_report。'
  return {
    total: ranked.length,
    shown: cards.length,
    cards,
    ...(blocked.length ? { excluded: blocked } : {}),
    intent: { key:intent.key, label:intent.label, preferredTypes:preferred, signals:intent.signals, ...(intent.clarify ? { clarify:intent.clarify } : {}) },
    hint: baseHint + ' ' + intentHint,
  }
}

const FIND_SCHEMA = {
  type: 'object',
  properties: {
    targetPath: { type:'string', description:'目标工程目录或文件，限工作区内；多栈仓库请指定' },
    keyword: { type: 'string', description: '任务词：多个短 tag，空格分隔，不限制数量（动作词 / 对象词 / 报错词 / 命令名 / 别名；命中类型越多越相关）；别写整句或带 <> 的占位符' },
    limit: { type: 'number', description: '最多返回几张，默认 5，上限 20' },
    projectPath: { type: 'string', description: '项目绝对路径；缺省取当前会话所在工作区' },
    maintenance: { type: 'boolean', description: '纯审计、查重、补分类等维护检索传 true；不记命中、采用统计或待确认，也无需 proc_report。' },
    stage: { type: 'string', enum: ['requirements','implementation','test','error'], description: '可选当前阶段；keyword 无明显意图时用于选择优先卡型。' },
  },
  required: ['keyword'],
  additionalProperties: false,
}

export function searchProfile(ctx, agent, project, target, step) {
  const profile = projectProfile(project,target)
  let tools = []
  try {
    const available = step?.declarations ?? (agent && ctx.get?.('tools')?.getAll(agent)) ?? []
    tools = available.map(t=>t.name.toLowerCase()).sort()
  } catch { /* unavailable root */ }
  return {...profile, tools}
}

export function registerFindTool(ctx, backend) {
  if (!ctx || !ctx.tools || typeof ctx.tools.register !== 'function') return null
  const tool = {
    name: 'proc_find',
    description: '每一轮用户消息开工前先查当前阶段的经验，没有例外。需求核对、代码实现、测试或实机验证前主动查；新阻塞或反复失败时在重试前查现象词；同阶段同题复用。适用性三态看 applicability.verdict：applicable=steps 可执行；unknown=summary 仅摘要待核对；incompatible 不出现在 cards，只在 excluded 列卡名与原因。'
      + 'keyword 用多个短 tag（动作词/对象词/报错词/命令名/别名，空格分隔，不限制数量；命中类型越多越相关），别写整句或占位符。返回候选摘要，不含全文；零候选时自动尝试中文拆词，fragments 为低置信度片段。纯维护任务传 maintenance:true，不计入采用或待确认。'
      + '按关键词意图（故障排查/验证验收/规则约束/说明问答/操作流程）在适用性过滤后把对应主类型排在前面；意图不明显时可传 stage（requirements/implementation/test/error），仍不明则返回 clarify 追问提示。intent 与 recommendation 说明排序原因；结果只是参考资料，不授予发布、推送或修改权限。',
    parameters: FIND_SCHEMA,
    output: { schema: { type: 'object' }, render: (args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args, exec) {
      const keyword = String(args.keyword || '').trim()
      if (!keyword) throw new Error('proc_find 需要 keyword（任务词）')
      const project = reportDir(ctx, exec, args.projectPath)
      const dir = path.join(project, '.dsh', 'dsh-heipm', 'procedures')
      const limit = Math.max(1, Math.min(Number(args.limit) || 5, 20))
      const profile = searchProfile(ctx,exec?.agent,project,args.targetPath,exec?.toolStep)
      const options = { stage: typeof args.stage === 'string' ? args.stage : undefined, maintenance: args.maintenance === true }
      const load = () => findCards(dir, keyword, limit, backend,profile,options)
      const cacheProfile = {...profile, intentStage: options.stage ?? null, maintenance: options.maintenance}
      return backend?.retrieve ? backend.retrieve(project,exec,keyword,limit,load,cacheProfile) : load()
    },
  }
  let off = null
  try {
    off = ctx.tools.register(tool)
  } catch (error) {
    const message = error && error.message ? error.message : String(error)
    try {
      const dir = path.join(os.homedir(), '.dsh', 'dsh-heipm')
      appendFileSync(path.join(dir, 'boot.log'), new Date().toISOString() + ' [find-register-failed] ' + message + '\n')
    } catch {}
    return null
  }
  return typeof off === 'function' ? off : null
}
