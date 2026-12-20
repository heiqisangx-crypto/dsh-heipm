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
const feishu = eligibility('Scope: tool\n> **工具依赖**：飞书', { ...p, projectKey: null, tools: [] }, '飞书')
assert.equal(feishu.mode, 'steps', 'software names are declarative, not missing agent tools')
assert.equal(eligibility('Scope: tool\n> **工具依赖**：Feishu', { ...p, projectKey: null, tools: [] }, 'Feishu').mode, 'steps')
assert.equal(eligibility('Scope: project:工作区A\n> **工具依赖**：飞书', { ...p, projectKey: '工作区A', projectAliases: [], tools: [] }, '飞书').mode, 'steps')
assert.equal(eligibility(card, { ...p, projectKey: '新工作区', projectAliases: ['demo'] }, '场景').mode, 'steps', 'legacy project-key remains a compatibility alias')
assert.notEqual(eligibility(card, { ...p, projectKey: '新工作区', projectAliases: [] }, '场景').mode, 'steps', 'canonical mismatch is still denied')

// Three-way verdict: Creator 3.8.8 WeChat mini-game fixture.
const cc = { engine:'cocos', version:'3.8.8', platform:'windows', projectKey:'WeChatGame', tools:['gdmcp'] }
const stack = spec => `Scope: stack\n> **引擎**：${spec}`
for (const spec of ['cocos','cocos@3','cocos@3.8','cocos@3.8.8','cocos@>=3.8 <4','cocos@^3.8','cocos@~3.8','cocos@3.8.x']) {
  const result = eligibility(stack(spec), cc, 'test')
  assert.equal(result.verdict, 'applicable', spec)
  assert.equal(result.mode, 'steps', spec)
}
for (const spec of ['cocos@3.7','cocos@>=3.9','cocos@<3.8','cocos@4','cocos@3.8.9','godot@4','cocos@^2']) {
  const result = eligibility(stack(spec), cc, 'test')
  assert.equal(result.verdict, 'incompatible', spec)
  assert.equal(result.mode, 'exclude', spec)
}
const unknownVersion = eligibility(stack('cocos@^3.8'), {...cc, version:null}, 'test')
assert.equal(unknownVersion.verdict, 'unknown')
assert.ok(unknownVersion.reasons.includes('当前版本未确认'))
assert.equal(eligibility(stack('cocos@^3.8'), {...cc, version:'3.9.0'}, 'test').verdict, 'applicable')
assert.equal(eligibility(stack('cocos@~3.8'), {...cc, version:'3.9.0'}, 'test').verdict, 'incompatible')
assert.equal(eligibility(stack('godot@>=4.2 <5'), {...cc, engine:'godot', version:'4.2.1'}, 'test').verdict, 'applicable')
const missingTool = eligibility(stack('cocos')+'\n> **工具依赖**：gdmcp, probe', cc, 'test')
assert.equal(missingTool.verdict, 'unknown')
assert.deepEqual(missingTool.missingPrerequisites, ['probe'])
assert.equal(eligibility(stack('cocos')+'\n> **工具依赖**：gdmcp | probe', {...cc, tools:['probe']}, 'test').verdict, 'applicable')
assert.deepEqual(eligibility(stack('cocos')+'\n> **工具依赖**：gdmcp | probe', {...cc, tools:[]}, 'test').missingPrerequisites, ['gdmcp | probe'])
assert.equal(eligibility(stack('cocos')+'\n> **工具依赖**：gdmcp | 飞书', {...cc, tools:[]}, 'test').verdict, 'applicable', 'product-style alternative stays declarative')
assert.equal(eligibility('Scope: stack\n> **引擎**：cocos\n> **排除项**：cocos', cc, 'test').verdict, 'incompatible', 'contradictory declaration is not unknown')
assert.equal(eligibility('Scope: stack\n> **工具依赖**：gdmcp\n> **适用范围**：编辑器操作', cc, 'test').verdict, 'unknown', 'legacy free text stays unconfirmed')
assert.equal(eligibility('Scope: stack\n> **适用范围**：仅 Godot', cc, 'test').verdict, 'incompatible', 'legacy engine mismatch is explicit')
console.log('eligibility: OK')
