import assert from 'node:assert/strict'
import { openStore, saveCard, lookupCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { registerEditor } from '../procedures/editor.js'
import { registerFindTool, registerReportTool, registerInboxAddTool, registerInboxListTool } from '../procedures/tools.js'
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const db = openStore(':memory:')
try {
  const tools = new Map()
  const ctx = {tools:{register(t){ tools.set(t.name,t); return ()=>tools.delete(t.name) }}}
  const root = fileURLToPath(new URL('../.dsh/PROJECT/',import.meta.url))
  mkdirSync(root,{recursive:true})
  const backend = createBackend(db,mkdtempSync(join(root,'notes-')))
  registerInboxAddTool(ctx,backend)
  registerInboxListTool(ctx,backend)
  registerFindTool(ctx,backend)
  registerReportTool(ctx,backend)
  registerEditor(ctx,backend,()=>process.cwd())
  const call = (name,args)=>tools.get(name).execute(args,{agent:{id:'sample'}})
  const find = args=>call('proc_find',{keyword:'sample', ...args})
  const report = args=>call('proc_report',{card:'a',...args})
  const body = '# Sample\n> **主类型**：流程\nScope: general\n> **首发步数**：10\n> **脚本**：scripts/task.js\n## 流程\n- start\n## 验券\n- check'
  saveCard(db,{name:'a',body,reviewed:true})
  saveCard(db,{name:'bb',body:'# sample',reviewed:true})
  saveCard(db,{name:'hidden',body})
  const result = await find({limit:1,projectPath:root})
  assert.equal(result.total,2)
  assert.equal(result.shown,1)
  assert.equal(result.cards[0].card,'a')
  assert.equal(result.cards[0].primaryType, '流程')
  assert.equal(result.cards[0].typeGroup, '执行')
  assert.equal(result.cards[0].script.exists,false)
  assert.deepEqual(result.cards[0].flow,['start'])
  assert.deepEqual(result.cards[0].checks,['check'])
  assert.equal((await find({limit:0})).shown,2)
  await assert.rejects(report({result:'fail'}),/reason/)
  await assert.rejects(report({result:'success',card:'hidden'}),/没有这张卡/)
  assert.equal((await report({result:'fail',reason:'failed'})).health.total,1)
  assert.equal((await report({result:'worse',reason:'retry'})).health.verdict,'suspect')
  assert.equal((await find({})).cards[0].verdict,'suspect')
  const ok = await report({result:'success',steps:7})
  assert.equal(ok.health.verdict,'worse')
  assert.deepEqual(ok.baselineUpdated,{from:10,to:7})
  assert.equal(ok.delta,-3)
  assert.equal(lookupCard(db,'a').rev,2)
  assert.match(lookupCard(db,'a').body,/：7\n/)
  assert.equal('baseline' in await report({card:'bb',result:'success'}),false)
  assert.equal(db.prepare("SELECT count(*) n FROM usage_event WHERE kind='report'").get().n,4)
  assert.equal(db.prepare('SELECT count(*) n FROM reports').get().n,0, 'reports is no longer written')
  const add = options=>call('proc_inbox_add',{note:'private feedback',...options})
  const first = await add({})
  assert.equal(first.duplicate,false)
  assert.match(first.hint, /本轮结束前必须分流/, 'pit ticket must demand same-turn triage')
  assert.equal((await add({})).duplicate,true)
  const bug = await add({kind:'toolbug'})
  assert.equal(bug.duplicate,false)
  assert.match(bug.hint, /插件侧/, 'toolbug stays with the plugin side')
  assert.doesNotMatch(bug.hint, /必须在本轮立即修复/, 'toolbug is not a workspace repair task')
  await assert.rejects(add({kind:'cardfix'}),/card/)
  const fix = await add({kind:'cardfix',card:'a'})
  assert.match(readFileSync(fix.target,'utf8'),/private feedback/)
  assert.doesNotMatch(lookupCard(db,'a').body,/private feedback/)
  const cardBeforeFix = lookupCard(db,'a')
  assert.equal(fix.feedbackSeq, fix.seq, 'cardfix returns feedbackSeq ready for proc_card')
  assert.deepEqual(fix.card, { name: cardBeforeFix.name, id: cardBeforeFix.id, rev: cardBeforeFix.rev, body: cardBeforeFix.body },
    'cardfix returns the current card snapshot so no extra read is needed')
  assert.match(fix.hint, /本轮立即修复/, 'cardfix tells the agent to repair in this turn')
  assert.match(fix.hint, /feedbackSeq/, 'cardfix hint names the archive argument')
  const fixedNow = await call('proc_card', {
    op:'update', name:'a', id:fix.card.id, rev:fix.card.rev, reviewed:true,
    body:fix.card.body + '\n\n## 修复\n- 按返回的 id/rev/body 当轮修好', feedbackSeq:fix.feedbackSeq,
  })
  assert.equal(fixedNow.feedbackResolved, true, 'using the returned payload archives the cardfix in the same turn')
  assert.equal(backend.listFeedback().items.find(row => row.id === 'note:' + fix.seq).status, 'resolved')
  const inbox = await call('proc_inbox_list',{})
  assert.equal(inbox.total,1)
  assert.equal(inbox.path,first.path)
  assert.equal(readFileSync(first.path,'utf8').split('\n')[first.line-1],first.text)
  assert.equal((await call('proc_inbox_list',{projectPath:'other'})).total,0)
  const card = {op:'create', name:'new', body:'# Reusable fix', reviewed:true}
  const expected = {path:first.path,line:first.line,text:first.text}
  await assert.rejects(call('proc_card',{...card,reviewed:false}),/共享/)
  await assert.rejects(call('proc_card',{...card,inbox:{...expected,text:'wrong'}}),/Stale inbox/)
  assert.equal(lookupCard(db,'new'),undefined)
  assert.equal((await call('proc_inbox_list',{})).total,1)
  const saved = await call('proc_card',{...card,inbox:expected})
  assert.equal(saved.archived,true)
  assert.equal((await call('proc_inbox_list',{})).total,0)
  const read = await call('proc_card',{op:'read',name:'new'})
  assert.equal(read.body,card.body)
  const update = {...read,op:'update',reviewed:true,body:'# Revised fix'}
  assert.equal((await call('proc_card',update)).rev,2)
  await assert.rejects(call('proc_card',update),/Stale card/)
  let temp
  await backend.command('proc-stats','A',[],dir=>{
    temp = dir
    assert.equal(existsSync(join(dir,'hidden.md')),false)
    assert.equal(existsSync(join(dir,'scripts','task.js')),false)
    assert.equal(readFileSync(join(dir,'new.md'),'utf8'),update.body)
    const events = readFileSync(join(dir,'_stats','events.jsonl'),'utf8')
    assert.equal(events.split('\n').length,4)
    assert.doesNotMatch(events,/private feedback|"project"|"session"|"reason"/)
  })
  assert.equal(existsSync(temp),false)
  assert.equal((await backend.command('proc-stats','A',['--record'],()=>assert.fail())).ok,false)
  // skip 必须写原因并留在 usage_event，不能靠“只命中不采用”逃过核对。
  await assert.rejects(call('proc_report',{card:'a',result:'skip'}),/skip 必须写 reason/)
  const skipCard = lookupCard(db,'a')
  const skipSession = {agent:{id:'skip-session'},callId:'read-a'}
  backend.ledger.event(process.cwd(),skipSession,'read',{id:skipCard.id,rev:skipCard.rev})
  const readSeq = db.prepare("SELECT seq FROM usage_event WHERE session='skip-session' AND kind='read' ORDER BY seq DESC LIMIT 1").get().seq
  const skipped = await backend.report({card:'a',result:'skip',project:process.cwd(),reason:'不适用于本轮任务',readSeq},{agent:{id:'skip-session'},callId:'skip-a'})
  assert.equal(skipped.result,'skip')
  assert.equal(db.prepare("SELECT reason FROM usage_event WHERE session='skip-session' AND kind='skip'").get().reason,'不适用于本轮任务')
  let skipExport = ''
  await backend.command('proc-stats','A',[],dir=>{ skipExport = readFileSync(join(dir,'_stats','events.jsonl'),'utf8') })
  assert.match(skipExport,/"kind":"skip".*不适用于本轮任务/,'skip reason must be exported for proc-stats')
  const item = backend.inventory().items.find(r=>r.slug==='new')
  assert.equal(item.version,2)
  assert.equal(item.content,update.body)
  assert.ok(tools.get('proc_card').parameters.properties.feedbackSeq, 'proc_card must expose feedbackSeq to agents')
  const fixTool = await call('proc_inbox_add', { kind: 'cardfix', card: 'a', note: 'tool path cardfix' })
  assert.equal(typeof fixTool.seq, 'number', 'proc_inbox_add must return the feedback seq')
  const aRead = await call('proc_card', { op: 'read', name: 'a' })
  const setFix = await call('proc_card', { op: 'set', name: 'a', rev: aRead.rev, reviewed: true, field: 'summary', value: 'tool inbox', inbox: { path: fixTool.target, line: fixTool.line, text: fixTool.text } })
  assert.equal(setFix.archived, true)
  assert.equal(backend.listFeedback().items.find(row => row.id === 'note:' + fixTool.seq).status, 'resolved', 'proc_card set must consume a cardfix inbox snapshot')
  const del = {op:'delete',name:item.slug,id:item.id,rev:item.version}
  assert.throws(()=>backend.mutate('B',del),/confirmation/)
  assert.throws(()=>backend.mutate('B',{...del,scope:'global',rev:1}),/Stale/)
  const before = backend.stamps()
  backend.mutate('B',{...del,scope:'global'})
  assert.notDeepEqual(backend.stamps(),before)
  assert.equal(backend.inventory().items.some(r=>r.id===item.id),false)
} finally { db.close() }
console.log('procedure backend: OK')
