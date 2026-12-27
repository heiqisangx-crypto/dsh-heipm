// Process shelf: 过程行归类、分组与选择器契约。
// 最小 DOM 驱动真实收纳模块，核对宿主节点身份和交互。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const SOURCE = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const PROCESS_SOURCE = fs.readFileSync(new URL('../client.process.js', import.meta.url), 'utf8')
const DOC = fs.readFileSync(new URL('../docs/HOST_CONTRACT.md', import.meta.url), 'utf8')

let factory = null
const chunkFactories = {}
const sandbox = { console }
sandbox.window = sandbox
sandbox.window.__ModuleLoader__ = {
  load: config => {
    if (config.chunk) chunkFactories[config.chunk] = config.factory
    else factory = config.factory
  },
}
vm.createContext(sandbox)
vm.runInContext(SOURCE, sandbox, { filename: 'client.js' })

function reactStub() {
  class Component {
    constructor(props) {
      this.props = props || {}
      this.state = {}
    }
    setState(next) {
      this.state = { ...this.state, ...(typeof next === 'function' ? next(this.state) : next) }
    }
  }
  Component.prototype.isReactComponent = {}
  return {
    Component,
    createElement: () => null,
    useEffect: () => {},
    useMemo: fn => fn(),
    useRef: value => ({ current: value }),
    useState: value => [value, () => {}],
  }
}

const chunkSources = {
  './client.process.js': fs.readFileSync(new URL('../client.process.js', import.meta.url), 'utf8'),
  './client.settings.js': fs.readFileSync(new URL('../client.settings.js', import.meta.url), 'utf8'),
}
function loadChunk(spec) {
  const file = spec.replace('./', '')
  if (!chunkFactories[file]) vm.runInContext(chunkSources[spec], sandbox, { filename: file })
  return chunkFactories[file](id => {
    if (id === 'react') return reactStub()
    throw new Error('unexpected require: ' + id)
  })
}
const requireStub = id => {
  if (id === 'react') return reactStub()
  throw new Error('unexpected require: ' + id)
}
requireStub.async = async spec => loadChunk(spec)
const mod = factory(requireStub)
const t = mod.__test
await t.processShelfReady

let failed = 0
function ok(name) {
  console.log(`ok   ${name}`)
}
function equal(name, actual, expected) {
  const a = JSON.stringify(actual)
  const b = JSON.stringify(expected)
  if (a === b) return ok(name)
  failed += 1
  console.error(`FAIL ${name}\n  actual:   ${a}\n  expected: ${b}`)
}
function truthy(name, value) {
  try {
    assert.ok(value)
    ok(name)
  } catch {
    failed += 1
    console.error(`FAIL ${name}`)
  }
}

const row = (kind, part, extra) => ({ kind, part: part || '', hasThinking: false, hasTool: false, hasProse: false, isContextInjection: false, ...extra })

equal('tool-call is process', t.classifyFlowRow(row('tool-call')), 'process')
equal('turn-process summary is hidden but gets no icon', t.classifyFlowRow(row('turn-process')), 'skip')
equal('a skipped summary row does not split its group', t.planProcessGroups(['process', 'skip', 'process', 'prose']), [[0, 2]])
equal('reasoning half is process', t.classifyFlowRow(row('assistant-step', 'reasoning')), 'process')
equal('response half is prose', t.classifyFlowRow(row('assistant-step', 'response')), 'prose')
equal('unsplit step with only thinking is process', t.classifyFlowRow(row('assistant-step', '', { hasThinking: true })), 'process')
equal('unsplit step with prose stays visible', t.classifyFlowRow(row('assistant-step', '', { hasThinking: true, hasProse: true })), 'prose')
equal('unsplit step with tool is process', t.classifyFlowRow(row('assistant-step', '', { hasTool: true })), 'process')
equal('user row is prose', t.classifyFlowRow(row('user')), 'prose')
equal('notice row is prose', t.classifyFlowRow(row('turn-error')), 'prose')
equal('unknown kind is prose', t.classifyFlowRow(row('whatever')), 'prose')
equal('missing row is prose', t.classifyFlowRow(null), 'prose')
/* 上下文注入（DSH 新行）:系统塞进来的上下文也算过程，不占正文。 */
equal('context injection is process', t.classifyFlowRow(row('routed', '', { isContextInjection: true })), 'process')
equal('context injection wins over prose content', t.classifyFlowRow(row('routed', '', { isContextInjection: true, hasProse: true })), 'process')
equal('a plain routed row without injection stays prose', t.classifyFlowRow(row('routed', '', { isContextInjection: false })), 'prose')
/* 标记来自真实属性，不是调用方随便传的布尔值。 */
const domRow = injection => ({
  getAttribute: () => 'routed',
  querySelector: selector => (String(selector).includes('data-context-source') && injection ? {} : null),
  querySelectorAll: () => [],
})
equal('describeFlowRow flags a row carrying data-context-source', t.describeFlowRow(domRow(true)).isContextInjection, true)
equal('describeFlowRow leaves a plain row alone', t.describeFlowRow(domRow(false)).isContextInjection, false)
equal('an injection row is then folded into the shelf', t.classifyFlowRow(t.describeFlowRow(domRow(true))), 'process')

