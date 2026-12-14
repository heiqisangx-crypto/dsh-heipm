import { realpathSync } from 'node:fs'
import { previewLegacy } from './preview.js'
import { importLegacy, undoImport } from './import.js'
import { openStore, saveCard } from './store.js'
import { backupStore, restoreCopy } from './backup.js'

const [op,...args] = process.argv.slice(2)
if (!args.length || !['preview','import','undo','pending','publish','restore-copy'].includes(op)) {
  throw new Error('preview|import <projects...> / pending <project> / publish <project> <id> <rev> / undo <batch> / restore-copy <backup> <new-file>')
}
if (op==='preview') console.log(JSON.stringify(previewLegacy(args),null,2))
else if (op==='restore-copy') console.log(restoreCopy(...args))
else {
  const db = openStore()
  try {
    if (op==='import' || op==='undo') {
      console.log('Backup:',backupStore(db))
      console.log(op==='import' ? importLegacy(db,args) : undoImport(db,args[0]))
    } else {
      const project = realpathSync(args[0])
      const pending = db.prepare(`SELECT DISTINCT v.id,v.rev,v.name,v.body FROM versions v
        JOIN cards c USING(id,rev) JOIN legacy_cards l ON l.id=v.id
        WHERE l.project=? AND c.deleted=0 AND v.shared=0 ORDER BY v.name`).all(project)
      if (op==='pending') console.log(JSON.stringify(pending,null,2))
      else {
        const row = pending.find(item=>item.id===args[1] && item.rev===Number(args[2]))
        if (!row) throw new Error('Unknown or stale pending card')
        console.log('Backup:',backupStore(db))
        console.log(saveCard(db,{...row,source:project,reviewed:true}))
      }
    }
  } finally { db.close() }
}
