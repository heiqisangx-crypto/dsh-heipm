import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { sharedCards } from './store.js'

// Only export data needed by the bundled read-only scripts.
function events(db, names) {
  const output = []
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='legacy_rows'").get()) {
    for (const {id,text} of db.prepare("SELECT id,text FROM legacy_rows WHERE kind='event' ORDER BY rowid").iterate()) {
      if (!names.has(id)) continue
      const {date,result,steps,perfect} = JSON.parse(text)
      output.push({card:names.get(id),date,result,steps,perfect:perfect===true})
    }
  }
  for (const row of db.prepare(`SELECT card, date(created) AS date, outcome AS result, steps, perfect
    FROM usage_event WHERE kind='report' ORDER BY seq`).iterate()) {
    if (names.has(row.card)) output.push({card:names.get(row.card),date:row.date,result:row.result,steps:row.steps,perfect:!!row.perfect})
  }
  for (const row of db.prepare(`SELECT card, date(created) AS date, reason
    FROM usage_event WHERE kind='skip' ORDER BY seq`).iterate()) {
    if (names.has(row.card)) output.push({card:names.get(row.card),date:row.date,kind:'skip',reason:row.reason})
  }
  return output.map(event=>JSON.stringify(event)).join('\n')
}

export function commandView(db, directory, notes) {
  return async (name,project,tokens,run)=>{
    if (name==='proc-probe' || name==='proc-scan') return run('')
    if (tokens.some(arg=>/^--(?:record|events|procedures|dir)(?:=|$)/.test(arg))) {
      return {ok:false,text:'全局库只读视图不允许改写目录或记录，结果请用 proc_report 上报。'}
    }
    const root = resolve(directory,'commands')
    mkdirSync(root,{recursive:true,mode:0o700})
    const dir = mkdtempSync(join(root,'view-'))
    try {
      const names = new Map()
      db.exec('BEGIN')
      try {
        for (const card of sharedCards(db)) {
          if (/[\x00-\x1f\\/:*?"<>|]/.test(card.name) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(card.name)) throw new Error('Invalid card filename')
          writeFileSync(join(dir,card.name+'.md'),card.body,{flag:'wx',mode:0o600})
          names.set(card.id,card.name)
        }
        if (name==='proc-stats') {
          mkdirSync(join(dir,'_stats'))
          writeFileSync(join(dir,'_stats','events.jsonl'),events(db,names),{flag:'wx',mode:0o600})
        }
        if (name==='proc-audit') {
          const {items} = notes.listNotes(project)
          writeFileSync(join(dir,'_inbox.md'),['## 待整理',...items.map(()=>'- pending')].join('\n'),{flag:'wx'})
        }
        db.exec('COMMIT')
      } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK')
        throw error
      }
      return await run(dir)
    } finally {
      if (dirname(dir)===root) rmSync(dir,{recursive:true,force:true})
    }
  }
}
