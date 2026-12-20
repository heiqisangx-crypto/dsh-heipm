import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { parseCardMarkdown } from './model.js'
import { ensureStructure, structureEveryVersion, writeStructure, writeTags } from './structure.js'

export const defaultFile = () => join(homedir(), '.dsh', 'dsh-heipm', 'procedures.db')
const migrations = [
  `CREATE TABLE cards(id TEXT PRIMARY KEY, rev INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0) STRICT;
   CREATE TABLE versions(id TEXT REFERENCES cards, rev INTEGER, name TEXT NOT NULL, body TEXT NOT NULL,
     shared INTEGER NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(id,rev)) STRICT;
   CREATE TABLE aliases(name TEXT PRIMARY KEY, id TEXT NOT NULL REFERENCES cards) STRICT;`,
  `CREATE TABLE origins(id TEXT REFERENCES cards, source TEXT, PRIMARY KEY(id,source)) STRICT;
   CREATE INDEX origins_source ON origins(source);
   CREATE INDEX aliases_card ON aliases(id);`,
  // v3: cards become structured rows; Markdown is only the export format.
  db => { ensureStructure(db); structureEveryVersion(db) },
  // v4: one statistics table. Existing reports rows are copied once, then reports is read-only legacy.
  db => {
    const has = name => db.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').get('table', name)
    if (!has('usage_event')) return
    const columns = db.prepare('PRAGMA table_info(usage_event)').all().map(column => column.name)
    if (!columns.includes('perfect')) db.exec('ALTER TABLE usage_event ADD COLUMN perfect INTEGER NOT NULL DEFAULT 0')
    if (!columns.includes('reason')) db.exec("ALTER TABLE usage_event ADD COLUMN reason TEXT NOT NULL DEFAULT ''")
    if (!has('reports')) return
    db.exec(`INSERT OR IGNORE INTO usage_event(project,session,unit,turn,call,root,tool,kind,card,rev,outcome,baseline,steps,perfect,reason)
      SELECT project, session, 'session:' || session, 0, 'report:' || seq, 'report:' || seq,
             'proc_report', 'report', id, rev, result, baseline, actual, perfect, reason FROM reports`)
  },
]
export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const value = work()
    if (value?.then) throw new Error('Synchronous transaction required')
    db.exec('COMMIT')
    return value
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
}
export function openStore(file = defaultFile()) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA busy_timeout=1000; PRAGMA foreign_keys=ON')
    if (db.prepare('PRAGMA application_id').get().application_id === 125001 &&
        db.prepare('PRAGMA user_version').get().user_version === migrations.length) return db
    transaction(db, () => {
      const { user_version: v } = db.prepare('PRAGMA user_version').get()
      const app = db.prepare('PRAGMA application_id').get().application_id
      const empty = !db.prepare('SELECT 1 FROM sqlite_master LIMIT 1').get()
      if (!(app === 125001 || (!app && !v && empty)) || v > migrations.length) throw new Error('Unexpected procedures database or version')
      for (let i = v; i < migrations.length; i++) {
        const step = migrations[i]
        if (typeof step === 'string') db.exec(step)
        else step(db)
        db.exec(`PRAGMA application_id=125001; PRAGMA user_version=${i + 1}`)
      }
    })
    return db
  } catch (error) { db.close(); throw error }
}

// Only explicitly reviewed text can enter cross-project reads.
export function saveCard(db, input) {
  return transaction(db, () => insertVersion(db, input))
}
export function insertVersion(db, { id, rev, name, body, reviewed = false, source }) {
  if (!db.isTransaction) throw new Error('Transaction required')
  if (typeof name !== 'string' || !name.trim() || typeof body !== 'string') throw new Error('Invalid card')
  name = name.trim().normalize('NFC')
    if (id === undefined) {
      id = randomUUID()
      rev = 0
      db.prepare('INSERT INTO cards(id,rev) VALUES(?,0)').run(id)
    }
    if (!Number.isSafeInteger(rev) || !db.prepare('UPDATE cards SET rev=rev+1 WHERE id=? AND rev=? AND deleted=0').run(id,rev).changes) throw new Error('Stale card')
    const owner = db.prepare('SELECT id FROM aliases WHERE name=?').get(name)
    if (owner && owner.id !== id) throw new Error('Card name already reserved')
    if (!owner) db.prepare('INSERT INTO aliases VALUES(?,?)').run(name,id)
    db.prepare('INSERT INTO versions(id,rev,name,body,shared) VALUES(?,?,?,?,?)').run(id,++rev,name,body,Number(reviewed === true))
    const parsed = writeStructure(db, { id, rev, body }, parseCardMarkdown(body, { validate: reviewed }))
    writeTags(db, id, parsed)
    if (source) db.prepare('INSERT OR IGNORE INTO origins VALUES(?,?)').run(id,source)
    return { id, rev }
}
export function deleteCard(db, { id, rev }) {
  if (!db.prepare('UPDATE cards SET deleted=1,rev=rev+1 WHERE id=? AND rev=? AND deleted=0').run(id,rev).changes) throw new Error('Stale card')
}
const current = `SELECT v.id,v.rev,v.name,v.body FROM cards c JOIN versions v USING(id,rev)
  WHERE c.deleted=0 AND v.shared=1`
export function sharedCards(db) {
  return db.prepare(current + ' ORDER BY v.name').all()
}
export function lookupCard(db, name) {
  return db.prepare(current + ` AND c.id=(SELECT id FROM aliases WHERE name=:name)
    AND EXISTS(SELECT 1 FROM versions h WHERE h.id=c.id AND h.name=:name AND h.shared=1)`)
    .get({':name':name.trim().normalize('NFC')})
}
