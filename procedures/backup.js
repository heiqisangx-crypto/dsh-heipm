import { DatabaseSync } from 'node:sqlite'
import { constants, copyFileSync, mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { defaultFile } from './store.js'

function inspect(file) {
  const db = new DatabaseSync(file,{readOnly:true})
  try {
    if (db.prepare('PRAGMA application_id').get().application_id !== 125001 ||
        db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
        db.prepare('PRAGMA foreign_key_check').get()) throw new Error('Invalid procedure backup')
    return db.prepare('SELECT count(*) AS cards FROM cards').get().cards
  } finally { db.close() }
}

export function backupStore(db, dir=join(dirname(defaultFile()),'backups')) {
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file = join(dir,`procedures-${randomUUID()}.db`)
  db.prepare('VACUUM INTO ?').run(file)
  return {file,cards:inspect(file)}
}

// Never replace an existing database, including the live database.
export function restoreCopy(file,target) {
  const cards = inspect(file)
  copyFileSync(file,target,constants.COPYFILE_EXCL)
  if (inspect(target) !== cards) throw new Error('Backup count mismatch')
  return {file:target,cards}
}
