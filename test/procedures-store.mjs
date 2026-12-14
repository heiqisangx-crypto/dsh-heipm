import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore, saveCard, lookupCard, sharedCards, deleteCard } from '../procedures/store.js'

const root = fileURLToPath(new URL('../.dsh/PROJECT/', import.meta.url))
mkdirSync(root, { recursive: true })
const file = join(mkdtempSync(join(root, 'store-')), 'sample.db')
let a = openStore(file), b = openStore(file)
try {
  const secret = saveCard(a, {name:'private', body:'local log', source:'personal path'})
  assert.equal(lookupCard(b,'private'), undefined)
  assert.equal(sharedCards(b).length, 0)
  const publish = {name:'alpha', body:'generic advice', reviewed:true}
  const first = saveCard(a, {...secret,...publish})
  assert.equal(lookupCard(b,'private'), undefined)
  assert.equal(lookupCard(b,'alpha').id,secret.id)
  assert.doesNotMatch(JSON.stringify(sharedCards(b)), /personal path|local log|private/)
  const next = saveCard(b, {...first,...publish,name:'beta'})
  assert.equal(lookupCard(a,'alpha').name,'beta')
  assert.throws(()=>saveCard(a,{...first,...publish}), /Stale/)
  assert.throws(()=>saveCard(a,publish), /reserved/)
  assert.equal(a.prepare('SELECT count(*) n FROM cards').get().n,1)
  assert.equal(a.prepare('SELECT count(*) n FROM versions').get().n,3)
  a.exec('BEGIN IMMEDIATE')
  b.exec('PRAGMA busy_timeout=10')
  try { assert.throws(()=>saveCard(b,{...next,...publish}), /locked|busy/i) }
  finally { a.exec('ROLLBACK') }
  assert.equal(lookupCard(b,'beta').rev,next.rev)
  b.close()
  b = openStore(file)
  assert.equal(lookupCard(b,'beta').body,publish.body)
  assert.throws(()=>deleteCard(b,first), /Stale/)
  deleteCard(b,next)
  assert.equal(lookupCard(a,'alpha'),undefined)
  assert.equal(sharedCards(a).length,0)
  assert.equal(a.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
  assert.deepEqual(a.prepare('PRAGMA foreign_key_check').all(),[])
} finally { if (a.isOpen) a.close(); if (b.isOpen) b.close() }

const old = new DatabaseSync(file)
old.exec('DROP TABLE origins; PRAGMA user_version=1') // existing aliases_card forces upgrade failure
old.close()
assert.throws(()=>openStore(file), /already exists/)
const check = new DatabaseSync(file)
assert.equal(check.prepare('PRAGMA user_version').get().user_version,1)
assert.equal(check.prepare("SELECT 1 FROM sqlite_master WHERE name='origins'").get(),undefined)
check.exec('DROP INDEX aliases_card')
check.close()
const upgraded = openStore(file)
assert.equal(upgraded.prepare('PRAGMA user_version').get().user_version,4)
assert.equal(upgraded.prepare('SELECT count(*) n FROM versions').get().n,3)
assert.equal(upgraded.prepare('SELECT count(*) n FROM version_steps').get().n >= 0, true)
upgraded.exec('PRAGMA user_version=9999')
upgraded.close()
assert.throws(()=>openStore(file),/Unexpected/)
const other = new DatabaseSync(file+'.other')
other.exec('CREATE TABLE requirement(id TEXT)')
other.close()
assert.throws(()=>openStore(file+'.other'), /Unexpected/)
console.log('procedures store: OK')
