import { cardType, parseCardMarkdown } from './model.js'

export const REF_LABELS = { required: '必需操作', verify: '验证', conditional: '条件排障', script: '脚本' }
const KIND_BY_NAME = { '必需': 'required', '必需操作': 'required', '验证': 'verify', '条件': 'conditional', '条件排障': 'conditional', '脚本': 'script' }

// Card header field `引用` syntax: kind=card[,card]; kind=card@trigger|trigger; script=path
export function parseReferences(meta = {}) {
  const raw = String(meta['引用'] ?? '').trim()
  if (!raw) return []
  const refs = []
  for (const clause of raw.split(/[；;]+/)) {
    const text = clause.trim()
    if (!text) continue
    const match = /^([^=＝:：]+?)\s*[=＝:：]\s*(.+)$/.exec(text)
    const kind = match ? KIND_BY_NAME[match[1].trim()] : null
    if (!kind) { refs.push({ kind: 'invalid', raw: text }); continue }
    const items = match[2].split(/[，,、]+/).map(item => item.trim()).filter(Boolean)
    if (!items.length) { refs.push({ kind: 'invalid', raw: text }); continue }
    for (const item of items) {
      if (kind === 'conditional') {
        const at = item.indexOf('@')
        const name = (at < 0 ? item : item.slice(0, at)).trim()
        const when = at < 0 ? [] : item.slice(at + 1).split(/[|｜]/).map(part => part.trim()).filter(Boolean)
        if (!name) { refs.push({ kind: 'invalid', raw: text }); continue }
        refs.push({ kind, name, when })
      } else refs.push({ kind, name: item })
    }
  }
  return refs
}

export function referencesFromBody(body = '') {
  return parseReferences(parseCardMarkdown(body).meta)
}

export function isDisabled(meta = {}) {
  const flag = String(meta['停用'] ?? '').trim().toLowerCase()
  if (flag && !['否', '0', 'false', 'no'].includes(flag)) return true
  const state = String(meta['状态'] ?? '').trim().toLowerCase()
  return ['停用', 'disabled', 'deprecated'].includes(state)
}

function matchCondition(ref, context = {}) {
  if (!context.error) return false
  if (!ref.when?.length || context.stageError) return true
  const hay = `${context.query ?? ''} ${(context.signals ?? []).join(' ')}`.toLowerCase()
  return ref.when.some(token => hay.includes(String(token).toLowerCase()))
}

// Expand only the references relevant to the current stage/intent; never execute anything.
export function expandReferences({ source, refs, resolve, context = {} }) {
  const out = []
  const limit = context.limit ?? 6
  const push = item => { if (out.length < limit) out.push(item) }
  for (const ref of refs) {
    if (ref.kind === 'invalid') continue
    if (ref.kind === 'verify' && !(context.verify || context.stageTest)) continue
    if (ref.kind === 'conditional' && !matchCondition(ref, context)) continue
    if (ref.kind === 'script') {
      push({ kind: 'script', label: REF_LABELS.script, name: ref.name, run: false, hint: '只列路径，不自动执行；使用前按当前项目核对。' })
      continue
    }
    const resolved = resolve?.(ref.name)
    if (!resolved) { push({ kind: ref.kind, label: REF_LABELS[ref.kind], name: ref.name, status: 'broken' }); continue }
    if (resolved.name === source) { push({ kind: ref.kind, label: REF_LABELS[ref.kind], name: ref.name, card: resolved.name, status: 'cycle' }); continue }
    const parsed = parseCardMarkdown(resolved.body ?? '')
    if (resolved.deleted || isDisabled(parsed.meta)) {
      push({ kind: ref.kind, label: REF_LABELS[ref.kind], name: ref.name, card: resolved.name, status: 'disabled' })
      continue
    }
    const item = { kind: ref.kind, label: REF_LABELS[ref.kind], name: ref.name, card: resolved.name, status: ref.name === resolved.name ? 'ok' : 'renamed' }
    if (ref.name !== resolved.name) item.requested = ref.name
    if (ref.kind === 'conditional' && ref.when?.length) item.when = ref.when
    const type = cardType(parsed.meta)
    if (type.primaryType) item.primaryType = type.primaryType
    const flow = parsed.steps.filter(step => step.kind === 'step').slice(0, 3).map(step => step.text)
    if (flow.length) item.flow = flow
    if (parsed.checks.length) item.checks = parsed.checks.slice(0, 3)
    push(item)
  }
  return out
}

