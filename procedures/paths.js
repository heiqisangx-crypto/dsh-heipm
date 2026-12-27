// DSH 0.4 stores the main directory on the default environment, not the entity.
export function registryWorkspaces(ctx) {
  const registry = ctx?.get?.('workspaceRegistry')
  let entries
  try { entries = registry?.list?.() } catch { return [] }
  if (!Array.isArray(entries)) return []
  const result = []
  for (const space of entries) {
    try {
      const envId = space.defaultEnvironmentId
      const path = envId == null ? space.path : registry.environments.mainDirectory(envId)
      if (typeof path !== 'string' || !path.trim()) continue
      // Entity fields may be prototype getters; spreading the entity loses them.
      result.push({ id: space.id, title: space.title, sessionIds: space.sessionIds, path })
    } catch {
      // An unavailable environment must not hide the remaining workspaces.
      continue
    }
  }
  return result
}
