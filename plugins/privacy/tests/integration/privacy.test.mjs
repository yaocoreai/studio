import { eligible } from '../../../../plugins/privacy/server/fields.mjs'
import { privateAction } from '../../../../plugins/privacy/server/actions.mjs'
import { test } from 'node:test'
import fs from 'node:fs'
import { createHmac, randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { vault } from '../../../../plugins/privacy/server/vault.mjs'
import { filesystem, hash as workspaceHash } from '../../../../packages/services/files.mjs'
test('Guide data filenames follow ordinary JSON protection rules', () => {
  assert(eligible('skill.json'))
  assert(eligible('guides/skills.json'))
  assert(!eligible('plugin.json'))
})

test('Vault authentication, lock, recovery, tamper detection and password changes', async (t) => {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'fixture-vault-'))
  const child = join(root, 'child')
  const statsHome = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'fixture-stats-'))
  t.after(() => fs.rmSync(statsHome, { recursive: true, force: true }))
  let time = Date.now()
  const service = vault({
    keyBase: statsHome,
    now: () => time,
    root,
  })
  t.after(() => {
    service.lock()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const key = (kind) => ({
    kind,
    key: randomBytes(32).toString('base64url'),
    id: randomBytes(16).toString('base64url'),
  })
  const factor = key('file'),
    recovery = key('recovery'),
    password = randomBytes(22).toString('hex')
  const call = service.run
  const { token } = call({ action: 'create', password, factor, recovery })
  const bytes = Buffer.from('fictional studio test'.repeat(60000))
  const { id } = call({ action: 'import', name: 'demo.txt', bytes, token })
  assert.deepEqual(call({ action: 'read', token, id }), bytes)
  const vaultDir = join(statsHome, '.studio', 'privacy', 'vault')
  assert.deepEqual(fs.readdirSync(root), [])
  assert(fs.existsSync(join(vaultDir, 'vault.json')))
  assert(fs.existsSync(join(vaultDir, 'vault.sqlite')))
  const location = join(vaultDir, 'objects', id + '.bin')
  assert(!fs.readFileSync(location).includes('fictional studio'))
  const f = filesystem({ root, home: join(root, '.studio'), filters: service.filters })
  const peer = vault({ root: child, keyBase: statsHome })
  try {
    assert.equal(peer.run({ action: 'status' }).exists, true)
    assert.throws(() => peer.run({ action: 'read', token, id }), /locked/i)
    const auth = peer.run({ action: 'unlock', factor, password })
    assert.deepEqual(peer.run({ action: 'read', token: auth.token, id }), bytes)
    assert(!fs.existsSync(child))
  } finally {
    peer.lock()
  }
  const settings = {
    words: 'Name::Jo',
    patterns: 'Contract::ABC-[0-9]{3}',
    endpoint: 'http://127.0.0.1:12222',
    prompt: 'Review contract',
  }
  call({
    action: 'setModels',
    token,
    settings: { provider: 'ollama', model: 'fixture', ...settings },
  })
  assert.equal(call({ action: 'modelSettings', token }).aiEnabled, false)
  for (const action of ['model', 'redact'])
    assert.throws(
      () => call({ action, token, confirmed: true, aiEnabled: true, content: 'Test' }),
      /enable AI/i,
    )
  const { presetRules } = call({ action: 'rulePresets' })
  assert.deepEqual(call({ action: 'rules', token }).regexRules, presetRules)
  const regexRules = [
    ...presetRules.filter((row) => row.label !== 'Email'),
    { label: 'Ticket', value: 'WO-[0-9]{4}' },
  ]
  call({ action: 'setRules', token, settings: { regexRules } })
  const scan = () =>
    call({ action: 'scan', token, content: 'user@example.invalid WO-1234' }).matches
  assert.deepEqual(scan(), [{ category: 'Ticket', text: 'WO-1234' }])
  for (const value of ['[', 'a*'])
    assert.throws(
      () =>
        call({ action: 'setRules', token, settings: { regexRules: [{ label: 'Test', value }] } }),
      /invalid expression/i,
    )
  assert.equal(scan().length, 1)
  call({ action: 'setRules', token, settings: { ...settings, endpoint: '' } })
  assert.deepEqual(scan(), [{ category: 'Email', text: 'user@example.invalid' }])
  call({ action: 'setAiEnabled', token, enabled: true })
  const stored = call({ action: 'modelSettings', token })
  assert.equal(stored.endpoint, settings.endpoint)
  assert.equal(stored.prompt, settings.prompt)
  assert.notEqual(call({ action: 'modelSettings' }).prompt, settings.prompt)
  assert.throws(
    () =>
      call({
        action: 'redact',
        token,
        confirmed: true,
        content: 'Test',
        ...stored,
        endpoint: 'http://10.0.0.1/api/chat',
      }),
    /review/i,
  )
  call({ action: 'setAiEnabled', token, enabled: false })
  assert.throws(
    () => call({ action: 'model', token, vision: true, confirmed: true }),
    /enable AI/i,
  )
  const scopedPath = 'range.txt'
  fs.writeFileSync(join(root, scopedPath), 'Jo ABC-123\r\nJo ABC-123')
  const scoped = {
    path: scopedPath,
    token,
    count: 2,
    revision: f.read(scopedPath).revision,
    selection: { start: 11, end: 21 },
    confirmed: true,
  }
  const preview = await privateAction(f, service, { ...scoped, action: 'previewFields' })
  assert.equal(preview.text, 'Jo ABC-123')
  assert.equal(preview.count, 2)
  scoped.review = preview.review
  await assert.rejects(privateAction(f, service, { ...scoped, count: 1, action: 'protectFields' }))
  assert.equal(f.read(scopedPath).revision, scoped.revision)
  assert.equal((await privateAction(f, service, { ...scoped, action: 'protectFields' })).count, 2)
  const stats = (token) => privateAction(f, service, { action: 'statistics', token })
  await assert.rejects(stats('invalid'), /locked/i)
  await assert.rejects(stats(), /locked/i)
  assert.deepEqual(await stats(token), { encrypted: 1, masked: 1, parameters: 2, partial: false })
  const cached = () => privateAction(f, service, { action: 'cachedStatistics' })
  const statsPath = join(statsHome, '.studio', 'privacy', 'stats', workspaceHash(root) + '.json')
  const snapshot = { encrypted: 1, masked: 1, parameters: 2, updatedAt: new Date(time).toISOString() }
  assert.deepEqual(JSON.parse(fs.readFileSync(statsPath, 'utf8')), snapshot)
  assert.equal(fs.statSync(statsPath).mode & 0o777, 0o600)
  assert.deepEqual(await cached(), snapshot)
  assert.equal(vault({ root: child, keyBase: statsHome }).cachedStatistics(), null)
  fs.mkdirSync(join(root, 'group/.studio'), { recursive: true })
  const duplicate = 'group/.studio/duplicate.txt'
  fs.copyFileSync(join(root, scopedPath), join(root, duplicate))
  const delta = () => privateAction(f, service, { action: 'statistics', token, changes: [duplicate] })
  await delta()
  assert.deepEqual(await cached(), { ...snapshot, masked: 2 })
  fs.unlinkSync(join(root, duplicate))
  await delta()
  assert.deepEqual(await cached(), snapshot)
  const damagedId = 'a'.repeat(48)
  const damagedPath = join(vaultDir, 'objects', damagedId + '.bin')
  fs.writeFileSync(damagedPath, 'truncated fixture')
  assert.deepEqual(await stats(token), { encrypted: 1, masked: 1, parameters: 2, partial: true })
  assert.deepEqual(await cached(), snapshot)
  fs.unlinkSync(statsPath)
  assert.deepEqual(await cached(), { ...snapshot, partial: true })
  assert(!fs.existsSync(statsPath))
  assert.throws(() => call({ action: 'read', token, id: damagedId }))
  await assert.rejects(stats('invalid'), /locked/i)
  fs.unlinkSync(damagedPath)
  const protectedRange = f.read(scopedPath)
  assert(protectedRange.text.startsWith('Jo ABC-123\r\n⟦privacy:Name:'))
  await assert.rejects(privateAction(f, service, { ...scoped, action: 'protectFields' }))
  const revealRange = {
    ...scoped,
    count: 1,
    action: 'revealFields',
    revision: protectedRange.revision,
    selection: { start: 12, end: 14 },
  }
  assert.equal((await privateAction(f, service, revealRange)).text, 'Jo')
  assert.equal(f.read(scopedPath).text, protectedRange.text)
  await assert.rejects(privateAction(f, service, { ...revealRange, token: 'invalid' }))
  const samples = [
    ['demo.json', JSON.stringify({ password: 'fictional', note: 'Jo ABC-123' })],
    ['demo.tsv', 'name\tpassword\r\nJo\tfictional'],
    ['demo.csv', 'name,password\r\nJo,"fictional,one"'],
    ['index.mdx', '# Jo ABC-123\n\n<Chart value={3} />'],
    ['demo.tsx', 'const demo=<div>Jo ABC-123 {value}</div>'],
    ['demo.txt', 'Jo ABC-123 fictional@example.invalid'],
    ['demo.log', 'Event Jo ABC-123'],
    ['demo.md', '# Jo ABC-123'],
    ['demo.markdown', 'Contact fictional@example.invalid'],
    ['demo.jsx', 'const demo=<div>Jo ABC-123</div>'],
  ]
  for (const [path, text] of samples) {
    const { revision } = f.save({ path, text })
    const disk = fs.readFileSync(join(root, path), 'utf8')
    assert.equal(f.read(path).text, disk)
    assert.doesNotMatch(disk, /Jo|ABC-123|fictional/)
    assert.doesNotMatch(f.filter('file.beforeImport', path, text), /Jo|ABC-123|fictional/)
    const view = { action: 'revealFields', path, revision, token, confirmed: true }
    assert.equal((await privateAction(f, service, view)).text, text)
    await assert.rejects(privateAction(f, service, { ...view, revision: 'stale' }))
    await assert.rejects(privateAction(f, service, { ...view, token: 'forged' }))
  }
  const restore = { action: 'restore', path: 'restored.txt', token, id, confirmed: true }
  await privateAction(f, service, restore)
  assert.deepEqual(fs.readFileSync(join(root, restore.path)), bytes)
  await assert.rejects(privateAction(f, service, restore))
  assert.throws(() => f.read('.explorer.secret'))
  assert.throws(() => f.read('.protected/' + id + '.bin'))
  const path = 'sample.txt.studio-ref'
  f.publish({ id, path, confirmed: true })
  assert.equal(f.publicView(path).preview, '')
  assert(f.list().find((r) => r.path === path)?.guarded)
  assert.throws(() => f.locate(path))
  assert.throws(() => f.read(path))
  assert.throws(() => f.save({ path, text: 'x' }))
  assert.throws(() => f.transfer({ path, target: 'copy.txt' }))
  assert.throws(() => f.publish({ id, path: '../.env.studio-ref', confirmed: true }))
  assert.throws(() => f.publish({ id, path, preview: '[Name]', confirmed: true }), /exists/i)
  assert.equal(f.publicView(path).preview, '')
  const published = 'new.txt.studio-ref'
  assert.throws(() => f.publish({ id, path:published, preview: '[Name]' }))
  f.publish({ id, path:published, preview: '[Name]', confirmed: true })
  assert.deepEqual(f.publicView(published), { id, preview: '[Name]' })
  assert.throws(() => f.publish({ id, path:published, confirmed:true }), /exists/i)
  assert.equal(f.publicView(published).preview,'[Name]')
  assert(!fs.readFileSync(join(root, path)).includes('fictional studio'))
  const encryptedPath = 'binary.dat'
  const payload = randomBytes(1048600)
  fs.writeFileSync(join(root, encryptedPath), payload)
  const inspect = await privateAction(f, service, {
    action: 'inspectSource',
    path: encryptedPath,
    token,
  })
  const ref = await privateAction(f, service, {
    action: 'encryptFile',
    path: encryptedPath,
    token,
    revision: inspect.revision,
    confirmed: true,
  })
  assert.equal(ref.path, encryptedPath)
  const sealed = fs.readFileSync(join(root, encryptedPath))
  const view = { action: 'readSealed', path: encryptedPath, token }
  await assert.rejects(privateAction(f, service, { ...view, token: '' }))
  assert.deepEqual(await privateAction(f, service, view), payload)
  assert(!sealed.includes(payload))
  assert(f.list().find((r) => r.path === encryptedPath).guarded)
  await assert.rejects(
    privateAction(f, service, { action: 'downloadMasked', path: encryptedPath, token }),
  )
  await assert.rejects(
    privateAction(f, service, { action: 'inspectSource', path: encryptedPath, token }),
  )
  assert.throws(() => f.read(ref.path))
  assert.equal(f.publicView(ref.path).preview, '')
  const info = await privateAction(f, service, {
    action: 'inspectEncrypted',
    path: ref.path,
    token,
  })
  const decrypt = { action: 'decryptFile', ...info, path: ref.path, token, confirmed: true }
  await assert.rejects(privateAction(f, service, { ...decrypt, token: 'invalid' }))
  await assert.rejects(privateAction(f, service, { ...decrypt, confirmed: false }))
  await assert.rejects(privateAction(f, service, decrypt, true))
  await assert.rejects(privateAction(f, service, { ...decrypt, target: 'other.txt' }))
  fs.writeFileSync(join(root, encryptedPath), 'existing')
  await assert.rejects(privateAction(f, service, decrypt))
  assert.equal(fs.readFileSync(join(root, encryptedPath), 'utf8'), 'existing')
  const tampered = Buffer.from(sealed)
  tampered[tampered.length - 1] ^= 1
  fs.writeFileSync(join(root, encryptedPath), tampered)
  await assert.rejects(
    privateAction(f, service, { action: 'inspectEncrypted', path: encryptedPath, token }),
  )
  fs.writeFileSync(join(root, encryptedPath), sealed)
  await privateAction(f, service, decrypt)
  assert.deepEqual(fs.readFileSync(join(root, encryptedPath)), payload)
  assert(!f.list().find((r) => r.path === encryptedPath).guarded)
  const sample = { token, path: 'names.txt' }
  fs.writeFileSync(join(root, sample.path), 'Jo Jo ABC-123')
  const download = { ...sample, action: 'downloadMasked' }
  await assert.rejects(privateAction(f, service, { ...download, token: '' }))
  await assert.rejects(privateAction(f, service, download))
  assert.equal(f.read(sample.path).text, 'Jo Jo ABC-123')
  const review = await privateAction(f, service, { ...sample, action: 'previewFields' })
  assert.deepEqual(
    review.matches.map((m) => m.value),
    ['Jo', 'Jo', 'ABC-123'],
  )
  const confirm = {
    ...sample,
    action: 'protectFields',
    confirmed: true,
    revision: review.revision,
    review: review.review,
    excluded: [0, 2],
    count: 1,
  }
  await assert.rejects(privateAction(f, service, { ...confirm, review: 'stale' }))
  await assert.rejects(privateAction(f, service, { ...confirm, excluded: [0, 1, 2], count: 0 }))
  assert.equal((await privateAction(f, service, confirm)).count, 1)
  assert.match(f.read(sample.path).text, /^Jo ⟦privacy:Name:[a-f0-9]+⟧ ABC-123$/)
  const deadline = call({ action: 'session', token }).expiresAt
  assert.equal(deadline - time, 1800000)
  time += 1000
  assert.equal(call({ action: 'session', token }).expiresAt, deadline)
  assert.throws(() => call({ action: 'activity', token: 'invalid' }))
  assert.equal(call({ action: 'activity', token }).expiresAt, deadline + 1000)
  for (const minutes of [-1, 0.5, null, '0', Number.MAX_SAFE_INTEGER])
    assert.throws(() => call({ action: 'setIdleMinutes', token, minutes }))
  assert.equal(call({ action: 'setIdleMinutes', token, minutes: 0 }).expiresAt, 0)
  time += 86400000
  assert.equal(call({ action: 'session', token }).expiresAt, 0)
  assert.equal(call({ action: 'setIdleMinutes', token, minutes: 1 }).expiresAt, time + 60000)
  time += 59999
  assert.equal(call({ action: 'describe', token, id }).name, 'demo.txt')
  time++
  assert.throws(() => call({ action: 'activity', token }), /locked/i)
  await assert.rejects(stats(token), /locked/i)
  const lockedStats = await cached()
  assert(lockedStats?.updatedAt)
  assert.deepEqual(vault({ root, keyBase: statsHome }).cachedStatistics(), lockedStats)
  fs.writeFileSync(statsPath, JSON.stringify({ ...lockedStats, unexpected: 'fictional' }))
  assert.deepEqual(await cached(), lockedStats)
  fs.writeFileSync(statsPath, '{')
  assert.equal(await cached(), null)
  assert.throws(() => call({ action: 'read', token, id }))
  call({ action: 'lock', token })
  assert.throws(() => f.filter('file.beforeImport', 'demo.csv', 'password\nfictional'))
  assert.throws(() => call({ action: 'list', token }))
  assert.throws(() => call({ action: 'unlock', factor: recovery, password: 'wrong' }))
  const restored = call({ action: 'unlock', factor: recovery, password })
  assert.equal(restored.idleMinutes, 1)
  assert.throws(() => call({ action: 'password', password, next: '', token: restored.token }))
  const next = randomBytes(600).toString('hex')
  call({ action: 'password', password, next, token: restored.token })
  const fresh = call({ action: 'unlock', factor, password: next })
  assert.deepEqual(call({ action: 'read', token: fresh.token, id }), bytes)
  assert.throws(
    () => call({ action: 'copy', destination: 'child', id, confirmed: true, token: fresh.token }),
    /Unknown privacy action/,
  )
  assert(!fs.existsSync(child))
  const separate = join(root, 'isolated.cx')
  fs.mkdirSync(separate)
  const local = vault({ root: separate, keyBase: root })
  try {
    local.run({ action: 'create', local: true, password, recovery: key('recovery') })
    local.lock()
    assert(local.run({ action: 'status' }).local)
    const session = local.run({ action: 'unlock', local: true, password })
    assert.deepEqual(local.run({ action: 'list', token: session.token }), [])
  } finally {
    local.lock()
  }
  const autoRoot = join(root, 'auto'),
    keyBase = join(root, 'mock-home')
  fs.mkdirSync(autoRoot)
  fs.mkdirSync(keyBase)
  const auto = vault({ root: autoRoot, keyBase })
  auto.run({ action: 'create', password, local: true })
  auto.lock()
  const folder = join(keyBase, '.studio', 'keys')
  const paths = fs.readdirSync(folder).map((n) => join(folder, n))
  assert.equal(paths.length, 2)
  for (const path of paths) {
    assert.equal(fs.statSync(path).mode & 0o777, 0o600)
    assert(!fs.readFileSync(path, 'utf8').includes(password))
  }
  const reopened = vault({ root: separate, keyBase })
  assert(reopened.run({ action: 'status' }).exists)
  assert.deepEqual(fs.readdirSync(autoRoot), [])
  assert.deepEqual(fs.readdirSync(separate), [])
  t.after(() => reopened.lock())
  assert.throws(() => reopened.run({ action: 'unlock', password: 'wrong' }))
  assert(reopened.run({ action: 'unlock', password }).token)
  reopened.lock()
  const backupKey = JSON.parse(
    fs.readFileSync(
      paths.find((p) => p.endsWith('.recovery.studio-key')),
      'utf8',
    ),
  )
  fs.unlinkSync(paths.find((p) => !p.endsWith('.recovery.studio-key')))
  assert(!reopened.run({ action: 'status' }).local)
  assert.throws(() =>
    reopened.run({ action: 'unlock', password: 'wrong', factor: backupKey, register: true }),
  )
  assert.equal(fs.readdirSync(folder).length, 1)
  reopened.run({ action: 'unlock', password, factor: backupKey, register: true })
  reopened.lock()
  assert(reopened.run({ action: 'unlock', password }).token)
  reopened.lock()
  const destinationRoot = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'vault-output-'))
  t.after(() => fs.rmSync(destinationRoot, { recursive: true, force: true }))
  const destinationPath = join(statsHome, '.studio', 'privacy', 'rotated')
  const daily = key('file'),
    backup = key('recovery')
  const rotated = vault({ root, keyBase: destinationRoot })
  service.lock()
  const offline = vault({ root, keyBase: statsHome })
  assert.deepEqual(
    offline.rotate({
      destination: destinationPath,
      password: next,
      next: password,
      daily,
      recovery: backup,
      factor: recovery,
    }),
    { files: 2 },
  )
  fs.cpSync(destinationPath, join(destinationRoot, '.studio', 'privacy', 'vault'), { recursive: true })
  assert.throws(() => rotated.run({ action: 'unlock', factor: recovery, password }))
  try {
    for (const k of [daily, backup]) {
      const auth = rotated.run({ action: 'unlock', factor: k, password })
      assert.deepEqual(rotated.run({ action: 'read', token: auth.token, id: info.id }), payload)
      assert.equal(rotated.run({ action: 'rules', token: auth.token }).words, settings.words)
      assert.equal(
        rotated.run({
          action: 'revealFields',
          token: auth.token,
          path: 'demo.json',
          content: f.read('demo.json').text,
        }).text,
        samples[0][1],
      )
      assert.deepEqual(rotated.run({ action: 'read', token: auth.token, id }), bytes)
    }
  } finally {
    rotated.lock()
  }
  fresh.token = call({ action: 'unlock', factor, password: next }).token
  fs.appendFileSync(location, '!')
  assert.throws(() => call({ action: 'read', token: fresh.token, id }))
})
test('Text review requires confirmation with simulated responses', async () => {
  const { localReview } = await import('../../../../plugins/privacy/server/local-review.mjs')
  const input = { provider: 'ollama', model: 'test', content: 'fixture' }
  let calls = 0
  const fake = async (url, req) => {
    calls++
    assert.equal(url, 'http://127.0.0.1:11434/api/chat')
    assert.equal(req.redirect, 'error')
    return Response.json({ message: { content: 'suggestion' } })
  }
  await assert.rejects(localReview(input, fake))
  await assert.rejects(localReview({ ...input, confirmed: true, provider: 'remote' }, fake))
  assert.deepEqual(await localReview({ ...input, confirmed: true }, fake), { result: 'suggestion' })
  assert.equal(calls, 1)
})
test('Vision requests use approved attachments and track regions', async () => {
  const { localReview } = await import('../../../../plugins/privacy/server/local-review.mjs')
  const { follow, boxes } = await import('../../../../plugins/privacy/src/motion.ts')
  const input = {
    vision: true,
    provider: 'ollama',
    model: 'dummy',
    image: '/9j/AAAA',
    confirmed: true,
  }
  const fake = async (url, opts) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat')
    assert.deepEqual(JSON.parse(opts.body).messages[0].images, [input.image])
    return Response.json({ message: { content: '[{"x":0.25,"y":0.25,"w":0.25,"h":0.25}]' } })
  }
  await assert.rejects(localReview({ ...input, provider: 'openai' }, fake))
  await assert.rejects(localReview({ ...input, confirmed: false }, fake))
  const [r] = boxes((await localReview(input, fake)).result)
  assert.throws(() => boxes('[{"x":-1}]'))
  function frame(offset) {
    const a = new Uint8ClampedArray(32 * 32 * 4)
    for (let y = 8; y < 16; y++) a.fill(255, (32 * y + 8 + offset) * 4, (32 * y + 16 + offset) * 4)
    return a
  }
  assert.deepEqual(follow(frame(0), frame(3), 32, 32, r), { ...r, x: 11 / 32 })
  assert.equal(follow(frame(0), new Uint8ClampedArray(4096), 32, 32, r), undefined)
})
test('Mock system keychain receives keys over stdin and verifies reads', async () => {
  const { keychain } = await import('../../../../packages/services/keychain.mjs')
  const id = randomBytes(16).toString('base64url'),
    slot = randomBytes(16).toString('base64url'),
    key = randomBytes(32).toString('base64url')
  const fake = (cmd, args, { input }) => {
    assert.equal(cmd, '/usr/bin/security')
    assert(!args.join(' ').includes(key))
    if (args[0] === '-i') assert(input.includes(key))
    return { status: 0, stdout: key }
  }
  assert.equal(keychain(id, slot, key, fake).key, key)
  assert.throws(() => keychain('../', slot, key, fake))
})
test('Redaction requires explicit approval and verifiable spans', async () => {
  const { detectSensitive } = await import('../../../../plugins/privacy/server/local-review.mjs')
  const data = { model: 'fictional', provider: 'openai', confirmed: true, content: 'Contact Jo' }
  let calls = 0
  const reply = (text) => async (url, options) => {
    calls++
    assert.equal(url, 'http://127.0.0.1:1234/v1/chat/completions')
    assert.match(JSON.parse(options.body).messages[0].content, /JSON/)
    return Response.json({
      choices: [{ message: { content: JSON.stringify([{ text, category: 'Name' }]) } }],
    })
  }
  await assert.rejects(detectSensitive({ ...data, confirmed: false }, reply('Jo')))
  assert.equal(calls, 0)
  await assert.rejects(detectSensitive(data, reply('Al')))
  assert.deepEqual((await detectSensitive(data, reply('Jo'))).matches, [
    { text: 'Jo', category: 'Name' },
  ])
})
test('Local model receives only prefiltered candidates', async () => {
  const { detectSensitive } = await import('../../../../plugins/privacy/server/local-review.mjs')
  const input = {
    provider: 'ollama',
    model: 'fixture',
    confirmed: true,
    path: 'demo.csv',
    endpoint: 'http://127.0.0.1:12222',
    prompt: 'Review contract',
    rules: { words: 'Name::Jo', patterns: 'Contract::ABC-[0-9]{3}' },
    content:
      'name,password,note\nJo,fictional,ABC-123 demo@example.invalid ⟦privacy:Name:0123456789abcdef0123456789abcdef⟧',
  }
  let calls = 0
  const fake = async (url, options) => {
    calls++
    assert.equal(url, 'http://127.0.0.1:12222/api/chat')
    const { messages } = JSON.parse(options.body)
    assert.match(messages[0].content, /Review contract/)
    assert.doesNotMatch(options.body, /fictional|Jo|ABC-123|demo@|0123456789/)
    return Response.json({ message: { content: '[]' } })
  }
  await detectSensitive(input, fake)
  await detectSensitive({ ...input, endpoint: 'https://example.invalid' }, (url, options) => {
    assert.equal(url, 'https://example.invalid/api/chat')
    assert.equal(options.redirect, 'error')
    assert.doesNotMatch(options.body, /fictional|Jo|ABC-123|demo@|0123456789/)
    return Response.json({ message: { content: '[]' } })
  })
  assert.equal(calls, 1)
})

