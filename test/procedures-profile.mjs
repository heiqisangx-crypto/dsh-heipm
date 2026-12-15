import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { projectProfile } from '../procedures/profile.js'

const base = resolve('.dsh/PROJECT')
mkdirSync(base, {recursive:true})
const root = mkdtempSync(join(base, 'profile-'))
const put = (name, text='') => {
  mkdirSync(dirname(join(root,name)), {recursive:true})
  writeFileSync(join(root,name),text)
}
try {
  const profile = target => projectProfile(root,target)
  assert.equal(profile().projectKey,null)
  put('.dsh/project-key','Demo-1'); put('project.godot','config/features=PackedStringArray("4.3", "Mobile")')
  put('game/ProjectSettings/ProjectVersion.txt','m_EditorVersion: 2022.3.1f1'); put('game/Assets/A.cs')
  assert.deepEqual([profile().engine,profile().version],['godot','4.3'])
  const game = profile('game/Assets/A.cs')
  assert.deepEqual([game.engine,game.version,game.projectKey],['unity','2022.3.1f1','Demo-1'])
  assert.equal(projectProfile(join(root,'game/Assets/A.cs')).directory,null)
  assert.notEqual(game.directory,profile().directory)
  put('game/ProjectSettings/ProjectVersion.txt','')
  assert.equal(profile('game').version,null)
  put('other/Packages/manifest.json','{"dependencies":{"com.unity.render-pipelines.core":"14"}}')
  assert.equal(profile('other').engine,'unity')
  put('web/package.json','{"peerDependencies":{"@deepseek-ai/dsh":"*"}}'); put('web/pyproject.toml')
  assert.deepEqual(profile('web').stacks.sort(),['dsh','node','python']); assert.equal(profile('web').engine,null)
  put('cc/package.json','{"creator":{"version":"3.8.0"}}'); put('ue/game.uproject','{}')
  assert.equal(profile('cc').engine,'cocos'); assert.equal(profile('ue').engine,'unreal'); assert.equal(profile('ue').version,null)
  put('.dsh/project-key','../invalid'); assert.equal(profile().projectKey,null)
  put('build/project.godot'); put('node_modules/package.json'); symlinkSync(base,join(root,'external'),'junction')
  for (const path of ['..','build','node_modules','external','missing']) assert.equal(profile(path).directory,null)
  put('game/project.godot'); assert.equal(profile('game').engine,null)
  console.log('directory profiles: OK')
} finally {
  if (dirname(realpathSync(root)) === realpathSync(base)) rmSync(root,{recursive:true})
}
