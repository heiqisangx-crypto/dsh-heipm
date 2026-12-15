import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerCommands, reportDir } from './tools.js'
import { openStore } from './store.js'
import { createBackend } from './backend.js'
import { observeUsage } from './observe.js'
import { checkReadiness } from './readiness.js'
import { observeShadow } from './shadow.js'
import { createHandoff } from './handoff.js'
import { observeErrors } from './correction.js'
import { createMetrics, observeMetrics } from './metrics.js'
import { observationSummary } from './observation.js'

export const name = 'heipm-procedures'
export const inject = ['systemPrompt', 'commands', 'skills']

const SECTION_NAME = 'heipm:procedures'
const SECTION_ORDER = 9000
const PROCEDURE_TEXT = readFileSync(new URL('./compact.md', import.meta.url), 'utf8').trim()

const SERVICE_NAME = 'heipmProcedures'

const SKILL_PATH = fileURLToPath(new URL('./', import.meta.url)).replace(/[\\/]$/, '')
const SKILL_DOC = readFileSync(new URL('./SKILL.md', import.meta.url), 'utf8')

/** 照 quest-list 的约定解析 YAML 头。 */
function parseSkillDocument(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
  if (!match) return { meta: {}, content: text.trim() }
  const meta = {}
  for (const line of match[1].split(/\r?\n/)) {
    const entry = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line.trim())
    if (!entry) continue
    meta[entry[1]] = entry[2].replace(/^["']|["']$/g, '').trim()
  }
  return { meta, content: text.slice(match[0].length).trim() }
}

const PARSED_SKILL = parseSkillDocument(SKILL_DOC)

/** 启动追踪：看 ~/.dsh/dsh-heipm/boot.log 确认子插件到底加载没有。 */
function trace(line) {
  try {
    const dir = path.join(os.homedir(), '.dsh', 'dsh-heipm')
    mkdirSync(dir, { recursive: true })
    appendFileSync(path.join(dir, 'boot.log'), new Date().toISOString() + ' [procedures] ' + line + '\n')
  } catch {}
}

export function apply(ctx, config = {}) {
  trace('apply')
  const enabled = (config.storage ?? process.env.HEIPM_PROCEDURES_STORAGE ?? 'sqlite') === 'sqlite'
  try { trace('readiness: '+checkReadiness()) }
  catch (error) {
    trace('readiness failed: '+error.message)
    if (enabled) throw error
  }
  let backend = null, metrics = null, store = null
  if (enabled) {
    if (typeof ctx.effect !== 'function') throw new Error('Missing database lifecycle')
    const db = openStore()
    store = db
    try {
      backend = createBackend(db)
      if (typeof ctx.on === 'function') observeUsage(ctx,backend)
      if (typeof ctx.on === 'function') {
        metrics = createMetrics(db)
        observeMetrics(ctx,metrics)
        observeErrors(ctx,(agent,kind,data)=>backend.ledger.event(reportDir(ctx,{agent}),
          {agent:{id:agent},name:'correction',callId:`correction:${kind}:${data.category}:${data.field}:${data.recurrence}`},
          kind,{outcome:String(data.recurrence),reason:`${data.tool}:${data.category}:${data.field}`}),config.corrections === true)
      }
      if (typeof ctx.on === 'function' && config.injection !== false) {
        let handoff=null
        try { handoff=createHandoff(ctx,backend) } catch {}
        const logShadow = config.shadowLogging === true
        observeShadow(ctx,backend,(agent,kind,data)=>{
          if (!logShadow) return
          return backend.ledger.event(reportDir(ctx,{agent}),
          {agent,callId:`shadow:${data.stage}:${data.keys.join(',')}`,name:'shadow'},kind,
          {outcome:String(data.count),steps:data.bytes,reason:data.keys.join(',')})
        },
          {enabled:config.injection === true,handoff})
      }
      ctx.effect(() => () => db.close(), 'heipm-procedures: sqlite')
    } catch (error) { db.close(); throw error }
  }
  ctx.provide(SERVICE_NAME, { section: SECTION_NAME, backend, metrics,
    observation: store ? project => observationSummary(store, project) : null })
  // skills 服务可能缺失：拿不到就跳过，不能拖垮整段 prompt 注入。
  let disposeSkill = null
  try {
    disposeSkill = ctx.skills.register({
      name: PARSED_SKILL.meta.name,
      description: PARSED_SKILL.meta.description,
      whenToUse: PARSED_SKILL.meta.whenToUse,
      content: PARSED_SKILL.content,
      source: 'runtime',
      resourceBase: { kind: 'directory', path: SKILL_PATH },
    })
  } catch {}
  ctx.systemPrompt.section({
    name: SECTION_NAME,
    order: SECTION_ORDER,
    text: PROCEDURE_TEXT,
    interpolate: false,
  })
  registerCommands(ctx.commands, ctx, backend)
  if (backend) ctx.commands.register({
    name:'proc-accept',description:'明确验收并复盘当前工作单元；可指定任务或需求编号',
    input:{hint:'confirm [r1-i1 | r1 | session]'},
    handler:async invocation=>{
      const match = /^confirm(?:\s+(r\d+(?:-i\d+)?|session))?$/.exec(String(invocation.rawInput ?? '').trim())
      const session = invocation.agent?.id
      if (!match || !session) return {kind:'error',text:'未触发：仅在明确验收后使用 /proc-accept confirm。'}
      const project = reportDir(ctx,invocation)
      const target = match[1]
      const unit = !target ? backend.ledger.scope(project,String(session)).unit : target==='session' ? 'session:'+session : (target.includes('-')?'task:':'requirement:')+target
      const outcome = backend.accept(project,unit,'explicit-command')
      return {kind:'success',text:outcome.repeated ? '已复盘，未重复执行。' : '已完成验收复盘。'}
    },
  })
  // 子插件作用域拿不到 tools 服务（实测注册静默失败），改由主插件按标记挂载。
  globalThis.__heipmProcedures = { count: (globalThis.__heipmProcedures?.count || 0) + 1 }
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {
      const current = globalThis.__heipmProcedures
      if (current && typeof current === 'object') current.count = Math.max(0, current.count - 1)
      if (typeof disposeSkill === 'function') disposeSkill()
    }, 'heipm-procedures: marker')
  }
}
