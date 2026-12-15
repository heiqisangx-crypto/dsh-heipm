/**
 * 思考语言子插件：往系统提示词补一条「用中文思考」的要求。
 * 默认关闭，只有 profile 的 cordis.patch.yml 把本条目打开才生效；没有可配项。
 *
 * 两个通道同时注册：
 *   section  —— 普通提示词段落（order 10300，排在 deployment persona 之后）；
 *   context  —— required 运行时上下文，写在提示词最末尾。
 * 有些预设（如极简模式）用 complete 固定提示词，会把所有 section 压掉，
 * 但 required 的 context 仍会渲染，所以这条要求不会丢。
 * 另外每轮第一步再追加一条短提醒：长会话里系统提示会被开头的内容稀释，模型容易
 * 漂回英文思考，靠每轮末尾的提醒把它拉回来。
 *
 * 本插件保证 apply 永不抛错：任何一个通道注册失败都只跳过它，
 * 绝不让子插件把整个 DSH 的启动拖垮。
 *
 * 文本来自 dsh-thinking-language（MIT，Copyright (c) liangzz1998）：
 * https://github.com/liangzz1998/dsh-thinking-language
 */

import { randomUUID } from 'node:crypto'

export const name = 'heipm-thinking'
export const inject = ['systemPrompt']

const SECTION_NAME = 'heipm:thinking-language'
const CONTEXT_NAME = 'heipm:thinking-language'
const SECTION_ORDER = 10300
/* context 渲染在全部 section 之后，排在最后更显眼。 */
const CONTEXT_ORDER = 9900

const LANGUAGE_TEXT = [
  '始终使用简体中文进行内部思考与推理：你的 reasoning（思考过程）、分析、计划、反思和内心独白都必须全程用简体中文书写，不要用英文写思考句子（代码、命令、路径和专有名词可保留原文）。',
  '回复语言跟随用户使用的语言，除非用户明确要求其他语言。',
].join('\n')

const REMINDER_TEXT = '（思考语言提醒：本轮 reasoning 必须全程使用简体中文，不得用英文写思考过程。）'

/** 安全注册：注册器缺失或抛错都不外溢。 */
function register(ctx, label, run) {
  try {
    if (typeof ctx.effect === 'function') {
      ctx.effect(run, label)
      return true
    }
    run()
    return true
  } catch {
    return false
  }
}

export function apply(ctx) {
  register(ctx, 'heipm-thinking: section', () => ctx.systemPrompt.section({
    name: SECTION_NAME,
    order: SECTION_ORDER,
    text: LANGUAGE_TEXT,
    interpolate: false,
  }))

  /* context() 只在较新的 DSH 上有；缺了就让 section 独立生效。 */
  if (typeof ctx.systemPrompt.context === 'function') {
    register(ctx, 'heipm-thinking: context', () => ctx.systemPrompt.context({
      name: CONTEXT_NAME,
      order: CONTEXT_ORDER,
      required: true,
      text: LANGUAGE_TEXT,
      interpolate: false,
    }))
  }

  /* 每轮第一步追加一次短提醒，同一轮不重复；宿主没有事件总线就跳过。 */
  if (typeof ctx.on === 'function') {
    register(ctx, 'heipm-thinking: reminder', () => {
      const seen = new Map()
      return ctx.on('agent/pre-step', async (payload, next) => {
        const decision = await next()
        if (decision.kind !== 'enter' || !decision.messages?.length) return decision
        try {
          const id = payload?.agent?.id
          if (!id || seen.get(String(id)) === payload.turn) return decision
          seen.set(String(id), payload.turn)
          return {
            ...decision,
            messages: [...decision.messages, {
              id: randomUUID(),
              role: 'user',
              content: [{ type: 'text', text: REMINDER_TEXT }],
              source: { kind: 'heipm-thinking', form: 'snapshot', sections: [{ name: 'reminder', text: REMINDER_TEXT }] },
            }],
          }
        } catch {
          return decision
        }
      }, { prepend: true })
    })
  }
}
