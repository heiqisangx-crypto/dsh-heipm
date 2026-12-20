import { cardSummary, eventHealth } from './tools.js'
import { defaultFile, deleteCard, insertVersion, lookupCard, sharedCards, transaction } from './store.js'
import { createNotes } from './notes.js'
import { createEditor } from './editor.js'
import { commandView } from './commands.js'
import { createLedger } from './ledger.js'
import { createAcceptance } from './accept.js'
import { inspectCard, summarize } from './review.js'
import { searchCards } from './search.js'
import { previewLegacy } from './preview.js'
import { importLegacy } from './import.js'
import { backupStore } from './backup.js'
import { realpathSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createRetrieval } from './retrieval.js'
import { purgeCardRows, readStructure } from './structure.js'
import { renderCardMarkdown } from './model.js'
import { createSync } from './sync.js'
import { dirname, join } from 'node:path'

const STEP_REASONS = {
  'no-session': '未计步：缺少会话信息，无法自动统计；请显式传 steps。',
  'no-anchor': '未计步：没有找到这张卡的有效命中或阅读记录；请显式传 steps。',
  'closed': '未计步：这张卡上次命中或阅读已经上报过，请重新查卡或显式传 steps。',
  'anchor-outside-window': '未计步：命中或阅读记录不在可统计的窗口内；请显式传 steps。',
  'no-steps': '未计步：命中或阅读之后没有记录到可统计的工具调用；请显式传 steps。',
  'unknown': '未计步：无法自动统计工具调用；请显式传 steps。',
}

