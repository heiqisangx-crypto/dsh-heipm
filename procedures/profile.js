import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

const ignored = /^(?:\.\.|node_modules|vendor|dist|build|out|library|temp|intermediate|examples?|samples?|\.git|\.venv|\.godot)$/i
function inside(root, file) {
  const sub = relative(root,file)
  return !isAbsolute(sub) && !sub.split(sep).some(part => ignored.test(part))
}
function read(dir, name) {
  try {
    const path = realpathSync(join(dir,name))
    if (!inside(dir,path)) return null
    const stat = statSync(path)
    return stat.isFile() && stat.size <= 262144 ? readFileSync(path,'utf8') : null
  } catch { return null }
}
function json(text) {
  try { return JSON.parse(text) ?? {} } catch { return {} }
}

export function projectProfile(root, target='.') {
  const platform = ({win32:'windows',darwin:'macos'})[process.platform] ?? process.platform
  const empty = {directory:null,engine:null,version:null,platform,stacks:[],projectKey:null,projectAliases:[]}
  try {
    const base = realpathSync(root), requested = resolve(root,target)
    if (!statSync(base).isDirectory() || !inside(resolve(root),requested)) return empty
    const file = realpathSync(requested)
    if (!inside(base,file)) return empty
    const directory = statSync(file).isDirectory() ? file : dirname(file)
    for (let dir=directory; ; dir=dirname(dir)) {
      const names = readdirSync(dir,{withFileTypes:true}).filter(entry => entry.isFile()).map(entry => entry.name)
      const godot = read(dir,'project.godot'), unity = read(dir,'ProjectSettings/ProjectVersion.txt')
      const unreal = names.filter(n => /\.uproject$/i.test(n))
      const pkg = json(read(dir,'package.json')), cc = json(read(dir,'project.json'))
      const stacks = [], engines = []
      if (godot !== null) engines.push(['godot',godot.match(/^config\/features\s*=\s*PackedStringArray\("([\d.]+)"/m)?.[1]])
      if (unity !== null || Object.keys(json(read(dir,'Packages/manifest.json')).dependencies ?? {}).some(k=>k.startsWith('com.unity.')))
        engines.push(['unity',unity?.match(/^m_EditorVersion:\s*(\S+)/m)?.[1]])
      if (unreal.length) engines.push(['unreal',unreal.length === 1 ? json(read(dir,unreal[0])).EngineAssociation : null])
      if (pkg.creator?.version || ['cocos-creator','cocos-creator-js'].includes(cc.engine)) engines.push(['cocos',pkg.creator?.version ?? cc.version])
      else if (names.includes('package.json')) stacks.push('node')
      if (['requirements.txt','pyproject.toml','setup.py'].some(n=>names.includes(n))) stacks.push('python')
      if (names.includes('cordis.patch.yml') || [pkg.dependencies,pkg.devDependencies,pkg.peerDependencies].some(deps=>
        deps?.['@deepseek-ai/dsh'] || deps?.['@deepseek-ai/cordis'])) stacks.push('dsh')
      const local = read(dir,'.dsh/project-key')
      if (dir === base || local !== null || stacks.length || engines.length) {
        const [engine=null,raw] = engines.length === 1 ? engines[0] : []
        const version = typeof raw === 'string' && /^\d+(?:\.\d+)*(?:[abfp]\d+)?$/.test(raw) ? raw : null
        // Workspace folder name is the canonical project key; a legacy .dsh/project-key only survives as an alias.
        const projectKey = basename(base).normalize('NFC')
        const legacy = (local ?? read(base,'.dsh/project-key'))?.trim().normalize('NFC')
        const keyPattern = /^[\p{L}\p{N}_][\p{L}\p{N}_. -]*$/u
        const projectAliases = legacy && keyPattern.test(legacy) && legacy !== projectKey ? [legacy] : []
        return {directory,engine,version,platform,stacks,projectKey,projectAliases}
      }
    }
  } catch { return empty }
}
