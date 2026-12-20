// Smoke test for dsh-heipm client: renders the page with fixture data
// through a tiny React shim, asserting that global scopes never dereference null.
import fs from 'node:fs'
import vm from 'node:vm'

const SOURCE = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const QUEST_SOURCE = fs.readFileSync(new URL('../client.quest.js', import.meta.url), 'utf8')
const chunks = new Map()
const QUEST_TREE = {
  items: [{
    line: 1, kind: 'heading', level: 1, indent: 0, label: '一、登录页', state: 'open', symbol: '', parent: null,
    children: [
      { line: 2, kind: 'task', indent: 4, label: '设计验证码接口', state: 'open', symbol: ' ', parent: 1, children: [], evidence: '**新增** `core/ad.gd`\n\n- tests=479\n- failed=0' },
      { line: 3, kind: 'task', indent: 4, label: '前端验证码组件', state: 'awaiting', symbol: 'O', parent: 1, children: [] },
    ],
  }, {
    line: 4, kind: 'heading', level: 1, indent: 0, label: '二、初始化', state: 'open', symbol: '', parent: null,
    children: [
      { line: 5, kind: 'task', indent: 4, label: '写文档', state: 'done', symbol: 'x', parent: 4, children: [], evidence: 'test/quest-store.mjs → 20 ok' },
    ],
  }],
  counts: { total: 3, done: 1, awaiting: 1, open: 1 },
}
const QUEST_RUNNING = {
  items: [{
    line: 1, kind: 'heading', level: 1, indent: 0, label: '一、执行中', state: 'open', symbol: '', parent: null,
    children: [
      { line: 2, kind: 'task', indent: 4, label: '正在跑的活', state: 'running', symbol: '~', parent: 1, children: [] },
    ],
  }],
  counts: { total: 1, done: 0, awaiting: 0, open: 0, running: 1 },
}
const QUEST_ALL_DONE = {
  items: [{
    line: 1, kind: 'heading', level: 1, indent: 0, label: '一、全部完成', state: 'open', symbol: '', parent: null,
    children: [
      { line: 2, kind: 'task', indent: 4, label: '做完的事', state: 'done', symbol: 'x', parent: 1, children: [] },
    ],
  }],
  counts: { total: 1, done: 1, awaiting: 0, open: 0 },
}
const QUEST_PAUSED_BASE = {
  version: 'v1',
  items: [{
    line: 1, seq: 1, label: '需求乙', state: 'running', children: [
      { line: 2, id: 'r1-i1', label: '需要暂缓的设计', state: 'running', parent: 1, children: [] },
      { line: 3, id: 'r1-i2', label: '等待外部接口', state: 'suspended', parent: 1, children: [], suspendReason: '等第三方接口就绪', suspendedAt: '2026-12-16T06:30:00.000Z' },
      { line: 4, id: 'r1-i3', label: '已完成的准备', state: 'done', parent: 1, children: [] },
    ],
  }, {
    line: 5, seq: 2, label: '需求甲', state: 'suspended', children: [
      { line: 6, id: 'r2-i1', label: '已完成的归档', state: 'done', parent: 5, children: [] },
      { line: 7, id: 'r2-i2', label: '等待排期的旧任务', state: 'suspended', parent: 5, children: [], suspendReason: '等下一版本排期', suspendedAt: '2026-12-15T03:00:00.000Z' },
    ],
  }],
  counts: { total: 5, done: 2, open: 0, running: 1, awaiting: 0, suspended: 2 },
}
let pausedDoc = null
let lastStateRequest = null
const FEEDBACK_STATE = { items: [] }
let TIDY_STATE = { invites: [], calls: [] }
const QUEST_FIXTURES = {
  quest: payload => {
    const path = String(payload.projectPath || '')
    if (path.endsWith('quest-paused')) {
      return { projectPath: payload.projectPath, relativePath: '.dsh/dsh-heipm/quest.db', displayPath: payload.projectPath + '/.dsh/dsh-heipm/quest.db', exists: true, tooLarge: false, version: pausedDoc.version, items: pausedDoc.items, counts: pausedDoc.counts }
    }
    const allDone = path.endsWith('quest-done')
    const tree = path.endsWith('quest-running') ? QUEST_RUNNING : allDone ? QUEST_ALL_DONE : QUEST_TREE
    return {
      projectPath: payload.projectPath,
      relativePath: '.dsh/dsh-heipm/任务清单.md',
      displayPath: payload.projectPath + '/.dsh/dsh-heipm/任务清单.md',
      exists: true,
      tooLarge: false,
      version: 'v1',
      items: tree.items,
      counts: tree.counts,
    }
  },
  'quest-state': payload => {
    lastStateRequest = payload
    if (payload.state === 'suspended' && !String(payload.reason || '').trim()) throw new Error('reason required')
    const nodes = []
    const walk = list => list.forEach(node => { nodes.push(node); if (node.children && node.children.length) walk(node.children) })
    walk(pausedDoc.items)
    const target = nodes.find(node => node.id === payload.itemId)
    if (!target) throw new Error('unknown item')
    target.state = payload.state
    if (payload.state === 'suspended') {
      target.suspendReason = String(payload.reason || '').trim()
      target.suspendedAt = '2026-12-16T07:00:00.000Z'
    } else {
      delete target.suspendReason
      delete target.suspendedAt
    }
    const leavesOf = node => (node.children && node.children.length) ? node.children.flatMap(leavesOf) : [node]
    const derive = node => {
      if (!(node.children && node.children.length)) return node.state
      const leaves = node.children.flatMap(leavesOf)
      if (leaves.every(leaf => leaf.state === 'done')) return 'done'
      for (const state of ['running', 'awaiting', 'open', 'suspended']) {
        if (leaves.some(leaf => leaf.state === state)) return state
      }
      return 'open'
    }
    const leaves = pausedDoc.items.flatMap(leavesOf)
    const counts = { total: leaves.length, done: 0, open: 0, running: 0, awaiting: 0, suspended: 0 }
    for (const leaf of leaves) counts[leaf.state] = (counts[leaf.state] || 0) + 1
    for (const item of pausedDoc.items) {
      item.state = derive(item)
      for (const child of item.children || []) child.state = derive(child)
    }
    pausedDoc.counts = counts
    pausedDoc.version = 'v' + (Number(pausedDoc.version.slice(1)) + 1)
    return { projectPath: payload.projectPath, relativePath: '.dsh/dsh-heipm/quest.db', displayPath: payload.projectPath + '/.dsh/dsh-heipm/quest.db', exists: true, tooLarge: false, version: pausedDoc.version, items: pausedDoc.items, counts: pausedDoc.counts }
  },
  'tidy.pending': () => ({ invites: TIDY_STATE.invites }),
  'tidy.respond': payload => {
    TIDY_STATE.calls.push(payload)
    const invite = TIDY_STATE.invites.find(item => item.id === payload.id)
    if (!invite) return { resolved: false, reason: 'expired' }
    if (invite.clickable === false) return { resolved: false, reason: 'locked' }
    TIDY_STATE.invites = TIDY_STATE.invites.filter(item => item.id !== payload.id)
    return { resolved: true, ...(payload.decision === 'accept' ? { accepted: true } : { declined: true }) }
  },
  'procedure.feedback': payload => {
    if (payload.op === 'list') return { result: { items: FEEDBACK_STATE.items, total: FEEDBACK_STATE.items.length } }
    if (payload.op === 'update') {
      const item = FEEDBACK_STATE.items.find(row => row.seq === payload.id)
      if (!item) throw new Error('missing feedback')
      const from = item.status
      const now = '2026-12-16T06:00:00.000Z'
      if (payload.verb === 'start') { if (from !== 'open') throw new Error('bad state'); item.status = 'in_progress' }
      else if (payload.verb === 'resolve') { if (!String(payload.detail || '').trim()) throw new Error('detail required'); item.status = 'resolved'; item.resolution = payload.detail; item.resolvedBy = 'user'; item.resolvedAt = now }
      else if (payload.verb === 'dismiss') { if (!String(payload.detail || '').trim()) throw new Error('reason required'); item.status = 'dismissed'; item.resolution = payload.detail; item.resolvedBy = 'user'; item.resolvedAt = now }
      else if (payload.verb === 'reopen') { item.status = 'open'; item.resolution = ''; item.resolvedBy = ''; item.resolvedAt = null }
      else throw new Error('bad verb')
      item.updatedAt = now
      item.history = [...(item.history || []), { action: payload.verb, from, to: item.status, detail: payload.detail || '', actor: 'user', createdAt: now }]
      return { result: { ...item } }
    }
    throw new Error('bad feedback op')
  },
}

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

function createElement(type, props, ...children) {
  const merged = { ...(props || {}) }
  if (children.length === 1) merged.children = children[0]
  else if (children.length > 1) merged.children = children
  return { type, props: merged }
}

/* Hooks are stored per (component type, instance order in the pass). That keeps
   two ResizeHandles apart while letting a second render see what setState wrote. */
let hookFrame = null
let hookCursor = 0
let instanceCounters = new Map()
const hookStore = new Map()
let pendingEffects = []
let dirty = false
let renderedNodes = []

function hookSlots() {
  const byInstance = hookStore.get(hookFrame.type) || new Map()
  hookStore.set(hookFrame.type, byInstance)
  if (!byInstance.has(hookFrame.index)) byInstance.set(hookFrame.index, [])
  return byInstance.get(hookFrame.index)
}

