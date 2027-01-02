type Sources = Record<string, string | { base64: string }>
export function mergeTheme(
  local: Sources,
  remote: Sources,
  baseline?: Map<string, string>,
): {
  sources: Sources
  states: Record<string, 'not-uploaded' | 'not-downloaded' | 'online'>
  baseline: Map<string, string>
}
export function parseSync(text?: string): {
  version: 1
  themes: Record<string, Record<string, string>>
}
export function syncScope(url: string, siteId: string, theme: string): Promise<string>
export function openSync(
  text: string | undefined,
  scope: string,
  local: Sources,
  partial?: boolean,
): Promise<{
  baseline: Map<string, string>
  serialize(next: Map<string, string>): Promise<string | undefined>
}>
