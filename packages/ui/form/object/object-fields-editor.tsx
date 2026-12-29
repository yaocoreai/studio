import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { FormProvider, useForm, type FieldErrors } from 'react-hook-form'

import { NestedFieldChromeProvider } from '../field-chrome-context'
import { FormDraftSourceContext, type FormDraftSource } from '../form-draft-source'
import {
  mergeFormObjectDraftChanges,
  resolveFormDraftPath,
  sameFormObjectDraftValue,
} from '../form-draft-merge'
import { readFormFieldValue, withFormPathValue } from '../form-path'
import { subscribeToFormValueChanges, useFormValueChanges } from '../form-value-subscription'
import {
  getDefaultActiveGroup,
  getFormGridStyle,
  matchFieldGroup,
  matchVisibilityCondition,
  visibilityFieldChanged,
  visibilityWatchFields,
} from '../form-control-utils'
import { FormFieldRenderer } from '../form-field-renderer'
import { FormGroupProvider } from '../form-group-context'
import { useResolvedFormControls } from '../registry-context'
import { formObjectFieldPiece } from './object-control-utils'
import type {
  AppFormGridCount,
  AppFormResponsiveValue,
  FormControlRegistry,
  FormFieldSchema,
  FormObjectValue,
} from '../types'

type ObjectFieldsEditorProps = {
  value: FormObjectValue
  source?: FormDraftSource<FormObjectValue | undefined>
  fields: FormFieldSchema<FormObjectValue>[]
  columns?: AppFormGridCount | AppFormResponsiveValue<AppFormGridCount>
  controls?: FormControlRegistry<FormObjectValue>
  disabled?: boolean
  errors?: FieldErrors<FormObjectValue>
  /** Absolute binding path of this object/array item. Nested type fields reuse the same chrome + bind. */
  bindingPathPrefix?: string
  onChange: (value: FormObjectValue, changedName?: string) => void
}

function snapshotDraft<T>(value: T): T {
  if (!value || typeof value !== 'object') return value
  try {
    return structuredClone(value)
  } catch {
    return value
  }
}

function collectErrorMessages(errors: unknown, prefix = ''): Array<{ path: string; message: string }> {
  if (!errors || typeof errors !== 'object') return []

  const record = errors as Record<string, unknown>
  const ownMessage = typeof record.message === 'string' ? record.message : undefined
  const ownEntry = ownMessage && prefix ? [{ path: prefix, message: ownMessage }] : []

  return Object.entries(record).reduce<Array<{ path: string; message: string }>>(
    (result, [key, value]) => {
      if (key === 'message' || key === 'type' || key === 'ref') return result
      const path = prefix ? `${prefix}.${key}` : key
      return [...result, ...collectErrorMessages(value, path)]
    },
    ownEntry,
  )
}

