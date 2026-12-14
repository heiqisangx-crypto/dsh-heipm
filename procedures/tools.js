import path from 'node:path'
import os from 'node:os'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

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

  return PROCEDURE_COMMANDS.map(entry => commands.register({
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

const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    card: { type: 'string', description: '卡名（文件名，不带 .md）' },
    result: { type: 'string', enum: REPORT_RESULTS, description: 'success=照卡解决；fail=照卡没解决；worse=照卡后问题变大' },
    reason: { type: 'string', description: '失败或变差时必填：缺什么、为什么没成' },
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
    card: { type: 'string' },
    result: { type: 'string' },
    health: { type: 'object' },
    hint: { type: 'string' },
    baseline: { type: 'number' },
    actual: { type: 'number' },
    delta: { type: 'number' },
    baselineUpdated: { type: 'object' },
  },
}

export function registerReportTool(ctx, backend) {
  if (!ctx || !ctx.tools || typeof ctx.tools.register !== 'function') return null
  const tool = {
    name: 'proc_report',
    description: 'Record how a procedure card worked out: success / fail / worse. '
      + 'Call it whenever you followed a card, and ALWAYS when the card did not work — '
      + 'reports feed the suspect flag so the next agent does not copy a broken card.',
    parameters: REPORT_SCHEMA,
    output: { schema: REPORT_OUTPUT, render: (args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }] },
    async execute(args, exec) {
      const card = String(args.card || '').replace(/\.md$/, '').trim()
      if (!card) throw new Error('proc_report 需要 card（卡名，不带 .md）')
      const result = String(args.result || '').trim()
      if (!REPORT_RESULTS.includes(result)) throw new Error('proc_report 的 result 只能是 ' + REPORT_RESULTS.join(' / '))
      const reason = String(args.reason || '').trim()
      if (result !== 'success' && !reason) throw new Error('失败或变差时必须写 reason：缺什么、为什么没成')
      const project = reportDir(ctx, exec, args.projectPath)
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
      const actual = Number.isFinite(Number(args.steps)) ? Number(args.steps) : null
      const delta = baseline !== null && actual !== null ? actual - baseline : null
      const file = recordReport(dir, {
        date: new Date().toISOString().slice(0, 10),
        card,
        project: path.basename(project),
        session: exec && exec.agent && exec.agent.id ? String(exec.agent.id) : '',
        result,
        steps: Number.isFinite(Number(args.steps)) ? Number(args.steps) : null,
        perfect: args.perfect === true,
        reason,
        note: '',
      })
      /* 成功且比基线快：直接把卡里的首发步数改掉，不指望 agent 回头动手。 */
      let baselineUpdated = null
      if (result === 'success' && baseline !== null && actual !== null && actual > 0 && actual < baseline) {
        try {
          const cardFile = path.join(dir, card + '.md')
          const before = readFileSync(cardFile, 'utf8')
          const after = before.replace(/^(>\s*\*\*首发步数\*\*[:：]\s*)\d+/m, '$1' + actual)
          if (after !== before) {
            writeFileSync(cardFile, after, 'utf8')
            baselineUpdated = { from: baseline, to: actual }
          }
        } catch {}
      }
      const health = cardHealth(file, card)
      return reportResult({card, result, health, baseline, actual, delta, baselineUpdated})
    },
  }
  function reportResult({card, result, health, baseline, actual, delta, baselineUpdated}) {
      let hint = health.verdict === 'suspect'
        ? '这张卡最近连续失败 ' + health.streak + ' 次，已标为疑似失效：下个 agent 别再照抄，先把它修好。'
        : (health.verdict === 'worse' ? '这张卡最近让问题变大过，照做前先确认前提还成立。' : '')
      if (delta !== null && baseline > 0 && actual > Math.round(baseline * 1.5)) {
        hint = (hint ? hint + ' ' : '')
          + '本次走了 ' + actual + ' 步，卡里基线是 ' + baseline + ' 步（多 ' + delta + '）。'
          + '照卡却绕了远路，说明卡漏了关键一步：把多出来的那段记下来（proc_inbox_add 或直接补卡），否则下个人还会绕。'
      }
      if (baselineUpdated) {
        hint = (hint ? hint + ' ' : '')
          + '已把卡里「首发步数」从 ' + baselineUpdated.from + ' 改成 ' + baselineUpdated.to + '（这次更快），不用你再动手。'
      }
      /* 输出 schema 是严格类型：null 会被宿主判成 invalid output，没值就别带字段。 */
      const out = { ok: true, card, result, health, hint }
      if (baseline !== null && baseline !== undefined) out.baseline = baseline
      if (actual !== null && actual !== undefined) out.actual = actual
      if (delta !== null && delta !== undefined) out.delta = delta
      if (baselineUpdated) out.baselineUpdated = baselineUpdated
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
    kind: { type: 'string', enum: ['pit', 'cardfix', 'toolbug'], description: 'pit=新坑（默认，进 _inbox.md）；cardfix=现有卡要补/改（要传 card，写进卡的「待修」行）；toolbug=插件工具自身出错（进 _toolbugs.md）' },
    card: { type: 'string', description: 'kind=cardfix 时的卡名（不带 .md）' },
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
    pending: { type: 'number' },
    merged: { type: 'boolean' },
    target: { type: 'string' },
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
    description: 'Append one line to the procedures inbox (_inbox.md, section "## 待整理"). Call it the moment you hit a pitfall — before the memory fades. Idempotent: the same note twice does not duplicate.',
    parameters: INBOX_ADD_SCHEMA,
    output: { schema: INBOX_ADD_OUTPUT, render: (args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }] },
    async execute(args, exec) {
      const note = String(args.note || '').replace(/^\s*[-*]\s+/, '').replace(/\s+/g, ' ').trim()
      if (!note) throw new Error('proc_inbox_add 需要 note（一行笔记）')
      const date = String(args.date || '').trim() || new Date().toISOString().slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date 必须是 YYYY-MM-DD')
      const kind = String(args.kind || 'pit').trim()
      const projectRoot = reportDir(ctx, exec, args.projectPath)
      if (backend) return backend.addNote({project:projectRoot,note,date,kind,card:args.card})
      /* 三种出口：新坑进 inbox，卡待修进卡的「待修」行，工具 bug 进 _toolbugs.md。 */
      if (kind === 'toolbug') {
        const bugFile = path.join(projectRoot, '.dsh', 'dsh-heipm', '_toolbugs.md')
        mkdirSync(path.dirname(bugFile), { recursive: true })
        const entry = '- [' + date + '] ' + note
        const prev = existsSync(bugFile)
          ? readFileSync(bugFile, 'utf8').replace(/\s*$/, '\n')
          : '# 工具问题\n\n> 插件自身出错，不归项目卡库；修完删行。\n\n'
        writeFileSync(bugFile, prev + entry + '\n', 'utf8')
        return { ok: true, target: bugFile, text: entry, hint: '记进 _toolbugs.md：这是工具问题，不占 inbox。' }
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
        return { ok: true, target: cardFile, line: fixLine, hint: '已写进卡头的「待修」行；改完卡把这一行删掉。' }
      }
      const file = inboxFile(ctx, exec, args.projectPath)
      mkdirSync(path.dirname(file), { recursive: true })
      const content = existsSync(file) ? readFileSync(file, 'utf8') : INBOX_SEED
      const parsed = parseInbox(content)
      if (parsed.start < 0) throw new Error('inbox 缺少「' + INBOX_HEADING + '」标题，先手动补一行')
      const duplicated = parsed.items.find(item => item.text.replace(/^-\s*\[\d{4}-\d{2}-\d{2}\]\s*/, '').trim() === note)
      if (duplicated) return { ok: true, duplicate: true, path: file, line: duplicated.line, text: duplicated.text, pending: parsed.items.length }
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
          hint: '和已有第 ' + twin.item.line + ' 行是同一个坑（共享 ' + twin.strong.slice(0, 3).join(' / ') + '），已并成一条，没有新增行。',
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
        result.hint = '待整理已 ' + pending + ' 条（上限 ' + INBOX_MAX + '）：先把其中几条整理成经验卡、删掉对应行，再继续记。'
      }
      return result
    },
  }
  return registerToolSafely(ctx, tool, 'proc_inbox_add')
}