equal('consecutive process rows form one group', t.planProcessGroups(['process', 'process']), [[0, 1]])
equal('a prose row splits the group', t.planProcessGroups(['process', 'prose', 'process']), [[0], [2]])
equal('process rows after prose group again', t.planProcessGroups(['prose', 'process', 'process', 'prose']), [[1, 2]])
equal('no process rows means no group', t.planProcessGroups(['prose', 'prose']), [])
equal('empty input is safe', t.planProcessGroups([]), [])

equal('follow prefers a running step over a later finished one', t.pickFollowIndex(['process', 'prose', 'process'], [true, false, false]), 0)
equal('follow stays on the last step when everything finished', t.pickFollowIndex(['process', 'process'], [false, false]), 1)
equal('follow ignores prose rows', t.pickFollowIndex(['prose', 'process', 'prose'], [true, false, false]), 1)
equal('follow skips a running row that is not a step', t.pickFollowIndex(['process', 'prose'], [false, true]), 0)
equal('follow has no target without a step', t.pickFollowIndex(['prose'], [true]), -1)

truthy('hidden rows are display:none', t.PROCESS_SHELF_CSS.includes('.hm-proc-row{display:none!important}'))
truthy('shelf is its own pill container', t.PROCESS_SHELF_CSS.includes('.hm-proc-shelf'))
truthy('step buttons carry an expanded state', t.PROCESS_SHELF_CSS.includes('.hm-proc-step[aria-expanded="true"]'))
truthy('no detached window, pin or geometry', !/position:\s*fixed|hm-proc-drawer|proc-drawer:(pin|geo)/.test(PROCESS_SOURCE))
truthy('original row is bounded and scrollable', /\.hm-proc-active\s*\{[^}]*max-height:/.test(t.PROCESS_SHELF_CSS) && /overflow(-y)?:auto/.test(t.PROCESS_SHELF_CSS))
truthy('step icons are big enough to hit', t.PROCESS_SHELF_CSS.includes('.hm-proc-step{') && t.PROCESS_SHELF_CSS.includes('height:32px') && t.PROCESS_SHELF_CSS.includes('width:19px'))
truthy('the follow state is remembered', PROCESS_SOURCE.includes('heipm:proc-drawer:follow:v1'))

truthy('rows are recognised by semantic kind', t.HOST_CONTRACT.flowRow.includes('data-chat-flow-kind'))
truthy('thinking row is recognised without hashed class', t.HOST_CONTRACT.rowThinking === '[data-variant="think"]')
truthy('disclosure row is the expand control', t.HOST_CONTRACT.rowDisclosure === '[data-disclosure-row]')
truthy('tool rows are recognised by data-tool/data-sample', t.HOST_CONTRACT.rowTool.includes('[data-tool]') && t.HOST_CONTRACT.rowTool.includes('[data-sample]'))
truthy('flow column is addressed by its slot', t.HOST_CONTRACT.chatFlow === '[data-slot="conversation.chat.flow"]')

truthy('the shelf is started by the markdown effect', SOURCE.includes('stopShelf = watchProcessShelf(ctx.configForms.get(\'ui-chat\'))'))
truthy('the shelf has a kill switch', PROCESS_SOURCE.includes("uiFeatureDisabled('process-shelf')"))

truthy('docs list the flow row selector', DOC.includes('[data-chat-flow-key]'))
truthy('docs list the process shelf', DOC.includes('hm-proc-shelf'))