export function ObjectFieldsEditor({
  value,
  source,
  fields,
  columns = 1,
  controls,
  disabled = false,
  errors,
  bindingPathPrefix,
  onChange,
}: ObjectFieldsEditorProps) {
  const draftRevision = useRef(0)
  const methods = useForm<FormObjectValue>({ defaultValues: value })
  const resolvedControls = useResolvedFormControls(controls)
  const visibilityFields = useMemo(
    () => visibilityWatchFields(fields.map((field) => field.visibleWhen)),
    [fields],
  )
  const tracksVisibility = visibilityFields === undefined || visibilityFields.length > 0
  useFormValueChanges(methods, tracksVisibility && !source, (name) =>
    visibilityFieldChanged(name, visibilityFields),
  )
  const [sourceVisibility, setSourceVisibility] = useState<string | null>(null)
  const [activeGroup, setActiveGroup] = useState<string | undefined>(() => getDefaultActiveGroup(fields))
  const onChangeRef = useRef(onChange)
  const [initialValue] = useState(value)
  const lastDraftRef = useRef<{ name?: string; piece?: unknown }>({})
  const previousLocalDraft = useRef<FormObjectValue | null>(null)
  const changedPaths = useRef(new Set<string>())
  const hasLiveFieldPath = useCallback(
    (live: FormObjectValue, name: string) =>
      resolveFormDraftPath(previousLocalDraft.current ?? initialValue, live, name, false) !== undefined,
    [initialValue],
  )
  const matchesLiveField = useCallback(
    (live: FormObjectValue, field: FormFieldSchema<FormObjectValue>) =>
      matchVisibilityCondition(live, field.visibleWhen) &&
      (!('name' in field) || !field.name || hasLiveFieldPath(live, field.name)),
    [hasLiveFieldPath],
  )

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useLayoutEffect(() => {
    if (!source) return
    const refresh = () => {
      const live = source.read()
      setSourceVisibility(
        live ? fields.map((field) => (matchesLiveField(live, field) ? '1' : '0')).join('') : '',
      )
    }
    refresh()
    return source.subscribe(() => {
      draftRevision.current++
      refresh()
    })
  }, [fields, source, matchesLiveField])

  const publishChange = useCallback(
    (name: string | undefined, force = false) => {
      const before = previousLocalDraft.current ?? initialValue
      const previous = lastDraftRef.current
      if (name) {
        const fieldValue = readFormFieldValue(methods.control, name)
        const piece = formObjectFieldPiece(fieldValue)
        if (!force && previous.name === name && previous.piece === piece) return
        lastDraftRef.current = { name, piece }
        previousLocalDraft.current = withFormPathValue(before, name, snapshotDraft(fieldValue))
        if (!source) {
          onChangeRef.current({ ...initialValue, ...methods.getValues() }, name)
          return
        }
        const live = source.read()
        const target = live && resolveFormDraftPath(before, live, name, false)
        if (!live || !target) return
        changedPaths.current.add(name)
        onChangeRef.current(withFormPathValue(live, target, fieldValue), name)
        return
      }

      const draft = { ...initialValue, ...methods.getValues() }
      if (!force && !previous.name && sameFormObjectDraftValue(before, draft)) return
      lastDraftRef.current = {}
      previousLocalDraft.current = snapshotDraft(draft)
      if (!source) {
        onChangeRef.current(draft)
        return
      }
      const live = source.read()
      if (!live) return
      const merged = mergeFormObjectDraftChanges(live, before, draft, changedPaths.current)
      changedPaths.current.clear()
      if (merged !== live) onChangeRef.current(merged)
    },
    [initialValue, methods, source],
  )

  useEffect(() => {
    previousLocalDraft.current ??= snapshotDraft(initialValue)
    return subscribeToFormValueChanges(methods, (info) => {
      if (info.type === 'blur' || info.type === 'focusout') return
      draftRevision.current++
      publishChange(info.name)
    })
  }, [initialValue, methods, publishChange])

  useEffect(() => {
    methods.clearErrors()
    collectErrorMessages(errors).forEach(({ path, message }) => {
      methods.setError(path, { type: 'parent', message })
    })
  }, [errors, methods])

  const layout = useMemo(() => ({ columns }), [columns])
  const fieldsForValues = (current: FormObjectValue) =>
    fields.filter(
      (field) =>
        matchFieldGroup(activeGroup, field) && matchVisibilityCondition(current, field.visibleWhen),
    )
  const visibleFields =
    source && sourceVisibility !== null
      ? fields.filter(
          (field, index) => sourceVisibility[index] === '1' && matchFieldGroup(activeGroup, field),
        )
      : fieldsForValues({ ...initialValue, ...methods.getValues() })

  const grid = (
    <FormProvider {...methods}>
      <FormGroupProvider value={{ activeGroup, setActiveGroup }}>
        <div className="studio-form min-w-0">
          <div className="studio-fields-grid" style={getFormGridStyle(layout)}>
            {visibleFields.map((field, index) => (
              <FormFieldRenderer
                key={field.key ?? ('name' in field ? field.name : undefined) ?? `${field.type}-${index}`}
                fieldSchema={field}
                controls={resolvedControls}
                layout={layout}
                disabled={disabled}
              />
            ))}
          </div>
        </div>
      </FormGroupProvider>
    </FormProvider>
  )

  return (
    <FormDraftSourceContext.Provider value={source ?? null}>
      {bindingPathPrefix ? (
        <NestedFieldChromeProvider pathPrefix={bindingPathPrefix}>{grid}</NestedFieldChromeProvider>
      ) : (
        grid
      )}
    </FormDraftSourceContext.Provider>
  )
}