export function createBackend(db, directory = join(dirname(defaultFile()),'snapshots')) {
  const ledger = createLedger(db)
  db.exec(`CREATE TABLE IF NOT EXISTS reports(
    seq INTEGER PRIMARY KEY, id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL,
    project TEXT NOT NULL, session TEXT NOT NULL, result TEXT NOT NULL,
    actual REAL, baseline REAL, perfect INTEGER NOT NULL, reason TEXT NOT NULL,
    created TEXT DEFAULT CURRENT_TIMESTAMP) STRICT;
    CREATE INDEX IF NOT EXISTS reports_card ON reports(id,seq);
    CREATE TABLE IF NOT EXISTS report_receipt(project TEXT, session TEXT, call TEXT, reply TEXT NOT NULL,
      PRIMARY KEY(project,session,call)) STRICT`)
  const hasLegacy = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='legacy_rows'")
  const recent = db.prepare("SELECT outcome AS result FROM usage_event WHERE kind='report' AND card=? ORDER BY seq")
  function health(id,card) {
    const old = hasLegacy.get() ? db.prepare(`SELECT json_extract(text,'$.result') AS result FROM legacy_rows
      WHERE kind='event' AND id=? ORDER BY json_extract(text,'$.date'),rowid`).all(id) : []
    return eventHealth(old.concat(recent.all(id)),card)
  }
  function report({ card, result, project, steps, reason, perfect, readSeq }, exec) {
    return transaction(db, () => {
      const receipt = exec?.agent?.id && exec.callId ? [project,String(exec.agent.id),String(exec.callId)] : null
      const replay = receipt && db.prepare('SELECT reply FROM report_receipt WHERE project=? AND session=? AND call=?').get(...receipt)
      if (replay) return JSON.parse(replay.reply)
      function finish(reply) {
        if (receipt) db.prepare('INSERT INTO report_receipt VALUES(?,?,?,?)').run(...receipt,JSON.stringify(reply))
        return reply
      }
      const reads = exec?.agent?.id ? ledger.pending(project,exec,'session').filter(r=>r.card===card) : []
      const candidates = result==='skip' ? [] : reads.filter(r=>!r.review).sort((a,b)=>b.readSeq-a.readSeq)
      const origin = readSeq!=null ? reads.find(r=>r.readSeq===readSeq) : candidates[0]
      if ((readSeq!=null || result==='skip') && !origin) throw new Error('阅读记录不存在或已处理，请重查 pending')
      if (!origin && reads.some(r=>r.review || r.unit!==ledger.scope(project,String(exec.agent.id)).unit)) {
        throw new Error('跨单元或验收后补报请传 pending 返回的 readSeq')
      }
      if (result==='skip' && origin.source!=='read') throw new Error('skip 前先用 proc_card read 核对正文，再传最新 readSeq')
      if (result==='skip') {
        if (!ledger.event(project,exec,'skip',{...origin,outcome:'skip',reason},origin.unit)) throw new Error('未写入，请重查 pending')
        acceptance.supplement(origin)
        return finish({ok:true,card,result})
      }
    const row = lookupCard(db,card)
    if (!row) throw new Error('卡库里没有这张卡：' + card)
    if (origin && (row.id!==origin.id || row.rev!==origin.rev)) throw new Error('卡片已变更，请核对版本，不向新版归因')
    const meta = db.prepare("SELECT value FROM version_meta WHERE card_id=? AND rev=? AND key='首发步数'").get(row.id, row.rev)
    const baseline = meta && /^\d+$/.test(meta.value) ? Number(meta.value) : null
      const measured = steps == null
        ? ledger.measureSteps(project,exec,row,origin?.unit,origin?.readSeq)
        : {actual: Number.isFinite(Number(steps)) ? Number(steps) : null,reason:null}
      const actual = measured.actual
      const stepsReason = actual == null && measured.reason ? (STEP_REASONS[measured.reason] || STEP_REASONS.unknown) : null
      const delta = actual == null || baseline == null ? null : actual - baseline
      let baselineUpdated = null
      if (result==='success' && Number.isSafeInteger(actual) && actual>0 && (baseline===null || actual<baseline)) {
        const card = readStructure(db, row)
        card.meta['首发步数'] = String(actual)
        insertVersion(db,{...row,body:renderCardMarkdown(card),reviewed:true})
        baselineUpdated = {from:baseline,to:actual}
      }
      const inserted = ledger.event(project,exec,'report',{id:row.id,rev:row.rev,outcome:result,baseline,steps:actual,perfect,reason},origin?.unit)
      if (inserted) acceptance.supplement(origin)
      // Health lives in usage_event now, so the old reports trigger no longer invalidates retrieval.
      db.exec('UPDATE catalog_clock SET tick=tick+1 WHERE singleton=1')
      return finish({card,result,health:health(row.id,card),baseline,actual,delta,baselineUpdated,stepsReason})
    })
  }
  // Batch skip for reads that only maintained/deduped cards; one receipt covers the whole call.
  function reportSkip({ project, readSeqs, reason }, exec) {
    return transaction(db, () => {
      const receipt = exec?.agent?.id && exec.callId ? [project,String(exec.agent.id),String(exec.callId)] : null
      const replay = receipt && db.prepare('SELECT reply FROM report_receipt WHERE project=? AND session=? AND call=?').get(...receipt)
      if (replay) return JSON.parse(replay.reply)
      const rows = ledger.pending(project, exec, 'session')
      const skipped = []
      const seen = new Set()
      for (const raw of readSeqs) {
        const seq = Number(raw)
        if (!Number.isSafeInteger(seq)) throw new Error('readSeqs 需要整数数组')
        if (seen.has(seq)) continue
        seen.add(seq)
        const origin = rows.find(row => row.readSeq === seq)
        if (!origin) throw new Error('阅读记录不存在或已处理（readSeq ' + seq + '），请重查 pending')
        if (origin.source !== 'read') throw new Error('skip 前先用 proc_card read 核对正文，再传最新 readSeq（readSeq ' + seq + '）')
        const itemExec = exec?.callId
          ? { ...exec, callId: String(exec.callId) + ':skip:' + seq }
          : exec
        if (!ledger.event(project, itemExec, 'skip', { ...origin, outcome: 'skip', reason }, origin.unit)) {
          throw new Error('未写入，请重查 pending（readSeq ' + seq + '）')
        }
        acceptance.supplement(origin)
        skipped.push({ card: origin.card, readSeq: seq })
      }
      const reply = { ok: true, result: 'skip', skipped, total: skipped.length }
      if (receipt) db.prepare('INSERT INTO report_receipt VALUES(?,?,?,?)').run(...receipt, JSON.stringify(reply))
      return reply
    })
  }
  const notes = createNotes(db,directory)
  const sync = createSync(db)
  const retrieve = createRetrieval(db,ledger)
  const acceptance = createAcceptance(db)
  acceptance.resume()
  const ranking = db.prepare('SELECT weight FROM recommendations WHERE card=? AND rev=? ORDER BY review DESC LIMIT 1')
  function publishPending(project,input) {
    return transaction(db,()=>{
      const row = pending(project).find(r=>r.id===input.id && r.rev===input.rev)
      if (!row) throw new Error('Stale private card')
      return insertVersion(db,{...row,body:input.body,source:project,reviewed:true})
    })
  }
  const editCard = createEditor(db,notes,{
    pending, publish:publishPending, summarize, flags:inspectCard,
    reject: rejectPending,
    sync: { exportCards: dir => sync.exportCards(dir, sharedCards(db)), changes: sync.changes, apply: sync.applyChanges },
  })
  function inventory() {
    const items = sharedCards(db).map(({id,rev,name,body})=>({
      id,version:rev,slug:name,name:name+'.md',path:`procedures:${id}`,displayPath:`SQLite · v${rev}`,
      role:'card',kind:'card',root:'global',size:Buffer.byteLength(body),exists:true,
      ...cardSummary(body),
      content:body,tooLarge:false,error:null,
    }))
    return {global:true,items,roots:['global'],dir:'global',dirDisplay:'SQLite',templates:[],missing:[],legacy:[]}
  }
  function mutate(project,input) {
    if (input.scope!=='global') throw new Error('Global confirmation required')
    if (input.op==='publish') {
      if (!input.reviewed || !/^# +\S/m.test(input.body)) throw new Error('Review required')
      return publishPending(project,input)
    }
    if (input.op==='reject') return rejectPending(project,input)
    if (input.op==='delete') {
      const row = lookupCard(db,input.name)
      if (!row || row.id!==input.id || row.rev!==input.rev) throw new Error('Stale card')
      deleteCard(db,row)
      return {deleted:true}
    }
    return editCard(project,input)
  }
  function pending(project) {
    if (!hasLegacy.get()) return []
    return db.prepare(`SELECT DISTINCT v.id,v.rev,v.name,v.body FROM versions v JOIN cards c USING(id,rev)
      JOIN legacy_cards l ON l.id=v.id WHERE l.project=? AND c.deleted=0 AND v.shared=0 ORDER BY v.name`).all(realpathSync(project))
  }

  db.exec(`CREATE TABLE IF NOT EXISTS rejections(
    seq INTEGER PRIMARY KEY, card_id TEXT NOT NULL, project TEXT NOT NULL, name TEXT NOT NULL,
    digest TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '',
    created TEXT DEFAULT CURRENT_TIMESTAMP) STRICT`)

  /** Rejecting a private draft drops it from the review list but keeps an audit line. */
  function rejectPending(project, input) {
    return transaction(db, () => {
      const row = pending(project).find(item => item.id === input.id && item.rev === input.rev)
      if (!row) throw new Error('Stale private card')
      purgeCardRows(db, row.id)
      for (const sql of ['DELETE FROM versions WHERE id=?','DELETE FROM aliases WHERE id=?',
        'DELETE FROM origins WHERE id=?','DELETE FROM legacy_cards WHERE id=?','DELETE FROM cards WHERE id=?']) {
        db.prepare(sql).run(row.id)
      }
      const digest = createHash('sha256').update(String(row.body ?? '').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n')).digest('hex')
      db.prepare('INSERT INTO rejections(card_id,project,name,digest,reason) VALUES(?,?,?,?,?)')
        .run(row.id, realpathSync(project), row.name, digest, String(input.reason ?? ''))
      return { rejected: true, name: row.name }
    })
  }

  function migration(project,op) {
    if (op==='preview') return previewLegacy([project])
    if (op==='pending') return {items:pending(project)}
    if (op!=='import') throw new Error('Unsupported operation')
    const backup = backupStore(db,join(directory,'backups'))
    return {backup,...importLegacy(db,[project])}
  }
  return {
    migration,
    ...notes, editCard, command:commandView(db,directory,notes), inventory, mutate, ledger,
    retrieve, accept:acceptance.accept, resume:acceptance.resume, weight:row=>ranking.get(row.id,row.rev)?.weight ?? 0,
    search: (keyword,cap) => searchCards(db, keyword,cap),
    fields: name => { const row = lookupCard(db, name); return row ? { id: row.id, rev: row.rev, card: readStructure(db, row) } : null },
    sync: { exportCards: (dir) => sync.exportCards(dir, sharedCards(db)), changes: sync.changes, apply: sync.applyChanges },
    lookup:name=>lookupCard(db,name),
    reference:name=>{
      const clean=String(name ?? '').trim().normalize('NFC')
      if (!clean) return null
      const alias=db.prepare('SELECT id FROM aliases WHERE name=?').get(clean)
      if (!alias) return null
      const card=db.prepare('SELECT rev,deleted FROM cards WHERE id=?').get(alias.id)
      if (!card) return null
      const row=card.deleted
        ? db.prepare('SELECT name,body FROM versions WHERE id=? ORDER BY rev DESC LIMIT 1').get(alias.id)
        : db.prepare('SELECT name,body FROM versions WHERE id=? AND rev=?').get(alias.id,card.rev)
      return row ? {name:row.name,body:row.body,deleted:Boolean(card.deleted)} : null
    },
    stamps:()=>db.prepare('SELECT id,rev FROM cards WHERE deleted=0 ORDER BY id').all().map(r=>r.id+':'+r.rev),
    cards:()=>sharedCards(db), health, report, reportSkip,
    script:()=>({file:'',path:'',exists:false,hint:'全局卡不自动关联项目脚本，请先核对来源。'}),
  }
}
