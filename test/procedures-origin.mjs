import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { openStore, saveCard } from '../procedures/store.js'
import { createBackend } from '../procedures/backend.js'
import { registerEditor } from '../procedures/editor.js'
import { registerFeedbackListTool, registerInboxAddTool, captureFeedbackOrigin } from '../procedures/tools.js'

const root = fileURLToPath(new URL('../.dsh/PROJECT/', import.meta.url))
mkdirSync(root, { recursive: true })
const directory = mkdtempSync(join(root, 'origin-'))
const db = openStore(':memory:')
try {
  const tools = new Map()
  const ctx = { tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) } } }
  const backend = createBackend(db, directory)
  registerEditor(ctx, backend, () => process.cwd())
  registerFeedbackListTool(ctx, backend)
  registerInboxAddTool(ctx, backend)
  const call = (name, args, exec = { agent: { id: 'origin-session' } }) => tools.get(name).execute(args, exec)
  const project = process.cwd()
  saveCard(db, { name: 'a', body: '# A\nScope: general\n## 流程\n- x', reviewed: true })

  const events = [
    { seq: 3, type: 'step/start', data: { turn: 3, step: 5 } },
    { seq: 4, type: 'tool/call', data: { turn: 3, step: 7, callId: 'call-outer', name: 'run_code' } },
  ]
  const session = { seq: 5, readEvents: async () => events }
  const origin = await captureFeedbackOrigin({ agent: { id: 'session-origin', session }, callId: 'call-inner' })
  assert.deepEqual(origin, { sessionId: 'session-origin', sessionSeq: 4, turn: 3, step: 7, callId: 'call-outer' },
    'the last event with turn/step identifies the same model step even for nested PTC calls')
  assert.deepEqual(await captureFeedbackOrigin({ agent: { id: 'no-session' } }), { sessionId: 'no-session', sessionSeq: null, turn: null, step: null, callId: '' })

  const pit = await call('proc_inbox_add', { note: '飞书 多行消息被截断', kind: 'pit' }, { agent: { id: 'session-origin', session }, callId: 'call-inner' })
  assert.equal(pit.sessionId, 'session-origin')
  assert.equal(pit.turn, 3)
  assert.equal(pit.step, 7)
  assert.equal(pit.sessionSeq, 4)
  const fixExec = { agent: { id: 'session-origin', session: { seq: 9, readEvents: async () => [
    ...events,
    { seq: 8, type: 'tool/call', data: { turn: 3, step: 9, callId: 'call-outer-2', name: 'run_code' } },
  ] } }, callId: 'call-inner-2' }
  const fix = await call('proc_inbox_add', { note: '卡片流程漏了一步', kind: 'cardfix', card: 'a' }, fixExec)
  assert.equal(fix.step, 9)
  assert.equal(fix.feedbackSeq, fix.seq)
  backend.addNote({ project, kind: 'pit', date: '2026-12-18', note: '老反馈没会话字段' })

  const listed = await call('proc_feedback_list', { projectPath: project })
  const pitItem = listed.items.find(item => item.seq === pit.seq)
  const fixItem = listed.items.find(item => item.seq === fix.seq)
  const oldItem = listed.items.find(item => item.text === '老反馈没会话字段')
  assert.equal(pitItem.sessionId, 'session-origin')
  assert.equal(pitItem.turn, 3)
  assert.equal(pitItem.step, 7)
  assert.equal(pitItem.sessionSeq, 4)
  assert.equal(fixItem.turn, 3)
  assert.equal(fixItem.step, 9)
  assert.equal(fixItem.callId, 'call-outer-2')
  assert.equal(oldItem.sessionId, '')
  assert.equal(oldItem.turn, null)
  assert.equal(oldItem.step, null)

  const ownBug = await call('proc_inbox_add', { kind: 'toolbug', tool: 'proc_report', note: 'proc_report 待确认残留' }, { agent: { id: 'origin-session' } })
  const otherBug = await call('proc_inbox_add', { kind: 'toolbug', tool: 'cua.getScreenshot', note: '其他插件截图超时' }, { agent: { id: 'origin-session' } })
  assert.equal(ownBug.plugin, 'dsh-heipm')
  assert.equal(otherBug.plugin, 'other')
  const ownList = await call('proc_feedback_list', { projectPath: project, kind: 'toolbug', plugin: 'dsh-heipm' })
  const otherList = await call('proc_feedback_list', { projectPath: project, kind: 'toolbug', plugin: 'other' })
  assert.deepEqual(ownList.items.map(item => item.seq), [ownBug.seq])
  assert.deepEqual(otherList.items.map(item => item.seq), [otherBug.seq])
  assert.equal(ownList.items[0].plugin, 'dsh-heipm')
  assert.equal(otherList.items[0].plugin, 'other')
  await assert.rejects(call('proc_feedback_list', { projectPath: project, plugin: 'mystery' }), /plugin/)

  const opened = await call('proc_card', { op: 'read', name: 'a' })
  assert.equal(opened.openFeedback.total, 1)
  assert.equal(opened.openFeedback.items[0].sessionId, 'session-origin')
  assert.equal(opened.openFeedback.items[0].turn, 3)
  assert.equal(opened.openFeedback.items[0].step, 9)

  const saved = await call('proc_card', {
    op: 'patch', name: 'a', rev: opened.rev, reviewed: true,
    patch: { append: { notes: ['按反馈补全流程'] } }, feedbackSeqs: [pit.seq, fix.seq],
  })
  assert.deepEqual(saved.resolvedFeedbackSeqs, [pit.seq, fix.seq])
  const resolved = await call('proc_feedback_list', { projectPath: project, status: 'resolved' })
  const archivedPit = resolved.items.find(item => item.kind === 'pit' && item.archived)
  const archivedFix = resolved.items.find(item => item.seq === fix.seq)
  assert.equal(archivedPit.sessionId, 'session-origin')
  assert.equal(archivedPit.turn, 3)
  assert.equal(archivedPit.step, 7)
  assert.equal(archivedPit.sessionSeq, 4)
  assert.equal(archivedFix.sessionId, 'session-origin')
  assert.equal(archivedFix.step, 9)

  const client = readFileSync(new URL('../client.procedures.js', import.meta.url), 'utf8')
  assert.match(client, /feedback\.detail\.session/)
  assert.match(client, /feedback\.detail\.step/)
  assert.match(client, /formatFeedbackStep/)
  assert.match(client, /pm-fb-agent/)
  for (const key of ['feedback.agent.pit', 'feedback.agent.cardfix', 'feedback.agent.toolbugHeipm', 'feedback.agent.toolbugOther', 'feedback.agent.chooseText', 'feedback.agent.scopeSeqs']) assert.ok(client.includes(key), 'client prompt key missing: ' + key)
  assert.doesNotMatch(client, /feedback\.agent\.text/, 'the old single generic prompt is gone')
  assert.match(client, /copyAgentPrompt/)
  console.log('procedure feedback origin: OK')
} finally {
  db.close()
  rmSync(directory, { recursive: true, force: true })
}