truthy('a running step shows a spinning ring instead of its icon', t.PROCESS_SHELF_CSS.includes('.hm-proc-spin{') && t.PROCESS_SHELF_CSS.includes('.hm-proc-step[data-hm-proc-running="true"] svg{display:none}'))
truthy('the ring turns once per 0.7s and slows down for reduced motion', t.PROCESS_SHELF_CSS.includes('animation:hm-proc-spin .7s linear infinite') && t.PROCESS_SHELF_CSS.includes('@media (prefers-reduced-motion: reduce){.hm-proc-spin{animation-duration:2.4s}}'))
truthy('a step that finishes gets its icon back', PROCESS_SOURCE.includes("button.setAttribute('data-hm-proc-running', next)") && PROCESS_SOURCE.includes('if (old) old.remove()'))
truthy('new step buttons are born with their running state', PROCESS_SOURCE.includes('syncStepRunning(button, isRunningStep(row), doc)'))
truthy('follow shows its active state', t.PROCESS_SHELF_CSS.includes('.hm-proc-follow[aria-pressed="true"]'))

const noop = t.createProcessShelf()
truthy('the shelf fail-closes without a document', typeof noop === 'function' && noop() === undefined)

// 只模拟宿主用到的元素操作，事件由 Node 的 EventTarget 分派。
class Element extends EventTarget {
  children = []; attrs = new Map(); className = ''; nodeType = 1
  constructor(tag) { super(); this.tagName = tag.toUpperCase(); this.ownerDocument = sandbox.document }
  classList = {
    contains: key => this.className.split(/\s+/).includes(key),
    add: (...keys) => { this.className = [...new Set([...this.className.split(/\s+/), ...keys])].join(' ').trim() },
    remove: (...keys) => { this.className = this.className.split(/\s+/).filter(k => !keys.includes(k)).join(' ') },
    toggle: (key, on) => this.classList[on ? 'add' : 'remove'](key),
  }
  style = { setProperty(k, v) { this[k] = v }, removeProperty(k) { delete this[k] } }
  getAttribute(k) { return this.attrs.get(k) ?? null }
  setAttribute(k, v) { this.attrs.set(k, String(v)) }
  removeAttribute(k) { this.attrs.delete(k) }
  hasAttribute(k) { return this.attrs.has(k) }
  get parentElement() { return this.parentNode }
  get nextSibling() { return this.nextElementSibling }
  get isConnected() { return sandbox.document.contains(this) }
  get previousElementSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) - 1] ?? null }
  get nextElementSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) + 1] ?? null }
  set textContent(value) { for (const child of [...this.children]) child.remove(); this.text = value }
  get textContent() { return (this.text || '') + this.children.map(c => c.textContent).join('') }
  contains(node) { return this === node || this.children.some(c => c.contains(node)) }
  insertBefore(child, ref) {
    child.remove(); child.parentNode = this
    this.children.splice(ref ? this.children.indexOf(ref) : this.children.length, 0, child)
    return child
  }
  appendChild(child) { return this.insertBefore(child, null) }
  append(...children) { children.forEach(c => this.appendChild(c)) }
  focus() { this.ownerDocument.activeElement = this }
  remove() {
    const p = this.parentNode
    if (p && this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = null
    if (p) p.children.splice(p.children.indexOf(this), 1)
    this.parentNode = null
  }
  matches(selector) {
    return selector.split(/,\s*/).some(s => s.split(/(?=\[)/).every(part => {
      if (part.startsWith('.')) return this.classList.contains(part.slice(1))
      const attr = part.match(/^\[([\w-]+)(?:(\*?=)"([^"]*)")?\]$/)
      if (!attr) return this.tagName === part.toUpperCase()
      if (attr[2] === '*=') return String(this.getAttribute(attr[1]) || '').includes(attr[3])
      return attr[2] == null ? this.hasAttribute(attr[1]) : this.getAttribute(attr[1]) === attr[3]
    }))
  }
  cloneNode(deep) {
    const copy = new Element(this.tagName)
    copy.className = this.className
    copy.attrs = new Map(this.attrs)
    copy.text = this.text
    if (deep) for (const child of this.children) copy.appendChild(child.cloneNode(true))
    return copy
  }
  closest(s) { return this.matches(s) ? this : this.parentNode?.closest(s) ?? null }
  querySelectorAll(s) { return this.children.flatMap(c => [...(c.matches(s) ? [c] : []), ...c.querySelectorAll(s)]) }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null }
  click() { if (!this.disabled) this.dispatchEvent(new Event('click')) }
  getBoundingClientRect() { return { height: 240 } }
  setPointerCapture() {}
  releasePointerCapture() {}
}
const doc = sandbox.document = new Element('document')
doc.documentElement = { clientHeight: 800 }
doc.createElement = tag => new Element(tag)
doc.createElementNS = (_, tag) => new Element(tag)
doc.head = doc.appendChild(new Element('head'))
doc.body = doc.appendChild(new Element('body'))
sandbox.MutationObserver = class { observe() {} disconnect() {} }
const flow = doc.body.appendChild(new Element('div'))
flow.setAttribute('data-slot', 'conversation.chat.flow')
function addRow(key, kind = 'tool-call') {
  const el = flow.appendChild(new Element('div'))
  el.setAttribute('data-chat-flow-key', key)
  el.setAttribute('data-chat-flow-kind', kind)
  el.setAttribute('data-chat-turn', '1')
  return el
}
const first = addRow('a'), second = addRow('b')
const running = second.appendChild(new Element('span'))
running.setAttribute('data-state', 'running')
const header = first.appendChild(new Element('div'))
header.setAttribute('data-disclosure-header', '')
const hostButton = header.appendChild(new Element('button'))
hostButton.textContent = '搜索文件内容'
hostButton.setAttribute('data-disclosure-row', '')
hostButton.setAttribute('aria-expanded', 'false')
hostButton.addEventListener('click', () => hostButton.setAttribute('aria-expanded', hostButton.getAttribute('aria-expanded') !== 'true'))
const body = first.appendChild(new Element('div'))
const inner = body.appendChild(new Element('button'))
inner.setAttribute('data-disclosure-row', '')
inner.setAttribute('aria-expanded', 'false')
inner.addEventListener('click', () => inner.setAttribute('aria-expanded', 'true'))
const stop = t.createProcessShelf()
const get = name => flow.querySelector('.hm-proc-' + name)
const rescan = () => sandbox.__heipmProc.rescan()
function selected(el) {
  assert.equal(flow.querySelectorAll('.hm-proc-active').length, el ? 1 : 0)
  assert.ok(get('active') === el && first.parentNode === flow && second.parentNode === flow)
  for (const row of [first, second]) assert.equal(row.classList.contains('hm-proc-row'), row !== el)
}
assert.equal(flow.querySelectorAll('.hm-proc-step').length, 2)
selected(second)
get('step').click()
selected(first)
assert.ok(get('prev').disabled && first.previousElementSibling === get('toolbar'))
assert.ok(get('active').querySelector('button') === hostButton)
assert.equal(hostButton.getAttribute('aria-expanded'), 'true')
assert.equal(get('title').textContent, '搜索文件内容')
assert.ok(hostButton.hasAttribute('data-hm-proc-heading'))
assert.match(t.PROCESS_SHELF_CSS, /\.hm-proc-active \[data-hm-proc-heading\].*display:none/)
assert.equal(inner.getAttribute('aria-expanded'), 'false')
inner.click(); rescan()
assert.equal(inner.getAttribute('aria-expanded'), 'true')
assert.ok(!inner.hasAttribute('data-hm-proc-heading'))
body.remove(); rescan()
assert.ok(!hostButton.hasAttribute('data-hm-proc-heading'))
first.appendChild(body); rescan()
assert.ok(hostButton.hasAttribute('data-hm-proc-heading'))
ok('only the outer heading is suppressed; nested disclosures stay interactive')
for (let i = 0; i < 2; i++) {
  const before = hostButton.getAttribute('aria-expanded')
  hostButton.click(); rescan(); selected(first)
  assert.notEqual(hostButton.getAttribute('aria-expanded'), before)
}
ok('only the original row is visible; host expand and collapse survive rescans')
assert.ok(!get('size') && !PROCESS_SOURCE.includes('100lh'))
assert.match(t.PROCESS_SHELF_CSS, /\.hm-proc-active\{[^}]*height:calc\(20lh \+ 17px\)[^}]*overflow:auto/)
assert.ok(!get('grip') && !PROCESS_SOURCE.includes('heipm:proc-height'))
get('next').click(); selected(second)
assert.ok(!hostButton.hasAttribute('data-hm-proc-heading'))
assert.ok(!get('size'))
ok('fixed 20-line panel has no resize controls across steps')
assert.ok(get('next').disabled)
get('prev').click(); selected(first)
ok('next and previous navigate the original nodes and respect both ends')
get('follow').click(); selected(second)
assert.equal(get('follow').getAttribute('aria-pressed'), 'true')
running.removeAttribute('data-state'); rescan(); selected(second)
assert.equal(flow.querySelectorAll('.hm-proc-spin').length, 0)
const third = addRow('c')
third.appendChild(running); running.setAttribute('data-state', 'running'); rescan(); selected(third)
get('step').click(); rescan(); selected(first)
assert.equal(get('follow').getAttribute('aria-pressed'), 'false')
ok('follow tracks the next running step until a historical step is selected')
running.removeAttribute('data-state'); addRow('end', 'turn-tail'); rescan(); selected(null)
assert.ok(!get('toolbar') && !get('grip') && get('shelf'))
get('step').click(); rescan(); selected(first)
assert.ok(!get('size'))
ok('turn end collapses once; history can still be reopened')
get('follow').click(); rescan(); selected(first)
assert.equal(get('follow').getAttribute('aria-pressed'), 'true')
ok('enabling follow while idle does not jump away from history')
get('next').focus(); get('next').click(); selected(second)
assert.ok(doc.activeElement === get('next'), 'navigation retains focus after moving the toolbar')
get('close').focus(); get('close').click(); selected(null)
assert.ok(doc.activeElement === flow.querySelectorAll('.hm-proc-step')[1], 'closing returns focus to the selected icon')
ok('keyboard focus survives navigation and close')
const slides = []
Element.prototype.animate = function (frames, options) {
  const animation = { frames, options, effect: { target: this }, cancel() { this.cancelled = true } }
  slides.push(animation)
  return animation
}
get('step').click(); selected(first)
assert.equal(slides.length, 2)
assert.equal(slides[1].options.duration, 250)
assert.equal(slides[1].frames[0].maxHeight, '0px')
slides[1].currentTime = 100
get('next').click(); selected(second)
assert.ok(slides.length === 2 && slides[1].effect.target === second && !slides[1].cancelled)
get('prev').click(); selected(first)
get('close').click(); rescan(); selected(first)
assert.equal(slides.at(-1).options.duration, 200)
assert.equal(slides.at(-1).currentTime, 120)
slides.at(-1).currentTime = 150
const stale = slides.at(-1).onfinish
get('step').click(); stale(); selected(first)
assert.equal(slides.at(-1).currentTime, 62.5)
slides.at(-1).onfinish()
const count = slides.length
get('next').click(); selected(second)
assert.equal(slides.length, count)
get('close').click(); slides.at(-1).onfinish(); selected(null)
ok('slide reverses on rapid clicks and does not replay between steps')
sandbox.matchMedia = () => ({ matches: true })
get('step').click(); get('close').click(); selected(null)
assert.equal(slides.length, count + 2)
sandbox.matchMedia = () => ({ matches: false })
const live = addRow('live')
live.setAttribute('data-chat-turn', '2')
live.appendChild(running); running.setAttribute('data-state', 'running'); rescan(); selected(live)
slides.at(-1).onfinish()
running.removeAttribute('data-state'); addRow('end2', 'turn-tail').setAttribute('data-chat-turn', '2'); rescan()
assert.equal(slides.at(-1).options.direction, 'reverse')
slides.at(-1).onfinish(); selected(null)
ok('automatic turn open and close use the same slide')
get('step').click()
stop()
assert.ok(slides.at(-1).cancelled)
assert.ok(!flow.querySelector('.hm-proc-shelf,.hm-proc-toolbar,.hm-proc-grip,.hm-proc-row,.hm-proc-active'))
ok('teardown removes controls and restores all original rows')

