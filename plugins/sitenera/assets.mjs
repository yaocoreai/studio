import { createHash } from 'node:crypto'

const hash = (value) => createHash('sha256').update(value).digest('hex')
export const assetName = (name) =>
  /\.(png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|mp4|webm|mp3|wav|ogg|pdf)$/i.test(name)
function check(ok, message = 'RESOURCE_UNAVAILABLE') {
  if (!ok) throw Error(message)
}
function bytes(text) {
  check(typeof text === 'string' && text.length <= 11184812, 'INVALID_INPUT')
  const data = Buffer.from(text, 'base64')
  check(data.length && data.length <= 8388608 && data.toString('base64') === text, 'INVALID_INPUT')
  return data
}

export async function themeAsset({
  ctx,
  command,
  root,
  lease,
  active,
  payload,
  themeId,
  path,
  index,
  serviceOnly = false,
}) {
  const { base, siteId } = lease
  const { uri, revision, sync, text } = payload
  check(
    ['stat', 'read'].includes(command) ||
      (command === 'write' && lease.mode === 'write' && payload.encoding === 'base64'),
    'PERMISSION_DENIED',
  )
  check(
    path.length <= 400 && (!sync || (text === '' && ['upload', 'download', 'auto'].includes(sync))),
  )
  const verify = async () => {
    active()
    await ctx.project.verify(root, 'project.json', lease.revision)
    active()
  }
  const file = index?.files.find((row) => row.path === path)
  check(!file || file.kind === 'asset')
  async function remote(version) {
    await verify()
    const query = new URLSearchParams({ siteId, themeId, path, revision: version })
    const result = await ctx.services.call({ contract: 'privacy.download-bearer', version: 1 }, {
      base,
      address: base + 'cms-theme/native-source?' + query,
    })
    await verify()
    check(result.status === 200)
    return bytes(result.text)
  }
  await verify()
  const online = file ? await remote(index.revision) : null
  if (serviceOnly) {
    check(command === 'read' && online)
    return {
      text: online.toString('base64'),
      encoding: 'base64',
      revision: index.revision + '-' + hash(online),
    }
  }
  const local = await ctx.project.binary(root)
  active()
  const digest = online && hash(online)
  const token = (disk, version, stored) =>
    (version || 'local') + '-' + hash(JSON.stringify([uri, lease.revision, disk, version, stored]))
  const current = local || online ? token(local?.revision ?? null, index?.revision, digest) : 'new'
  if (command === 'read' || command === 'stat') {
    check(local || online, 'NOT_FOUND')
    const data = local?.base64 ?? online.toString('base64')
    return {
      ...(command === 'stat'
        ? {
            size: Buffer.byteLength(data, 'base64'),
            contentRevision: hash(
              JSON.stringify([uri, lease.revision, local?.revision ?? null, digest]),
            ),
            replace: !!local && !!online && local.revision !== digest,
            canUpload: index?.readOnly === false,
          }
        : { text: data, encoding: 'base64' }),
      revision: current,
      state: !local ? 'not-downloaded' : local.revision === digest ? 'online' : 'not-uploaded',
    }
  }
  check(revision === current, 'VERSION_CONFLICT')
  if (sync === 'auto') {
    check(local || online, 'NOT_FOUND')
    if (local && local.revision === digest) return { revision: current, state: 'online' }
  }
  if (sync === 'upload' || (sync === 'auto' && local)) {
    check(local && index && index.readOnly === false, 'READ_ONLY')
    if (local.revision === digest) return { revision: current, state: 'online' }
    await verify()
    const fields = {
      siteId,
      themeId,
      path,
      revision: index.revision,
      ...(file ? { replace: 'true' } : {}),
    }
    const response = await ctx.services.call({ contract: 'privacy.request-bearer', version: 1 }, {
      base,
      address: base + 'cms-theme/native-source-file-upload',
      method: 'POST_FILE',
      body: JSON.stringify({ fields, filename: path.split('/').at(-1), base64: local.base64 }),
    })
    active()
    check(response.status !== 409, 'VERSION_CONFLICT')
    check(response.status === 200, 'UPLOAD_FAILED')
    const { data, error } = JSON.parse(response.text)
    check(
      !error &&
        data?.previousRevision === index.revision &&
        data.staged === true &&
        /^[a-f0-9]{64}$/.test(data.revision),
      'VERIFY_UPLOAD',
    )
    check(hash(await remote(data.revision)) === local.revision, 'VERIFY_UPLOAD')
    check((await ctx.project.binary(root))?.revision === local.revision, 'VERSION_CONFLICT')
    return { revision: token(local.revision, data.revision, local.revision), state: 'online' }
  }
  if (sync) check(online && !local, 'VERSION_CONFLICT')
  const content = sync ? online : bytes(text)
  await verify()
  const saved = await ctx.project.binary(root, {
    expected: local?.revision ?? null,
    ...(sync ? { base64: content.toString('base64') } : {}),
  })
  check(saved.revision === hash(content))
  return {
    revision: token(saved.revision, index?.revision, digest),
    state: saved.revision === digest ? 'online' : 'not-uploaded',
  }
}