// Whole-library graph check plus optional forward/backward lookup for one card.
export function analyzeReferences(cards, { target = null, resolve = null } = {}) {
  const byName = new Map(cards.map(card => [card.name, card]))
  const resolveFn = resolve ?? (name => byName.get(name) ?? null)
  const issues = []
  const edges = new Map()
  const rawRefs = new Map()
  const describe = (from, ref) => {
    const base = { from, kind: ref.kind, label: REF_LABELS[ref.kind] ?? '', name: ref.name }
    if (ref.when?.length) base.when = ref.when
    if (ref.kind === 'script') return { ...base, status: 'script' }
    const resolved = resolveFn(ref.name)
    if (!resolved) { issues.push({ type: 'broken', ...base }); return { ...base, status: 'broken' } }
    const parsed = parseCardMarkdown(resolved.body ?? '')
    const canonical = resolved.name
    if (resolved.deleted || isDisabled(parsed.meta)) {
      issues.push({ type: 'disabled', ...base, resolved: canonical })
      return { ...base, resolved: canonical, status: 'disabled' }
    }
    if (canonical !== ref.name) issues.push({ type: 'renamed', ...base, resolved: canonical })
    return { ...base, resolved: canonical, status: canonical === ref.name ? 'ok' : 'renamed' }
  }
  for (const card of cards) {
    const refs = referencesFromBody(card.body ?? '')
    rawRefs.set(card.name, refs)
    const list = []
    for (const ref of refs) {
      if (ref.kind === 'invalid') { issues.push({ type: 'invalid', from: card.name, raw: ref.raw }); continue }
      if (ref.kind === 'script') continue
      const shaped = describe(card.name, ref)
      if (shaped.status === 'ok' || shaped.status === 'renamed') list.push({ to: shaped.resolved, ref })
    }
    edges.set(card.name, list)
  }
  const cycleKeys = new Map()
  const state = new Map()
  const stack = []
  function dfs(name) {
    state.set(name, 1)
    stack.push(name)
    for (const edge of edges.get(name) ?? []) {
      if (!byName.has(edge.to)) continue
      if (state.get(edge.to) === 1) {
        const start = stack.indexOf(edge.to)
        const cycle = stack.slice(start)
        const key = [...cycle].sort().join('|')
        if (!cycleKeys.has(key)) cycleKeys.set(key, cycle)
      } else if (!state.get(edge.to)) dfs(edge.to)
    }
    stack.pop()
    state.set(name, 2)
  }
  for (const card of cards) if (!state.get(card.name)) dfs(card.name)
  const cycles = [...cycleKeys.values()]
  for (const cycle of cycles) issues.push({ type: 'cycle', cards: cycle })
  const report = {
    total: cards.length,
    stats: {
      references: [...rawRefs.values()].reduce((n, refs) => n + refs.length, 0),
      edges: [...edges.values()].reduce((n, list) => n + list.length, 0),
      broken: issues.filter(issue => issue.type === 'broken').length,
      renamed: issues.filter(issue => issue.type === 'renamed').length,
      disabled: issues.filter(issue => issue.type === 'disabled').length,
      invalid: issues.filter(issue => issue.type === 'invalid').length,
      cycles: cycles.length,
    },
    cycles,
    issues,
  }
  if (target) {
    const resolvedTarget = resolveFn(target)
    const canonical = resolvedTarget?.name ?? target
    const own = rawRefs.get(canonical) ?? (resolvedTarget?.body ? referencesFromBody(resolvedTarget.body) : [])
    const forward = own.map(ref => ref.kind === 'invalid' ? { kind: 'invalid', raw: ref.raw, status: 'invalid' } : describe(canonical, ref))
    const backlinks = []
    for (const card of cards) {
      if (card.name === canonical) continue
      for (const edge of edges.get(card.name) ?? []) {
        if (edge.to === canonical) backlinks.push({ card: card.name, kind: edge.ref.kind, label: REF_LABELS[edge.ref.kind] ?? '', ...(edge.ref.when?.length ? { when: edge.ref.when } : {}) })
      }
    }
    report.target = { requested: target, name: canonical, exists: Boolean(resolvedTarget && !resolvedTarget.deleted), forward, backlinks }
  }
  return report
}
