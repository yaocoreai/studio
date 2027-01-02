// Only the native service opens the short-lived envelope. Never propagate the response body.
export async function installWebsite(
  origin,
  siteHost,
  input,
  signal,
  request = fetch,
  localTheme = false,
) {
  const check = (value) => {
    if (!value) throw Error('setup')
  }
  const field = (name, max) => {
    const value = input?.[name]
    check(typeof value === 'string' && value.trim() && value.length <= max)
    return value.trim()
  }
  const password = input?.password
  check(
    typeof password === 'string' &&
      password.length >= 8 &&
      password.length <= 256 &&
      /[a-z]/i.test(password) &&
      /\d/.test(password),
  )
  const body = {
    account: field('account', 64),
    name: field('name', 128),
    password,
    siteHost,
    siteName: field('siteName', 500),
    defaultLocale: field('defaultLocale', 35),
    defaultCurrency: field('defaultCurrency', 3).toUpperCase(),
    ...(input.email?.trim() && { email: field('email', 320).toLowerCase() }),
  }
  check(/^[A-Z]{3}$/.test(body.defaultCurrency))
  async function send(path, payload) {
    const response = await request(origin + '/_/public/install/' + path, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      ...(payload && { method: 'POST', body: JSON.stringify(payload) }),
    })
    check(response.ok && response.headers.get('content-type')?.includes('application/json'))
    const { data, error } = await response.json()
    check(!error && data)
    return data
  }
  try {
    const status = await send('status')
    check(status.ops === false && status.installed === false)
    if (localTheme) {
      const { ticket } = await send('setting-ticket', { webOrigin: origin })
      check(typeof ticket === 'string' && ticket)
      const settings = await request(origin + '/_setting_', {
        signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        headers: { authorization: 'Bearer ' + ticket },
      })
      check(settings.ok)
      const seeds = (await settings.json()).data?.templateSeeds
      check(Array.isArray(seeds) && seeds.length && seeds.length <= 100)
      body.theme = {
        templates: seeds.map(({ key, instanceKey, label }) => ({ key, instanceKey, label })),
      }
    }
    check((await send('setup', body)).installed === true)
  } catch {
    throw Error('setup')
  }
}
