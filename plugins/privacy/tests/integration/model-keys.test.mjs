import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vault } from '../../../../plugins/privacy/server/vault.mjs'

test('Model credentials stay in the vault and are bound to confirmed destinations', async (t) => {
  const keyBase = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'model-keys-'))
  const root = join(keyBase, 'work')
  fs.mkdirSync(root)
  let time = Date.now()
  const service = vault({ root, keyBase, now: () => time })
  t.after(() => {
    service.lock()
    fs.rmSync(keyBase, { recursive: true, force: true })
  })
  const password = 'fictional-only'
  let { token } = service.run({ action: 'create', local: true, password })
  const run = (action, args = {}) => service.run({ action, token, ...args })
  const text = 'fake-text-secret',
    vision = 'fake-vision-secret'
  const settings = {
    provider: 'openai',
    endpoint: 'https://text.example.invalid',
    model: 'demo',
    visionEndpoint: 'https://vision.example.invalid',
    visionModel: 'camera',
    documentModel: 'docs',
    prompt: 'fixture-prompt',
  }
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.redirect, 'error')
    assert(!opts.body.includes(text) && !opts.body.includes(vision))
    requests.push({
      url,
      auth: new Headers(opts.headers).get('authorization'),
      ...JSON.parse(opts.body),
    })
    return Response.json({ choices: [{ message: { content: '[]' } }], message: { content: '[]' } })
  })
  const probe = {
    ...settings,
    scope: 'text',
    confirmed: true,
    credential: { value: text },
    content: 'never send this',
  }
  await assert.rejects(run('testModel', { ...probe, confirmed: false }), /confirm/i)
  assert.deepEqual(await run('testModel', probe), { ok: true })
  assert.equal(requests.length, 1)
  assert.equal(requests[0].auth, 'Bearer ' + text)
  assert(!JSON.stringify(requests[0].messages).match(/fixture-prompt|never send/))
  assert.equal(run('modelSettings').keyRevisions.text, '')
  const save = { settings, credentials: { text: { value: text }, vision: { value: vision } } }
  run('setModels', save)
  assert.throws(() => run('setModels', save), /changed/i)
  const saved = run('modelSettings')
  assert(!JSON.stringify(saved).includes(text))
  assert.equal(saved.aiEnabled, false)
  const credentials = {
    text: { revision: saved.keyRevisions.text },
    vision: { revision: saved.keyRevisions.vision },
  }
  const endpoint = 'https://different.example.invalid'
  await assert.rejects(
    run('testModel', { ...probe, endpoint, credential: credentials.text }),
    /replace/i,
  )
  assert.throws(() => run('setModels', { settings: { endpoint }, credentials }), /replace/i)
  assert.equal(requests.length, 1)
  service.lock()
  assert.throws(() => run('testModel', probe), /lock/i)
  assert.equal(service.run({ action: 'modelSettings' }).keyRevisions, undefined)
  const disk = fs.readFileSync(join(keyBase, '.studio/privacy/vault/vault.sqlite'))
  assert(!disk.includes(text) && !disk.includes(vision))
  token = run('unlock', { password, token: undefined }).token
  run('setAiEnabled', { enabled: true })
  for (const scope of ['text', 'document']) {
    await run('redact', {
      scope,
      provider: 'openai',
      confirmed: true,
      model: scope === 'text' ? 'demo' : 'docs',
      prompt: saved.prompt,
      endpoint: saved.target,
      content: 'Contact user@example.invalid',
    })
    assert.equal(requests.at(-1).auth, 'Bearer ' + text)
    assert(!JSON.stringify(requests.at(-1).messages).includes('user@example.invalid'))
  }
  await run('model', {
    vision: true,
    confirmed: true,
    provider: 'ollama',
    model: 'camera',
    endpoint: saved.visionTarget,
    prompt: saved.visionPrompt,
    image: '/9j/AAAA',
  })
  assert.equal(requests.at(-1).auth, 'Bearer ' + vision)
  await run('testModel', {
    scope: 'vision',
    confirmed: true,
    model: 'camera',
    endpoint: saved.visionEndpoint,
    credential: credentials.vision,
  })
  assert.notEqual(requests.at(-1).messages[0].images[0], '/9j/AAAA')
  assert.equal(requests.at(-1).auth, 'Bearer ' + vision)
  run('setModels', {
    settings: { endpoint },
    credentials: { ...credentials, text: { ...credentials.text, remove: true } },
  })
  await run('testModel', { ...probe, endpoint, credential: {} })
  assert.equal(requests.at(-1).auth, null)
  time += 3600000
  assert.throws(() => run('testModel', probe), /lock|expired/i)
})
