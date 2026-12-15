import assert from 'node:assert/strict'
import { eligibility } from '../procedures/eligibility.js'
const p = {engine:'godot', version:'4.2.1', platform:'windows', projectKey:'demo', tools:['gdmcp']}
const card = 'Scope: project:demo\n> **引擎**：godot@4.2\n> **工具依赖**：gdmcp'
assert.equal(eligibility(card,p,'场景').mode,'steps')
for (const patch of [{projectKey:null},{projectKey:'Demo'},{engine:'unity'},{version:'4.20'},{tools:[]}]) {
  assert.notEqual(eligibility(card,{...p,...patch},'场景').mode,'steps')
}
assert.equal(eligibility(card,p,'Unity 场景').mode,'exclude')
assert.equal(eligibility(card,p,'Unity 对比 Godot').mode,'summary')
assert.equal(eligibility(card+'\n> **排除项**：windows',p,'test').mode,'exclude')
assert.equal(eligibility('> **触发**：仅本项目',p,'test').mode,'exclude')
assert.equal(eligibility('Scope: general\n## 流程\n- Godot 示例',p,'Unity').mode,'summary')
assert.equal(eligibility('Scope: general\n## 流程\n- Godot 示例',p,'Godot').mode,'summary')
for (const snippet of ['var node = get_tree().current_scene','run GDScript via gdmcp','load("res://scene.tscn")'])
  assert.equal(eligibility(`Scope: general\n## 流程\n- ${snippet}`,p,'Godot').mode,'summary')
assert.equal(eligibility('Scope: general',p,'test').mode,'steps')
assert.equal(eligibility('## 流程\n- unknown',p,'test').mode,'summary')
assert.equal(eligibility('Scope: stack\n> **引擎**：node',{stacks:['node']},'test').mode,'steps')
const unknownEngine = eligibility('Scope: stack\n> **引擎**：godot',{projectKey:'demo'},'test')
assert.equal(unknownEngine.mode,'summary')
assert.ok(unknownEngine.reasons.includes('当前引擎未确认'))
console.log('eligibility: OK')