export function registerInboxListTool(ctx, backend) {
  const tool = {
    name: 'proc_inbox_list',
    description: 'List pending pitfall notes from the procedures inbox (_inbox.md, section "## 待整理") with their real file line numbers.',
    parameters: INBOX_LIST_SCHEMA,
    output: { schema: INBOX_LIST_OUTPUT, render: (args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }] },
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

export function findCards(dir, keyword, limit = 5, backend) {
  const words = String(keyword || '').toLowerCase().split(/[\s,，、]+/).filter(Boolean)
  if (!words.length) return { total: 0, shown: 0, cards: [], hint: '给一个任务词，例如「拖动」「导出」「截图」' }
  let files = []
  try {
    files = backend
      ? (backend.search ? backend.search(keyword) : backend.cards())
      : readdirSync(dir).filter(file => file.endsWith('.md') && !CARD_SKIP.has(file))
  } catch (error) {
    if (backend) throw error
    return { total: 0, shown: 0, cards: [], hint: '卡库目录不存在：先建 procedures/ 或直接做任务' }
  }
  const hits = []
  for (const file of files) {
    let text = ''
    if (!backend) {
      try { text = readFileSync(path.join(dir, file), 'utf8') } catch { continue }
    }
    const card = backend ? parseCard(file.name + '.md',file.body) : parseCard(file, text)
    if (backend) card.id = file.id
    const hay = (card.name + ' ' + card.title + ' ' + card.trigger + ' ' + card.anchors).toLowerCase()
    let score = 0
    for (const word of words) if (hay.includes(word)) score++
    if (score > 0) hits.push({ ...card, score, weight:backend?.weight?.(file) ?? 0 })
  }
  hits.sort((a, b) => b.score - a.score || b.weight - a.weight || a.name.length - b.name.length)
  const file = eventsFile(dir)
  const cards = hits.slice(0, limit).map(hit => {
    const card = { card: hit.name, trigger: hit.trigger, anchors: hit.anchors }
    /* 有流程/验券才带字段：老卡不受影响，命中体积也不会涨。 */
    if (hit.flow.length) card.flow = hit.flow
    if (hit.checks.length) card.checks = hit.checks
    /* 声明了脚本才带字段；exists=false 说明卡和脚本已经脱节。 */
    if (hit.script) card.script = backend ? backend.script(hit.script,dir) : scriptInfo(dir, hit.script)
    card.verdict = (backend ? backend.health(hit.id,hit.name) : cardHealth(file, hit.name)).verdict
    return card
  })
  const hasFlow = cards.some(card => Array.isArray(card.flow))
  return {
    total: hits.length,
    shown: cards.length,
    cards,
    hint: cards.some(c=>c.verdict!=='ok') ? '可疑卡先核对前提，不直接执行。' : hits.length
      ? (hasFlow
        ? '照着 flow 一步步做，checks 全过再调 proc_report 记结果'
        : '命中就挑一张打开照做；做完调 proc_report 记结果')
      : '卡库没覆盖这个词：自己解决，收尾把新坑整理成卡',
  }
}

const FIND_SCHEMA = {
  type: 'object',
  properties: {
    keyword: { type: 'string', description: '任务词，空格分隔多个（功能名 / 报错词 / 包名 / 现象词）' },
    limit: { type: 'number', description: '最多返回几张，默认 5，上限 20' },
    projectPath: { type: 'string', description: '项目绝对路径；缺省取当前会话所在工作区' },
  },
  required: ['keyword'],
  additionalProperties: false,
}

export function registerFindTool(ctx, backend) {
  if (!ctx || !ctx.tools || typeof ctx.tools.register !== 'function') return null
  const tool = {
    name: 'proc_find',
    description: 'Find procedure cards by task words. Returns only card name + trigger + anchors (never the full text), '
      + 'Use for specific development issues, not casual conversation. Reuse results until the issue changes or recurs.',
    parameters: FIND_SCHEMA,
    output: { schema: { type: 'object' }, render: (args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }] },
    async execute(args, exec) {
      const keyword = String(args.keyword || '').trim()
      if (!keyword) throw new Error('proc_find 需要 keyword（任务词）')
      const project = reportDir(ctx, exec, args.projectPath)
      const dir = path.join(project, '.dsh', 'dsh-heipm', 'procedures')
      const limit = Math.max(1, Math.min(Number(args.limit) || 5, 20))
      const load = () => findCards(dir, keyword, limit, backend)
      return backend?.retrieve ? backend.retrieve(project,exec,keyword,limit,load) : load()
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
