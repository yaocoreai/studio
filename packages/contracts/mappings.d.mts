type Scalar = string | number | boolean
type Context = Record<string, any>
export function mappingKeys(mapping?: { keys?: string[]; key?: string }): string[]
export function mappingToken(slot: string, keys: string[], values: unknown[]): string
export function mappingValues(keys: string[], ctx: Context): unknown[]
export function mappingContext(keys: string[], values: Scalar[]): Context
export function genericMapping(row: Context, keys: string[]): boolean
export function mappingTuples(row: Context, keys: string[]): Scalar[][]
export function acceptsMapping(row: Context, keys: string[], values: unknown[]): boolean
export function matchContext(condition: Context | undefined, ctx: Context): boolean
export function matchesResourceViewer(row: Context, ctx: Context, types: Context[]): boolean

type Choice = { owner: string; id: string }
export function selectMapping<T extends Context>(
  slot: string,
  keys: string[],
  ctx: Context,
  rows: T[],
  preferences?: Record<string, Choice>,
  request?: Partial<Choice>,
  original?: (row: T) => T,
): {
  token: string
  saved: Choice | undefined
  preferred: T | undefined
  choices: T[]
  automatic: T | undefined
  reason: string
  diagnostics: string[]
  current: T | undefined
}
