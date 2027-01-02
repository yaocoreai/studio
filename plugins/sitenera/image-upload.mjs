import { randomUUID } from 'node:crypto'
import { storageUpload } from '@sitenera/sdk/service'
import { imageName } from '@sitenera/studio-runtime/images'

export async function uploadSelectedMedia({ ctx, lease, request, active, typed }, text) {
  const data = Buffer.from(text, 'base64')
  if (data.toString('base64') !== text) throw Error('INVALID_INPUT')
  const name = imageName(data)
  const sources = await request('asset/source-list', { status: 'active' })
  const writable = sources.filter((s) => s.capabilities?.uploadResource && s.config?.mountKey)
  if (writable.length !== 1) throw Error('MEDIA_SOURCE_REQUIRED')
  const [source] = writable
  const origin = new URL(lease.base).origin
  const base = origin + '/_/public/storage/'
  async function transfer(params) {
    active()
    const response = await ctx.services.call({ contract: 'privacy.request-transfer', version: 1 }, params)
    active()
    if (response.status < 200 || response.status >= 300) throw Error('UPLOAD_FAILED')
    return JSON.parse(response.text || '{}')
  }
  const client = {
    origin,
    siteId: lease.siteId,
    async request(op, args) {
      if (op === 'asset.upload-ticket-issue')
        return request('asset/upload-ticket-issue', args, 'POST')
      if (!/^storage\.upload-(create|sign|complete|abort)$/.test(op)) throw Error('INVALID_REQUEST')
      const result = await transfer({
        base,
        address: base + op.slice(8),
        method: 'POST',
        body: JSON.stringify(args),
      })
      if (result.error || !result.data) throw Error('UPLOAD_FAILED')
      return result.data
    },
  }
  const completed = await storageUpload(
    client,
    {
      authorizeUpload: async (url) => url === origin,
      async fetch(url, { body, headers, signal }) {
        const upload = randomUUID()
        const step = 131072
        for (let offset = 0; offset < body.size; offset += step) {
          signal.throwIfAborted()
          const last = offset + step >= body.size
          const chunk = Buffer.from(await body.slice(offset, offset + step).arrayBuffer()).toString(
            'base64',
          )
          const result = await transfer({
            base: origin + '/',
            address: String(url),
            method: 'PUT',
            body: JSON.stringify({
              upload,
              offset,
              last,
              chunk,
              headers: last ? Object.fromEntries(headers) : undefined,
            }),
          })
          if (last)
            return new Response(null, {
              status: 200,
              headers: result.etag ? { etag: result.etag } : {},
            })
        }
      },
    },
    source,
    new File([data], name),
    active,
  )
  if (!completed?.id) throw Error('UPLOAD_FAILED')
  const { asset } = await request(
    'asset/storage-ensure',
    { sourceId: source.id, storageEntryId: completed.id },
    'POST',
  )
  if (typed && typeof asset?.assetId === 'string' && asset.assetId && asset.assetType === 'image')
    return asset.assetId
  if (typed) throw Error('INVALID_MEDIA')
  const ref = asset?.publishedUrl || asset?.delivery?.url
  if (!asset?.assetId || !ref) throw Error('MEDIA_URL_REQUIRED')
  const url = new URL(ref, origin)
  if (url.protocol !== 'https:' || url.username || url.password || url.hash)
    throw Error('INVALID_RESOURCE')
  return url.href
}
