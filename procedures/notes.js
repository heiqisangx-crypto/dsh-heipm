import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { findTwin } from './tools.js'
import { lookupCard, transaction } from './store.js'

// Snapshots are derived, never imported as project cards.
export function createNotes(db, directory) {
  db.exec(`CREATE TABLE IF NOT EXISTS notes(
    seq INTEGER PRIMARY KEY, project TEXT NOT NULL, kind TEXT NOT NULL,
    card TEXT NOT NULL, note TEXT NOT NULL, text TEXT NOT NULL,
    UNIQUE(project,kind,card,note)) STRICT`)
  db.exec(`CREATE TABLE IF NOT EXISTS resolved_notes(
    token TEXT PRIMARY KEY, project TEXT NOT NULL, text TEXT NOT NULL,
    id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, resolved TEXT DEFAULT CURRENT_TIMESTAMP) STRICT`)
  const read = db.prepare('SELECT seq,text,note FROM notes WHERE project=? AND kind=? AND card=? ORDER BY seq')
  const legacy = db.prepare("SELECT 1 FROM sqlite_master WHERE name='legacy_rows' AND type='table'")
  function rows(project,kind,card) {
    const old = legacy.get() ? db.prepare(`SELECT token,text FROM legacy_rows WHERE project=? AND kind=?
      AND NOT EXISTS(SELECT 1 FROM resolved_notes r WHERE r.token=legacy_rows.token) ORDER BY line,rowid`).all(project,kind) : []
    return old.concat(read.all(project,kind,card)).map((r,i)=>({...r,line:i+3}))
  }
  function snapshot(project,kind,card,items) {
    const body = ['# SQLite snapshot', '## 待整理',...items.map(r=>r.text),''].join('\n')
    const digest = createHash('sha256').update(JSON.stringify([project,kind,card,body])).digest('hex')
    mkdirSync(directory,{recursive:true,mode:0o700})
    const file = join(directory,`${kind}-${digest}.md`)
    try { writeFileSync(file,body,{flag:'wx',mode:0o600}) }
    catch (e) { if (e.code !== 'EEXIST' || readFileSync(file,'utf8') !== body) throw e }
    return file
  }
  function listNotes(project) {
    const items = rows(project,'pit','').map(({line,text})=>({line,text}))
    return {total:items.length,path:snapshot(project,'pit','',items),items}
  }
  function addNote({project,kind,date,note,card}) {
    if (!['pit','toolbug','cardfix'].includes(kind)) throw new Error('Unsupported note kind')
    const key = transaction(db,()=>{
      let id = ''
      if (kind==='cardfix') {
        const name = String(card || '').replace(/\.md$/,'').trim()
        if (!name) throw new Error('kind=cardfix 需要 card')
        id = lookupCard(db,name)?.id
        if (!id) throw new Error('找不到卡：'+name)
      }
      const items = rows(project,kind,id)
      const exact = items.find(r=>r.note===note || r.text.replace(/^-\s*\[\d{4}-\d{2}-\d{2}\]\s*/,'').trim()===note)
      if (exact) return {id,duplicate:true,item:exact,items}
      const twin = kind==='pit' && findTwin(items,note)
      if (twin) return {id,duplicate:true,merged:true,item:twin.item,items}
      const text = `- [${date}] ${note}`
      db.prepare('INSERT INTO notes(project,kind,card,note,text) VALUES(?,?,?,?,?)').run(project,kind,id,note,text)
      const item = {text,line:items.length+3}
      items.push(item)
      return {id,duplicate:false,item,items}
    })
    const {id,item,items,duplicate,merged} = key
    const path = snapshot(project,kind,id,items)
    const out = {ok:true,duplicate,line:item.line,text:item.text}
    if (kind!=='pit') return {...out,target:path,hint:'已记录在项目私有反馈中（待整理，不是知识卡）；要入卡须加载 procedures-writing，用 proc_card read→update 合并正文并在保存时消费此条。路径为只读快照。'}
    const tip = 'inbox 只是待整理，不是知识卡；要入卡须加载 procedures-writing，用 proc_card read→update 合并正文并在保存时消费此条。'
    if (merged) Object.assign(out,{merged:true,hint:'与已有记录相似，未新增。'+tip})
    else if (items.length>30) out.hint='待整理超过 30 条，请先整理。'+tip
    else out.hint=tip
    return {...out,path,pending:items.length}
  }
  function resolveNote(project,expected,version) {
    if (!db.isTransaction) throw new Error('Transaction required')
    const items = rows(project,'pit','')
    const item = items.find(row=>row.line===expected.line)
    if (!item || item.text!==expected.text || snapshot(project,'pit','',items)!==expected.path) throw new Error('Stale inbox snapshot')
    const token = item.token || 'note:'+randomUUID()
    db.prepare('INSERT INTO resolved_notes(token,project,text,id,rev) VALUES(?,?,?,?,?)')
      .run(token,project,item.text,version.id,version.rev)
    if (!item.token) db.prepare('DELETE FROM notes WHERE project=? AND seq=?').run(project,item.seq)
  }
  return {listNotes,addNote,resolveNote}
}
