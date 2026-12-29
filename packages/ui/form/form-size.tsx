import { createContext, useContext, type ReactNode } from 'react'

import type { AppFormControlSize } from './types'

const FormSizeContext = createContext<AppFormControlSize>('default')

export function FormSizeProvider({ size, children }: { size: AppFormControlSize; children: ReactNode }) {
  return <FormSizeContext.Provider value={size}>{children}</FormSizeContext.Provider>
}

export function useFormSize() {
  return useContext(FormSizeContext)
}

// Shared by the form and its portaled nested editors.
export const formSizeSmClass = 'studio-form-sm'
