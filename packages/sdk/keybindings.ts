import { useCommand, useStudio } from './index'
import {
  chord,
  resolveBindings,
  shortcutOptions as options,
  nextKey,
  editMapping as edit,
  shortcutConflicts as conflicts,
} from '../contracts/keybindings.mjs'
export type Keybinding = {
  id: string
  owner: string
  title: string
  titleEn?: string
  keys: string
  primary: string
  secondary: string
  secondaryValue: string
  secondaryLevel: number
  secondaryDefault: string
  defaults: string
  scope: 'view' | 'global'
  when?: 'tree'
  level: number
  active: boolean
}
/** Mount a view handler for your own contributes.keybindings declaration. */
export function useKeybinding(
  id: string,
  handler: (context: { viewCommands: string[] }) => unknown,
) {
  useCommand('@key/' + id, (payload) => handler({ viewCommands: payload?.viewCommands || [] }))
}
/** Effective shortcuts sorted by project, environment and ID. */
export function useKeybindings(globalOnly = false) {
  const s = useStudio()
  return resolveBindings(
    s.plugins,
    s.config.keybindings,
    globalOnly ? undefined : s.state.keybindings,
  )
}
/** Convert a keyboard event to a portable shortcut for recording. */
export function shortcutChord(e: KeyboardEvent) {
  return chord(e)
}
/** Display a portable accelerator on this platform. */
export function shortcutLabel(keys: string) {
  return /Mac|iPhone|iPad/.test(navigator.platform)
    ? keys.replaceAll('Mod+', '⌘ ').replaceAll('Alt+', '⌥ ').replaceAll('Shift+', '⇧ ')
    : keys.replaceAll('Mod+', 'Ctrl+')
}
/** Display a command's current binding, including user overrides. */
export function useShortcutLabel(id: string) {
  const s = useStudio()
  const row = useKeybindings().find((r) => r.id === id)
  return shortcutLabel(
    (row?.keys || row?.secondary || '').replace(
      'Leader ',
      shortcutOptions(s.config.keybindings, s.state.keybindings).leader + ' → ',
    ),
  )
}
/** Request the workbench command palette. */
export function useCommandPalette() {
  const s = useStudio()
  const id = s.plugins
    .find((p) => p.active && p.contributes?.keybindings?.some((b) => b.palette))
    ?.contributes?.keybindings?.find((b) => b.palette)?.id
  return () => {
    if (id) s.invokeBinding?.(id)
  }
}
/** Read enabled columns, leader and timeout in milliseconds for the selected scope. */
export function shortcutOptions(global?: unknown, project?: unknown) {
  return options(global, project)
}
/** Return the second key of a leader sequence or an empty string during composition. */
export function shortcutNextKey(event: KeyboardEvent) {
  return nextKey(event)
}
type ShortcutMappings = Record<string, string | number | boolean>
/** Copy the current mapping at its effective scope, or delete an override if value is omitted. */
export function editMapping(
  global: ShortcutMappings | undefined,
  project: ShortcutMappings | undefined,
  id: string,
  value?: string | number | boolean,
): {local: boolean; next: ShortcutMappings} {
  return edit(global, project, id, value)
}
/** Find conflicts across enabled columns. Prefix secondary IDs with $. */
export function shortcutConflicts<T extends Keybinding>(rows: T[], id: string, leader: string): T[] {
  return conflicts(rows, id, leader)
}