// Old notes tables gain empty source columns without losing rows.
const oldDb = openStore(':memory:')
try {
  oldDb.exec("CREATE TABLE notes(seq INTEGER PRIMARY KEY, project TEXT NOT NULL, kind TEXT NOT NULL, card TEXT NOT NULL, note TEXT NOT NULL, text TEXT NOT NULL, UNIQUE(project,kind,card,note)) STRICT")
  oldDb.exec("CREATE TABLE resolved_notes(token TEXT PRIMARY KEY, project TEXT NOT NULL, text TEXT NOT NULL, id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, resolved TEXT DEFAULT CURRENT_TIMESTAMP) STRICT")
  oldDb.prepare('INSERT INTO notes(project,kind,card,note,text) VALUES(?,?,?,?,?)').run('P', 'pit', '', 'legacy note', '- [2026-12-01] legacy note')
  const upgraded = createBackend(oldDb, directory)
  const item = upgraded.listFeedback().items[0]
  assert.equal(item.note, 'legacy note')
  assert.equal(item.sessionId, '')
  assert.equal(item.turn, null)
  assert.equal(item.step, null)
  const resolvedColumns = oldDb.prepare('PRAGMA table_info(resolved_notes)').all().map(column => column.name)
  assert.ok(resolvedColumns.includes('session_id') && resolvedColumns.includes('step'))
  assert.doesNotThrow(() => upgraded.addNote({ project: 'P', kind: 'pit', date: '2026-12-18', note: 'new note', origin: { sessionId: 's', turn: 1, step: 2, sessionSeq: 3, callId: 'c' } }))
  console.log('procedure feedback origin migration: OK')
} finally { oldDb.close() }

// The session scanner can jump to one recorded session and shows turn/step.
const scannerRoot = mkdtempSync(join(root, 'scan-'))
try {
  const sessions = join(scannerRoot, 'sessions', '--D-demo--')
  for (const id of ['session-a', 'session-b']) {
    const dir = join(sessions, id)
    mkdirSync(dir, { recursive: true })
    const events = [
      { type: 'tool/call', seq: 1, data: { turn: 3, step: 7, callId: 'call-' + id, name: 'run_code', arguments: '{"code":"proc_inbox_add"}' } },
      { type: 'tool/result', seq: 2, data: { turn: 3, step: 7, message: { content: [{ type: 'text', text: 'done' }] } } },
    ]
    writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zstdCompressSync(Buffer.from(events.map(event => JSON.stringify(event)).join('\n') + '\n')))
  }
  const scanner = fileURLToPath(new URL('../templates/tools/scan-sessions.mjs', import.meta.url))
  const env = { ...process.env, DSH_HOME: scannerRoot }
  delete env.DSH_SESSIONS
  const result = spawnSync(process.execPath, [scanner, 'calls', '--D-demo--', 'proc_inbox_add', '--session', 'session-a'], { encoding: 'utf8', env })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /\[t3s7\] run_code/)
  assert.match(result.stdout, /session-a/)
  assert.doesNotMatch(result.stdout, /session-b/)
  console.log('procedure feedback origin scanner: OK')
} finally { rmSync(scannerRoot, { recursive: true, force: true }) }