function useState(initial) {
  const slots = hookSlots()
  const index = hookCursor
  hookCursor += 1
  if (!(index in slots)) slots[index] = { value: typeof initial === 'function' ? initial() : initial }
  const slot = slots[index]
  return [slot.value, next => {
    slot.value = typeof next === 'function' ? next(slot.value) : next
    dirty = true
  }]
}

function useEffect(effect) {
  pendingEffects.push(effect)
  return undefined
}

const React = {
  Component,
  createElement,
  useState,
  useMemo: fn => fn(),
  useRef: initial => ({ ref: initial === undefined ? null : initial, get current() { return this.ref }, set current(value) { this.ref = value } }),
  useEffect,
  useLayoutEffect: useEffect,
  useCallback: fn => fn,
  Fragment: 'Fragment',
}

function render(node, out) {
  if (node === null || node === undefined || node === false || node === true) return
  if (Array.isArray(node)) {
    for (const child of node) render(child, out)
    return
  }
  if (typeof node === 'object') renderedNodes.push(node)
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node))
    return
  }
  const { type, props } = node
  if (typeof type === 'function') {
    if (type.prototype && type.prototype.isReactComponent) {
      const instance = new type(props)
      instance.props = props
      render(instance.render(), out)
      return
    }
    const index = instanceCounters.get(type) || 0
    instanceCounters.set(type, index + 1)
    const outer = hookFrame
    const cursor = hookCursor
    hookFrame = { type, index }
    hookCursor = 0
    try {
      render(type({ ...props, children: props.children }), out)
    } finally {
      hookFrame = outer
      hookCursor = cursor
    }
    return
  }
  if (type === 'style' || type === 'script') return
  if (props && typeof props.title === 'string') out.push(props.title)
  render(props ? props.children : null, out)
}

/* Effects run after the pass; a setState marks the pass dirty, so the driver
   keeps re-rendering until the tree stops changing (the async quest load). */
async function renderStable(node, maxPasses = 12) {
  let out = []
  for (let pass = 0; pass < maxPasses; pass += 1) {
    instanceCounters = new Map()
    hookCursor = 0
    pendingEffects = []
    dirty = false
    out = []
    renderedNodes = []
    render(node, out)
    const effects = pendingEffects
    pendingEffects = []
    for (const effect of effects) {
      try {
        effect()
      } catch {}
    }
    await new Promise(resolve => setTimeout(resolve, 0))
    if (!dirty) break
  }
  return out
}

// Fixtures are injected by rewriting the page's two useState initialisers.
const SOURCE_WITH_FIXTURES = SOURCE
  .replace('const [data, setData] = useState(null)', 'const [data, setData] = useState(__PM_DATA__)')
  .replace("const [section, setSection] = useState('constraints')", "const [section, setSection] = useState(__PM_SECTION__ || 'constraints')")

if (SOURCE_WITH_FIXTURES === SOURCE) throw new Error('fixture injection did not apply')

