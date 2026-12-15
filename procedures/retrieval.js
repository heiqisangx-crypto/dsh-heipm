import { createHash } from 'node:crypto'

// Catalog changes invalidate every session, ordinary usage events do not.
export function createRetrieval(db,ledger) {
  db.exec(`CREATE TABLE IF NOT EXISTS catalog_clock(singleton INTEGER PRIMARY KEY CHECK(singleton=1), tick INTEGER NOT NULL) STRICT;
    INSERT OR IGNORE INTO catalog_clock VALUES(1,0);
    CREATE INDEX IF NOT EXISTS usage_error ON usage_event(project,session,unit,seq) WHERE outcome='error'`)
  for (const [table,ops] of [['cards',['INSERT','UPDATE','DELETE']],['reports',['INSERT']]]) {
    for (const op of ops) db.exec(`CREATE TRIGGER IF NOT EXISTS clock_${table}_${op} AFTER ${op} ON ${table}
      BEGIN UPDATE catalog_clock SET tick=tick+1 WHERE singleton=1; END`)
  }
  const stamp = db.prepare(`SELECT tick,
    (SELECT max(seq) FROM usage_event WHERE project=? AND session=? AND unit=? AND outcome='error') AS failed
    FROM catalog_clock WHERE singleton=1`)
  const cache = new Map()
  function retrieve(project,exec,keyword,limit,load,profile) {
    const session = String(exec?.agent?.id ?? '')
    if (!session) return load()
    const {unit} = ledger.scope(project,session)
    const {tick,failed} = stamp.get(project,session,unit)
    const scope = JSON.stringify([project,session])
    const key = createHash('sha256').update(JSON.stringify([unit,keyword.toLowerCase(),limit,tick,failed,profile])).digest('hex')
    const prev = cache.get(scope)
    if (prev?.key===key) return structuredClone(prev.value)
    const value = load()
    cache.delete(scope)
    if (cache.size>=64) cache.delete(cache.keys().next().value)
    cache.set(scope,{key,value:structuredClone(value)})
    return value
  }
  return retrieve
}