test('Model endpoints accept remote hosts and reject credentials and redirects', async () => {
  const { modelEndpoint, detectSensitive, reviewTarget, defaultPrompt, defaultVisionPrompt } =
    await import('../../../../plugins/privacy/server/local-review.mjs')
  assert.equal(modelEndpoint('ollama', '192.168.4.9:11434'), 'http://192.168.4.9:11434/api/chat')
  assert.equal(
    modelEndpoint('openai', 'https://172.31.9.1/v1'),
    'https://172.31.9.1/v1/chat/completions',
  )
  assert.equal(modelEndpoint('ollama', 'http://[fd00::5]:1234'), 'http://[fd00::5]:1234/api/chat')
  assert.equal(modelEndpoint('openai','https://ai.example.org/proxy/chat'),'https://ai.example.org/proxy/chat')
  assert.equal(modelEndpoint('ollama','https://203.0.113.7'),'https://203.0.113.7/api/chat')
  for (const address of [
    'https://10.0.0.1@public.invalid',
    'file:///etc',
    'http://10.1.1.1/?key=abc',
  ]) {
    assert.throws(() => modelEndpoint('ollama', address))
  }
  const input = {
    provider: 'openai',
    endpoint: 'https://10.0.0.20/v1/chat/completions',
    model: 'fixture',
    prompt: defaultPrompt + ' Review contract。',
    content: 'TestContract',
    confirmed: true,
  }
  await detectSensitive(input, async (url, options) => {
    assert.equal(url, input.endpoint)
    assert.equal(options.redirect, 'error')
    assert.equal(JSON.parse(options.body).messages[0].content, input.prompt)
    return Response.json({ choices: [{ message: { content: '[]' } }] })
  })
  const doc = { ...input, scope: 'document', prompt: 'Document only' }
  assert.equal(reviewTarget({ ...input, documentPrompt: doc.prompt }, doc).prompt, doc.prompt)
  const vision = {
    vision: true,
    provider: 'ollama',
    model: 'demo',
    endpoint: 'http://10.0.0.2/api/chat',
    prompt: defaultVisionPrompt,
  }
  assert.equal(
    reviewTarget({ visionEndpoint: 'http://10.0.0.2' }, vision).endpoint,
    vision.endpoint,
  )
})

