import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { CARD_SKIP, parseCard, parseInbox } from './tools.js'

const hash = text => createHash('sha256').update(text).digest('hex')
const decode = bytes => new TextDecoder('utf-8', { fatal:true, ignoreBOM:true }).decode(bytes)
const clean = body => body.replace(/^\uFEFF/, '').replaceAll('\r\n','\n')

// Internal snapshot only. Never send raw notes or project paths to shared search.
export function scanLegacy(projects) {
  const cards = [], records = [], issues = [], seen = new Set()
  for (const path of projects) {
    if (!isAbsolute(path)) throw new Error('Expected absolute project root')
    const project = realpathSync(path)
    if (seen.has(project)) continue
    seen.add(project)
    const root = join(project,'.dsh','dsh-heipm'), dir = join(root,'procedures')
    const issue = (file, reason, line = 0) => issues.push({project,file,line,reason})
    function inspect(file, folder = false) {
      const stat = lstatSync(file)
      if (!(folder ? stat.isDirectory() : stat.isFile()) || relative(project,realpathSync(file)) !== relative(project,file)) throw new Error('unsafe path')
      return folder ? readdirSync(file).sort() : decode(readFileSync(file))
    }
    let files
    try { files = inspect(dir,true) } catch (e) { issue(dir,e.code || e.message); continue }
    for (const file of files.filter(f => f.endsWith('.md') && !CARD_SKIP.has(f))) {
      try {
        const body = inspect(join(dir,file)), text = clean(body)
        if (!/^#\s+\S/m.test(text) || !file.slice(0,-3).trim()) throw new Error('missing title or name')
        const card = parseCard(file,text)
        const baseline = /^>\s*\*\*首发步数\*\*[:：]\s*(\d+)/m.exec(text)?.[1]
        const fix = /^>\s*\*\*待修\*\*[:：]\s*(.+)$/m.exec(text)?.[1]
        cards.push({...card, project, body, digest:hash(text), baseline:baseline ? Number(baseline) : null, fix:fix || ''})
        if (card.script) {
          const script = (/`([^`]+)`/.exec(card.script)?.[1] || card.script).split(/\s+/)[0]
          const target = join(dir,script)
          try {
            if (isAbsolute(script) || relative(dir,target).split(sep).includes('..')) throw new Error()
            if (!lstatSync(target).isFile() || relative(dir,realpathSync(target)) !== relative(dir,target)) throw new Error()
          } catch { issue(file,'missing or external script') }
        }
      } catch (e) { issue(file,e.code || e.message) }
    }
    for (const [kind,file] of [['pit',join(dir,'_inbox.md')],['toolbug',join(root,'_toolbugs.md')],['event',join(dir,'_stats','events.jsonl')]]) {
      let text
      try { text = clean(inspect(file)) } catch (e) { if (e.code !== 'ENOENT') issue(file,e.code || e.message); continue }
      if (kind === 'pit') {
        const inbox = parseInbox(text)
        if (inbox.start < 0) issue(file,'missing inbox heading')
        for (const item of inbox.items) records.push({project,kind,...item})
        continue
      }
      for (const [i,raw] of text.split('\n').entries()) {
        if (!raw.trim() || (kind === 'toolbug' && !/^\s*-\s+/.test(raw))) continue
        const row = {project,kind,line:i+1,text:raw}
        if (kind === 'event') {
          try {
            const event = JSON.parse(raw)
            if (!event.card || !['success','fail','worse'].includes(event.result)) throw new Error()
            row.name = event.card
            if (!cards.some(c=>c.project===project && c.name===row.name)) issue(file,'orphan event',i+1)
          } catch { issue(file,'invalid event',i+1); continue }
        }
        records.push(row)
      }
    }
  }
  return {cards,records,issues}
}
