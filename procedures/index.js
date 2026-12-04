import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { registerCommands } from './tools.js'

export const name = 'heipm-procedures'
export const inject = ['systemPrompt', 'commands']

const SECTION_NAME = 'heipm:procedures'
const SECTION_ORDER = 9000
const PROCEDURE_TEXT = readFileSync(new URL('./prompt.md', import.meta.url), 'utf8').trim()

const SERVICE_NAME = 'heipmProcedures'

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
    }, 'heipm-procedures: marker')
  }
}
