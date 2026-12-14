import { scanLegacy } from './legacy.js'

export function previewLegacy(projects) {
  const {cards,records,issues} = scanLegacy(projects)
  const names = new Map(), bodies = new Map(), conflicts = [], duplicates = []
  for (const {project,name,digest} of cards) {
    const key = name.trim().normalize('NFC')
    const first = names.get(key), same = bodies.get(digest)
    if (first && first.digest !== digest) conflicts.push({project,name,against:first.project})
    if (same) duplicates.push({project,name,original:same})
    if (!first) names.set(key,{project,digest})
    if (!same) bodies.set(digest,{project,name})
  }
  const counts = {cards:cards.length, unique:bodies.size, fixes:cards.filter(c=>c.fix).length,
    scripts:cards.filter(c=>c.script).length, pit:0, toolbug:0, event:0}
  for (const row of records) counts[row.kind]++
  return {counts,conflicts,duplicates,issues,empty:!cards.length}
}
