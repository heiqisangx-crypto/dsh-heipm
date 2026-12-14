import { transaction } from './store.js'

export function createAcceptance(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS reviews(
    seq INTEGER PRIMARY KEY, project TEXT NOT NULL, unit TEXT NOT NULL, boundary INTEGER NOT NULL,
    evidence TEXT NOT NULL, snapshot TEXT NOT NULL, state TEXT DEFAULT 'pending', detail TEXT,
    created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(project,unit,boundary)) STRICT;
    CREATE TABLE IF NOT EXISTS recommendations(
      review INTEGER REFERENCES reviews, card TEXT, rev INTEGER NOT NULL, weight INTEGER NOT NULL,
      reason TEXT NOT NULL, PRIMARY KEY(review,card,rev)) STRICT;
    CREATE INDEX IF NOT EXISTS recommendations_card ON recommendations(card,rev,review)`)
  function run(seq) {
    try {
      return transaction(db,()=>{
        const record = db.prepare('SELECT * FROM reviews WHERE seq=?').get(seq)
        if (!record) throw new Error('Unknown review')
        if (record.state==='done') return {seq,repeated:true}
        const groups = new Map()
        for (const row of JSON.parse(record.snapshot)) {
          if (!row.card) continue
          const key = row.card+':'+row.rev
          if (!groups.has(key)) groups.set(key,[])
          groups.get(key).push(row)
        }
        const actions = []
        for (const events of groups.values()) {
          const {card,rev} = events[0]
          const reports = events.filter(e=>e.kind==='report')
          const current = db.prepare('SELECT rev FROM cards WHERE id=? AND deleted=0').get(card)
          let weight = 0, reason = 'insufficient'
          if (current?.rev!==rev) reason='version-changed'
          else if (!reports.length) reason='not-adopted'
          else if (reports.some(e=>['fail','worse'].includes(e.outcome))) { weight=-2; reason='verify-flow' }
          else if (reports.some(e=>e.baseline>0 && e.steps>e.baseline)) { weight=-1; reason='review-detour' }
          else if (reports.every(e=>e.outcome==='success' && e.steps>0 && e.steps<=e.baseline)) { weight=1; reason='efficient' }
          if (weight) db.prepare('INSERT INTO recommendations VALUES(?,?,?,?,?)').run(seq,card,rev,weight,reason)
          actions.push({card,rev,reason,weight})
        }
        if (actions.some(a=>a.weight)) db.exec('UPDATE catalog_clock SET tick=tick+1')
        const detail = JSON.stringify(actions.length ? actions : [{reason:'no-card-evidence'}])
        db.prepare("UPDATE reviews SET state='done',detail=? WHERE seq=?").run(detail,seq)
        return {seq,repeated:false,actions}
      })
    } catch (error) {
      db.prepare("UPDATE reviews SET state='failed',detail=? WHERE seq=? AND state!='done'").run(error.message,seq)
      throw error
    }
  }
  function accept(project,unit,evidence) {
    if (!project || !unit || !['panel-confirmed','explicit-command'].includes(evidence)) throw new Error('Explicit acceptance required')
    const seq = transaction(db,()=>{
      const prev = db.prepare('SELECT * FROM reviews WHERE project=? AND unit=? ORDER BY seq DESC LIMIT 1').get(project,unit)
      if (prev && prev.state!=='done') return prev.seq
      const rows = db.prepare(`SELECT seq,session,turn,kind,card,rev,outcome,baseline,steps FROM usage_event
        WHERE project=? AND unit=? AND seq>? ORDER BY seq`).all(project,unit,prev?.boundary ?? 0)
      if (prev && !rows.some(e=>['hit','read','report','find'].includes(e.kind))) return prev.seq
      return db.prepare('INSERT INTO reviews(project,unit,boundary,evidence,snapshot) VALUES(?,?,?,?,?)')
        .run(project,unit,rows.at(-1)?.seq ?? 0,evidence,JSON.stringify(rows)).lastInsertRowid
    })
    return run(seq)
  }
  function resume() {
    for (const {seq} of db.prepare("SELECT seq FROM reviews WHERE state!='done' ORDER BY seq").all()) {
      try { run(seq) } catch { /* retained as failed */ }
    }
  }
  return {accept,resume}
}
