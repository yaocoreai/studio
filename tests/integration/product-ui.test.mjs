import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'
import { uiProvider } from '../../tools/ui-provider.mjs'

test('Product UI provider overrides only compatible exported controls', async (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'component-kit-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'dir')
  const entry = join(dir, 'index.tsx')
  fs.writeFileSync(
    entry,
    `
    import type { Button as Standard } from '@studio/ui'
    export const Button: typeof Standard = props => <button data-brand="third-party-kit" {...props}/>
  `,
  )
  const result = await build({
    plugins: [uiProvider(dir)],
    entryPoints: ['studio:product-ui'],
    bundle: true,
    write: false,
    format: 'esm',
    jsx: 'automatic',
    external: ['react', 'react-dom'],
    metafile: true,
    platform: 'browser',
    logLevel: 'silent',
  })
  const exports = Object.values(result.metafile.outputs).flatMap((x) => x.exports)
  assert(exports.includes('Button') && exports.includes('SettingsPanel'))
  assert(result.outputFiles.some((file) => file.text.includes('third-party-kit')))
  fs.writeFileSync(entry, 'export function Button(props:{required:number}) {return null}')
  assert.throws(() => uiProvider(dir), /Incompatible UI component Button/)
})
