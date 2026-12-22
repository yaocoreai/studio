type Mappings = Record<string, string | number | boolean>

// Equal values still belong to separate scopes. Only an explicit reset removes an override.
export function editMapping(
  global: Mappings | undefined,
  project: Mappings | undefined,
  id: string,
  value?: string | number | boolean,
) {
  const local = Object.hasOwn(project ?? {}, id)
  const next = { ...(local ? project : global) }
  if (value === undefined) delete next[id]
  else next[id] = value
  return { local, next }
}
