// Trigram FTS needs >=3 characters; shorter words fall back to LIKE.
const MIN_FTS = 3
const CAP = 200

const quote = term => '"' + term.replaceAll('"', '""') + '"'

export function tokenize(keyword) {
  return String(keyword ?? '').toLowerCase().split(/[\s,，、]+/).filter(Boolean)
}

function matchesFor(db, word) {
  if ([...word].length >= MIN_FTS) {
    try {
      return db.prepare(`SELECT f.card_id AS id FROM card_fts f JOIN cards c ON c.id = f.card_id
        JOIN versions v ON v.id = f.card_id AND v.rev = f.rev
        WHERE card_fts MATCH ? AND f.rev = c.rev AND c.deleted = 0 AND v.shared = 1`).all(quote(word)).map(row => row.id)
    } catch { /* fall through to LIKE */ }
  }
  return db.prepare(`SELECT v.id FROM versions v JOIN cards c USING(id, rev)
    WHERE c.deleted = 0 AND v.rev = c.rev AND v.shared = 1 AND lower(v.body) LIKE ?`).all(`%${word}%`).map(row => row.id)
}

/** Cards matching every word; FTS covers long words, LIKE covers 1-2 character words. */
export function searchCards(db, keyword, cap = CAP) {
  const words = tokenize(keyword)
  if (!words.length) return []
  const sets = words.map(word => new Set(matchesFor(db, word))).sort((a, b) => a.size - b.size)
  const [first, ...rest] = sets
  const ids = [...first].filter(id => rest.every(set => set.has(id))).slice(0, cap)
  if (!ids.length) return []
  const placeholders = ids.map(() => '?').join(',')
  const rows = db.prepare(`SELECT v.id, v.rev, v.name, v.body FROM versions v JOIN cards c USING(id, rev)
    WHERE c.deleted = 0 AND v.rev = c.rev AND v.shared = 1 AND v.id IN (${placeholders})`).all(...ids)
  const order = new Map(ids.map((id, index) => [id, index]))
  return rows.sort((a, b) => order.get(a.id) - order.get(b.id))
}

export function tagFilter(db, names) {
  const list = names.map(name => String(name).trim()).filter(Boolean)
  if (!list.length) return null
  const placeholders = list.map(() => '?').join(',')
  return new Set(db.prepare(`SELECT DISTINCT ct.card_id AS id FROM card_tags ct JOIN tags t ON t.id = ct.tag_id
    WHERE t.name IN (${placeholders})`).all(...list).map(row => row.id))
}
