import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

for (const test of ['procedures','procedures-model','procedures-types','procedures-ui-types','procedures-structure','procedures-sync','procedures-store','procedures-preview','procedures-backend','procedures-feedback','procedures-origin','procedures-friction','procedures-review','procedures-ledger','procedures-pending','procedures-retrieval','procedures-accept','procedures-eligibility','procedures-filter','procedures-target','procedures-intent','procedures-references','procedures-profile','procedures-injection','procedures-shadow','procedures-correction','procedures-handoff','procedures-metrics','procedures-observation']) {
  const entry = fileURLToPath(new URL(`./${test}.mjs`,import.meta.url))
  const result = spawnSync(process.execPath,[entry],{
    stdio:'inherit',env:{...process.env,HEIPM_PROCEDURES_STORAGE:'file'},
  })
  if (result.error) throw result.error
  if (result.status!==0) throw new Error(`${test}: ${result.signal || result.status}`)
}
