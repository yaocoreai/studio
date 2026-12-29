import { createContext } from 'react'
import { currentText } from './i18n'

// State changes such as selecting a tab should not invalidate every translated control.
export const TranslationContext = createContext(currentText)
