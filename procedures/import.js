import { createHash, randomUUID } from 'node:crypto'
import { insertVersion, transaction } from './store.js'
import { scanLegacy } from './legacy.js'
import { purgeCardRows } from './structure.js'
import { realpathSync } from 'node:fs'

const key = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex')
const schema = `CREATE TABLE IF NOT EXISTS legacy_cards(
  batch TEXT, project TEXT, original TEXT, digest TEXT, body TEXT, id TEXT REFERENCES cards,
  PRIMARY KEY(project,original,digest)) STRICT;
  CREATE INDEX IF NOT EXISTS legacy_digest ON legacy_cards(digest);
  CREATE TABLE IF NOT EXISTS legacy_rows(
  token TEXT PRIMARY KEY, batch TEXT, project TEXT, kind TEXT, line INTEGER, text TEXT, id TEXT REFERENCES cards) STRICT;`

// Explicit projects only. Imported text stays private until reviewed.
export function importLegacy(db, projects) {
  const {cards, records, issues} = scanLegacy(projects)
  if (!cards.length) throw new Error('ABORT: no valid cards')
  const batch = randomUUID(), refs = new Map(), occurrence = new Map()
  return transaction(db, () => {
    db.exec(schema)
    const same = db.prepare('SELECT id FROM legacy_cards WHERE digest=? LIMIT 1')
    const original = db.prepare('SELECT body FROM versions WHERE id=? AND rev=1')
    const taken = db.prepare('SELECT 1 FROM aliases WHERE name=?')
    const add = db.prepare('INSERT OR IGNORE INTO legacy_cards VALUES(?,?,?,?,?,?)')
    const verify = db.prepare('SELECT id,body FROM legacy_cards WHERE project=? AND original=? AND digest=?')
    const rejected = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='rejections'").get()
      ? new Set(db.prepare('SELECT project, digest FROM rejections').all().map(row => row.project + '\u0000' + row.digest))
      : new Set()
    let created = 0, linked = 0, rows = 0, skipped = 0
    for (const {project,name,body,digest} of cards) {
      // A card the user rejected earlier must not come back on re-import.
      if (rejected.has(realpathSync(project) + '\u0000' + digest)) { skipped++; continue }
      let id = same.get(digest)?.id
      if (!id) {
        const base = name.trim().normalize('NFC')
        let target = base, n = 0
        while (taken.get(target)) target = `${base}~${digest.slice(0,8)}-${++n}`
        id = insertVersion(db,{name:target,body}).id
        created++
      }
      linked += add.run(batch,project,name,digest,body,id).changes
      const first = original.get(id)
      if (!first || first.body.replace(/^\uFEFF/,'').replaceAll('\r\n','\n') !== body.replace(/^\uFEFF/,'').replaceAll('\r\n','\n')) throw new Error('Version mismatch')
      const saved = verify.get(project,name,digest)
      if (saved?.id !== id || saved.body.replace(/^\uFEFF/,'').replaceAll('\r\n','\n') !== body.replace(/^\uFEFF/,'').replaceAll('\r\n','\n')) throw new Error('Card mismatch')
      refs.set(key(project,name),id)
    }
    const save = db.prepare('INSERT OR IGNORE INTO legacy_rows VALUES(?,?,?,?,?,?,?)')
    const check = db.prepare('SELECT text FROM legacy_rows WHERE token=?')
    for (const {project,kind,line,text,name} of records) {
      const fingerprint = key(project,kind,text)
      const index = occurrence.get(fingerprint) || 0
      occurrence.set(fingerprint,index+1)
      const token = key(fingerprint,index)
      rows += save.run(token,batch,project,kind,line,text,refs.get(key(project,name)) ?? null).changes
      if (check.get(token)?.text !== text) throw new Error('Record mismatch')
    }
    if (rows && db.prepare("SELECT 1 FROM sqlite_master WHERE name='catalog_clock'").get()) db.exec('UPDATE catalog_clock SET tick=tick+1')
    return {batch,created,linked,rows,skipped,issues,verified:cards.length+records.length-skipped}
  })
}

export function undoImport(db,batch) {
  return transaction(db, () => {
    const ids = db.prepare('SELECT DISTINCT id FROM legacy_cards WHERE batch=?').all(batch)
    const rows = db.prepare('DELETE FROM legacy_rows WHERE batch=?').run(batch).changes
    const links = db.prepare('DELETE FROM legacy_cards WHERE batch=?').run(batch).changes
    let removed = 0
    for (const {id} of ids) {
      if (db.prepare('SELECT 1 FROM legacy_cards WHERE id=?').get(id)) continue
      if (db.prepare('SELECT rev FROM cards WHERE id=?').get(id)?.rev !== 1) throw new Error('Modified after import')
      purgeCardRows(db, id)
      db.prepare('DELETE FROM aliases WHERE id=?').run(id)
      db.prepare('DELETE FROM versions WHERE id=?').run(id)
      removed += db.prepare('DELETE FROM cards WHERE id=?').run(id).changes
    }
    if (rows && db.prepare("SELECT 1 FROM sqlite_master WHERE name='catalog_clock'").get()) db.exec('UPDATE catalog_clock SET tick=tick+1')
    return {rows,links,removed}
  })
}
