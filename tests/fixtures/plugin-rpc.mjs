import { request } from 'node:http'

export async function connect(app, plugins, id) {
  const origin = plugins.find((p) => p.id === id).origin
  const rpc = (path, body, secret = '') =>
    new Promise((ok, fail) => {
      const req = request(
        app.url + path,
        {
          method: body ? 'POST' : 'GET',
          headers: { host: new URL(origin).host, origin, 'x-studio': secret },
        },
        (res) => {
          let result = ''
          res.on('data', (data) => (result += data))
          res.on('end', () => ok(body ? JSON.parse(result) : result))
        },
      )
      req.on('error', fail)
      req.end(body && JSON.stringify(body))
    })
  const secret = (await rpc('/')).match(/name="studio" content="([^"]+)"/)[1]
  return async (op, args) => {
    const response = await rpc(
      op === '/vault' ? op : '/api',
      op === '/vault' ? args : { op, args },
      secret,
    )
    if (response.error) throw Error(response.error)
    return op === '/vault' ? response : response.value
  }
}
