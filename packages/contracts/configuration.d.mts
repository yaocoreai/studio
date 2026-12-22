export function validateSetting(
  field: { type?: string; default?: unknown; options?: unknown[]; min?: number; max?: number } | undefined,
  value: unknown,
): void
export function interfaceLanguage(requested: string | undefined, packs: { id: string }[]): string
