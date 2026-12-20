import { parseCardMarkdown } from './model.js'
import { deriveApplicability } from './applicability.js'

const engines = text => [...new Set(String(text).toLowerCase().match(/\b(?:godot|unity|unreal|cocos)(?=\b|\d)/g) ?? [])]
export function eligibility(body, p = {}, query = '') {
  const meta = parseCardMarkdown(body).meta
  const a = deriveApplicability(meta,body)
  const reasons = new Set(a.reasons)
  // A matching explicit project key is the strongest boundary; legacy free text
  // stays informational instead of blocking that project's own steps.
  const projectKeys = [p.projectKey, ...(p.projectAliases ?? [])].filter(Boolean)
  const projectScoped = Boolean(a.projectKey && projectKeys.includes(a.projectKey))
  if (projectScoped) { reasons.delete('旧版条件待核对'); reasons.delete('含其他技术栈示例') }
  // Lowercase tool ids are checked against the agent tools; product-style software names stay declarative.
  const softwareName = name => /[^\x00-\x7F]/.test(name) || /^[A-Z]/.test(name)
  const missingPrerequisites = a.requiredTools.filter(t => !softwareName(t) && !p.tools?.includes(t.toLowerCase()))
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
    }
    else if (!matches.some(e => !e.version || (p.engine === e.name && p.version &&
      (p.version === e.version || p.version.startsWith(e.version+'.'))))) reasons.add('版本不匹配或未知')
  }
  const legacy = engines(`${a.range} ${a.prerequisites}`)
  if (legacy.length && !legacy.includes(target)) {
    if (target == null) { if (!projectScoped) reasons.add('当前引擎未确认') }
    else deny('旧版技术栈条件不符')
  }
  if (!projectScoped && (engines(body).some(e => e !== target) || (target !== 'godot' && /gdscript|gdmcp|\.tscn\b|res:\/\//i.test(body)))) {
    reasons.add('含其他技术栈示例')
  }
  const engineImplementation = /(?:\bgdmcp\b|\bgdscript\b|\bPackedScene\b|\bget_tree\s*\(|\bget_node\s*\(|res:\/\/|\.tscn\b|\bMonoBehaviour\b|\bUnityEditor\b|\bGameObject\b|\bUPROPERTY\b|\bUCLASS\b|\.uproject\b|\bcc\.(?:director|find))/i.test(body)
  if (a.scope === 'general' && !a.engines.length && (engines(body).length || engineImplementation)) reasons.add('通用卡含未拆分的引擎实现')
  const mode = blocked && !compare ? 'exclude' : reasons.size ? 'summary' : 'steps'
  return {mode, reasons:[...reasons], missingPrerequisites}
}
