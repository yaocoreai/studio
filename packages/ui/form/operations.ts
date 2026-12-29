type AssistantJsonObject = Record<string, unknown>
export type OperationIssue = { tab?: string; field?: string; message: string; code?: string }
export const operationOutcomes = [
  'running',
  'saved',
  'no_changes',
  'validation_failed',
  'awaiting_confirmation',
  'cancelled',
  'rejected',
  'accepted',
  'partial',
  'outcome_unknown',
] as const
export type OperationOutcome = (typeof operationOutcomes)[number]
export type OperationResult = {
  outcome: OperationOutcome
  issues?: readonly OperationIssue[]
  data?: AssistantJsonObject
}

export type OperationDescriptor = {
  name: string
  description: string
  target: AssistantJsonObject
  affects: string
  changedSections?: readonly string[]
}

export type OperationControl = {
  signal?: AbortSignal
  isCurrent(): boolean
  report(result: OperationResult): void
}
