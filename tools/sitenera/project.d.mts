export type SiteModel = {version:2} & (
  | {mode:'setup'}
  | {mode:'static'; theme:string}
  | {mode:'service';url:string;siteId:string;ssgTheme?:string}
)
export function projectModel(raw: unknown): SiteModel
export function connectionDescriptor(
  raw: Record<string, unknown>,
  url: string,
  siteId: string,
): Record<string, unknown>

export const officialSource:string
export function validateSource(input:unknown): {repository:string;ref?:string}
export function cloudTarget(raw:unknown):{domain?:string;prefix?:string;workers:Record<string,string>;accountId:string;origin:string;siteId:string}
