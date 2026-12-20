import { cardType, parseCardMarkdown, restoreScope, searchableText } from './model.js'
import { deriveApplicability } from './applicability.js'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tags(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('trigger','anchor')),
  UNIQUE(name, kind)) STRICT;
CREATE TABLE IF NOT EXISTS card_tags(
  card_id TEXT NOT NULL REFERENCES cards, tag_id INTEGER NOT NULL REFERENCES tags,
  ord INTEGER NOT NULL, PRIMARY KEY(card_id, tag_id)) STRICT;
CREATE TABLE IF NOT EXISTS version_meta(
  card_id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
  PRIMARY KEY(card_id, rev, key)) STRICT;
CREATE TABLE IF NOT EXISTS version_steps(
  card_id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, ord INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('step','preferred','blocked')), text TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
  PRIMARY KEY(card_id, rev, ord)) STRICT;
CREATE TABLE IF NOT EXISTS version_checks(
  card_id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, ord INTEGER NOT NULL, text TEXT NOT NULL,
  PRIMARY KEY(card_id, rev, ord)) STRICT;
CREATE TABLE IF NOT EXISTS version_antipatterns(
  card_id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, ord INTEGER NOT NULL,
  wrong TEXT NOT NULL, why TEXT NOT NULL, PRIMARY KEY(card_id, rev, ord)) STRICT;
CREATE TABLE IF NOT EXISTS version_notes(
  card_id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, ord INTEGER NOT NULL, text TEXT NOT NULL,
  PRIMARY KEY(card_id, rev, ord)) STRICT;
CREATE TABLE IF NOT EXISTS version_preamble(
  card_id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL,
  PRIMARY KEY(card_id, rev, kind)) STRICT;
CREATE TABLE IF NOT EXISTS version_extra(
  card_id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, ord INTEGER NOT NULL,
  heading TEXT NOT NULL, lines TEXT NOT NULL DEFAULT '', PRIMARY KEY(card_id, rev, ord)) STRICT;
