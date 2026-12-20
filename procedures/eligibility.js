import { parseCardMarkdown } from './model.js'
import { deriveApplicability, versionSatisfies } from './applicability.js'

const engines = text => [...new Set(String(text).toLowerCase().match(/\b(?:godot|unity|unreal|cocos)(?=\b|\d)/g) ?? [])]
const softwareName = name => /[^\x00-\x7F]/.test(name) || /^[A-Z]/.test(name)
const alternatives = item => item.split('|').map(part => part.trim()).filter(Boolean)

// Runtime verdict: all conditions met = applicable (steps), missing info = unknown
// (summary only), an explicit mismatch or conflict = incompatible (excluded).
export function eligibility(body, p = {}, query = '') {
  const meta = parseCardMarkdown(body).meta
  const a = deriveApplicability(meta, body)
  const reasons = new Set(a.reasons)
  // A matching explicit project key is the strongest boundary; legacy free text
  // stays informational instead of blocking that project's own steps.
  const projectKeys = [p.projectKey, ...(p.projectAliases ?? [])].filter(Boolean)
  const projectScoped = Boolean(a.projectKey && projectKeys.includes(a.projectKey))
  if (projectScoped) { reasons.delete('旧版条件待核对'); reasons.delete('含其他技术栈示例') }
  const missingPrerequisites = a.requiredTools.filter(item => {
    const names = alternatives(item)
    // Product-style names cannot be probed as agent tools and stay declarative.
    if (names.some(softwareName)) return false
    return !names.some(name => p.tools?.includes(name.toLowerCase()))
  })
  const requested = engines(query)
  const compare = /对比|比较|跨栈|\b(?:vs|compare)\b/i.test(query)
  const target = requested.length === 1 ? requested[0] : p.engine
  const active = [p.platform,p.engine,target,...requested,...p.stacks ?? [],...p.tools ?? []]
  if (p.projectKey) active.push('project:'+p.projectKey.toLowerCase())
  for (const alias of p.projectAliases ?? []) active.push('project:'+String(alias).toLowerCase())
  let blocked = false
  function deny(reason) { blocked = true; reasons.add(reason) }
  if (a.excludes.some(x => active.includes(x))) deny('命中排除项')
  if (a.projectKey && !projectKeys.includes(a.projectKey)) deny('项目不匹配')
  if (meta['Scope冲突（待复核）'] || meta['Scope尾注（待复核）'] || reasons.has('项目身份未确认')) deny('项目归属未核实')
  if (reasons.has('适用条件与排除项冲突')) deny('卡片条件冲突')
  if (a.platforms.length && !a.platforms.includes(p.platform)) deny('平台不匹配')
  if (p.directory === null) reasons.add('目标目录未确认')
  if (missingPrerequisites.length) reasons.add('工具不可用或未知')
  if (requested.length > 1 || target !== p.engine) reasons.add('讨论目标与执行环境未对齐')
  if (compare) reasons.add('跨栈仅供参考')
  if (a.engines.length) {
    const matches = a.engines.filter(e => e.name === target || p.stacks?.includes(e.name))
    if (!matches.length) {
      if (target == null) { if (!projectScoped) reasons.add('当前引擎未确认') }
      else deny('技术栈不匹配')
    } else {
      let satisfied = false, unknown = false, mismatch = false
      for (const e of matches) {
        if (!e.version) { satisfied = true; break }
        const actual = p.engine === e.name ? p.version : null
        if (!actual) { unknown = true; continue }
        const ok = versionSatisfies(actual, e.version)
        if (ok === true) { satisfied = true; break }
        if (ok === null) unknown = true
        else mismatch = true
      }
      if (!satisfied) {
        if (mismatch) deny('版本不匹配')
        else if (unknown) reasons.add('当前版本未确认')
      }
    }
  }
  const legacy = engines(`${a.range} ${a.prerequisites}`)
  if (legacy.length && !legacy.includes(target)) {
    if (target == null) { if (!projectScoped) reasons.add('当前引擎未确认') }
    else deny('旧版技术栈条件不符')
  }
  // Only sections count as examples: a tool name such as gdmcp in the header declares a dependency, not a Godot example.
  const at = body.search(/^##\s/m)
  const content = at < 0 ? '' : body.slice(at)
  if (!projectScoped && (engines(content).some(e => e !== target) || (target !== 'godot' && /gdscript|gdmcp|\.tscn\b|res:\/\//i.test(content)))) {
    reasons.add('含其他技术栈示例')
  }
  const engineImplementation = /(?:\bgdmcp\b|\bgdscript\b|\bPackedScene\b|\bget_tree\s*\(|\bget_node\s*\(|res:\/\/|\.tscn\b|\bMonoBehaviour\b|\bUnityEditor\b|\bGameObject\b|\bUPROPERTY\b|\bUCLASS\b|\.uproject\b|\bcc\.(?:director|find))/i.test(content)
  if (a.scope === 'general' && !a.engines.length && (engines(content).length || engineImplementation)) reasons.add('通用卡含未拆分的引擎实现')
  const incompatible = blocked && !compare
  const verdict = incompatible ? 'incompatible' : reasons.size ? 'unknown' : 'applicable'
  const mode = verdict === 'applicable' ? 'steps' : verdict === 'incompatible' ? 'exclude' : 'summary'
  return {mode, verdict, reasons:[...reasons], missingPrerequisites}
}
