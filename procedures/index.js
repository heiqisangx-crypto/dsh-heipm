import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerCommands } from './tools.js'

export const name = 'heipm-procedures'
export const inject = ['systemPrompt', 'commands', 'skills']

const SECTION_NAME = 'heipm:procedures'
const SECTION_ORDER = 9000
const PROCEDURE_TEXT = readFileSync(new URL('./prompt.md', import.meta.url), 'utf8').trim()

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

export function apply(ctx) {
  trace('apply')
  ctx.provide(SERVICE_NAME, { section: SECTION_NAME })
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
  registerCommands(ctx.commands, ctx)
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