// —— 展开态重建：沿用同一 flowKey 上次借到的宿主图标，不回退兜底菱形 ——
for (const child of [...flow.children]) child.remove()
const iconRow = addRow('icon-a')
const iconLeading = iconRow.appendChild(new Element('span'))
iconLeading.setAttribute('class', 'WnIAvG_leading')
const hostSvg = iconLeading.appendChild(new Element('svg'))
hostSvg.appendChild(new Element('path')).setAttribute('d', 'M1 2h2v2z')
iconLeading.appendChild(new Element('svg'))
const iconToggle = iconRow.appendChild(new Element('div'))
iconToggle.setAttribute('data-disclosure-row', '')
iconToggle.setAttribute('aria-expanded', 'false')
const stopIcons = t.createProcessShelf()
let iconStep = flow.querySelector('.hm-proc-step')
assert.equal(iconStep.querySelector('svg').querySelector('path').getAttribute('d'), 'M1 2h2v2z')
hostSvg.remove()
iconToggle.setAttribute('aria-expanded', 'true')
addRow('icon-b'); rescan()
iconStep = flow.querySelector('.hm-proc-step')
assert.equal(iconStep.querySelector('svg').querySelector('path').getAttribute('d'), 'M1 2h2v2z',
  'expanded row keeps the last host icon')
