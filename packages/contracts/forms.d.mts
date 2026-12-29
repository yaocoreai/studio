export function fieldState(
  field: Record<string, any>,
  values: Record<string, any>,
): { visible: boolean; disabled: boolean; required: boolean }
/** UUID for generated resource data, without long runs of decimal digits. */
export function createResourceId(): string
export function formValues(
  schema: Record<string, any>,
  uiSchema?: Record<string, any>,
  input?: Record<string, any>,
  name?: string,
  validate?: boolean,
): Record<string, any>