test('Bounded previews redact without persisting partial data and check revisions', async (t) => {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'prefix-'))
  const service = vault({ root, keyBase: root })
  t.after(() => {
    service.lock()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const opts = { root, home: join(root, '.studio'), filters: service.filters }
  const f = filesystem(opts)
  const path = 'example.txt',
    target = join(root, path)
  const original =
    'alpha@demo.invalid\n'.padEnd(65530, '.') +
    'bravo@demo.invalid €€\n' +
    'Content\n'.repeat(210000)
  fs.writeFileSync(target, original)
  const first = await f.readPreview(path, 1)
  assert.equal(first.editableText, false)
  assert.equal(first.readOnlyReason, 'Read-only · Temporary redacted preview')
  assert.match(first.text, /^\[Email\]/)
  assert.doesNotMatch(first.text, /alpha|bravo|�/)
  const second = await f.readPreview(path, 2, first.revision)
  assert.match(second.text, /\[Email\] €€/)
  assert.doesNotMatch(second.text, /bravo|�/)
  assert.equal((await f.readPreview(path, 4, first.revision)).preview.more, false)
  await assert.rejects(f.readPreview(path, 5, first.revision))
  await assert.rejects(f.readPreview(path, 2))
  assert.throws(() => f.save({ path, revision: first.revision, text: first.text }))
  assert.equal(fs.readFileSync(target, 'utf8'), original)
  for (const filters of [
    [],
    [{ slot: 'file.afterRead', partial: true, match: () => true, apply: (_, result) => result }],
    [
      ...service.filters,
      {
        slot: 'file.afterRead',
        match: () => true,
        apply: () => {
          throw Error()
        },
      },
    ],
  ]) {
    await assert.rejects(filesystem({ ...opts, filters }).readPreview(path, 1), /filter/i)
  }
  fs.appendFileSync(target, 'changed')
  await assert.rejects(f.readPreview(path, 2, first.revision), /changed/i)
  fs.writeFileSync(target, 'Plain text\n'.repeat(100000))
  const plain = await f.readPreview(path, 1)
  assert.equal(plain.readOnlyReason, undefined)
  assert.ok(plain.text.startsWith('Plain text'))
  fs.writeFileSync(target, 'x'.repeat(1048576))
  assert.equal((await f.readPreview(path, 1)).editableText, true)
  fs.writeFileSync(target, 'Jo WO-1234\n' + 'Content\n'.repeat(210000))
  const { token } = service.run({
    action: 'create',
    password: 'Fictional-only-74635!',
    recovery: {
      kind: 'recovery',
      key: randomBytes(32).toString('base64url'),
      id: randomBytes(16).toString('base64url'),
    },
    factor: {
      kind: 'file',
      key: randomBytes(32).toString('base64url'),
      id: randomBytes(16).toString('base64url'),
    },
  })
  service.run({
    action: 'setRules',
    token,
    settings: { words: 'Name::Jo', regexRules: [{ label: 'Ticket', value: 'WO-[0-9]{4}' }] },
  })
  assert.match((await f.readPreview(path, 1)).text, /^\[Name\] \[Ticket\]/)
  service.lock()
  await assert.rejects(f.readPreview(path, 1), /unlock/i)
})

