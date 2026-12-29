import test from 'node:test'
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'

test('Plugin views delegate loading indicators to the shared UI kit', () => {
  for (const path of globSync('plugins/**/*.tsx', {
    exclude: ['**/node_modules/**', '**/dist/**', '**/build/**'],
  })) {
    const source = readFileSync(path, 'utf8')
    assert.doesNotMatch(source, /\banimate-spin\b|<(?:LoaderCircle|Loader2|progress)\b/, path)
    assert.doesNotMatch(source, /<(?:p|span|div)\b(?![^>]*aria-hidden)[^>]*>\s*\{(?:t\()?['"]Loading…?['"]\)?\}\s*<\//, path)
    assert.doesNotMatch(source, /\?\?\s*t\(['"]Loading…?['"]\)/, path)
    assert.doesNotMatch(source, /<LoadingState\b[^>]*>\s*…\s*<\/LoadingState>/, path)
  }
})
