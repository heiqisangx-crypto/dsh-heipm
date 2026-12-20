import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// Exercise the actual chunk with a stateful, DOM-free React shim.
const states = []
let cursor = 0, factory, messages, saved
const React = {
  createElement: (tag, props, ...children) => ({ tag, props: props || {}, children: children.flat(Infinity) }),
  useEffect() {}, useRef: () => ({ current: null }),
  useState(initial) {
    const i = cursor++
    if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial
    return [states[i], next => { states[i] = typeof next === 'function' ? next(states[i]) : next }]
  },
}
const window = { __ModuleLoader__: { load: chunk => { factory = chunk.factory } }, confirm: () => true }
vm.runInNewContext(readFileSync(new URL('../client.procedures.js', import.meta.url), 'utf8'), { window })
const { ProceduresSection } = factory(() => React).createProceduresUi({
  registerLocale() {}, formatBytes: String,
  locale: { register: (_, dict) => { messages = dict }, bind: () => key => messages.zh[key] },
  api: async ({ action, card }) => {
    if (action === 'procedure.fields') return { result: { rev: 3, card: { title: '测试', meta: { Scope: 'tool', 主类型: '验证' } } } }
    assert.equal(action, 'procedure.card')
    saved = card
  },
})
const items = ['流程','操作','排障','验证','约束','说明',undefined].map((primaryType, i) => ({
  primaryType, typeGroup: ['执行','保障','指导'][i >> 1], role: 'card', slug: '工具-样本' + i, path: String(i), content: '',
}))
const project = { path: 'fixture', inventory: { procedures: { global: true, items } } }
function render() {
  cursor = 0
  const component = ProceduresSection({ project })
  const nodes = []
  function visit(node) {
    if (!node || typeof node !== 'object') return
    nodes.push(node)
    node.children.forEach(visit)
  }
  visit(component.tag(component.props))
  return nodes
}
const find = predicate => render().find(predicate)
const select = (label, value) => find(n => n.props['aria-label'] === label).props.onChange({ target: { value } })
const click = text => find(n => n.tag === 'button' && n.children.includes(text)).props.onClick()
const tags = () => render().filter(n => n.props.className === 'pm-proc-tag pm-proc-type').map(n => n.children[0])
assert.deepEqual(tags(), ['执行 · 流程','执行 · 操作','保障 · 排障','保障 · 验证','指导 · 约束','指导 · 说明','未分类'])
assert.deepEqual(render().filter(n => n.props.className === 'pm-proc-group-name').map(n => n.children[0]), ['执行','保障','指导','未分类'])
select('全部类型', '')
assert.deepEqual(tags(), ['未分类'])
select('全部分组', '保障')
assert.deepEqual(tags(), ['保障 · 排障','保障 · 验证'])
select('全部类型', '验证')
assert.deepEqual(tags(), ['保障 · 验证'])
select('搜索卡名和正文', '样本2')
assert.equal(tags().length, 0)
select('搜索卡名和正文', '')
await click('打开')
await click('编辑')
select('主类型', '操作')
assert.ok(find(n => n.children.includes('预览: 执行 · 操作')))
await click('取消')
await click(messages.zh['global.discard'])
assert.equal(saved, undefined)
for (const value of ['操作', '']) {
  select('全部类型', '验证')
  await click('打开')
  await click('编辑')
  select('主类型', value)
  await click('保存到全局')
  assert.equal(saved.card.meta.Scope, 'tool')
  assert.equal(saved.card.meta.主类型, value || null)
  assert.equal(saved.rev, 3)
  assert.equal(saved.name, '工具-样本3')
}
for (const key of Object.keys(messages.zh).filter(k => k.startsWith('type.'))) assert.ok(messages.en[key])
