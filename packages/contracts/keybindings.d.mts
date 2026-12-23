export function allowedInInput(keys: string): boolean
export function validChord(value: unknown): boolean
export function chord(event: KeyboardEvent): string
export function resolveBindings(
  plugins: unknown[],
  global?: unknown,
  project?: unknown,
): import('../sdk').Keybinding[]
export function nextKey(event: KeyboardEvent): string
export function shortcutOptions(
  global?: unknown,
  project?: unknown,
): { leader: string; delay: number; primary: boolean; secondary: boolean }
export function accelerators(
  rows: import('../sdk').Keybinding[],
): (import('../sdk').Keybinding & { column: 'primary' | 'secondary' })[]
export function shortcutStroke(
  event: KeyboardEvent,
  waiting: boolean,
): { key: string; continuation: boolean }
export function passwordTarget(event: KeyboardEvent): boolean
type Mappings = Record<string, string | number | boolean>
export function editMapping(
  global: Mappings | undefined,
  project: Mappings | undefined,
  id: string,
  value?: string | number | boolean,
): { local: boolean; next: Mappings }
export function shortcutConflicts<T extends import('../sdk').Keybinding>(
  rows: T[],
  id: string,
  leader: string,
): T[]
export function validShortcutSettings(value: unknown): boolean
