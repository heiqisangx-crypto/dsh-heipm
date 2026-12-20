// Declarations describe the card, not the current environment or permission to run.

// Engine specs accept a bare name, a prefix version (3.8), a wildcard (3.8.x),
// comparators (>=3.8 <4) or the common caret/tilde ranges.
export function parseEngineSpec(item) {
  const at = item.indexOf('@')
  const name = at < 0 ? item : item.slice(0, at)
  if (!/^[A-Za-z0-9_][\w.+-]*$/.test(name)) return null
  if (at < 0) return { name, version: null }
  const spec = item.slice(at + 1).trim()
  if (!spec) return null
  if (!/^(?:(?:>=|<=|>|<|=|\^|~)?\d+(?:\.\d+)*(?:\.x)?|[x*])(?:\s+(?:>=|<=|>|<|=|\^|~)?\d+(?:\.\d+)*(?:\.x)?)*$/i.test(spec)) return null
  return { name, version: spec }
}

function numbers(value) {
  const match = /^\s*(\d+(?:\.\d+)*)/.exec(String(value ?? ''))
  return match ? match[1].split('.').map(Number) : null
}

function compare(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff) return diff
  }
  return 0
}

// true/false = known compatible/incompatible; null = the actual version is unknown.
export function versionSatisfies(actual, spec) {
  const a = numbers(actual)
  if (!a) return null
  const tokens = String(spec ?? '').trim().split(/\s+/).filter(Boolean)
  if (!tokens.length) return null
  for (const token of tokens) {
    if (/^[x*]$/i.test(token)) continue
    const match = /^(>=|<=|>|<|=|\^|~)?(\d+(?:\.\d+)*(?:\.x)?)$/i.exec(token)
    if (!match) return null
    const [, op = '', raw] = match
    const b = numbers(raw)
    if (!b) return null
    if (op === '^' || op === '~') {
      if (compare(a, b) < 0) return false
      if (a[0] !== b[0]) return false
      if (op === '^' && b[0] === 0) {
        if (b.length === 1) continue
        if (a[1] !== b[1]) return false
        if (b[1] === 0 && b.length > 2 && a[2] !== b[2]) return false
      }
      if (op === '~' && b.length > 1 && (a[1] ?? 0) !== (b[1] ?? 0)) return false
      continue
    }
    if (op === '') {
      for (let i = 0; i < b.length; i++) if ((a[i] ?? 0) !== b[i]) return false
      continue
    }
    const cmp = compare(a, b)
    const ok = op === '>=' ? cmp >= 0 : op === '<=' ? cmp <= 0 : op === '>' ? cmp > 0 : op === '<' ? cmp < 0 : cmp === 0
    if (!ok) return false
  }
  return true
}

export function deriveApplicability(meta = {}, body = '') {
  const text = key => String(meta[key] ?? '').trim()
  const reasons = []
  // The legacy metadata parser keeps only the last value, even in header examples.
  const header = (body ?? '').split(/^##\s/m, 1)[0]
  const fields = new Set()
  for (const [, key] of header.matchAll(/^>\s*\*\*(引擎|平台|工具依赖|排除项|通用原理)\*\*\s*[:：]/gm)) {
    if (fields.has(key)) reasons.push(`${key}重复声明`)
    fields.add(key)
  }
  if (fields.size && /^\s*(```|~~~)/m.test(header)) reasons.push('卡头含代码示例，需核对字段来源')
  const list = (key, lower = true) => {
    const raw = text(key)
    if (!raw) return []
    const items = raw.split(/[,，、]/).map(item => item.trim())
    if (items.some(item => !item)) reasons.push(`${key}含空项`)
    const values = items.filter(Boolean)
    return [...new Set(lower ? values.map(item => item.toLowerCase()) : values)]
  }
  const raw = text('Scope')
  const projectKey = /^project:([\p{L}\p{N}_][\p{L}\p{N}_. -]*)$/u.exec(raw)?.[1]?.normalize('NFC') ?? null
  const scope = projectKey ? 'project' : ['general','stack','tool'].includes(raw) ? raw : 'unknown'
  const engines = list('引擎').map(item => {
    const parsed = parseEngineSpec(item)
    if (!parsed) { reasons.push('引擎或版本格式未确认'); return { name:item, version:null } }
    return parsed
  })
  const platforms = list('平台')
  const requiredTools = list('工具依赖', false)
  const excludes = list('排除项')
  const requiredToolsLower = requiredTools.map(item => item.toLowerCase())
  const targets = [...platforms, ...requiredToolsLower, ...engines.map(engine => engine.name)]
  if (platforms.some(item => !/^\w[\w.+-]*$/.test(item))) reasons.push('平台或工具标识未确认')
  // Software names can be Chinese or contain spaces/case; placeholder text is still rejected.
  const toolName = /^[\p{L}\p{N}_][\p{L}\p{N}_.+ -]*$/u
  const toolPlaceholder = /^(?:未确认|待确认|未知|待定|无|none|null|unknown|tbd|todo|n\/?a)$/i
  if (requiredTools.some(item => item.split('|').map(part => part.trim()).some(part => !toolName.test(part) || toolPlaceholder.test(part)))) reasons.push('平台或工具标识未确认')
  if (projectKey) targets.push(raw.toLowerCase())
  if (excludes.some(item => targets.includes(item))) reasons.push('适用条件与排除项冲突')
  const principle = text('通用原理') || null
  const range = text('适用范围') || null
  const prerequisites = text('前置依赖') || null
  const stack = engines.length || platforms.length
  if (text('Scope冲突（待复核）')) reasons.push('范围冲突')
  if (text('Scope尾注（待复核）')) reasons.push('尾注待复核')
  if (scope === 'unknown') reasons.push(raw ? '范围未识别' : '缺少明确范围')
  if (scope === 'stack' && !stack) reasons.push('缺少技术栈')
  if (scope === 'tool' && !requiredTools.length) reasons.push('缺少工具')
  if (scope === 'general' && (stack || requiredTools.length)) reasons.push('通用声明带有限定条件')
  if (!projectKey && /本项目|本工程/.test(`${range ?? ''} ${text('触发')}`)) reasons.push('项目身份未确认')
  // An explicit project key already scopes the card; old free text stays informational.
  if ((range || prerequisites) && !projectKey) reasons.push('旧版条件待核对')
  return {
    scope, projectKey, engines, platforms, requiredTools, excludes, principle,
    range, prerequisites, reasons, status:reasons.length ? 'needs-review' : 'declared',
  }
}
