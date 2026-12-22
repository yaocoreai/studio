type File = { path: string; ext: string }
export function pairFor<T extends File>(files: T[], active: string, left?: string, right?: string) {
  const current = files.find((i) => i.path === active)
  const survivor = files.find((i) => i.path === right)
  const a =
    files.find((i) => i.path === left) ??
    (left && survivor ? files.find((i) => i !== survivor && sameType(i, survivor)) : undefined) ??
    (current !== survivor ? current : undefined) ??
    files.find((i) => i !== survivor) ??
    survivor
  const others = files.filter((i) => i !== a)
  const b = others.find((i) => i === survivor) ?? others.find((i) => sameType(a, i)) ?? others[0]
  return [a, b] as const
}
export function sameType(a?: File, b?: File) {
  return !!a?.ext && !!b?.ext && a.ext.toLowerCase() === b.ext.toLowerCase()
}
