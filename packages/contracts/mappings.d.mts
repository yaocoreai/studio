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
