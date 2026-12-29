import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { FieldValues } from 'react-hook-form'

import { builtinFormControls } from './form-control-registry'
import { mergeFormControlLayers } from './registry'
import type { FormControlRegistry } from './types'

const FormControlLayerContext = createContext<readonly FormControlRegistry[]>([])

export function FormControlLayer({
  registry,
  children,
}: {
  registry: FormControlRegistry
  children: ReactNode
}) {
  const parent = useContext(FormControlLayerContext)
  const value = useMemo(() => [...parent, registry], [parent, registry])
  return <FormControlLayerContext.Provider value={value}>{children}</FormControlLayerContext.Provider>
}

export function useResolvedFormControls<TValues extends FieldValues>(
  controls: FormControlRegistry<TValues> | undefined,
) {
  const layers = useContext(FormControlLayerContext)
  return useMemo(
    () => mergeFormControlLayers(builtinFormControls as FormControlRegistry<TValues>, layers, controls),
    [layers, controls],
  )
}
