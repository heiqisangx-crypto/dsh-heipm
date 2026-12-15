// Read-only comparison of automatic retrieval, active lookup, adoption and cost.
// Missing tables or tokens stay null; nothing here is counted as zero by default.
export function observationSummary(db, project) {
  const usage = db.prepare(`SELECT
    count(*) FILTER (WHERE kind='find') active_searches,
    count(*) FILTER (WHERE kind='shadow') automatic_candidates,
    count(*) FILTER (WHERE kind='read') reads,
    count(*) FILTER (WHERE kind='report') adopted,
    count(*) FILTER (WHERE kind='report' AND outcome='success') successes,
    count(*) FILTER (WHERE kind='report' AND outcome='fail') failures,
    count(*) FILTER (WHERE kind='retry') retries,
    count(*) FILTER (WHERE kind='error') errors_observed,
    count(*) FILTER (WHERE kind='correction') corrections
    FROM usage_event WHERE project=?`).get(project) ?? {}
  const hasMetrics = db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name='session_metrics'`).get()
  const byModel = hasMetrics ? db.prepare(`SELECT m.provider,m.model,count(*) calls,
      coalesce(sum(m.interrupted),0) interrupted,
      CASE WHEN count(m.input_tokens)=0 THEN NULL ELSE sum(m.input_tokens) END input_tokens,
      CASE WHEN count(m.output_tokens)=0 THEN NULL ELSE sum(m.output_tokens) END output_tokens,
      CASE WHEN count(m.cache_read_tokens)=0 THEN NULL ELSE sum(m.cache_read_tokens) END cache_read_tokens
    FROM session_metrics m
    WHERE m.session IN (SELECT DISTINCT session FROM usage_event WHERE project=?)
    GROUP BY m.provider,m.model ORDER BY calls DESC`).all(project) : []
  return { project, usage, byModel }
}
