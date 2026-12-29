import { check } from '@studio/sdk/server'
import { identify } from './envelope.mjs'
import { eligible, hasFields, previewText, rangeGuard, maskSensitiveText, modelText } from './fields.mjs'

// Full-file access is handled by the protected view. Normal reads never reveal fields.
export function readFilters(previewSettings) {
  return [
    {
      slot: 'file.reference',
      suffix: '.studio-ref',
      limit: 600000,
      match: (path) => path.endsWith('.studio-ref'),
      decode(data) {
        check(
          data?.version === 1 && /^[a-f0-9]{48}$/.test(data.id) && typeof data.preview === 'string',
          "Invalid protected file",
        )
        return { id: data.id, preview: data.preview }
      },
      encode({ id, preview = '' }) {
        check(
          typeof id === 'string' && /^[a-f0-9]{48}$/.test(id) && typeof preview === 'string',
          "Confirm publication scope",
        )
        return JSON.stringify({ version: 1, id, preview })
      },
    },
    {
      slot: 'file.guard',
      match: () => true,
      apply: (_, value, header) => value || identify(header),
    },
    {
      slot: 'file.afterRead',
      partial: true,
      guardsPartial: true,
      // Saved-file exports need the same field marker check as an ordinary full read.
      createSavedGuard(path) {
        if (!eligible(path)) return () => true
        let carry = ''
        return (text, final) => {
          const complete = carry + text
          carry = final ? '' : complete.slice(-32)
          return !hasFields(complete)
        }
      },
      createRangeGuard: path => rangeGuard(path,previewSettings),
      match: () => true,
      apply: (path, result, context) => {
        if (context?.snapshotPreview) {
          return { ...result, text: modelText(result.text, previewSettings(), path) }
        }
        if (context?.range && eligible(path)) {
          const settings = previewSettings()
          // Structured masks can shift offsets. Never return a misaligned selection.
          if (/\.(json|[ct]sv|[jt]sx)$/i.test(path)) {
            check(modelText(result.text,settings,path)===result.text,'RANGE_FILTER_REJECTED')
          }
          const text=maskSensitiveText(result.text,settings,true)
          if(text!==result.text) return {...result,text,editableText:false,protectedFields:true}
        }
        if (!context?.partial)
          return eligible(path) && hasFields(result.text)
            ? { ...result, protectedFields: true }
            : result
        const { text, redacted } = previewText(path, result.text, previewSettings())
        return redacted
          ? { ...result, text, readOnlyReason: "Read-only · Temporary redacted preview" }
          : { ...result, text }
      },
    },
  ]
}