ok('an expanded row rebuilt while running reuses its last host icon, not the fallback diamond')
stopIcons()

// —— 批量调用（ProgramCallRow）：×N 徽标、活动图标刷新、不重复标题 ——
for (const child of [...flow.children]) child.remove()
const batchRow = addRow('batch-a')
const batchProgram = batchRow.appendChild(new Element('div'))
batchProgram.setAttribute('data-program-call', 'cua_run_code')
const batchHeader = batchProgram.appendChild(new Element('div'))
batchHeader.setAttribute('data-disclosure-header', '')
const batchHeading = batchHeader.appendChild(new Element('div'))
batchHeading.setAttribute('data-disclosure-row', '')
const batchLeading = batchHeading.appendChild(new Element('span'))
batchLeading.setAttribute('class', 'X_leading')
const batchSvg = batchLeading.appendChild(new Element('svg'))
const batchPath = batchSvg.appendChild(new Element('path'))
batchPath.setAttribute('d', 'M3 3h2v2z')
batchHeading.appendChild(new Element('span')).textContent = '操作电脑×3 批量操作'
batchProgram.appendChild(new Element('div'))
const stopBatch = t.createProcessShelf()
let batchStep = flow.querySelector('.hm-proc-step')
assert.equal(batchStep.getAttribute('data-hm-proc-count'), '×3')
assert.ok(t.PROCESS_SHELF_CSS.includes('data-hm-proc-count'))
assert.equal(batchStep.querySelector('svg').querySelector('path').getAttribute('d'), 'M3 3h2v2z')
batchPath.setAttribute('d', 'M4 4h2v2z'); rescan()
batchStep = flow.querySelector('.hm-proc-step')
assert.equal(batchStep.querySelector('svg').querySelector('path').getAttribute('d'), 'M4 4h2v2z',
  'host activity change refreshes the shelf icon')
