import { basename, dirname, extname, join } from 'node:path'
import { check, hash } from '@studio/sdk/server.mjs'
const sealedLimit = 68 * 1024 * 1024
import { eligible, fieldSelection, hasFields, validLabel } from './fields.mjs'

// This endpoint is restricted to the installed official privacy origin by the host.
// All ordinary callers use the masked filesystem even when a session exists.
export async function privateAction(files, vault, args, readonly = false) {
  const result = await execute(files, vault, args, readonly)
  if (
    ['import', 'publish', 'encryptSelection', 'protectFields', 'encryptFile', 'decryptFile', 'restore'].includes(
      args.action,
    )
  ) {
    const paths = [...new Set([args.path, result.path].filter(Boolean))]
    // A cache failure must never turn a committed file operation into a failed operation.
    await vault.summary(args.token, files, paths).catch(() => {})
  }
  return result
}

async function execute(files, vault, args, readonly) {
  const { action, path, token, confirmed } = args
  const run = (action, data = {}) => vault.run({ ...data, action, token })
  if (action === 'create') {
    check(
      !args.factor && !args.recovery && !args.device && args.local === undefined,
      "The server manages credentials for new vaults",
    )
    return vault.run({ action, password: args.password, local: true })
  }
  if (action === 'cachedStatistics') return vault.cachedStatistics()
  if (action === 'statistics') return vault.summary(token, files, args.changes)
  if (action === 'inspectSource') {
    run('session')
    return inspectSource(files, path)
  }
  if (action === 'reference') return files.publicView(path)
  if (action === 'publish') {
    run('describe', { id: args.id })
    return files.publish(args)
  }
  if (action === 'forgetLabel') {
    check(!readonly, 'Read-only workspace')
    check(validLabel(args.label), 'Invalid identifier')
    return { recent: vault.selectionLabels(token, args.label, true) }
  }
  const manual = action === 'inspectSelection' || action === 'encryptSelection'
  if (manual || ['previewFields', 'protectFields', 'revealFields'].includes(action)) {
    run('session')
    check(eligible(path) && !files.locate(path).managed, "Unsupported file or environment directory")
    const { text, revision, editableText } = files.read(path)
    if (args.selection) check(args.revision === revision, "Selection changed. Select again.")
    const selection = args.selection
      ? fieldSelection(
          path,
          text,
          args.selection,
          action === 'revealFields' || (action === 'previewFields' && args.reveal),
        )
      : null
    const content = selection ? text.slice(selection.from, selection.to) : text
    // A reviewed edit must survive the entire filter chain unchanged.
    function saveReviewed(options, count) {
      check(!readonly && editableText === true, 'Read-only workspace')
      const prefix = hash(text) === revision ? '' : '\uFEFF'
      check(!prefix || hash(prefix + text) === revision, 'Selection changed. Select again.')
      let expected
      files.save({ path, text, revision }, {
        ...options,
        reviewed: true,
        token,
        source: text,
        accept(result) {
          check(result.count === count && expected === undefined, 'Redaction service unavailable')
          expected = prefix + result.text
          return expected
        },
        verifyFilteredText(output) {
          run('session')
          check(expected !== undefined, 'Redaction service unavailable')
          return output === expected
        },
      })
    }
    if (manual) {
      check(!readonly && editableText === true, 'Read-only workspace')
      check(selection, 'Select text')
      check(!hasFields(content), 'Keep existing redaction references intact')
      if (action === 'inspectSelection')
        return { ...vault.selectionLabels(token), length: Array.from(content.replace(/\r\n?/g, '\n')).length }
      check(confirmed === true, 'Confirm the latest file again')
      check(validLabel(args.label), 'Invalid identifier')
      saveReviewed({ selection: { ...selection, label: args.label } }, 1)
      try {
        vault.selectionLabels(token, args.label, false)
        return { remembered: true }
      } catch {
        return { remembered: false }
      }
    }
    if (action === 'revealFields') {
      check(confirmed && args.revision === revision, "File changed. Reload it.")
      if (selection) check(selection.count && args.count === selection.count, "Confirm the number of items to decrypt again")
      return run('revealFields', { path, selected: !!selection, content })
    }

    const extra = args.extra || []
    check(
      Array.isArray(extra) &&
        extra.length <= 500 &&
        extra.every((x) => typeof x.value === 'string' && content.includes(x.value)),
      "Selection changed",
    )
    if (action === 'previewFields' && args.reveal) return { revision, count: selection?.count }
    const matches = run('fieldCandidates', { path, content: text, extra, selection })
    const review = hash(JSON.stringify([revision, selection, matches]))
    if (action === 'previewFields')
      return { text: content, revision, matches, review, count: matches.length }
    check(!readonly && confirmed === true && revision === args.revision, "Confirm the latest file again")
    check(review === args.review, "Matches changed. Run detection again.")
    const omitted = args.excluded ?? []
    check(
      Array.isArray(omitted) &&
        omitted.every((i) => Number.isInteger(i) && i >= 0 && i < matches.length),
      "Invalid redaction",
    )
    const excluded = new Set(omitted)
    const count = matches.length - excluded.size
    check(count > 0 && args.count === count, "Confirm the number of redactions again")
    // Apply only the reviewed occurrences, including when automatic masking is enabled.
    saveReviewed({ selection, extra, excluded }, count)
    return { count }
  }
  if (action === 'readSealed') {
    run('session')
    const { guard, managed } = files.locate(path, false, true)
    check(!managed, "Privacy operations are unavailable for environment files")
    check(guard?.sealed, "Not an encrypted file")
    return vault.unseal(token, guard.id, files.snapshot(path, sealedLimit, true, false).bytes)
  }
  if (
    (action === 'inspectEncrypted' || action === 'decryptFile') &&
    !path.endsWith('.studio-ref')
  ) {
    check(!readonly, "Read-only workspace")
    run('session')
    const source = files.snapshot(path, sealedLimit, true)
    const { guard, revision } = source
    check(guard?.sealed, "Not an encrypted file")
    const bytes = vault.unseal(token, guard.id, source.bytes)
    try {
      if (action === 'inspectEncrypted') return { id: guard.id, target: path, revision }
      check(
        confirmed === true &&
          args.target === path &&
          args.id === guard.id &&
          revision === args.revision,
        "File changed. Confirm again.",
      )
      source.replace(bytes)
      return { path, name: basename(path), dir: false, ext: extname(path).toLowerCase() }
    } finally {
      bytes.fill(0)
    }
  }
  if (action === 'inspectEncrypted' || action === 'decryptFile') {
    check(!readonly, "Read-only workspace")
    run('session')
    const { id } = files.publicView(path)
    const { name } = run('describe', { id })
    check(name && name === basename(name) && name !== '.' && name !== '..', "Invalid original filename")
    const target = join(dirname(path), name)
    files.createExclusive(target)
    if (action === 'inspectEncrypted') return { id, target }
    check(confirmed === true && args.id === id && args.target === target, "Confirm the file to decrypt again")
    const bytes = run('read', { id })
    try {
      files.createExclusive(target, bytes)
      files.removeReference(path, id)
      return { name, path: target, ext: extname(name).toLowerCase(), dir: false }
    } finally {
      bytes.fill(0)
    }
  }
  if (action === 'restore') {
    check(!readonly && confirmed === true, "Confirm saving a plaintext copy")
    files.createExclusive(path)
    const bytes = run('read', { id: args.id })
    try {
      files.createExclusive(path, bytes)
    } finally {
      bytes.fill(0)
    }
    return { path }
  }
  if (action !== 'encryptFile') return vault.run(args)
  check(!readonly && confirmed === true, "Confirm in-place encryption")
  run('session')
  const source = files.snapshot(path, 67108864)
  const { bytes } = source
  try {
    check(source.revision === args.revision, "File changed. Try again.")
    const { id } = run('import', { name: basename(path), bytes })
    const checkBytes = run('read', { id })
    try {
      check(bytes.equals(checkBytes), "Ciphertext verification failed. Original retained.")
    } finally {
      checkBytes.fill(0)
    }
    const sealed = vault.sealedBytes(token, id)
    source.replace(sealed, (tmp) => {
      const verified = vault.unseal(token, id, tmp)
      try {
        check(bytes.equals(verified), "Ciphertext verification failed. Original retained.")
      } finally {
        verified.fill(0)
      }
    })
    return {
      name: basename(path),
      path,
      ext: extname(path).toLowerCase(),
      dir: false,
      readOnly: true,
      guarded: true,
    }
  } finally {
    bytes.fill(0)
  }
}
export function inspectSource(files, path) {
  const { bytes, revision } = files.snapshot(path, 67108864)
  bytes.fill(0)
  return { revision, size: bytes.length }
}
