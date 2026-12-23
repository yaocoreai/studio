export function granted(
  view: { active: boolean; viewGrants?: string[] } | undefined,
  right: string,
): boolean
