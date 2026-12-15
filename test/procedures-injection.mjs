import assert from 'node:assert/strict'
import {shadowCandidates,injectContext,seenKeys} from '../procedures/injection.js'
const result={cards:[
  {card:'ok',mode:'steps',trigger:'scene refresh',applicability:{scope:'stack',status:'declared'}},
  {card:'review',mode:'summary',trigger:'secret path',applicability:{scope:'project',status:'needs-review'}},
  {card:'other',mode:'steps',trigger:'backup',applicability:{scope:'general',status:'declared'}},
]}
for (const c of result.cards) c.verdict='ok'
result.cards[1].applicability.status='declared'
let rev=1
const run=(seen,limit)=>shadowCandidates(result,'implementation','session',id=>({id,rev,body:'secret'}),seen,limit)
const shadow=run(), msg=injectContext(shadow)
assert.equal(shadow.candidates.length,2)
assert.equal(injectContext(run(undefined,20)),null)
assert.equal(msg.source.kind,'heipm-procedures')
assert.ok(Array.isArray(msg.source.sections))
const seen=seenKeys({deriveMessages:()=>[msg]})
assert.equal(injectContext(run(seen)),null)
rev++
assert.ok(injectContext(run(seen)))
assert.doesNotMatch(msg.content[0].text,/secret|review|backup|scene refresh/)
console.log('shadow injection budget + dedupe: OK')
