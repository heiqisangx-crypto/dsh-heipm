import { randomUUID } from 'node:crypto'
import { transaction } from './store.js'

// No tool arguments, message bodies or raw outputs are stored here.
export function createLedger(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS work_scope(
    project TEXT, session TEXT, unit TEXT NOT NULL, turn INTEGER NOT NULL,
    PRIMARY KEY(project,session)) STRICT;
    CREATE TABLE IF NOT EXISTS usage_event(
      seq INTEGER PRIMARY KEY, project TEXT NOT NULL, session TEXT NOT NULL, unit TEXT NOT NULL,
      turn INTEGER NOT NULL, call TEXT NOT NULL, root TEXT NOT NULL, tool TEXT NOT NULL,
      kind TEXT NOT NULL, card TEXT NOT NULL DEFAULT '', rev INTEGER, outcome TEXT,
      baseline INTEGER, steps REAL, created TEXT DEFAULT CURRENT_TIMESTAMP,
      perfect INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL DEFAULT '',
      UNIQUE(project,session,call,kind,card)) STRICT;
    CREATE INDEX IF NOT EXISTS usage_scope ON usage_event(project,unit,seq);
    CREATE VIEW IF NOT EXISTS usage_summary AS SELECT project,unit,session,card,rev,
      count(*) FILTER(WHERE kind='find') searches,
      count(*) FILTER(WHERE kind='hit') hits,
      count(*) FILTER(WHERE kind='read') reads,
      count(*) FILTER(WHERE kind='report') adopted,
      count(*) FILTER(WHERE kind='report' AND outcome='success') successes,
      count(*) FILTER(WHERE kind='report' AND outcome='fail') failures,
      count(*) FILTER(WHERE kind='report' AND outcome='worse') worse,
      count(*) FILTER(WHERE kind='report' AND outcome='unknown') unknown,
      count(*) FILTER(WHERE kind='step') calls,
      count(*) FILTER(WHERE kind='step' AND outcome='error') errors,
      count(*) FILTER(WHERE kind='retry') retries,
      avg(CASE WHEN kind='report' AND steps>0 AND baseline>0 THEN 100.0*baseline/steps END) efficiency
      FROM usage_event GROUP BY project,unit,session,card,rev`)
  db.exec(`CREATE TABLE IF NOT EXISTS task_signal(
    seq INTEGER PRIMARY KEY, project TEXT NOT NULL, session TEXT NOT NULL,
    call TEXT NOT NULL, target TEXT NOT NULL, state TEXT NOT NULL, turn INTEGER NOT NULL,
    UNIQUE(project,session,call)) STRICT;
    CREATE INDEX IF NOT EXISTS task_target ON task_signal(project,target,seq)`)
  const current = db.prepare('SELECT unit,turn FROM work_scope WHERE project=? AND session=?')
  const add = db.prepare(`INSERT INTO usage_event(project,session,unit,turn,call,root,tool,kind,card,rev,outcome,baseline,steps,perfect,reason)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(project,session,call,kind,card) DO NOTHING`)
  function scope(project,session) {
    return current.get(project,session) ?? {unit:'session:'+session,turn:0}
  }
  function bind(project,session,unit,turn) {
    if (!project || !session || !unit || !Number.isSafeInteger(turn) || turn<0) throw new Error('Invalid work scope')
    db.prepare(`INSERT INTO work_scope VALUES(?,?,?,?) ON CONFLICT(project,session) DO UPDATE SET
      unit=excluded.unit,turn=excluded.turn`).run(project,session,unit,turn)
  }
  function event(project,exec,kind,info={}) {
    const session = String(exec?.agent?.id ?? '')
    if (!session) return false
    const {unit,turn} = scope(project,session)
    const call = String(exec.callId ?? randomUUID())
    return add.run(project,session,unit,turn,call,String(exec.rootCallId ?? call),String(exec.name ?? kind),kind,
      info.id ?? '',info.rev ?? null,info.outcome ?? null,info.baseline ?? null,info.steps ?? null,
      Number(info.perfect === true),String(info.reason ?? '')).changes===1
  }
  function summary(project,unit) {
    return db.prepare('SELECT * FROM usage_summary WHERE project=? AND unit=? ORDER BY session,card,rev').all(project,unit)
  }
  function task(project,exec,{id,state}) {
    if (!/^r\d+-i\d+$/.test(id) || !['open','running','awaiting','done'].includes(state)) return
    const session = String(exec.agent.id)
    transaction(db,()=>{
      const {turn} = scope(project,session)
      const changed = db.prepare(`INSERT INTO task_signal(project,session,call,target,state,turn)
        VALUES(?,?,?,?,?,?) ON CONFLICT(project,session,call) DO NOTHING`).run(project,session,String(exec.callId),id,state,turn)
      if (!changed.changes) return
      const active = db.prepare(`SELECT target FROM task_signal s WHERE project=? AND session=? AND state='running'
        AND NOT EXISTS(SELECT 1 FROM task_signal t WHERE t.project=s.project AND t.target=s.target AND t.seq>s.seq)`)
        .all(project,session)
      const reqs = new Set(active.map(r=>r.target.split('-')[0]))
      const unit = active.length===1 ? 'task:'+active[0].target : reqs.size===1 ? 'requirement:'+active[0].target.split('-')[0] : 'session:'+session
      bind(project,session,unit,turn)
    })
  }
  function measuredSteps(project,exec,row) {
    const session = String(exec?.agent?.id ?? '')
    if (!session) return null
    const {unit} = scope(project,session)
    const window = db.prepare(`SELECT kind,card,rev FROM usage_event WHERE project=? AND session=? AND unit=?
      AND seq>coalesce((SELECT max(seq) FROM usage_event WHERE project=? AND session=? AND unit=?
        AND kind IN ('report','find')),0) ORDER BY seq`).all(project,session,unit,project,session,unit)
    const reads = window.filter(r=>r.kind==='read')
    if (!reads.length || reads.some(r=>r.card!==row.id || r.rev!==row.rev)) return null
    return window.slice(window.indexOf(reads[0])+1).filter(r=>r.kind==='step').length || null
  }
  return {scope,bind,event,summary,task,measuredSteps}
}
