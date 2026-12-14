import { openStore, saveCard, lookupCard } from './store.js'
import { createBackend } from './backend.js'
import { findCards } from './tools.js'

// Cheap, isolated compatibility check before enabling persistent storage.
export function checkReadiness() {
  const db = openStore(':memory:')
  try {
    const backend = createBackend(db)
    const card = 'fixture', project = 'fixture', exec = {agent:{id:'isolated'},callId:'once'}
    const input = {name:card,body:'# Fixture\n> **首发步数**：8',reviewed:true}
    saveCard(db,input)
    saveCard(db,{name:'hidden',body:'# Fixture'})
    let scans = 0
    const find = ()=>backend.retrieve(project,exec,card,1,()=>{
      scans++
      return findCards('.',card,1,backend)
    })
    if (find().total!==1 || find().cards[0].card!==card || scans!==1) throw new Error('cache/visibility')
    const args = {project,card,result:'success',reason:'',steps:4}
    const result = backend.report(args,exec)
    if (result.baselineUpdated?.to!==4 || backend.report(args,exec).health.total!==1) throw new Error('report replay')
    if (find().total!==1 || scans!==2) throw new Error('cache invalidation')
    const row = lookupCard(db,card)
    if (row.rev!==2) throw new Error('revision')
    let rejected = false
    try { saveCard(db,{...input,id:row.id,rev:1}) } catch (e) { rejected=e.message==='Stale card' }
    if (!rejected || db.isTransaction || lookupCard(db,card).rev!==2) throw new Error('rollback')
    const stats = backend.ledger.summary(project,'session:isolated')
    if (stats.length!==1 || stats[0].efficiency!==200) throw new Error('aggregation')
    return `SQLite ${db.prepare('SELECT sqlite_version() AS v').get().v}; scans=${scans}; rev=${row.rev}; efficiency=${stats[0].efficiency}`
  } finally { db.close() }
}
