import { report } from "./output.mjs"
import { createInterface } from 'node:readline'
import { check } from '../contracts/index.mjs'
import { discover } from '../services/control.mjs'
import { extensionQuery } from './extension-query.mjs'
const string = { type: 'string' }
const tools = [
  ['studio.discover', 'List exposed operations', {}],
  ['studio.skill', 'Read an enabled extension guide', { target: string }, ['target']],
  [
    'studio.call',
    'Call a service by id, or a URI by operation. Use read and write on the same studio://file URI with optional #L2-L5 or #L2C1-L5C3. Supply payload.text and payload.revision for write. On PROJECT_CONFIRMATION_REQUIRED ask the user, then repeat the identical call with confirmed=true only after approval.',
    { confirmed:{type:'boolean'}, id: string, uri: string, operation: string, payload: { type: 'object' } },
  ],
].map(([name, description, properties, required = []]) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
}))

export async function bridgeCommand(cmd, args, v, opts, runtime) {
  check(!v.port || (/^\d+$/.test(v.port) && +v.port > 0 && +v.port <= 65535), 'Invalid port')
  const call = async (data) => {
    const client = await discover(
      v.port && !v.cwd ? undefined : opts.root,
      v.home || v.local || v.global ? opts.home : undefined,
      v.port,
    )
    check(client, 'NO_SESSION')
    return client.dispatch({ ...data, channel: cmd === 'mcp' ? 'mcp' : 'cli' })
  }
  if (cmd !== 'mcp') {
    const file = cmd === 'file'
    check(args.length === (file ? 2 : 3), 'INVALID_INPUT')
    const [operation, uri] = args
    const write = file && operation === 'write'
    check(!file || ['stat', 'read', 'list', 'write', 'open'].includes(operation), 'UNSUPPORTED')
    check(!file || !v.stdin, 'Unexpected --stdin')
    let payload = {}
    if (write || v.stdin) {
      let body = ''
      process.stdin.setEncoding('utf8')
      for await (const chunk of process.stdin) {
        body += chunk
        check(Buffer.byteLength(body) <= 4 * 1024 * 1024, 'INPUT_TOO_LARGE')
      }
      payload = write ? { text: body, revision: v.revision } : JSON.parse(body)
    }
    const result = await call(
      file ? { operation, uri, payload } : { id: args[1] + '.' + args[2], payload, confirmed:v.yes },
    )
    return report(file ? "File " + operation : "Service result", result, v.json)
  }
  check(!args.length, 'Unexpected arguments')
  let initialized = false
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    let id = null
    const send = (body) =>
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...body }) + '\n')
    try {
      check(line.length < 5 * 1024 * 1024, 'INPUT_TOO_LARGE')
      const message = JSON.parse(line)
      if (!Object.hasOwn(message, 'id')) continue
      id = message.id
      check(message.jsonrpc === '2.0', 'Invalid request')
      const { method, params } = message
      if (method === 'initialize') {
        initialized = true
        const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
        send({
          result: {
            protocolVersion: versions.includes(params?.protocolVersion)
              ? params.protocolVersion
              : versions[0],
            capabilities: { tools: {} },
            serverInfo: { name: 'studio', version: opts.version },
          },
        })
      } else if (method === 'ping') send({ result: {} })
      else if (!initialized) throw Error('NOT_INITIALIZED')
      else if (method === 'tools/list') send({ result: { tools } })
      else if (method === 'tools/call') {
        const tool = tools.find((t) => t.name === params?.name)
        check(tool, 'Unknown tool')
        const data = params.arguments ?? {}
        check(
          Object.keys(data).every((k) => Object.hasOwn(tool.inputSchema.properties, k)),
          'INVALID_INPUT',
        )
        try {
          let result
          if (tool.name === 'studio.skill') {
            const client=await discover(v.port&&!v.cwd?undefined:opts.root,v.home||v.local||v.global?opts.home:undefined,v.port)
            check(client||!v.port,'NO_SESSION')
            result=client?await client.dispatch({channel:'mcp',query:['skill',data.target]}):
              await extensionQuery(['skill', data.target],opts,runtime,true)
          }
          else
            result = JSON.stringify(
              await call(tool.name === 'studio.discover' ? { operation: 'discover' } : data),
            )
          send({ result: { content: [{ type: 'text', text: result }] } })
        } catch (error) {
          send({
            result: {
              isError: true,
              content: [
                {
                  type: 'text',
                  text: /^[A-Z_]+$/.test(error.message) ? error.message : 'UNAVAILABLE',
                },
              ],
            },
          })
        }
      } else send({ error: { code: -32601, message: 'Method not found' } })
    } catch (error) {
      send({
        error:
          error instanceof SyntaxError
            ? { code: -32700, message: 'Parse error' }
            : { code: -32602, message: 'Invalid request' },
      })
    }
  }
}
