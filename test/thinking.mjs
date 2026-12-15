import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apply, inject, name } from '../thinking/index.js'

const TEXT = [
  '始终使用简体中文进行内部思考与推理：你的 reasoning（思考过程）、分析、计划、反思和内心独白都必须全程用简体中文书写，不要用英文写思考句子（代码、命令、路径和专有名词可保留原文）。',
  '回复语言跟随用户使用的语言，除非用户明确要求其他语言。',
].join('\n')

/** 造一个只会记录调用的 ctx。 */
function makeCtx(overrides = {}) {
  const sections = []
  const contexts = []
  const base = {
    effect: run => { const dispose = run(); return typeof dispose === 'function' ? dispose : () => {} },
    systemPrompt: {
      section: section => { sections.push(section); return () => {} },
      context: context => { contexts.push(context); return () => {} },
    },
    ...overrides,
  }
  return { ctx: base, sections, contexts }
}

/* 1. 正常路径：两个通道都注册、文案逐字一致。 */
{
  const { ctx, sections, contexts } = makeCtx()
  apply(ctx)
  assert.equal(name, 'heipm-thinking')
  assert.deepEqual(inject, ['systemPrompt'])

  assert.equal(sections.length, 1)
  assert.equal(sections[0].name, 'heipm:thinking-language')
  assert.equal(sections[0].order, 10300)
  assert.equal(sections[0].interpolate, false)
  assert.equal(sections[0].text, TEXT)

  assert.equal(contexts.length, 1)
  assert.equal(contexts[0].name, 'heipm:thinking-language')
  assert.equal(contexts[0].required, true)
  assert.equal(contexts[0].interpolate, false)
  assert.equal(contexts[0].text, TEXT)
}
console.log('ok   section and required context carry the exact prompt text')

/* 2. logger 的各种样子都不得抛错（曾因 ctx.logger.info 把 DSH 卡死）。 */
for (const logger of [undefined, {}, { info: 'not a function' }, { info: () => { throw new Error('boom') } }]) {
  const { ctx } = makeCtx({ logger })
  assert.doesNotThrow(() => apply(ctx), `apply must survive logger=${JSON.stringify(logger)}`)
}
console.log('ok   a missing or broken logger never throws')

/* 3. 旧版 DSH 没有 systemPrompt.context：section 仍注册。 */
{
  const { ctx, sections } = makeCtx()
  delete ctx.systemPrompt.context
  apply(ctx)
  assert.equal(sections.length, 1, 'the section still registers without context()')
}
console.log('ok   a host without systemPrompt.context still gets the section')

/* 4. 注册器本身抛错：apply 仍不抛。 */
{
  const { ctx } = makeCtx()
  ctx.systemPrompt = {
    section: () => { throw new Error('registry down') },
    context: () => { throw new Error('registry down') },
  }
  assert.doesNotThrow(() => apply(ctx))
}
console.log('ok   a throwing registry does not take the plugin (or DSH) down')

/* 5. 没有 ctx.effect 的宿主：直接执行注册。 */
{
  const sections = []
  const ctx = { systemPrompt: { section: section => { sections.push(section) } } }
  assert.doesNotThrow(() => apply(ctx))
  assert.equal(sections.length, 1)
}
console.log('ok   a host without ctx.effect is still handled')

/* 6. 默认关闭：patch 里必须带上 disabled: true。 */
const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
assert.match(patch, /- id: dsh-heipm-thinking\n\s+name: 'dsh-heipm\/thinking'\n\s+disabled: true/)

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
assert.equal(manifest.exports['./thinking'], './thinking/index.js')
assert.ok(manifest.files.includes('thinking/index.js'))
console.log('ok   the sub-plugin ships disabled by default and is exported')

/* 7. 每轮第一步追加一次短提醒：同一轮不重复，拒收或空消息原样返回。 */
{
  let preStep = null
  const ctx = {
    effect: run => { run(); return () => {} },
    systemPrompt: { section: () => () => {}, context: () => () => {} },
    on: (event, handler) => { if (event === 'agent/pre-step') preStep = handler; return () => {} },
  }
  apply(ctx)
  assert.equal(typeof preStep, 'function', 'the sub-plugin must hook agent/pre-step when available')
  const decision = {
    kind: 'enter',
    messages: [{ id: 'u1', role: 'user', content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } }],
  }
  const run = (turn, next) => preStep({ agent: { id: 's1' }, turn }, async () => next)

  const first = await run(1, decision)
  assert.equal(first.messages.length, 2)
  assert.equal(first.messages[0], decision.messages[0])
  assert.equal(first.messages[1].source.kind, 'heipm-thinking')
  assert.match(first.messages[1].content[0].text, /简体中文/)

  assert.equal(await run(1, decision), decision, 'same turn must not repeat the reminder')
  assert.equal((await run(2, decision)).messages.length, 2, 'a new turn gets its own reminder')
  const rejected = { kind: 'reject' }
  assert.equal(await run(3, rejected), rejected)
  const empty = { kind: 'enter', messages: [] }
  assert.equal(await run(3, empty), empty)
}
console.log('ok   a per-turn Chinese-thinking reminder is appended once per turn')