test('Vault setup accepts only a password and uses server-managed storage', async () => {
  const vault = { run: (input) => input }
  const create = { action: 'create', password: 'fictional-only' }
  assert.deepEqual(await privateAction({}, vault, create), { ...create, local: true })
  for (const arg of [{ local: false }, { device: true }, { factor: {} }, { recovery: {} }])
    await assert.rejects(privateAction({}, vault, { ...create, ...arg }), /server/i)
})

test('Removed translation operation stays unavailable after unlock', async (t) => {
  const dir = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-translation-'))
  const root = join(dir, 'explorer')
  fs.mkdirSync(root)
  const service = vault({ root, keyBase: dir })
  t.after(() => {
    service.lock()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const { token } = service.run({ action: 'create', password: randomBytes(20).toString('hex'), local: true })
  for (const action of ['translationPreview', 'translateDocument']) {
    await assert.rejects(privateAction({}, service, { action, token }), /Unknown privacy action/)
  }
})

test('One-time code enrollment, replay protection and persistent recovery code consumption', async (t) => {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'fixture-auth-'))
  const opts = { root: join(root, 'work'), keyBase: root }
  fs.mkdirSync(opts.root)
  const service = vault(opts)
  const peer = vault(opts)
  t.after(() => {
    service.lock()
    peer.lock()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const password = 'fixture-only'
  const { token } = service.run({ action: 'create', local: true, password })
  const previousHome = process.env.HOME
  process.env.HOME = root
  t.after(() => {
    if (previousHome === undefined) delete process.env.HOME
    else process.env.HOME = previousHome
  })
  const {seed:seedAuthorization}=await import('../../../../tests/fixtures/authorization.mjs')
  seedAuthorization(root,'separate authorization password')
  const {authenticate}=await import('../../../../packages/services/verification.mjs')
  const verifiers=Object.values(JSON.parse(fs.readFileSync('dist/catalog.json'))).filter(p=>p.server?.verifier)
  assert.equal(verifiers.length,1)
  const authorize=secret=>authenticate(verifiers[0],{root:opts.root,action:'install'},{prompt:async()=>secret})
  await assert.rejects(authorize(password))
  assert(await authorize('separate authorization password'))
  const { key } = service.run({ action: 'enroll', token })
  const bits = [...key]
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('')
  const seed = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))
  const tick = Math.floor(Date.now() / 30000)
  function otp(tick) {
    const counter = Buffer.alloc(8)
    counter.writeBigUInt64BE(BigInt(tick))
    const bytes = createHmac('sha1', seed).update(counter).digest()
    return String((bytes.readUInt32BE(bytes[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0')
  }
  assert.throws(() => service.run({ action: 'confirm', token, code: 'invalid' }))
  const { codes } = service.run({ action: 'confirm', token, code: otp(tick) })
  assert.equal(new Set(codes).size, 8)
  assert.throws(() => service.run({ action: 'enroll', token }))
  service.lock()
  assert(await authorize('separate authorization password'))
  await assert.rejects(authorize(password))
  assert.throws(()=>peer.run({action:'unlock',password,code:'invalid'}))
  assert(peer.run({action:'unlock',password,code:codes[7]}).token)
  peer.lock()
  assert.throws(()=>peer.run({action:'unlock',password,code:codes[7]}))
  const unlock = (code) => peer.run({ action: 'unlock', password, code })
  assert.throws(() => unlock())
  assert.throws(() => unlock(otp(tick)))
  assert(unlock(otp(tick + 1)).token)
  peer.lock()
  assert.throws(() => unlock(otp(tick + 1)))
  assert(unlock(codes[0]).token)
  peer.lock()
  assert.throws(() => service.run({ action: 'unlock', password, code: codes[0] }))
  assert(service.run({ action: 'unlock', password, code: codes[1] }).token)
  assert.throws(
    () => vault({ ...opts, readonly: true }).run({ action: 'unlock', password, code: codes[2] }),
    /read-only/i,
  )
})

test('Distributed privacy provider revokes sessions and exports masked references', async (t) => {
  const { serverProviders } = await import('../../../../packages/services/providers.mjs')
  const { directoryArchive, exchange } = await import('../../../../packages/services/projects.mjs')
  const { unzipSync } = await import('fflate')
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'privacy-provider-'))
  const root = join(home, 'work')
  const dir = 'sample.cx'
  fs.mkdirSync(join(root, dir), { recursive: true })
  const opts = { root, home: join(root, '.studio'), keyBase: home }
  const catalog = JSON.parse(fs.readFileSync(new URL('../../../../dist/catalog.json', import.meta.url)))
  const plugins = [{ id: 'privacy', active: true }]
  const start = async () => {
    const providers = await serverProviders(catalog, opts)
    plugins.forEach(providers.bind)
    providers.refresh(plugins)
    const files = filesystem({ ...opts, filters: providers.filters })
    const provider = providers.routes.get('/vault')
    const request = (action, args = {}) =>
      provider.handle(files, JSON.stringify({ action, ...args }))
    return { files, provider, request, refresh: providers.refresh, bind:providers.bind }
  }
  const first = await start()
  let next
  t.after(() => {
    first.refresh([])
    next?.refresh([])
    fs.rmSync(home, { recursive: true, force: true })
  })
  const password = 'fixture-only'
  const { token } = await first.request('create', { password })
  const path = dir + '/entry.md',
    text = 'Contact sample@example.invalid'
  const { revision } = first.files.save({ path, text })
  const disk = fs.readFileSync(join(root, path), 'utf8')
  assert(!disk.includes('sample@example.invalid') && disk.includes('⟦privacy:'))
  const args = { path, revision, token, confirmed: true }
  const verify = (files) => {
    const format = { plugin: 'fixture', entry: 'entry.md', extension: '.cx' }
    for (const bytes of [directoryArchive(files, dir), exchange(files, dir, format)]) {
      const rows = unzipSync(bytes)
      assert.equal(Buffer.from(rows['entry.md']).toString(), disk)
      for (const row of Object.values(rows))
        assert(!Buffer.from(row).includes('sample@example.invalid'))
    }
  }
  assert.equal((await first.request('revealFields', args)).text, text)
  verify(first.files)
  first.refresh([])
  assert.equal(first.provider.active, false)
  assert.throws(() => first.files.save({ path: 'blocked.txt', text }))
  verify(first.files)
  first.refresh(plugins)
  await assert.rejects(first.request('revealFields', args), /locked/i)
  const grant = await first.request('unlock', { password })
  first.refresh([])
  next = await start()
  await assert.rejects(next.request('revealFields', { ...args, token: grant.token }), /locked/i)
  const fresh = await next.request('unlock', { password })
  assert.equal((await next.request('revealFields', { ...args, token: fresh.token })).text, text)
  verify(next.files)
  const replacement = { ...plugins[0], generation: 'replacement' }
  next.refresh([{ ...replacement, official:true }])
  assert.equal(next.provider.active,false)
  next.bind(replacement)
  next.refresh([replacement])
  assert(next.provider.active)
  await assert.rejects(next.request('revealFields', { ...args, token: fresh.token }), /locked/i)
})

test('Manual encryption protects exactly one range and remembers only committed labels', async t => {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'manual-vault-'))
  const root = join(home, 'work')
  fs.mkdirSync(root)
  let time = Date.now()
  const service = vault({ root, keyBase: home, now: () => time })
  t.after(() => {
    service.lock()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const files = filesystem({ root, home: join(root, '.studio'), filters: service.filters })
  const { token } = service.run({ action: 'create', local: true, password: 'fixture-only' })
  const path = 'notes.txt'
  const text = 'Ablue\r\nmoon🌙Z'
  const { revision } = files.save({ path, text })
  const args = { path, token, revision, selection: { start: 1, end: 12 } }
  const call = (action, extra = {}, readonly = false) =>
    privateAction(files, service, { ...args, action, ...extra }, readonly)
  const encrypt = { confirmed: true, label: 'Quote' }
  const preview = await call('inspectSelection')
  assert.equal(preview.length, 10)
  assert(preview.common.includes('Email'))
  assert(!JSON.stringify(preview).includes('moon'))
  for (const invalid of [{ confirmed: false }, { label: 'bad:' }, { token: '' }, { revision: '' }, { selection: null }])
    await assert.rejects(call('encryptSelection', { ...encrypt, ...invalid }))
  await assert.rejects(call('encryptSelection', encrypt, true))
  const alter = order => ({
    slot: 'file.beforeWrite', order, match: () => true, apply: (_, value) => value + '!'
  })
  for (const filters of [[], [...service.filters, alter(-10)], [...service.filters, alter(10)]]) {
    const other = filesystem({ root, home: join(root, '.studio'), filters })
    await assert.rejects(privateAction(other, service, { ...args, ...encrypt, action: 'encryptSelection' }))
    assert.equal(fs.readFileSync(join(root, path), 'utf8'), text)
  }
  assert.deepEqual((await call('inspectSelection')).recent, [])
  assert.equal((await call('encryptSelection', encrypt)).remembered, true)
  const saved = files.read(path)
  assert.match(saved.text, /^A⟦privacy:Quote:[a-f0-9]{32}⟧Z$/)
  assert.equal(fs.readFileSync(join(root, path), 'utf8'), saved.text)
  await assert.rejects(call('encryptSelection', encrypt))
  args.revision = saved.revision
  args.selection = { start: 1, end: saved.text.length - 1 }
  await assert.rejects(call('encryptSelection', encrypt))
  assert.equal((await call('revealFields', { confirmed: true, selection: null })).text, text)
  args.selection = { start: 0, end: 1 }
  assert.deepEqual((await call('inspectSelection')).recent, ['Quote'])
  assert.deepEqual((await call('forgetLabel', encrypt)).recent, [])
  assert.equal(files.read(path).text, saved.text)
  const { detectSensitive } = await import('../../../../plugins/privacy/server/local-review.mjs')
  let requests = 0
  await detectSensitive({
    provider: 'ollama', model: 'fixture', confirmed: true, path,
    endpoint: 'http://127.0.0.1:12222', content: files.read(path).text,
  }, async (_, options) => {
    requests++
    assert.doesNotMatch(options.body, /moon|blue|[a-f0-9]{32}/)
    return Response.json({ message: { content: '[]' } })
  })
  assert.equal(requests, 1)
  const repeat = 'repeat.txt'
  fs.writeFileSync(join(root, repeat), '\uFEFFabcdefghijklmnop')
  for (const label of [...'ABCDEFGHIJK', 'F']) {
    const { revision, text } = files.read(repeat)
    const end = text.split('⟦', 1)[0].length
    const selection = { start: end - 1, end }
    await call('encryptSelection', { ...encrypt, path: repeat, revision, selection, label })
  }
  assert(fs.readFileSync(join(root, repeat), 'utf8').startsWith('\uFEFF'))
  const recent = [...'FKJIHGEDCB']
  assert.deepEqual((await call('inspectSelection')).recent, recent)
  await assert.rejects(call('forgetLabel', { label: 'F' }, true))
  service.lock()
  await assert.rejects(call('inspectSelection'))
  assert.equal(files.read(path).text, saved.text)
  args.token = service.run({ action: 'unlock', password: 'fixture-only' }).token
  assert.deepEqual((await call('inspectSelection')).recent, recent)
  time += 31 * 60000
  await assert.rejects(call('forgetLabel', { label: 'F' }), /locked/i)
  await assert.rejects(call('encryptSelection', encrypt), /locked/i)
  assert.equal(files.read(path).text, saved.text)
})