async function loadPanel(data, section, storage) {
  let factory = null
  const stored = storage || {}

  const sandbox = { console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {}, AbortController, URL, __PM_DATA__: data, __PM_SECTION__: section, __PM_QUEST__: QUEST_FIXTURES }
  sandbox.window = sandbox
  const head = []
  sandbox.document = {
    baseURI: 'http://127.0.0.1/',
    documentElement: { getAttribute: () => null, style: {} },
    head: {
      querySelector: selector => head.find(tag => tag.matches(selector)) || null,
      appendChild: tag => head.push(tag),
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    body: {
      style: { setProperty() {}, removeProperty() {} },
      classList: { add() {}, remove() {} },
      setAttribute() {},
      removeAttribute() {},
      append() {},
      appendChild() {},
    },
    createElement: tagName => ({
      tagName,
      attrs: {},
      textContent: '',
      setAttribute(name, value) { this.attrs[name] = value },
      matches(selector) {
        const found = /^style\[data-plugin-css="(.+)"\]$/.exec(selector)
        return Boolean(found) && this.tagName === 'style' && this.attrs['data-plugin-css'] === found[1]
      },
      remove() {},
    }),
  }
  sandbox.window.__ModuleLoader__ = { load: config => { factory = config.factory } }
  sandbox.window.localStorage = {
    getItem: key => (Object.prototype.hasOwnProperty.call(stored, key) ? stored[key] : null),
    setItem: () => {},
  }
  sandbox.fetch = async (_url, init) => {
    const payload = JSON.parse(init.body)
    const fixture = sandbox.__PM_QUEST__ && sandbox.__PM_QUEST__[payload.action]
    if (!fixture) return { ok: false, status: 500, json: async () => ({ ok: false, error: 'no fixture' }) }
    return { ok: true, status: 200, json: async () => ({ ok: true, ...fixture(payload) }) }
  }
  sandbox.window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
  sandbox.window.addEventListener = () => {}
  sandbox.window.removeEventListener = () => {}
  sandbox.requestAnimationFrame = () => 0
  sandbox.cancelAnimationFrame = () => {}
  vm.createContext(sandbox)
  vm.runInContext(SOURCE_WITH_FIXTURES, sandbox, { filename: 'client-fixture.js' })

  let panel = null
  let rowView = null
  let rowDefinition = null
  const locale = { register: () => () => {}, bind: () => key => key, subscribe: () => () => {} }
  const ctx = {
    locale,
    get: () => undefined,
    uiConversation: { events: { register(definition) { rowDefinition = definition; return () => {} } } },
    slots: {
      inject: (_name, callback) => callback(),
      register: (spec, component) => {
        if (spec && spec.name === 'main') panel = component
        if (spec && spec.name === 'conversation.chat.node' && spec.key === 'heipm-tidy-invite') rowView = component
      },
    },
    effect: fn => fn(),
  }
  const requireFor = id => {
    if (id === 'react') return React
    throw new Error(`unexpected require: ${id}`)
  }
  const modules = new Map()
  const factories = new Map()
  sandbox.window.__ModuleLoader__ = { load({ id, chunk, factory }) {
    if (id === 'dsh-heipm') factories.set(chunk, factory)
  } }
  requireFor.async = async spec => {
    if (!/^\.\/client\.[a-z]+\.js$/.test(spec)) throw new Error(`unexpected async require: ${spec}`)
    const filename = spec.slice(2)
    if (!modules.has(filename)) {
      if (!chunks.has(filename)) {
        const source = fs.readFileSync(new URL('../' + filename, import.meta.url), 'utf8')
        chunks.set(filename, new vm.Script(source, { filename }))
      }
      chunks.get(filename).runInContext(sandbox)
      if (!factories.has(filename)) throw new Error(`missing chunk registration: ${filename}`)
      modules.set(filename, factories.get(filename)(requireFor))
    }
    return modules.get(filename)
  }
  sandbox.console = { ...console, warn(message, ...args) {
    console.warn(message, ...args)
    if (/chunk failed/.test(message)) failed += 1
  } }
  if (!factory) throw new Error('module did not call __ModuleLoader__.load')
  factory(requireFor).apply(ctx)
  await new Promise(resolve => setTimeout(resolve, 0))
  if (!panel) throw new Error('main panel was not registered')
  panel.sandbox = sandbox
  panel.styles = head
  panel.rowView = rowView
  panel.rowDefinition = rowDefinition
  panel.__DBG__ = { sandbox, get questModule() { return modules.get('client.quest.js') } }
  return panel
}

const globals = [
  { id: 'dsh', label: 'DSH 全局', path: 'C:/Users/x/.dsh/AGENTS.md', displayPath: '~/.dsh/AGENTS.md', files: [] },
  { id: 'shared', label: '共享全局', path: 'C:/Users/x/.agents/AGENTS.md', displayPath: '~/.agents/AGENTS.md', files: [] },
]
const questProject = {
  id: 'p5',
  title: 'demo-quest',
  path: 'D:/demo-quest',
  displayPath: 'D:/demo-quest',
  directories: [],
  inventory: { skills: { roots: ['.dsh/skills'], items: [] }, procedures: { roots: [], dir: '', items: [] } },
}
const questDoneProject = { ...questProject, id: 'p6', title: 'demo-quest-done', path: 'D:/demo-quest-done', displayPath: 'D:/demo-quest-done' }
const questRunningProject = { ...questProject, id: 'p7', title: 'demo-quest-running', path: 'D:/demo-quest-running', displayPath: 'D:/demo-quest-running' }
const project = {
  id: 'p1',
  title: 'demo',
  path: 'D:/demo',
  displayPath: 'D:/demo',
  directories: [],
  inventory: {
    skills: { roots: ['.dsh/skills'], items: [] },
    procedures: {
      roots: ['procedures'],
      dir: 'D:/demo/.dsh/dsh-heipm/procedures',
      items: [],
    },
  },
}

const projectWithProcedures = {
  ...project,
  id: 'p2',
  title: 'demo-procedures',
  inventory: {
    ...project.inventory,
    procedures: {
      roots: ['procedures'],
      dir: 'D:/demo/.dsh/dsh-heipm/procedures',
      items: [{
        id: 'c1',
        name: '工具-演示.md',
        slug: '工具-演示', primaryType: '验证',
        role: 'card',
        kind: 'card',
        path: 'D:/demo/procedures/工具-演示.md',
        displayPath: 'D:/demo/procedures/工具-演示.md',
        size: 42,
        exists: true,
        tooLarge: false,
        content: '# 标题\n\n正文 **粗体** 与 `代码`\n\n> 引用行\n\n- 项目一\n- 项目二\n\n```bash\nnpm test\n```\n\n| a | b |\n| --- | --- |\n| 1 | 2 |',
      }, {
        id: 'c2',
        name: '脚本-批量改代码误删逻辑.md',
        slug: '脚本-批量改代码误删逻辑',
        role: 'card',
        kind: 'card',
        path: 'D:/demo/procedures/脚本-批量改代码误删逻辑.md',
        displayPath: 'D:/demo/procedures/脚本-批量改代码误删逻辑.md',
        size: 1536,
        exists: true,
        tooLarge: false,
        content: '# 脚本 卡',
      }, {
        id: 'c3',
        name: '无分类卡.md',
        slug: '无分类卡',
        role: 'card',
        kind: 'card',
        path: 'D:/demo/procedures/无分类卡.md',
        displayPath: 'D:/demo/procedures/无分类卡.md',
        size: 2048,
        exists: true,
        tooLarge: false,
        content: '# 无分类',
      }],
    },
  },
}

const projectWithLegacy = {
  ...project,
  id: 'p4',
  title: 'legacy-procedures',
  inventory: {
    ...project.inventory,
    procedures: {
      roots: ['procedures'],
      dir: 'D:/demo/.dsh/dsh-heipm/procedures',
      items: [{
        id: 'n1',
        name: '新卡-演示.md',
        slug: '新卡-演示',
        role: 'card',
        kind: 'card',
        path: 'D:/demo/.dsh/dsh-heipm/procedures/新卡-演示.md',
        displayPath: 'D:/demo/.dsh/dsh-heipm/procedures/新卡-演示.md',
        size: 42,
        exists: true,
        tooLarge: false,
        content: '# 新卡',
      }, {
        id: 'o1',
        name: '工具-老卡.md',
        slug: '工具-老卡',
        role: 'card',
        kind: 'card',
        path: 'D:/demo/procedures/工具-老卡.md',
        displayPath: 'D:/demo/procedures/工具-老卡.md',
        size: 42,
        exists: true,
        tooLarge: false,
        content: '# 老卡',
      }, {
        id: 'o2',
        name: '_inbox.md',
        slug: '_inbox',
        role: 'meta',
        kind: 'meta',
        path: 'D:/demo/procedures/_inbox.md',
        displayPath: 'D:/demo/procedures/_inbox.md',
        size: 12,
        exists: true,
        tooLarge: false,
        content: '# inbox',
      }],
      legacy: [
        { name: '工具-老卡.md', root: 'procedures', path: 'D:/demo/procedures/工具-老卡.md', displayPath: 'D:/demo/procedures/工具-老卡.md' },
        { name: '_inbox.md', root: 'procedures', path: 'D:/demo/procedures/_inbox.md', displayPath: 'D:/demo/procedures/_inbox.md' },
      ],
    },
  },
}

const projectWithAgentsDoc = {
  ...project,
  id: 'p3',
  title: 'legacy-host',
  directories: [{
    path: 'D:/demo',
    relativePath: '.',
    files: [{
      name: 'AGENTS.md',
      relativePath: 'AGENTS.md',
      path: 'D:/demo/AGENTS.md',
      displayPath: 'D:/demo/AGENTS.md',
      exists: true,
      content: '# AGENTS.md\n',
      size: 12,
      version: '12:1',
    }],
  }],
}

const cases = [
  ['global+skills', { projects: [], globals }, 'skills', 'global.scoped.title'],
  ['global+procedures', { projects: [], globals }, 'procedures', 'global.scoped.title'],
  ['project+skills', { projects: [project], globals: [] }, 'skills', 'empty.skills.title'],
  ['project+procedures', { projects: [project], globals: [] }, 'procedures', 'empty.procedures.title'],
  ['project+procedures+disabled', { projects: [project], globals: [], proceduresEnabled: false }, 'procedures',
    'section.constraints.title', 'section.procedures.title'],
  ['project+procedures+rows', { projects: [projectWithProcedures], globals: [] }, 'procedures', '42 B'],
  ['project+procedures+legacy', { projects: [projectWithLegacy], globals: [], proceduresEnabled: true }, 'procedures',
    'procedures.legacy.migrate'],
  ['project+procedures+legacy-names', { projects: [projectWithLegacy], globals: [], proceduresEnabled: true }, 'procedures',
    '_inbox.md'],
  ['project+procedures+groups', { projects: [projectWithProcedures], globals: [] }, 'procedures', 'procedures.group.other'],
  ['project+procedures+collapsed', { projects: [projectWithProcedures], globals: [] }, 'procedures', '2.0 KB', '42 B',
    { 'dsh-heipm:proceduresCollapsed:v1': JSON.stringify(['保障']) }],
  ['project+procedures+open-action', { projects: [projectWithProcedures], globals: [] }, 'procedures', 'global.open', '粗体'],
  ['project+procedures+no-inline-preview', { projects: [projectWithProcedures], globals: [] }, 'procedures', '工具-演示', '项目二'],
  ['project+resizer-sections', { projects: [project], globals: [] }, 'procedures', 'col.sections · 208px'],
  ['project+constraints+editor', { projects: [projectWithAgentsDoc], globals: [] }, 'constraints', 'AGENTS.md', 'col.files'],
  ['project+quest+hidden', { projects: [project], globals: [], questEnabled: false }, 'quest', 'section.constraints.title', 'section.quest.title'],
  ['project+quest+entry', { projects: [project], globals: [], questEnabled: true }, 'constraints', 'section.quest.title'],
  ['project+quest+tree', { projects: [questProject], globals: [], questEnabled: true }, 'quest', '前端验证码组件', null, null, null, false],
  ['project+quest+groups', { projects: [questProject], globals: [], questEnabled: true }, 'quest', 'group.done', '二、初始化'],
  ['project+quest+empty-open', { projects: [questDoneProject], globals: [], questEnabled: true }, 'quest', 'group.done', 'group.open · 0'],
  ['project+quest+running', { projects: [questRunningProject], globals: [], questEnabled: true }, 'quest', '正在跑的活', null, null, null, false],
  ['project+quest+running-chip', { projects: [questRunningProject], globals: [], questEnabled: true }, 'quest', 'summary.running', 'summary.running · 0'],
  ['project+procedures+legacy-budget', { projects: [projectWithLegacy], globals: [], proceduresEnabled: true }, 'procedures',
    'procedures.legacy.title', null, null, { word: '工具-老卡', max: 3 }],
  ['project+no-header', { projects: [project], globals: [] }, 'constraints', 'group.projects', 'page.title'],
  ['project+group-count', { projects: [project, projectWithProcedures], globals }, 'constraints', 'group.projects 2', 'count.projects'],
  ['project+groups-collapsed', { projects: [project], globals }, 'constraints', 'group.projects', 'D:/demo',
    { 'dsh-heipm:listGroupsCollapsed:v1': JSON.stringify(['projects']) }],
  ['project+groups-collapsed-globals', { projects: [project], globals }, 'constraints', 'group.global', 'D:/demo',
    { 'dsh-heipm:listGroupsCollapsed:v1': JSON.stringify(['projects']) }],
]

let failed = 0
for (const [name, data, section, expected, absent, storage, budget, asyncChunk] of cases) {
  try {
    const panel = await loadPanel(data, section, storage)
    void asyncChunk
    const out = await renderStable(panel({}))
    const text = out.join(' ')
    if (!text.includes(expected)) {
      failed += 1
      console.error(`FAIL ${name}: rendered without "${expected}"`)
      if (process.env.SMOKE_TRACE) console.error('TRACE ' + name + ' :: ' + text.slice(-400))
    } else if (absent && text.includes(absent)) {
      failed += 1
      console.error(`FAIL ${name}: rendered forbidden "${absent}"`)
    } else if (budget && (text.match(new RegExp(budget.word, 'g')) || []).length > budget.max) {
      failed += 1
      console.error(`FAIL ${name}: "${budget.word}" appears more than ${budget.max} times (leaked into the card list)`)
    } else if (name === 'project+quest+running') {
      const sheet = panel.styles.find(tag => tag.attrs['data-plugin-css'] === 'heipm:quest')
      if (!sheet || !sheet.textContent.includes('pm-quest-spin') || !sheet.textContent.includes('@keyframes pm-quest-spin')) {
        failed += 1
        console.error('FAIL project+quest+running: the spinning icon is missing from the quest stylesheet')
      } else {
        console.log(`ok   ${name}`)
      }
    } else if (name === 'project+quest+tree') {
      const sheet = panel.styles.find(tag => tag.attrs['data-plugin-css'] === 'heipm:quest')
      const missing = []
      if (!sheet || !sheet.textContent.includes('pm-quest-box')) missing.push('the quest stylesheet is not installed in head')
      // 卡片视图：网格容器 + 卡片本体 + 切换按钮都得在样式表里。
      for (const token of ['pm-quest-gridcard', 'data-layout="grid"', 'pm-quest-layout-btn']) {
        if (!sheet || !sheet.textContent.includes(token)) missing.push('the quest stylesheet is missing ' + token)
      }
      // 卡片宽度走 CSS 变量，具体像素由滑块内联给出。
      if (!sheet || !sheet.textContent.includes('var(--pm-card-min')) missing.push('the card width variable is missing')
      for (const token of ['CARD_MIN_WIDTH', 'CARD_MAX_WIDTH', 'clampCardWidth', 'function readCardWidth', 'function writeCardWidth', "'dsh-heipm:quest:cardwidth:'", "type: 'range'"]) {
        if (!QUEST_SOURCE.includes(token)) missing.push('the card width slider is incomplete: ' + token)
      }
      // 排列方式用图标，不再用文字按钮；顶部整块要能吸顶。
      if (!QUEST_SOURCE.includes('function layoutIcon')) missing.push('the layout switch does not use icons')
      if (!sheet || !sheet.textContent.includes('pm-quest-slider')) missing.push('the slider styles are missing')
      if (!sheet || !sheet.textContent.includes('position: sticky')) missing.push('the header bar is not sticky')
      if (!QUEST_SOURCE.includes('pm-quest-headbar')) missing.push('the header bar wrapper is missing')
      // 滑块必须在按钮组左边，否则切布局时右边的按钮会左右跳。
      if (!(QUEST_SOURCE.indexOf('widthSlider,') > 0 && QUEST_SOURCE.indexOf('widthSlider,') < QUEST_SOURCE.indexOf("className: 'pm-quest-layout'"))) {
        missing.push('the width slider is not placed before the layout switch')
      }
      if (!QUEST_SOURCE.includes("'data-hidden': layout === 'grid' ? 'false' : 'true'")) {
        missing.push('the slider does not keep its slot in list mode')
      }
      // 旧 Markdown 未迁移时必须给出提示与命令，而不是静默显示空清单。
      for (const token of ['pm-quest-legacy', 'migrateCommand', 'legacy.note', "doc.legacyPath"]) {
        if (!QUEST_SOURCE.includes(token)) missing.push('the legacy migration hint is missing: ' + token)
      }
      // 空清单和"清单太大"必须分开：合并判断会把空列表报成太大。
      if (QUEST_SOURCE.includes('doc.tooLarge || !doc.items.length')) {
        missing.push('the empty list is still reported as too large')
      }
      if (!QUEST_SOURCE.includes('emptyDb.title')) missing.push('the empty list state has no dedicated copy')
      // 源码契约：追踪视图必须强制列表，不能跟着布局切成卡片。
      if (!QUEST_SOURCE.includes("'data-layout': 'list' }, trackedItems.map(renderListItem)")) {
        missing.push('the tracking view does not force the list layout')
      }
      // 证据：有证据给可点胶囊，待验收无证据给红标；点胶囊不能顺手改状态。
      if (!sheet || !sheet.textContent.includes('pm-quest-ev')) missing.push('the evidence pill styles are missing')
      for (const token of ['function evidenceButton', 'function copyEvidence', 'pm-quest-ev-body', 'evidence.missing', "'data-kind': 'evidence'"]) {
        if (!QUEST_SOURCE.includes(token)) missing.push('the evidence view is incomplete: ' + token)
      }
      if (!/event\.stopPropagation\(\)[\s\S]{0,80}setEvidenceView\(/.test(QUEST_SOURCE)) {
        missing.push('opening the evidence dialog must not toggle the task state')
      }
      // smoke 不加载 locale，t() 原样返回 key，所以断言 key 本身。
      if (!text.includes('evidence.badge')) missing.push('the evidence pill is not rendered')
      if (!text.includes('evidence.missing')) missing.push('the awaiting task without evidence has no warning')
      // 证据正文按 Markdown 渲染：解析器必须真的把各种块解析出来，而不只是字符串里有个函数名。
      if (!/h\('div', \{ className: 'pm-quest-ev-body' \}, h\(MarkdownView/.test(QUEST_SOURCE)) {
        missing.push('the evidence dialog does not render markdown')
      }
      // projectPath 必须一路传到解析器，否则图片会被解析成 projectPath= 的空路径。
      if (!/function MarkdownView\(\{ content, projectPath \}\)/.test(QUEST_SOURCE) || !QUEST_SOURCE.includes('parseMarkdown(content, projectPath')) {
        missing.push('MarkdownView drops projectPath instead of forwarding it')
      }
      for (const token of ['function resolveEvidenceSrc', 'function EvidenceImage', "'/dsh-heipm/asset'"]) {
        if (!QUEST_SOURCE.includes(token)) missing.push('the evidence image support is missing: ' + token)
      }
      if (!sheet || !sheet.textContent.includes('.pm-quest-ev-body .pm-md')) {
        missing.push('the evidence markdown styles are missing')
      }
      const mdStart = QUEST_SOURCE.indexOf('    function resolveEvidenceSrc(')
      const mdEnd = QUEST_SOURCE.indexOf('    function MarkdownView(')
      if (mdStart < 0 || mdEnd < 0) {
        missing.push('the evidence markdown parser is missing')
      } else {
        const sample = [
          '![存档](.dsh/shots/off.jpg)',

          '# 标题',
          '',
          '- 甲 `x`',
          '',
          '```',
          'code',
          '```',
          '',
          '**粗**',
          '',
          '| a | b |',
          '| --- | --- |',
          '| 1 | 2 |',
        ].join('\n')
        const probe = { __md: null }
        vm.createContext(probe)
        try {
          vm.runInContext(
            'const h = (type, props, ...children) => ({ type, props, children })\n'
            + 'const useMemo = fn => fn()\n' + 'const useState = value => [value, () => {}]\n'
            + QUEST_SOURCE.slice(mdStart, mdEnd)
            + '\n__md = parseMarkdown(' + JSON.stringify(sample) + ',' + JSON.stringify('D:/demo-quest') + ')',
            probe,
          )
        } catch (error) {
          missing.push('the markdown parser threw: ' + error.message)
        }
        const out = JSON.stringify(probe.__md || [])
        for (const tag of ['"h1"', '"ul"', '"pre"', '"strong"', '"table"']) {
          if (!out.includes(tag)) missing.push('markdown did not produce ' + tag)
        }
        // 图片要变成插件资源地址，而不是原样留在文本里。
        if (!/asset\?projectPath=[^"]*&p=[^"]*off\.jpg/.test(out)) missing.push('markdown did not turn the image into an asset url')
      }
      // 布局选择要落地到本地存储。
      for (const token of ["'dsh-heipm:quest:layout:'", 'function readLayout', 'function writeLayout']) {
        if (!QUEST_SOURCE.includes(token)) missing.push('the layout choice is not persisted: ' + token)
      }
      if (missing.length) {
        failed += 1
        console.error('FAIL project+quest+tree: ' + missing.join('; '))
      } else {
        console.log(`ok   ${name}`)
      }
    } else {
      console.log(`ok   ${name}`)
    }
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}: threw ${error && error.stack ? error.stack.split('\n')[0] : error}`)
  }
}

// ---- card detail dialog: open by button, dirty guard, top actions ----
try {
  const node = (type, predicate = () => true) => renderedNodes.find(item => item && item.type === type && item.props && predicate(item.props))
  const button = label => node('button', props => props.children === label || (Array.isArray(props.children) && props.children.includes(label)))
  const globalProject = { ...projectWithProcedures, inventory: { ...projectWithProcedures.inventory, procedures: { ...projectWithProcedures.inventory.procedures, global: true } } }
  const panel = await loadPanel({ projects: [globalProject], globals: [], sharedProcedures: { global: true, items: globalProject.inventory.procedures.items } }, 'procedures')
  panel.__DBG__.sandbox.__PM_QUEST__['procedure.fields'] = () => ({ result: { rev: 1, card: { title: '演示标题', summary: '', meta: {}, triggers: ['触发词'], anchors: [], steps: [{ kind: 'step', text: '先做这个' }], checks: ['检查项'], antipatterns: [], notes: [] } } })
  let text = (await renderStable(panel({}))).join(' ')
  const row = node('div', props => props.className === 'pm-proc-row')
  const open = node('button', props => String(props.className || '').includes('pm-proc-row-open'))
  if (!row || typeof row.props.onClick === 'function') throw new Error('card row itself must not be clickable')
  if (!open || open.props.children !== 'global.open') throw new Error('card row is missing its Open button')
  if (text.includes('粗体')) throw new Error('card body must stay hidden until Open is pressed')
  open.props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  for (const token of ['粗体', '项目二', 'npm test', 'global.edit', 'global.delete', 'global.close']) {
    if (!text.includes(token)) throw new Error('view dialog missing ' + token)
  }
  const dialog = node('div', props => props.role === 'dialog')
  if (!dialog || dialog.props['aria-modal'] !== 'true') throw new Error('detail view is not a modal dialog')
  button('global.edit').props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  if (!text.includes('form.title') || !text.includes('form.checks') || !text.includes('触发词')) throw new Error('edit dialog does not reuse the structured form')
  button('global.cancel').props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  const newButton = button('global.new')
  if (!newButton) throw new Error('new card button missing')
  if (!text.includes('global.open')) throw new Error('closing the dialog should return to the list')
  newButton.props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  if (!text.includes('global.save') || !text.includes('global.cancel')) throw new Error('edit dialog actions missing')
  if (text.includes('global.unsavedTitle')) throw new Error('pristine new card must close without a dirty prompt')
  button('global.cancel').props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  if (!text.includes('global.open') || text.includes('global.unsavedTitle')) throw new Error('pristine cancel should close directly')
  button('global.new').props.onClick()
  await renderStable(panel({}))
  const nameInput = node('input', props => props['aria-label'] === 'global.name')
  if (!nameInput) throw new Error('new card name input missing')
  nameInput.props.onChange({ target: { value: '新卡' } })
  text = (await renderStable(panel({}))).join(' ')
  if (!text.includes('global.unsaved')) throw new Error('edited card should show the unsaved marker')
  button('global.cancel').props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  for (const token of ['global.unsavedTitle', 'global.unsavedBody', 'global.keepEditing', 'global.discard', 'global.saveAndClose']) {
    if (!text.includes(token)) throw new Error('dirty close prompt missing ' + token)
  }
  button('global.keepEditing').props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  if (text.includes('global.unsavedTitle') || !text.includes('form.title')) throw new Error('keep editing should return to the form')
  button('global.cancel').props.onClick()
  await renderStable(panel({}))
  button('global.discard').props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  if (text.includes('form.title') || !text.includes('global.open')) throw new Error('discard should close the dialog')
  const sheet = panel.styles.find(tag => tag.attrs && tag.attrs['data-dsh-heipm-procedures'] !== undefined)
  if (!sheet) throw new Error('procedures stylesheet missing')
  if (!/\.pm-card-head\s*\{[^}]*flex:\s*0 0 auto/.test(sheet.textContent)) throw new Error('dialog header must not scroll')
  if (!/\.pm-card-scroll\s*\{[^}]*overflow:\s*auto/.test(sheet.textContent)) throw new Error('dialog body must own the scrolling')
  // 回归：弹窗规则必须位于顶层。曾误插进 max-width:1180px 的旧媒体查询，竖屏正常、横屏完全失效。
  for (const selector of ['.pm-card-overlay,', '.pm-card-head {', '.pm-card-scroll {', '.pm-card-confirm {']) {
    const at = sheet.textContent.indexOf(selector)
    if (at < 0) throw new Error('dialog style missing: ' + selector)
    let depth = 0
    for (let i = 0; i < at; i += 1) {
      if (sheet.textContent[i] === '{') depth += 1
      else if (sheet.textContent[i] === '}') depth -= 1
    }
    if (depth !== 0) throw new Error('dialog styles must sit outside media queries: ' + selector)
  }
  console.log('ok   project+procedures+card-dialog')
} catch (error) {
  failed += 1
  console.error('FAIL project+procedures+card-dialog: ' + (error && error.message || error))
}


// ---- feedback center: queue filters, toolbar, drawer, state transitions, cardfix entry ----
try {
  FEEDBACK_STATE.items = [
    { id: 'note:1', seq: 1, project: 'D:/projA', kind: 'pit', note: '先跑生成脚本再构建', text: '- [2026-12-10] 先跑生成脚本再构建', status: 'open', tool: '', cardId: '', cardName: '', linkedRev: null, createdAt: '2026-12-10T00:00:00.000Z', updatedAt: '2026-12-10T00:00:00.000Z', resolvedAt: null, resolvedBy: '', resolution: '', history: [{ action: 'create', from: '', to: 'open', detail: '', actor: 'agent', createdAt: '2026-12-10T00:00:00.000Z' }] },
    { id: 'note:2', seq: 2, project: 'D:/projB', kind: 'cardfix', note: '修复卡片步骤', text: '- [2026-12-12] 修复卡片步骤', status: 'open', tool: '', cardId: 'c1', cardName: '工具-演示', linkedRev: null, createdAt: '2026-12-12T00:00:00.000Z', updatedAt: '2026-12-12T00:00:00.000Z', resolvedAt: null, resolvedBy: '', resolution: '', history: [{ action: 'create', from: '', to: 'open', detail: '', actor: 'agent', createdAt: '2026-12-12T00:00:00.000Z' }] },
    { id: 'note:3', seq: 3, project: 'D:/projA', kind: 'toolbug', note: 'proc_report 返回空结果', text: '- [2026-12-14] proc_report 返回空结果', status: 'in_progress', tool: 'proc_report', plugin: 'dsh-heipm', cardId: '', cardName: '', linkedRev: null, createdAt: '2026-12-14T00:00:00.000Z', updatedAt: '2026-12-15T00:00:00.000Z', resolvedAt: null, resolvedBy: '', resolution: '', history: [{ action: 'create', from: '', to: 'open', detail: '', actor: 'agent', createdAt: '2026-12-14T00:00:00.000Z' }, { action: 'start', from: 'open', to: 'in_progress', detail: '', actor: 'user', createdAt: '2026-12-15T00:00:00.000Z' }] },
    { id: 'note:4', seq: 4, project: 'D:/projC', kind: 'toolbug', note: '旧工具 bug 已修复', text: '- [2026-11-01] 旧工具 bug 已修复', status: 'resolved', tool: 'proc_find', plugin: 'dsh-heipm', cardId: '', cardName: '', linkedRev: null, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-03T00:00:00.000Z', resolvedAt: '2026-11-03T00:00:00.000Z', resolvedBy: 'user', resolution: 'fixed v1.2', history: [{ action: 'create', from: '', to: 'open', detail: '', actor: 'agent', createdAt: '2026-11-01T00:00:00.000Z' }, { action: 'resolve', from: 'in_progress', to: 'resolved', detail: 'fixed v1.2', actor: 'user', createdAt: '2026-11-03T00:00:00.000Z' }] },
    { id: 'note:5', seq: 5, project: 'D:/projB', kind: 'toolbug', note: '其他插件截图超时', text: '- [2026-12-16] 其他插件截图超时', status: 'open', tool: 'cua.getScreenshot', plugin: 'other', cardId: '', cardName: '', linkedRev: null, createdAt: '2026-12-16T00:00:00.000Z', updatedAt: '2026-12-16T00:00:00.000Z', resolvedAt: null, resolvedBy: '', resolution: '', history: [{ action: 'create', from: '', to: 'open', detail: '', actor: 'agent', createdAt: '2026-12-16T00:00:00.000Z' }] },
  ]
  const flat = node => {
    if (node === null || node === undefined || node === false || node === true) return ''
    if (Array.isArray(node)) return node.map(flat).join(' ')
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (typeof node === 'object') return flat(node.props ? node.props.children : null)
    return ''
  }
  const findNode = (type, predicate = () => true) => renderedNodes.find(item => item && item.type === type && item.props && predicate(item.props))
  const findButton = label => findNode('button', props => flat(props.children).includes(label))
  const rows = () => renderedNodes.filter(item => item && item.type === 'tr' && item.props && typeof item.props.onClick === 'function')
  const summaries = () => renderedNodes.filter(item => item && item.type === 'div' && item.props && item.props.className === 'pm-fb-summary').map(item => flat(item.props.children))
  const globalProject = { ...projectWithProcedures, inventory: { ...projectWithProcedures.inventory, procedures: { ...projectWithProcedures.inventory.procedures, global: true } } }
  const panel = await loadPanel({ projects: [globalProject], globals: [], sharedProcedures: { global: true, items: globalProject.inventory.procedures.items } }, 'procedures')
  panel.__DBG__.sandbox.__PM_QUEST__['procedure.fields'] = () => ({ result: { rev: 1, card: { title: '演示标题', summary: '', meta: {}, triggers: [], anchors: [], steps: [], checks: [], antipatterns: [], notes: [] } } })
  let text = (await renderStable(panel({}))).join(' ')
  for (const token of ['views.cards', 'views.feedback', 'feedback.queue.active', 'feedback.filter.allProjects', 'feedback.sort.updated']) if (!text.includes(token)) throw new Error('feedback chrome missing ' + token)
  if (rows().length !== 4) throw new Error('active queue should show 4 open items, got ' + rows().length)
  if (summaries().some(value => value.includes('旧工具 bug'))) throw new Error('archived item leaked into open queue')
  if (panel.__DBG__.sandbox.__PM_QUEST__['procedure.feedback']({ op: 'list' }).result.total !== 5) throw new Error('default fixture not wired')

  findNode('button', props => props.role === 'tab' && flat(props.children).includes('views.feedback')).props.onClick()
  await renderStable(panel({}))
  const host = findNode('div', props => props.className === 'pm-fb-host')
  if (!host || host.props.hidden !== false) throw new Error('feedback tab did not become active')
  text = (await renderStable(panel({}))).join(' ')
  if (!text.includes('feedback.agent.chooseText') || findButton('feedback.agent.copy')) throw new Error('active queue should only point to type tabs, not show a copyable prompt')
  if (text.includes('feedback.agent.pit') || text.includes('feedback.agent.toolbugHeipm') || text.includes('feedback.agent.toolbugOther')) throw new Error('active queue must not show a type-specific prompt')

  const queueButton = key => findNode('button', props => props.className === 'pm-fb-queue' && flat(props.children).includes(key))
  const promptNode = () => renderedNodes.find(item => item && item.type === 'div' && item.props && item.props.className === 'pm-fb-agent')
  const promptText = () => { const box = promptNode(); return box ? flat(box.props.children) : '' }
  const clickQueue = async key => { queueButton(key).props.onClick(); await renderStable(panel({})); text = renderedNodes.join(' ') }

  await clickQueue('feedback.queue.pit')
  if (!promptText().includes('feedback.agent.pit') || !findButton('feedback.agent.copy')) throw new Error('pit queue should show its own copyable prompt')
  if (rows().length !== 1 || promptText().includes('feedback.agent.toolbug')) throw new Error('pit prompt should replace the generic prompt')
  findNode('input', props => props['aria-label'] === 'feedback.search.placeholder').props.onChange({ target: { value: '生成脚本' } })
  text = (await renderStable(panel({}))).join(' ')
  if (!promptText().includes('feedback.agent.scopeFilters') || !promptText().includes('search="生成脚本"') || !promptText().includes('feedback.agent.scopeSeqs')) throw new Error('pit prompt should follow search filter and seq list: ' + promptText())
  findButton('feedback.clear').props.onClick()
  await renderStable(panel({}))

  await clickQueue('feedback.queue.cardfix')
  if (!promptText().includes('feedback.agent.cardfix') || rows().length !== 1) throw new Error('cardfix queue should show its own prompt')
  await clickQueue('feedback.queue.toolbugHeipm')
  if (!promptText().includes('feedback.agent.toolbugHeipm') || rows().length !== 1 || !summaries()[0].includes('proc_report')) throw new Error('dsh-heipm queue should only show dsh-heipm toolbugs with its prompt')
  findNode('select', props => props['aria-label'] === 'feedback.filter.status').props.onChange({ target: { value: 'in_progress' } })
  text = (await renderStable(panel({}))).join(' ')
  if (!promptText().includes('status=in_progress')) throw new Error('prompt should follow status filter: ' + promptText())
  findNode('select', props => props['aria-label'] === 'feedback.filter.status').props.onChange({ target: { value: 'all' } })
  await renderStable(panel({}))
  await clickQueue('feedback.queue.toolbugOther')
  if (!promptText().includes('feedback.agent.toolbugOther') || rows().length !== 1 || !summaries()[0].includes('其他插件截图超时')) throw new Error('other-plugin queue should only show other plugin toolbugs with its prompt')
  findNode('select', props => props['aria-label'] === 'feedback.filter.project').props.onChange({ target: { value: 'D:/projA' } })
  text = (await renderStable(panel({}))).join(' ')
  if (rows().length !== 0 || promptText() !== '') throw new Error('prompt should hide when filters leave no rows')
  findButton('feedback.clear').props.onClick()
  await renderStable(panel({}))

  queueButton('feedback.queue.archived').props.onClick()
  await renderStable(panel({}))
  if (rows().length !== 1 || !summaries()[0].includes('旧工具 bug')) throw new Error('archived queue filter failed')
  if (promptNode()) throw new Error('archived queue should not show an agent prompt')
  queueButton('feedback.queue.active').props.onClick()
  await renderStable(panel({}))

  findNode('select', props => props['aria-label'] === 'feedback.filter.project').props.onChange({ target: { value: 'D:/projA' } })
  await renderStable(panel({}))
  if (rows().length !== 2) throw new Error('project filter should leave 2 rows')
  findNode('input', props => props['aria-label'] === 'feedback.search.placeholder').props.onChange({ target: { value: 'proc_report' } })
  await renderStable(panel({}))
  if (rows().length !== 1 || !summaries()[0].includes('proc_report')) throw new Error('search + project filter failed')
  findButton('feedback.clear').props.onClick()
  await renderStable(panel({}))
  if (rows().length !== 4) throw new Error('clear filters should restore 4 rows')
  findNode('select', props => props['aria-label'] === 'feedback.filter.status').props.onChange({ target: { value: 'in_progress' } })
  await renderStable(panel({}))
  if (rows().length !== 1 || !summaries()[0].includes('proc_report')) throw new Error('status filter failed')
  findButton('feedback.clear').props.onClick()
  await renderStable(panel({}))

  rows().find(row => flat(row.props.children).includes('proc_report')).props.onClick()
  await renderStable(panel({}))
  if (!findNode('aside', props => props.className === 'pm-fb-detail')) throw new Error('detail drawer did not open')
  findButton('feedback.action.resolve').props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  if (!text.includes('feedback.detail.requiredResolve')) throw new Error('resolve without note should show validation')
  findNode('textarea', props => String(props.className || '').includes('pm-proc-field')).props.onChange({ target: { value: 'fixed v1.3' } })
  await renderStable(panel({}))
  findButton('feedback.action.resolve').props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  if (!text.includes('feedback.status.resolved') || !text.includes('feedback.history.resolve') || !findButton('feedback.action.reopen')) throw new Error('resolve did not update drawer and history')
  if (rows().length !== 3) throw new Error('resolved item should leave active queue')
  findButton('feedback.action.reopen').props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  if (!text.includes('feedback.action.start') || rows().length !== 4) throw new Error('reopen did not restore active item')
  findNode('button', props => props['aria-label'] === 'feedback.detail.close').props.onClick()
  await renderStable(panel({}))

  rows().find(row => flat(row.props.children).includes('修复卡片步骤')).props.onClick()
  await renderStable(panel({}))
  const fixButton = findButton('feedback.action.fixCard')
  if (!fixButton) throw new Error('cardfix drawer is missing Fix card')
  fixButton.props.onClick()
  text = (await renderStable(panel({}))).join(' ')
  if (!text.includes('feedback.fromCardfix') || !text.includes('#2')) throw new Error('Fix card did not reuse the editor with feedback context')
  findButton('global.cancel').props.onClick()
  await renderStable(panel({}))

  const source = fs.readFileSync(new URL('../client.procedures.js', import.meta.url), 'utf8')
  for (const token of ['procedure.feedback', 'card.feedbackSeq', 'openFeedbackCardfix', 'pm-fb-toolbar', 'feedback.filter.project']) if (!source.includes(token)) throw new Error('feedback source contract missing ' + token)
  if (!/\.pm-fb-detail\s*\{[^}]*overflow:\s*auto/.test(panel.styles.find(tag => tag.attrs && tag.attrs['data-dsh-heipm-procedures'] !== undefined).textContent) && !/\.pm-fb-detail-body\s*\{[^}]*overflow:\s*auto/.test(panel.styles.find(tag => tag.attrs && tag.attrs['data-dsh-heipm-procedures'] !== undefined).textContent)) throw new Error('drawer body must scroll')
  console.log('ok   project+procedures+feedback-center')
} catch (error) {
  failed += 1
  console.error('FAIL project+procedures+feedback-center: ' + (error && error.message || error))
}

// ---- narrow shell: navigation moves to the top, project picker stays searchable ----
try {
  const at = SOURCE.indexOf('@container pm-shell (max-width: 1199.98px)')
  if (at < 0) throw new Error('shell must switch by its own container width')
  if (!SOURCE.includes('container-type: inline-size;')) throw new Error('shell container is missing inline-size containment')
  if (SOURCE.includes('@media (max-width: 980px)')) throw new Error('old viewport stacking must not compete with the shell')
  for (const rule of [
    '.pm-col.projects, .pm-col.sections, .pm-body > .pm-resizer { display: none; }',
    '.pm-col.main { flex: 1 1 auto; width: 100%; min-height: 0; border-right: 0; }',
    '.pm-body { flex-direction: column; overflow: hidden; }',
  ]) {
    if (SOURCE.indexOf(rule, at) < 0) throw new Error('narrow shell rule missing: ' + rule)
  }
  if (!SOURCE.slice(at).includes('.pm-compact { display: block;')) throw new Error('compact navigation is not shown by the container query')

  const panel = await loadPanel({ projects: [project, projectWithProcedures], globals }, 'constraints')
  await renderStable(panel({}))
  const trigger = () => renderedNodes.find(item => item.type === 'button' && item.props.className === 'pm-compact-project')
  const compactTitle = () => renderedNodes.find(item => item.props && item.props.className === 'pm-compact-project-title')
  const optionButtons = () => renderedNodes.filter(item => item.type === 'button' && typeof item.props.key === 'string' && item.props.key.startsWith('compact-') && String(item.props.className).startsWith('pm-item'))
  if (!trigger()) throw new Error('compact project trigger is not rendered')
  if (trigger().props['aria-expanded'] !== false) throw new Error('project picker should start closed')
  if (!compactTitle() || compactTitle().props.children !== 'demo') throw new Error('project trigger should show the current project')
  const tabs = renderedNodes.filter(item => item.type === 'button' && item.props.role === 'tab' && String(item.props.className).startsWith('pm-compact-tab'))
  if (tabs.length !== 4 || tabs.filter(item => item.props['aria-selected'] === 'true').length !== 1) throw new Error('compact section tabs should expose exactly one selected tab')
  if (!renderedNodes.some(item => item.type === 'aside' && item.props.className === 'pm-col projects') || !renderedNodes.some(item => item.type === 'aside' && item.props.className === 'pm-col sections') || !renderedNodes.some(item => item.type === 'main' && item.props.className === 'pm-col main')) throw new Error('wide three-column structure must stay in the DOM')
  if (renderedNodes.some(item => item.props && item.props.id === 'pm-compact-projects')) throw new Error('project picker should not render before it is opened')

  trigger().props.onClick()
  await renderStable(panel({}))
  if (!renderedNodes.some(item => item.props && item.props.id === 'pm-compact-projects' && item.props.role === 'dialog' && item.props['aria-expanded'] === undefined)) throw new Error('compact project picker did not open')
  if (trigger().props['aria-expanded'] !== true) throw new Error('trigger must report the open picker')
  if (optionButtons().length !== 4) throw new Error('picker should list two projects and two global scopes')
  const compactInput = renderedNodes.find(item => item.type === 'input' && item.props.className === 'pm-compact-search-input')
  if (!compactInput || compactInput.props.placeholder !== 'search.placeholder') throw new Error('compact picker is missing its search field')
  compactInput.props.onChange({ target: { value: 'procedures' } })
  await renderStable(panel({}))
  const filtered = optionButtons()
  if (filtered.length !== 1 || filtered[0].props.key !== 'compact-project:p2') throw new Error('compact project search should reuse the existing fuzzy filter')
  if (!filtered[0].props.className.includes('active')) throw new Error('filtered current project should be highlighted')
  filtered[0].props.onClick()
  await renderStable(panel({}))
  if (renderedNodes.some(item => item.props && item.props.id === 'pm-compact-projects')) throw new Error('choosing a project should close the picker')
  if (trigger().props['aria-expanded'] !== false) throw new Error('trigger should collapse after choosing a project')
  if (compactTitle().props.children !== 'demo-procedures') throw new Error('choosing a project should reuse the existing selection logic')
  console.log('ok   project+shell-compact-navigation')
} catch (error) {
  failed += 1
  console.error('FAIL project+shell-compact-navigation: ' + (error && error.message || error))
}

// ---- quest tracking tab: only the number of tracked top-level requirements ----
try {
  if (QUEST_SOURCE.includes('track.left')) throw new Error('per-requirement remaining label should be removed')
  const storage = { 'dsh-heipm:quest:tracked:D:/demo-quest': JSON.stringify([1, 4]) }
  const panel = await loadPanel({ projects: [questProject], globals: [], questEnabled: true }, 'quest', storage)
  await renderStable(panel({}))
  const trackTab = () => renderedNodes.find(item => item.type === 'button' && item.props && item.props['data-view'] === 'track')
  const tab = trackTab()
  if (!tab) throw new Error('tracking tab is missing')
  const kids = Array.isArray(tab.props.children) ? tab.props.children : [tab.props.children]
  const counts = kids.filter(item => item && item.props && item.props.className === 'pm-quest-tab-count')
  if (counts.length !== 1) throw new Error('tracking tab should show exactly one count, got ' + counts.length)
  if (counts[0].props.children !== '2') throw new Error('tracking tab should show the two tracked requirements, got ' + counts[0].props.children)
  if (JSON.stringify(tab.props.children).includes('track.left')) throw new Error('tracking tab still lists per-requirement remaining counts')
  console.log('ok   project+quest+tracking-count')
} catch (error) {
  failed += 1
  console.error('FAIL project+quest+tracking-count: ' + (error && error.message || error))
}

// ---- quest suspended state: status menu, reason prompt, metadata, restore ----
try {
  pausedDoc = JSON.parse(JSON.stringify(QUEST_PAUSED_BASE))
  lastStateRequest = null
  const pausedProject = { ...questProject, id: 'p8', title: 'demo-quest-paused', path: 'D:/demo-quest-paused', displayPath: 'D:/demo-quest-paused' }
  const panel = await loadPanel({ projects: [pausedProject], globals: [], questEnabled: true }, 'quest')
  const flat = node => {
    if (node === null || node === undefined || node === false || node === true) return ''
    if (Array.isArray(node)) return node.map(flat).join(' ')
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (typeof node === 'object') return flat(node.props ? node.props.children : null)
    return ''
  }
  const find = (type, predicate) => renderedNodes.find(item => item && item.type === type && item.props && predicate(item.props))
  const rowAt = line => renderedNodes.find(item => item && item.type === 'div' && item.props && String(item.props.className || '').includes('pm-quest-row') && item.props['data-line'] === line)
  const choices = () => renderedNodes.filter(item => item && item.type === 'button' && item.props && item.props.role === 'menuitemradio')
  const boxFor = title => renderedNodes.find(item => item && item.type === 'button' && item.props && item.props.className === 'pm-quest-box' && String(item.props['aria-label'] || '').includes(title))
  const clickEvent = () => ({ currentTarget: { getBoundingClientRect: () => ({ left: 120, top: 200, bottom: 222, right: 142 }) }, preventDefault() {}, stopPropagation() {} })
  let out = await renderStable(panel({}))
  let text = out.join(' ')
  const sheet = panel.styles.find(tag => tag.attrs['data-plugin-css'] === 'heipm:quest')
  if (!sheet) throw new Error('quest stylesheet missing')
  for (const token of ['.pm-quest-state-menu', '.pm-quest-state-option', '.pm-quest-state-scrim', '.pm-quest-chip[data-kind="suspended"]', '.pm-quest-box[data-state="suspended"]', '.pm-quest-suspend-meta', '.pm-quest-suspend-reason']) {
    if (!sheet.textContent.includes(token)) throw new Error('suspended UI style missing: ' + token)
  }
  for (const token of ['STATE_OPTIONS', 'function openStateMenu', 'async function changeState', 'formatSuspendTime', 'suspend.reasonValue']) {
    if (!QUEST_SOURCE.includes(token)) throw new Error('suspended UI code missing: ' + token)
  }
  if (QUEST_SOURCE.includes('NEXT_STATE') || QUEST_SOURCE.includes('function cycle(')) throw new Error('the old cycling state switch must be removed')
  if (!text.includes('summary.suspended') || !find('span', props => props.className === 'pm-quest-chip' && props['data-kind'] === 'suspended')) throw new Error('suspended summary chip missing')
  const parentRow = rowAt(5)
  if (!parentRow || parentRow.props['data-state'] !== 'suspended') throw new Error('done + suspended leaves should derive a suspended requirement')
  if (!find('span', props => props.className === 'pm-quest-label' && props['data-state'] === 'suspended')) throw new Error('derived suspended label missing')
  const reasonBadges = () => renderedNodes.filter(item => item && item.type === 'span' && item.props && item.props.className === 'pm-quest-suspend-reason')
  const timeBadges = () => renderedNodes.filter(item => item && item.type === 'span' && item.props && item.props.className === 'pm-quest-suspend-time')
  if (reasonBadges().length !== 1 || timeBadges().length !== 1) throw new Error('suspended leaf should show its reason and recorded time')
  if (reasonBadges()[0].props.title !== 'suspend.reason' || timeBadges()[0].props.title !== 'suspend.time') throw new Error('suspended metadata labels missing')
  const suspendedRow = rowAt(3)
  if (!suspendedRow || suspendedRow.props['data-state'] !== 'suspended') throw new Error('suspended leaf state missing')
  if (typeof suspendedRow.props.onClick === 'function') throw new Error('clicking the leaf row itself must not switch state')
  const suspendedTitle = renderedNodes.find(item => item && item.type === 'span' && item.props && item.props.className === 'pm-quest-text' && flat(item.props.children).includes('等待外部接口'))
  if (!suspendedTitle || typeof suspendedTitle.props.onClick === 'function') throw new Error('clicking the title must not switch state')

  const runningRow = rowAt(2)
  if (!runningRow || runningRow.props['data-state'] !== 'running') throw new Error('running leaf should be visible in the initially expanded requirement')
  if (typeof runningRow.props.onClick === 'function') throw new Error('row click handler must be gone')
  const runningTitle = renderedNodes.find(item => item && item.type === 'span' && item.props && item.props.className === 'pm-quest-text' && flat(item.props.children).includes('需要暂缓的设计'))
  if (!runningTitle || typeof runningTitle.props.onClick === 'function') throw new Error('title click must not switch state')
  if (typeof runningTitle.props.onDoubleClick !== 'function') throw new Error('double-click rename should stay available')

  const runningBox = boxFor('需要暂缓的设计')
  if (!runningBox || runningBox.props['aria-haspopup'] !== 'menu' || runningBox.props['aria-expanded'] !== 'false') throw new Error('status box is not a menu trigger')
  runningBox.props.onClick(clickEvent())
  await renderStable(panel({}), 1)
  if (lastStateRequest !== null) throw new Error('opening the status menu must not write a state')
  const menu = find('div', props => props.role === 'menu')
  if (!menu || menu.props.className !== 'pm-quest-state-menu') throw new Error('status dropdown did not open')
  if (menu.props.style.top !== '226px' || menu.props.style.left !== '120px' || menu.props.style.width !== '184px') throw new Error('status menu should be anchored below the box: ' + JSON.stringify(menu.props.style))
  let options = choices()
  if (options.length !== 5 || options.map(option => option.props['data-state']).join(',') !== 'open,running,awaiting,done,suspended') throw new Error('status menu must list all five states in order')
  if (options.find(option => option.props['data-state'] === 'running').props.disabled !== true) throw new Error('current state option should be disabled')
  if (options.find(option => option.props['data-state'] === 'running').props['aria-checked'] !== 'true') throw new Error('current state option should be checked')
  if (options.find(option => option.props['data-state'] === 'done').props.disabled !== false || options.find(option => option.props['data-state'] === 'suspended').props.disabled !== false) throw new Error('any other state must be selectable')

  options.find(option => option.props['data-state'] === 'suspended').props.onClick()
  await renderStable(panel({}), 1)
  if (lastStateRequest !== null) throw new Error('suspending must collect a reason before calling the host')
  if (!find('div', props => props.role === 'dialog' && props['aria-modal'] === 'true')) throw new Error('suspend reason dialog missing')
  text = (await renderStable(panel({}))).join(' ')
  if (!text.includes('suspend.title') || !text.includes('suspend.prompt')) throw new Error('suspend dialog copy missing')
  let input = find('input', props => props.className === 'pm-quest-input')
  if (!input) throw new Error('suspend reason input missing')
  input.props.onChange({ target: { value: '   ' } })
  await renderStable(panel({}), 1)
  let primary = find('button', props => props.className === 'pm-quest-btn primary')
  primary.props.onClick()
  await new Promise(resolve => setTimeout(resolve, 0))
  if (lastStateRequest !== null) throw new Error('a blank suspend reason must not reach the host')
  if (!QUEST_SOURCE.includes("setNotice(t('suspend.required'))")) throw new Error('blank suspend reason has no validation feedback')
  await renderStable(panel({}))
  if (rowAt(2).props['data-state'] !== 'running') throw new Error('blank suspend must leave the task running')
  if ('suspendReason' in pausedDoc.items[0].children[0]) throw new Error('blank suspend must not write reason metadata')
  if (!QUEST_SOURCE.includes("state: nextState") || !QUEST_SOURCE.includes("if (reason !== undefined) payload.reason = reason")) throw new Error('suspension payload does not carry the chosen state and reason')
  // 该壳的 useRef 每次渲染重建，无法替 promise 式原因弹窗完成确认；有效提交由工具/宿主测试覆盖。

  const parkedBox = boxFor('等待外部接口')
  if (!parkedBox || parkedBox.props['data-state'] !== 'suspended') throw new Error('initially suspended leaf status box missing')
  parkedBox.props.onClick(clickEvent())
  await renderStable(panel({}), 1)
  options = choices()
  if (options.length !== 5) throw new Error('restore should use the same five-option menu')
  if (options.find(option => option.props['data-state'] === 'suspended').props.disabled !== true) throw new Error('current suspended option should be disabled')
  options.find(option => option.props['data-state'] === 'open').props.onClick()
  await new Promise(resolve => setTimeout(resolve, 20))
  out = await renderStable(panel({}))
  if (!lastStateRequest || lastStateRequest.action !== 'quest-state' || lastStateRequest.itemId !== 'r1-i2' || lastStateRequest.state !== 'open' || lastStateRequest.version !== 'v1') throw new Error('restore request missing: ' + JSON.stringify(lastStateRequest))
  if (Object.prototype.hasOwnProperty.call(lastStateRequest, 'reason')) throw new Error('restoring should not send a suspend reason')
  if (find('div', props => props.role === 'dialog')) throw new Error('selecting a non-suspended state must not open a reason dialog')
  const restoredRow = rowAt(3)
  if (!restoredRow || restoredRow.props['data-state'] !== 'open') throw new Error('restored leaf should become open')
  if (reasonBadges().length !== 0 || timeBadges().length !== 0) throw new Error('restored leaf must not show stale suspension metadata')
  if (pausedDoc.items[0].children[1].state !== 'open' || 'suspendReason' in pausedDoc.items[0].children[1]) throw new Error('fixture did not clear suspension metadata')
  if (!find('span', props => props.className === 'pm-quest-chip' && props['data-kind'] === 'suspended')) throw new Error('other suspended leaves should keep the summary chip')

  // 主面板缩放时 .pm-page 的 CSS zoom 会再次放大 fixed 坐标；菜单必须按可视像素夹紧后再除回 zoom。
  panel.__DBG__.sandbox.innerWidth = 1268
  panel.__DBG__.sandbox.innerHeight = 814
  const zoomEvent = () => ({ currentTarget: { getBoundingClientRect: () => ({ left: 1200, top: 700, bottom: 721, right: 1221 }), closest: selector => selector === '.pm-page' ? { dataset: { pmZoom: '1.25' } } : null }, preventDefault() {}, stopPropagation() {} })
  boxFor('等待外部接口').props.onClick(zoomEvent())
  await renderStable(panel({}), 1)
  const zoomMenu = find('div', props => props.role === 'menu')
  if (!zoomMenu) throw new Error('status menu should open inside a zoomed pm-page')
  const zoomStyle = zoomMenu.props.style
  if (zoomStyle.left !== '824px' || zoomStyle.top !== '358px' || zoomStyle.width !== '184px') throw new Error('status menu must compensate panel zoom before fixed positioning: ' + JSON.stringify(zoomStyle))
  const scrim = find('div', props => props.className === 'pm-quest-state-scrim')
  if (!scrim) throw new Error('status menu scrim missing')
  scrim.props.onClick()
  await renderStable(panel({}), 1)
  if (find('div', props => props.role === 'menu')) throw new Error('clicking the scrim should close the status menu')
  if (!QUEST_SOURCE.includes('function pageZoomOf') || !QUEST_SOURCE.includes('top / zoom')) throw new Error('menu zoom compensation is missing from source')
  console.log('ok   project+quest+suspended-menu')
} catch (error) {
  failed += 1
  console.error('FAIL project+quest+suspended-menu: ' + (error && error.message || error))
}


// ---- task completion tidy invite row: inline at turn end, locked after the next user reply ----
try {
  const rowProps = (sessionId, turn) => ({ t: key => key, sessionId, node: { kind: 'heipm-tidy-invite', data: { turn } } })
  const renderRow = async (targetPanel, sessionId, turn) => renderStable(React.createElement(targetPanel.rowView, rowProps(sessionId, turn)))
  const rowButtons = () => renderedNodes.filter(item => item && item.type === 'button' && item.props && String(item.props.className || '').includes('pm-tidy-btn'))
  if (SOURCE.includes("name: 'shell.overlay'") || SOURCE.includes('pm-tidy-toast')) throw new Error('the floating invite must be removed')

  const panel = await loadPanel({ projects: [questProject], globals: [], questEnabled: true }, 'constraints')
  const definition = panel.rowDefinition
  if (!definition || definition.kind !== 'heipm-tidy-invite' || definition.target !== 'chat') throw new Error('conversation row definition missing')
  if (definition.match({ type: 'user/message', data: {} }) !== null) throw new Error('only turn/end should anchor an invite')
  if (definition.match({ type: 'turn/end', seq: 9, time: 10, data: { turn: 2, reason: { kind: 'error' } } }) !== null) throw new Error('failed turns must not create invite rows')
  const event = { type: 'turn/end', seq: 42, time: 123, data: { turn: 3, reason: { kind: 'completed' } } }
  const location = { kind: 'turn' }
  const match = definition.match(event)
  if (!match || match.id !== '3' || match.role !== 'start') throw new Error('turn/end match is wrong: ' + JSON.stringify(match))
  const state = definition.start({ matches: [], start: undefined }, { event, location }, undefined)
  if (definition.update({ state, matches: [] }, { event, location }) !== state) throw new Error('static invite state must be stable')
  const node = definition.buildViewNode({ key: 'heipm-tidy-invite:3', id: '3', state, start: { event, location }, matches: [{ event, location }] })
  if (!node || node.kind !== 'heipm-tidy-invite' || node.target !== 'chat' || node.anchorSeq !== 42.2 || node.groupTree !== 'turn' || node.visibility !== 'visible' || !node.data || node.data.turn !== 3) throw new Error('invite node is not anchored after the completed turn: ' + JSON.stringify(node))
  if (typeof panel.rowView !== 'function') throw new Error('conversation.chat.node row view missing')

  TIDY_STATE = { invites: [{ id: 'tidy-1', sessionId: 'session-a', turn: 3, trigger: 'work', clickable: true }], calls: [] }
  let out = await renderRow(panel, 'session-a', 3)
  let text = out.join(' ')
  if (!text.includes('tidy.title') || !text.includes('tidy.body')) throw new Error('invite copy missing: ' + text)
  if (!renderedNodes.some(item => item && item.type === 'style' && String(item.props && item.props.children || '').includes('.pm-tidy-row'))) throw new Error('inline invite styles must ship with the row component')
  let buttons = rowButtons()
  if (buttons.length !== 2 || buttons.some(item => item.props.disabled !== false)) throw new Error('pending invite should offer two enabled buttons')
  if ((await renderRow(panel, 'session-b', 3)).join(' ').includes('tidy.title')) throw new Error('another session must not see this invite')
  if ((await renderRow(panel, 'session-a', 4)).join(' ').includes('tidy.title')) throw new Error('another turn must not see this invite')
  buttons.find(item => String(item.props.children).includes('tidy.decline')).props.onClick()
  await new Promise(resolve => setTimeout(resolve, 0))
  out = await renderRow(panel, 'session-a', 3)
  if (out.join(' ').includes('tidy.title')) throw new Error('declining should remove the invite row')
  if (!TIDY_STATE.calls.some(call => call.action === 'tidy.respond' && call.id === 'tidy-1' && call.decision === 'decline')) throw new Error('decline was not sent to the host')

  const acceptPanel = await loadPanel({ projects: [questProject], globals: [], questEnabled: true }, 'constraints')
  TIDY_STATE = { invites: [{ id: 'tidy-2', sessionId: 'session-a', turn: 4, trigger: 'goal', clickable: true }], calls: [] }
  out = await renderRow(acceptPanel, 'session-a', 4)
  if (!out.join(' ').includes('tidy.title')) throw new Error('new invite should appear at its own turn')
  rowButtons().find(item => String(item.props.children).includes('tidy.accept')).props.onClick()
  await new Promise(resolve => setTimeout(resolve, 0))
  out = await renderRow(acceptPanel, 'session-a', 4)
  if (out.join(' ').includes('tidy.title')) throw new Error('accepting should remove the invite row')
  if (!TIDY_STATE.calls.some(call => call.action === 'tidy.respond' && call.id === 'tidy-2' && call.decision === 'accept')) throw new Error('accept was not sent to the host')

  const lockedPanel = await loadPanel({ projects: [questProject], globals: [], questEnabled: true }, 'constraints')
  TIDY_STATE = { invites: [{ id: 'tidy-3', sessionId: 'session-a', turn: 5, trigger: 'work', clickable: false, lockedAt: 500 }], calls: [] }
  out = await renderRow(lockedPanel, 'session-a', 5)
  text = out.join(' ')
  if (!text.includes('tidy.title') || !text.includes('tidy.locked')) throw new Error('locked invite should stay visible with an explanation: ' + text)
  buttons = rowButtons()
  if (buttons.length !== 2 || buttons.some(item => item.props.disabled !== true)) throw new Error('locked invite buttons must be disabled')
  for (const button of buttons) button.props.onClick()
  await new Promise(resolve => setTimeout(resolve, 0))
  if (TIDY_STATE.calls.length !== 0) throw new Error('locked buttons must not send respond requests')
  out = await renderRow(lockedPanel, 'session-a', 5)
  if (!out.join(' ').includes('tidy.locked')) throw new Error('locked invite should remain as a disabled record')

  const emptyPanel = await loadPanel({ projects: [questProject], globals: [], questEnabled: true }, 'constraints')
  TIDY_STATE = { invites: [], calls: [] }
  out = await renderRow(emptyPanel, 'session-a', 6)
  if (out.join(' ').includes('tidy.title')) throw new Error('no invite should render without a host invite')
  console.log('ok   project+tidy-invite-row')
} catch (error) {
  failed += 1
  console.error('FAIL project+tidy-invite-row: ' + (error && error.message || error))
}

process.exit(failed ? 1 : 0)
