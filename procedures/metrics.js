// Stores token aggregates only; never prompts, paths, or tool output.
export function createMetrics(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS session_metrics(
    session TEXT NOT NULL, seq INTEGER NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL,
    turn INTEGER NOT NULL, step INTEGER NOT NULL, input_tokens INTEGER, output_tokens INTEGER,
    cache_read_tokens INTEGER, cache_write_tokens INTEGER, interrupted INTEGER NOT NULL CHECK(interrupted IN (0,1)),
    PRIMARY KEY(session,seq)) STRICT`)
  const insert = db.prepare(`INSERT OR IGNORE INTO session_metrics VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
  function record({session,seq,provider,model,turn,step,inputTokens=null,outputTokens=null,cacheReadTokens=null,cacheWriteTokens=null,interrupted=false}) {
    if (![session,provider,model].every(x=>typeof x==='string' && x.length>0 && x.length<=200)) throw new Error('Invalid metric identity')
    if (![seq,turn,step].every(Number.isSafeInteger) || seq<0 || turn<0 || step<0) throw new Error('Invalid metric sequence')
    const tokens=[inputTokens,outputTokens,cacheReadTokens,cacheWriteTokens]
    if (tokens.some(x=>x!==null && (!Number.isSafeInteger(x) || x<0))) throw new Error('Invalid token count')
    if (typeof interrupted!=='boolean') throw new Error('Invalid interruption flag')
    return insert.run(session,seq,provider,model,turn,step,...tokens,Number(interrupted)).changes===1
  }
  function summary(session) {
    return db.prepare(`SELECT provider,model,turn,count(*) calls,sum(interrupted) interrupted,
      CASE WHEN count(input_tokens)=0 THEN NULL ELSE sum(input_tokens) END input_tokens,
      CASE WHEN count(output_tokens)=0 THEN NULL ELSE sum(output_tokens) END output_tokens,
      CASE WHEN count(cache_read_tokens)=0 THEN NULL ELSE sum(cache_read_tokens) END cache_read_tokens,
      CASE WHEN count(cache_write_tokens)=0 THEN NULL ELSE sum(cache_write_tokens) END cache_write_tokens
      FROM session_metrics WHERE session=? GROUP BY provider,model,turn ORDER BY turn,provider,model`).all(session)
  }
  return {record,summary}
}

export function observeMetrics(ctx,metrics) {
  ctx.on('session/event',(session,event)=>{
    if(event.type!=='assistant/message'||event.surfaceOp!=='append'||!session.isOwnSeq(event.seq)) return
    const {message,usage,turn,step,interrupted}=event.data
    const {provider,model}=message.source ?? {}
    if(!provider||!model) return
    try { metrics.record({session:session.id,seq:event.seq,provider,model,turn,step,
      inputTokens:usage?.inputTokens ?? null,outputTokens:usage?.outputTokens ?? null,
      cacheReadTokens:usage?.cacheReadTokens ?? null,cacheWriteTokens:usage?.cacheWriteTokens ?? null,
      interrupted:interrupted===true}) } catch {}
  })
}
