import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

for (const test of ['procedures','procedures-model','procedures-structure','procedures-sync','procedures-store','procedures-preview','procedures-backend','procedures-review','procedures-ledger','procedures-retrieval','procedures-accept']) {
  const entry = fileURLToPath(new URL(`./${test}.mjs`,import.meta.url))
  const result = spawnSync(process.execPath,[entry],{
    stdio:'inherit',env:{...process.env,HEIPM_PROCEDURES_STORAGE:'file'},
  })
  if (result.error) throw result.error
  if (result.status!==0) throw new Error(`${test}: ${result.signal || result.status}`)
}