batchStep.click()
assert.ok(batchHeading.hasAttribute('data-hm-proc-heading'), 'program call header is marked as heading')
assert.ok(t.PROCESS_SHELF_CSS.includes('[data-program-call] [data-hm-proc-heading]'))
ok('a batch call shows a ×N badge, follows host icon changes, and hides its duplicate header')
stopBatch()

// No context-injection marker: the host renders system prompt updates as disclosure rows.
for (const child of [...flow.children]) child.remove()
addRow('before')
const prompt = addRow('prompt', 'system-prompt')
prompt.textContent = '系统提示词更新 · tools:sdk'
addRow('after')
const response = addRow('response', 'assistant-step')
response.setAttribute('data-chat-group-part', 'response')
let value, listener
const unwatch = t.watchProcessShelf({
  getSnapshot: () => ({ value }),
  subscribe(fn) { listener = fn; return () => { listener = null } },
})
function mode(transcriptView) { value = { transcriptView }; listener() }
const steps = () => flow.querySelectorAll('.hm-proc-step')
assert.equal(steps().length, 0)
for (const name of ['compact', 'standard', 'detailed', 'expanded', 'unknown']) {
  mode(name)
  assert.equal(steps().length, 0)
  assert.equal(flow.querySelectorAll('.hm-proc-row').length, 0)
  mode('verbose')
  mode('verbose')
  assert.equal(steps().length, 3)
  assert.equal(steps()[0].parentNode, steps()[2].parentNode)
  assert.equal(response.classList.contains('hm-proc-row'), false)
  steps()[1].click()
  assert.ok(prompt.classList.contains('hm-proc-active'))
  mode(name)
  assert.equal(prompt.classList.contains('hm-proc-active'), false)
  assert.equal(steps().length, 0)
}
mode('verbose')
unwatch()
assert.equal(listener, null)
assert.equal(steps().length, 0)
ok('only verbose groups system prompts with adjacent tools and restores native rows on exit')

if (failed) process.exitCode = 1
