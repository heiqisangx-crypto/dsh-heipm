import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { insertVersion, transaction } from './store.js'

const hash = value => createHash('sha256').update(value).digest('hex')

/**
 * Markdown files are an export artifact: the database stays the source of truth.
 * A file is only imported when its hash differs from what we last exported.
 */
export function createSync(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS exports(
    card_id TEXT PRIMARY KEY REFERENCES cards, rev INTEGER NOT NULL, name TEXT NOT NULL,
    path TEXT NOT NULL, hash TEXT NOT NULL, exported_at TEXT DEFAULT CURRENT_TIMESTAMP) STRICT`)

  const known = db.prepare('SELECT card_id, rev, hash FROM exports WHERE path=?')
  const all = db.prepare('SELECT card_id, rev, name, path, hash FROM exports')

  function exportCards(dir, cards) {
    mkdirSync(dir, { recursive: true })
    let written = 0
    for (const card of cards) {
      const path = join(dir, card.name + '.md')
      const digest = hash(card.body)
      const previous = known.get(path)
      if (!existsSync(path) || readFileSync(path, 'utf8') !== card.body) {
        writeFileSync(path, card.body, 'utf8')
        written++
      }
      db.prepare(`INSERT INTO exports(card_id,rev,name,path,hash) VALUES(?,?,?,?,?)
        ON CONFLICT(card_id) DO UPDATE SET rev=excluded.rev,name=excluded.name,path=excluded.path,
        hash=excluded.hash,exported_at=CURRENT_TIMESTAMP`).run(card.id, card.rev, card.name, path, digest)
      if (!previous) written++
    }
    return { dir, written, total: cards.length }
  }

  /** Compare files against the last export without touching the database. */
  function changes(dir) {
    const rows = []
    const seen = new Set()
    for (const record of all.all()) {
      seen.add(record.path)
      if (!existsSync(record.path)) { rows.push({ kind: 'missing', name: record.name, path: record.path }); continue }
      const text = readFileSync(record.path, 'utf8')
      if (hash(text) === record.hash) continue
      const current = db.prepare('SELECT rev FROM cards WHERE id=? AND deleted=0').get(record.card_id)
      if (!current || current.rev !== record.rev) { rows.push({ kind: 'stale', name: record.name, path: record.path }); continue }
      rows.push({ kind: 'edited', name: record.name, path: record.path, text })
    }
    let files = []
    try { files = readdirSync(dir).filter(file => file.endsWith('.md')) } catch { files = [] }
    for (const file of files) {
      const path = join(dir, file)
      if (!seen.has(path)) rows.push({ kind: 'new', name: file.replace(/\.md$/, ''), path })
    }
    return rows.map(({ text, ...rest }) => rest)
  }

  function applyChanges(dir, confirm) {
    const rows = changes(dir)
    if (!confirm) return { confirmed: false, rows }
    const applied = transaction(db, () => {
      let imported = 0, created = 0
      for (const row of rows) {
        if (row.kind !== 'edited' && row.kind !== 'new') continue
        const body = readFileSync(row.path, 'utf8')
        if (row.kind === 'edited') {
          const record = db.prepare('SELECT card_id, rev FROM exports WHERE path=?').get(row.path)
          const current = db.prepare('SELECT rev FROM cards WHERE id=? AND deleted=0').get(record.card_id)
          if (!current || current.rev !== record.rev) continue
          const saved = insertVersion(db, { id: record.card_id, rev: record.rev, name: row.name, body, reviewed: true, source: row.path })
          db.prepare('UPDATE exports SET rev=?, hash=?, exported_at=CURRENT_TIMESTAMP WHERE path=?')
            .run(saved.rev, hash(body), row.path)
          imported++
        } else {
          const saved = insertVersion(db, { name: row.name, body, reviewed: true, source: row.path })
          db.prepare(`INSERT INTO exports(card_id,rev,name,path,hash) VALUES(?,?,?,?,?)
            ON CONFLICT(card_id) DO UPDATE SET rev=excluded.rev, hash=excluded.hash`).run(saved.id, saved.rev, row.name, row.path, hash(body))
          created++
        }
      }
      return { imported, created }
    })
    return { confirmed: true, ...applied, rows }
  }

  return { exportCards, changes, applyChanges }
}