CREATE VIRTUAL TABLE IF NOT EXISTS card_fts USING fts5(body, card_id UNINDEXED, rev UNINDEXED, tokenize='trigram');
CREATE INDEX IF NOT EXISTS card_tags_tag ON card_tags(tag_id);
CREATE INDEX IF NOT EXISTS version_steps_kind ON version_steps(kind, text);
`

const STATEMENTS = {
  tags: 'INSERT INTO tags(name,kind) VALUES(?,?) ON CONFLICT(name,kind) DO NOTHING',
  tagId: 'SELECT id FROM tags WHERE name=? AND kind=?',
  cardTag: 'INSERT OR IGNORE INTO card_tags(card_id,tag_id,ord) VALUES(?,?,?)',
}

export function ensureStructure(db) {
  db.exec(SCHEMA)
}

/** Replace one version's structured rows; safe to re-run on the same rev. */
export function writeStructure(db, { id, rev, body }, parsed = parseCardMarkdown(body)) {
  for (const table of ['version_meta','version_steps','version_checks','version_antipatterns','version_notes','version_preamble','version_extra']) {
    db.prepare(`DELETE FROM ${table} WHERE card_id=? AND rev=?`).run(id, rev)
  }
  db.prepare('DELETE FROM card_fts WHERE card_id=? AND rev=?').run(id, rev)

  const meta = db.prepare('INSERT INTO version_meta VALUES(?,?,?,?)')
  meta.run(id, rev, '标题', parsed.title)
  for (const [key, value] of Object.entries(parsed.meta)) meta.run(id, rev, key, value)

  const step = db.prepare('INSERT INTO version_steps VALUES(?,?,?,?,?,?)')
  parsed.steps.forEach((row, ord) => step.run(id, rev, ord, row.kind, row.text, row.body.join('\n')))
  const check = db.prepare('INSERT INTO version_checks VALUES(?,?,?,?)')
  parsed.checks.forEach((text, ord) => check.run(id, rev, ord, text))
  const anti = db.prepare('INSERT INTO version_antipatterns VALUES(?,?,?,?,?)')
  parsed.antipatterns.forEach((row, ord) => anti.run(id, rev, ord, row.wrong, row.why))
  const note = db.prepare('INSERT INTO version_notes VALUES(?,?,?,?)')
  parsed.notes.forEach((text, ord) => note.run(id, rev, ord, text))
  const pre = db.prepare('INSERT INTO version_preamble VALUES(?,?,?,?)')
  for (const [kind, text] of Object.entries(parsed.preamble ?? {})) pre.run(id, rev, kind, text)
  const extra = db.prepare('INSERT INTO version_extra VALUES(?,?,?,?,?)')
  parsed.extra.forEach((row, ord) => extra.run(id, rev, ord, row.heading, row.lines.join('\n')))

  db.prepare('INSERT INTO card_fts(body, card_id, rev) VALUES(?,?,?)').run(searchableText(parsed), id, rev)
  return parsed
}

/** Tags belong to the card, so the newest version wins. */
export function writeTags(db, cardId, { triggers = [], anchors = [] }) {
  db.prepare('DELETE FROM card_tags WHERE card_id=?').run(cardId)
  const pairs = [...triggers.map(name => ['trigger', name]), ...anchors.map(name => ['anchor', name])]
  pairs.forEach(([kind, name], ord) => {
    db.prepare(STATEMENTS.tags).run(name, kind)
    const { id } = db.prepare(STATEMENTS.tagId).get(name, kind)
    db.prepare(STATEMENTS.cardTag).run(cardId, id, ord)
  })
}

export function structureEveryVersion(db) {
  const rows = db.prepare('SELECT id, rev, body FROM versions ORDER BY rev').all()
  let written = 0
  for (const row of rows) {
    const card = writeStructure(db, row)
    if (row.rev === db.prepare('SELECT rev FROM cards WHERE id=?').get(row.id)?.rev) writeTags(db, row.id, card)
    written++
  }
  return { versions: written, cards: db.prepare('SELECT count(*) n FROM cards WHERE deleted=0').get().n }
}

/** Remove every structured row of a card; callers must already be in a transaction. */
export function purgeCardRows(db, cardId) {
  for (const table of ['version_meta','version_steps','version_checks','version_antipatterns','version_notes','version_preamble','version_extra']) {
    db.prepare(`DELETE FROM ${table} WHERE card_id=?`).run(cardId)
  }
  db.prepare('DELETE FROM card_fts WHERE card_id=?').run(cardId)
  db.prepare('DELETE FROM card_tags WHERE card_id=?').run(cardId)
}

/** Rebuild the editable model from structured rows. */
export function readStructure(db, { id, rev }) {
  const rows = db.prepare('SELECT key, value FROM version_meta WHERE card_id=? AND rev=?').all(id, rev)
  const meta = Object.fromEntries(rows.map(row => [row.key, row.value]))
  const body = db.prepare('SELECT body FROM versions WHERE id=? AND rev=?').get(id, rev)?.body
  if (body) restoreScope(meta, body)
  const tags = db.prepare(`SELECT t.name, t.kind FROM card_tags ct JOIN tags t ON t.id = ct.tag_id
    WHERE ct.card_id=? ORDER BY ct.ord`).all(id)
  const steps = db.prepare('SELECT kind, text, body FROM version_steps WHERE card_id=? AND rev=? ORDER BY ord').all(id, rev)
  const preamble = Object.fromEntries(db.prepare('SELECT kind, text FROM version_preamble WHERE card_id=? AND rev=?').all(id, rev)
    .map(row => [row.kind, row.text]))
  const extra = db.prepare('SELECT heading, lines FROM version_extra WHERE card_id=? AND rev=? ORDER BY ord').all(id, rev)
  return {
    title: meta['标题'] ?? '',
    summary: meta['适用范围'] ?? '',
    meta,
    ...cardType(meta),
    applicability: deriveApplicability(meta, body),
    triggers: tags.filter(tag => tag.kind === 'trigger').map(tag => tag.name),
    anchors: tags.filter(tag => tag.kind === 'anchor').map(tag => tag.name),
    steps: steps.map(row => ({ kind: row.kind, text: row.text, body: row.body ? row.body.split('\n') : [] })),
    checks: db.prepare('SELECT text FROM version_checks WHERE card_id=? AND rev=? ORDER BY ord').all(id, rev).map(row => row.text),
    antipatterns: db.prepare('SELECT wrong, why FROM version_antipatterns WHERE card_id=? AND rev=? ORDER BY ord')
      .all(id, rev).map(row => ({ wrong: row.wrong, why: row.why })),
    notes: db.prepare('SELECT text FROM version_notes WHERE card_id=? AND rev=? ORDER BY ord').all(id, rev).map(row => row.text),
    preamble,
    extra: extra.map(row => ({ heading: row.heading, lines: row.lines ? row.lines.split('\n') : [] })),
  }
}
