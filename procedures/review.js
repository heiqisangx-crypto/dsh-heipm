// Detect content that must not travel across projects.
const PATTERNS = {
  paths: /(?:[A-Za-z]:\\[^\s"'`<>|]+|\/(?:Users|home|mnt|opt|var)\/[^\s"'`<>|]+)/g,
  home: /(?:C:\\Users\\[^\\\r\n]{1,40}|\/home\/[^\s/]{1,40}|\/Users\/[^\s/]{1,40})/i,
  secret: /\b(?:sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[abp]-[A-Za-z0-9-]{10,}|Bearer\s+[A-Za-z0-9._-]{20,})/,
  log: /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}|^\s+at\s+\S+\s+\(/m,
  session: /\bsess[-_][A-Za-z0-9]{6,}|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i,
}
const LIMIT = 5

function unique(matches) {
  return [...new Set(matches.map(value => value.trim()))].slice(0, LIMIT)
}

export function inspectCard(body) {
  const text = String(body ?? '')
  const paths = unique(text.match(PATTERNS.paths) ?? [])
  const flags = {
    paths,
    home: PATTERNS.home.test(text),
    secret: PATTERNS.secret.test(text),
    log: PATTERNS.log.test(text),
    session: PATTERNS.session.test(text),
    bytes: Buffer.byteLength(text),
  }
  flags.risky = Boolean(flags.home || flags.secret || paths.length)
  return flags
}

// Cheap list: no body, only what a reviewer needs to triage.
export function summarize(rows) {
  return rows.map(({id,rev,name,body}) => ({id,rev,name,...inspectCard(body)}))
}
