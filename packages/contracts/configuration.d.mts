export function validateSetting(
  field: { type?: string; default?: unknown; options?: unknown[]; min?: number; max?: number } | undefined,
  value: unknown,
): void
export function interfaceLanguage(requested: string | undefined, packs: { id: string }[]): string

type Provider = { owner?: string; id: string; [key: string]: any }
export function providerId(row: Provider): string
export function layers<T extends Provider>(rows:T[], plugins:{id:string;source?:string;global?:boolean}[], preference?: string[]):T[]
export function mergeLayers(rows:Provider[],field:string):Record<string,string>
export function selectProvider<T extends Provider>(rows:T[], id?:string):T | undefined
