import { createWriteStream } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { check } from '../contracts/index.mjs'

const repository = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_][\w.-]{0,99}$/i
const version = /^v?\d+\.\d+\.\d+(?:-[\w.-]+)?$/
const archive = /^[\w.-]+\.tgz$/
const invalid = 'Expected github:OWNER/REPO[#TAG] or a GitHub release URL'

export function githubSpec(spec) {
  if (!/^(github:|https:\/\/github\.com\/)/.test(spec)) return
  const match =
    /^(?:github:|https:\/\/github\.com\/)([^/#]+\/[^/#]+?)(?:\.git)?(?:\/?|#([^/]+)|\/releases\/(?:latest|(?:tag|download)\/([^/]+)(?:\/([^/]+))?))$/.exec(
      spec,
    )
  check(match && repository.test(match[1]) && !match[1].includes('..'), invalid)
  const tag = match[2] ?? match[3]
  check(!tag || version.test(tag), invalid)
  check(!match[4] || archive.test(match[4]), invalid)
  return { repository: match[1].toLowerCase(), tag, asset: match[4] }
}

async function request(url, signal) {
  // Never forward credentials or follow a release redirect to an arbitrary origin.
  for (let i = 0; i < 3; i++) {
    const response = await fetch(url, { redirect: 'manual', signal })
    if (![301, 302, 303, 307, 308].includes(response.status)) return response
    await response.body?.cancel()
    const next = new URL(response.headers.get('location'), url)
    check(
      next.origin === 'https://release-assets.githubusercontent.com' &&
        !next.username &&
        !next.password,
      'Unexpected GitHub redirect',
    )
    url = next.href
  }
  throw Error('Too many GitHub redirects')
}

async function* bounded(response, limit) {
  check(response.ok && response.body, 'GitHub release request failed (' + response.status + ')')
  for await (const bytes of response.body) {
    limit -= bytes.length
    check(limit >= 0, 'GitHub asset too large')
    yield bytes
  }
}

async function text(response) {
  const chunks = []
  for await (const bytes of bounded(response, 2 * 1024 * 1024)) chunks.push(bytes)
  return Buffer.concat(chunks).toString()
}

// GitHub's public release listing remains available when the anonymous REST quota is exhausted.
async function publicAssets(repo, tag, signal) {
  const root = 'https://github.com/' + repo + '/releases/'
  if (!tag) {
    const response = await fetch(root + 'latest', {
      redirect: 'manual',
      signal,
    })
    await response.body?.cancel()
    const location = response.headers.get('location') ?? ''
    check(
      response.status === 302 && location.toLowerCase().startsWith(root + 'tag/'),
      'GitHub latest release unavailable',
    )
    tag = location.slice((root + 'tag/').length)
    check(version.test(tag), invalid)
  }
  const html = await text(await request(root + 'expanded_assets/' + tag, signal))
  const prefix = '/' + repo + '/releases/download/' + tag + '/'
  const assets = []
  for (const item of html.split('</li>')) {
    const href = item.match(/href="([^"]+\.tgz)"/)?.[1]
    if (!href || href.slice(0, prefix.length).toLowerCase() !== prefix.toLowerCase()) continue
    assets.push({
      name: href.slice(prefix.length),
      digest: item.match(/sha256:[a-f0-9]{64}/)?.[0],
    })
  }
  return { tag_name: tag, assets }
}

export async function githubRelease(spec, signal = AbortSignal.timeout(60000)) {
  const { repository: repo, tag, asset } = githubSpec(spec)
  const response = await request(
    'https://api.github.com/repos/' + repo + '/releases/' + (tag ? 'tags/' + tag : 'latest'),
    signal,
  )
  let release
  if (
    [403, 429].includes(response.status) &&
    (response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0')
  ) {
    await response.body?.cancel()
    release = await publicAssets(repo, tag, signal)
  } else release = JSON.parse(await text(response))
  const actual = release.tag_name
  check(
    !release.draft &&
      (tag || !release.prerelease) &&
      typeof actual === 'string' &&
      version.test(actual) &&
      (!tag || actual === tag),
    'GitHub release tag mismatch',
  )
  const assets = release.assets.filter((a) => typeof a.name === 'string' && a.name.endsWith('.tgz'))
  check(
    assets.length === 1 && archive.test(assets[0].name) && (!asset || asset === assets[0].name),
    'Expected one matching .tgz GitHub release asset',
  )
  const { name, digest } = assets[0]
  check(/^sha256:[a-f0-9]{64}$/.test(digest), 'Missing GitHub release SHA-256')
  return { repository: repo, tag: actual, asset: name, digest }
}

export async function downloadRelease(spec, tmp) {
  const signal = AbortSignal.timeout(60000)
  const release = await githubRelease(spec, signal)
  const { repository, tag, asset } = release
  const response = await request(
    'https://github.com/' + repository + '/releases/download/' + tag + '/' + asset,
    signal,
  )
  const path = join(tmp, 'download.tgz')
  // The same staging step verifies the digest for both terminal and workbench installs.
  await pipeline(
    bounded(response, 68 * 1024 * 1024),
    createWriteStream(path, { flags: 'wx', mode: 0o600 }),
    { signal },
  )
  return { path, release }
}
