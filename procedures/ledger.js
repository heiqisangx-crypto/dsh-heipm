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
    const prev = scope(project,session)
    if (prev.turn===turn && prev.unit!==unit && db.prepare(`SELECT 1 FROM usage_event
      WHERE project=? AND session=? AND unit=? AND turn=? AND kind='read' LIMIT 1`)
      .get(project,session,prev.unit,turn)) {
      event(project,{agent:{id:session}},'unit-end')
    }
    db.prepare(`INSERT INTO work_scope VALUES(?,?,?,?) ON CONFLICT(project,session) DO UPDATE SET
      unit=excluded.unit,turn=excluded.turn`).run(project,session,unit,turn)
  }
  function event(project,exec,kind,info={},originUnit) {
    const session = String(exec?.agent?.id ?? '')
    if (!session) return false
    const {unit,turn} = scope(project,session)
    const call = String(exec.callId ?? randomUUID())
    return add.run(project,session,originUnit ?? unit,turn,call,String(exec.rootCallId ?? call),String(exec.name ?? kind),kind,
      info.id ?? '',info.rev ?? null,info.outcome ?? null,info.baseline ?? null,info.steps ?? null,
      Number(info.perfect === true),String(info.reason ?? '')).changes===1
  }
  function summary(project,unit) {
    return db.prepare('SELECT * FROM usage_summary WHERE project=? AND unit=? ORDER BY session,card,rev').all(project,unit)
  }
  function task(project,exec,{id,ids,state}) {
    const targets = ids ?? [id]
    // 挂起也记信号，只让后续步骤不再归到已暂停任务；不影响流程成败判定。
    if (!targets.every(target=>/^r\d+-i\d+$/.test(target)) || !['open','running','awaiting','done','suspended'].includes(state)) return
    const session = String(exec.agent.id)
    transaction(db,()=>{
      const {turn} = scope(project,session)
      const insert = db.prepare(`INSERT INTO task_signal(project,session,call,target,state,turn)
        VALUES(?,?,?,?,?,?) ON CONFLICT(project,session,call) DO NOTHING`)
      let changed = 0
      for (const target of targets) {
        const call = ids ? JSON.stringify([exec.callId,target]) : String(exec.callId)
        changed += insert.run(project,session,call,target,state,turn).changes
      }
      if (!changed) return
      const active = db.prepare(`SELECT target FROM task_signal s WHERE project=? AND session=? AND state='running'
        AND NOT EXISTS(SELECT 1 FROM task_signal t WHERE t.project=s.project AND t.target=s.target AND t.seq>s.seq)`)
        .all(project,session)
      const reqs = new Set(active.map(r=>r.target.split('-')[0]))
      const unit = active.length===1 ? 'task:'+active[0].target : reqs.size===1 ? 'requirement:'+active[0].target.split('-')[0] : 'session:'+session
      bind(project,session,unit,turn)
    })
  }
  function measureSteps(project,exec,row,originUnit,reading) {
    const session = String(exec?.agent?.id ?? '')
    if (!session) return {actual:null,reason:'no-session'}
    const unit = originUnit ?? scope(project,session).unit
    // Anchor to the outstanding hit/read, not the later feedback turn.
    const anchor = db.prepare(`SELECT seq,turn,kind FROM usage_event
      WHERE project=? AND session=? AND unit=? AND card=? AND rev=?
        AND (? IS NULL OR seq=?)
        AND (kind IN ('read','report','skip') OR (kind='hit' AND outcome='steps'))
      ORDER BY seq DESC LIMIT 1`)
      .get(project,session,unit,row.id,row.rev,reading ?? null,reading ?? null)
    if (anchor?.kind!=='read' && anchor?.kind!=='hit') return {actual:null,reason:anchor ? 'closed' : 'no-anchor'}
    const events = db.prepare(`SELECT seq,kind,card,rev,outcome FROM usage_event
      WHERE project=? AND session=? AND turn=? AND seq NOT IN (SELECT event FROM late_feedback)
        AND seq>coalesce((SELECT max(boundary) FROM reviews WHERE project=? AND unit=? AND boundary<?),0)
        AND seq<=coalesce((SELECT min(boundary) FROM reviews WHERE project=? AND unit=? AND boundary>=?),seq)
      ORDER BY seq`).all(project,session,anchor.turn,project,unit,anchor.seq,project,unit,anchor.seq)
    let start = anchor.seq
    if (anchor.kind==='read') {
      // 同一张卡连续阅读从首次接触起算；其他卡的阅读不打断归因。
      let closed = 0
      for (const e of events) {
        if (e.seq>anchor.seq) break
        if ((e.kind==='report' || e.kind==='skip') && e.card===row.id && (e.rev==null || e.rev===row.rev)) closed = e.seq
      }
      const first = events.find(e=>e.seq>closed && e.card===row.id && e.rev===row.rev
        && (e.kind==='read' || (e.kind==='hit' && e.outcome==='steps')))
      if (!first) return {actual:null,reason:'anchor-outside-window'}
      start = first.seq
    }
    const actual = events.filter(e=>e.seq>start && e.kind==='step').length
    return actual>0 ? {actual,reason:null} : {actual:null,reason:'no-steps'}
  }
  function measuredSteps(project,exec,row,originUnit,reading) {
    return measureSteps(project,exec,row,originUnit,reading).actual
  }
  function pending(project,exec,range='unit') {
    const session = String(exec?.agent?.id ?? '')
    if (!session) throw new Error('核对经验需要当前会话')
    const {unit} = scope(project,session)
    // 每张卡只看本会话范围里最后一次接触：换任务/需求后重新读、报、跳，或卡已升版，旧的 hit/read 都不该再挂着。
    return db.prepare(`WITH touch AS (
      SELECT e.seq,e.unit,e.turn,e.kind,e.card,e.rev
      FROM usage_event e
      WHERE e.project=? AND e.session=? AND (? OR e.unit=?)
        AND (e.kind IN ('read','report','skip') OR (e.kind='hit' AND e.outcome='steps'))
    ), latest AS (
      SELECT card,max(seq) AS seq FROM touch GROUP BY card
    )
    SELECT e.seq AS readSeq,e.kind AS source,v.name AS card,e.rev,e.card AS id,e.unit,e.turn AS originTurn,
      coalesce(f.review,(
        SELECT r.seq FROM reviews r WHERE r.project=e.project AND r.unit=e.unit AND r.boundary>=e.seq
        ORDER BY r.boundary LIMIT 1)) AS review
    FROM latest l
    JOIN usage_event e ON e.seq=l.seq
    JOIN versions v ON v.id=e.card AND v.rev=e.rev
    JOIN cards c ON c.id=e.card AND c.rev=e.rev AND c.deleted=0
    LEFT JOIN late_feedback f ON f.event=e.seq
    WHERE e.kind IN ('read','hit') AND v.shared=1
    ORDER BY e.unit=? DESC,e.seq`).all(project,session,Number(range==='session'),unit,unit)
  }
  return {scope,bind,event,summary,task,measureSteps,measuredSteps,pending}
}
