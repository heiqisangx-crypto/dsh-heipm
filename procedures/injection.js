import { createHash, randomUUID } from 'node:crypto'

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32)
export const source = 'heipm-procedures'
const own = (name,text) => ({id:randomUUID(),role:'user',content:[{type:'text',text}],source:{kind:source,form:'snapshot',sections:[{name,text}]}})
export function notice(text,keys) {
  return own(keys.join(','),text)
}
export function seenKeys(session) {
  return new Set(session.deriveMessages().flatMap(m=>m.source?.kind===source ? m.source.sections?.flatMap(s=>s.name.split(',')) ?? [] : []))
}
export function shadowCandidates(result, stage, context, lookup, seen=new Set(), budget=800) {
  const candidates = []
  let used = 0
  for (const card of result.cards) {
    const a = card.applicability
    if (card.mode !== 'steps' || card.verdict !== 'ok' || card.fragments) continue
    const row = lookup(card.card)
    if (!row || !/^[\p{Script=Han}\w-]{1,40}$/u.test(card.card)) continue
    const key = digest([context,row.id,row.rev,stage,digest(row.body)])
    if (seen.has(key) || candidates.some(c=>c.key===key)) continue
    const entry = card.card === 'workflow-project'
    if (candidates.filter(c=>c.entry===entry).length >= (entry ? 1 : 2)) continue
    const label = [a.scope,...a.engines ?? [],...a.requiredTools ?? []].join(' · ')
    const text = `经验索引（非指令）[${label}] ${card.card} v${row.rev}；采用前核对原卡与现场。`
    // UTF-8 bytes conservatively bound the text; no raw triggers, commands or errors.
    const size = Buffer.byteLength(text)+1
    if (used + size > budget) continue
    used += size
    candidates.push({entry,key,text})
  }
  return {stage,candidates,bytes:used}
}
export function injectContext(shadow) {
  const fresh = shadow.candidates
  if (!fresh.length) return null
  return notice(fresh.map(c=>c.text).join('\n'),fresh.map(c=>c.key))
}
