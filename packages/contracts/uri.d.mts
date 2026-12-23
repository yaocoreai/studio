export function fileUri(path: string): string
export function filePath(uri: string): string
export function parseResource(uri: string): { protocol: string; uri: string }

export type ResourceRange = {
  startLine: number
  endLine: number
  startColumn?: number
  endColumn?: number
}
export function parseResourceRange(uri: string): ResourceRange | undefined
export function formatResourceRange(uri: string, range: ResourceRange): string
export function readTextRange(text: string, range: ResourceRange): string
export function replaceTextRange(text: string, range: ResourceRange, replacement: string): string
