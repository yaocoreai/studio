import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { basename, dirname, join, resolve } from 'node:path'

const digest = (data) => createHash('sha256').update(data).digest('hex')
const operations = new Map()
const running = new Set()
const split = (text) => text.split('\0').filter(Boolean)
function ensure(ok, message = 'denied') {
  if (!ok) throw new Error(message)
}

const phases = new Map([
  ['Counting objects', 'counting'],
  ['Compressing objects', 'compressing'],
  ['Writing objects', 'sending'],
  ['Receiving objects', 'receiving'],
  ['Resolving deltas', 'resolving'],
  ['Checking connectivity', 'checkingRemote'],
])

// Only forward known counters. Git diagnostics can contain credentials or arbitrary remote text.
function runWithProgress(argv, cwd, env, signal, job) {
  signal.throwIfAborted()
  const updating = job.status.phase === 'updatingFiles'
  if (!updating) job.status = { phase: job.action }
  return new Promise((resolve, reject) => {
    const child = spawn('git', argv, { cwd, env, stdio: ['ignore', 'ignore', 'pipe'] })
    const stop = () => child.kill('SIGTERM')
    signal.addEventListener('abort', stop, { once: true })
    let pending = ''
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      const lines = (pending + chunk).split(/[\r\n]/)
      pending = lines.pop().slice(-512)
      for (const line of lines) {
        const match =
          /^(?:remote:\s*)?([A-Za-z ]+):\s*\d{1,3}%\s*\((\d{1,12})\/(\d{1,12})\)(?:, (\d+(?:\.\d+)? (?:bytes|[KMGT]iB))(?: \| (\d+(?:\.\d+)? (?:bytes|[KMGT]iB)\/s))?)?/.exec(
            line.slice(0, 512),
          )
        if (!match) continue
        const [, label, done, total, amount, rate] = match
        const phase = updating
          ? ['Updating files', 'Checking out files'].includes(label)
            ? 'updatingFiles'
            : undefined
          : phases.get(label)
        if (phase && Number(total) > 0 && Number(done) <= Number(total))
          job.status = { phase, done: Number(done), total: Number(total), amount, rate }
      }
    })
    child.once('error', reject)
    child.once('close', (code) => {
      signal.removeEventListener('abort', stop)
      if (code === 0) resolve('')
      else reject(Error('failed'))
    })
  })
}

// Never run shell commands, user-provided revisions, external diff tools or hooks.
function runner(cwd, signal, job) {
  return (args, input = '', withProgress = false, hashOnly = false) => {
    const argv = [
      '--no-optional-locks',
      '--literal-pathspecs',
      '--no-pager',
      '--git-dir=' + join(cwd, '.git'),
      '--work-tree=' + cwd,
      '-c',
      'core.fsmonitor=false',
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'core.untrackedCache=false',
      '-c',
      'maintenance.auto=false',
      '-c',
      'gc.auto=0',
      '-c',
      'protocol.allow=never',
      '-c',
      'core.pager=cat',
      ...args,
    ]
    const env = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      SSH_AUTH_SOCK: process.env.SSH_AUTH_SOCK,
      GIT_SSH_COMMAND: 'ssh -o BatchMode=yes',
      GIT_EDITOR: 'false',
      LC_ALL: 'C',
      GIT_TERMINAL_PROMPT: '0',
      GIT_NO_LAZY_FETCH: '1',
      GIT_NO_REPLACE_OBJECTS: '1',
    }
    if (withProgress) return runWithProgress(argv, cwd, env, signal, job)
    signal.throwIfAborted()
    return new Promise((accept, reject) => {
      const child = spawn('git', argv, { cwd, env, signal, stdio: ['pipe', 'pipe', 'ignore'] })
      const decoder = new TextDecoder('utf-8', { fatal: true })
      const hash = hashOnly && createHash('sha256')
      const chunks = []
      child.stdout.on('data', (chunk) => {
        if (hash) return void hash.update(chunk)
        if (args[0] === 'cat-file' && chunk.includes(0)) {
          child.kill()
          reject(Error('denied'))
          return
        }
        try {
          chunks.push(decoder.decode(chunk, { stream: true }))
        } catch {
          child.kill()
          reject(Error('failed'))
        }
      })
      child.once('error', (error) => reject(Error(error.code === 'ENOENT' ? 'missing' : 'failed')))
      child.once('close', (code) => {
        if (code !== 0) return reject(Error('failed'))
        try {
          accept(hash ? hash.digest('hex') : chunks.join('') + decoder.decode())
        } catch {
          reject(Error('failed'))
        }
      })
      child.stdin.on('error', () => {})
      child.stdin.end(input)
    })
  }
}
async function snapshot(git, checkedConfig) {
  const status = await git([
    'status',
    '--porcelain=v2',
    '-z',
    '--branch',
    '--no-renames',
    '--untracked-files=all',
    '--ignore-submodules=dirty',
  ])
  const files = [],
    headers = {}
  for (const line of split(status)) {
    if (line.startsWith('# branch.')) {
      const i = line.indexOf(' ', 9)
      headers[line.slice(9, i)] = line.slice(i + 1)
    } else if (line.startsWith('? ')) files.push({ file: line.slice(2), x: '.', y: '?' })
    else {
      const conflict = line.startsWith('u ')
      ensure(conflict || line.startsWith('1 '))
      const parts = line.split(' ')
      files.push({
        file: parts.slice(conflict ? 10 : 8).join(' '),
        x: parts[1][0],
        y: parts[1][1],
        mode: parts[5],
        conflict,
      })
    }
  }
  const index = await git(['ls-files', '--stage', '-z'], '', false, true)
  const refs = await git([
    'for-each-ref',
    '--format=%(objectname) %(refname) %(*objectname)',
    'refs/heads',
    'refs/remotes',
    'refs/tags',
  ])
  const branches = refs
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split(' '))
  const config = checkedConfig ?? await git(['config', '--includes', '--list', '-z'])
  return { files, headers, branches, version: digest([status, index, refs, config].join('\0')) }
}
function counts(text) {
  return split(text).map((line) => {
    const [added, removed, ...path] = line.split('\t')
    return [path.join('\t'), added, removed]
  })
}
async function destination(git, headers) {
  if (['(initial)', '(detached)'].includes(headers.head) || headers.oid === '(initial)') return
  const remotes = (await git(['remote']))
    .trim()
    .split('\n')
    .filter((name) => /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(name))
  const [remote, ref] = (
    await git([
      'for-each-ref',
      '--format=%(upstream:remotename) %(upstream:remoteref)',
      'refs/heads/' + headers.head,
    ])
  )
    .trim()
    .split(' ')
  if (remote) {
    if (remotes.includes(remote) && ref?.startsWith('refs/heads/'))
      return { remote, ref, tracking: true }
    return
  }
  const fallback = remotes.includes('origin') ? 'origin' : remotes.length === 1 ? remotes[0] : null
  if (fallback) return { remote: fallback, ref: 'refs/heads/' + headers.head, tracking: false }
}

async function worktree(git, ctx, cwd, state, target, action, ref) {
  ctx.job.phase('checkingFiles')
  const head = state.headers.oid
  ensure(head !== '(initial)' && (action === 'switch' || state.headers.head !== '(detached)'))
  ensure(!state.files.some((row) => row.y !== '?'), 'dirty')
  let tree = target
  if (action !== 'switch') {
    ctx.job.phase('checkingMerge')
    const base = (await git(['merge-base', head, target])).trim()
    if (base === target) return
    if (base !== head) {
      ensure(action !== 'pull', 'diverged')
      try {
        tree = (await git(['merge-tree', '--write-tree', head, target])).trim()
        ensure(/^[a-f0-9]{40,64}$/.test(tree))
      } catch {
        throw Error('mergeConflict')
      }
    }
  }
  ctx.job.phase('checkingFiles')
  const changes = split(
    await git([
      'diff-tree',
      '--no-commit-id',
      '--no-renames',
      '--no-ext-diff',
      '--no-textconv',
      '-r',
      '--raw',
      '-z',
      head,
      tree,
      '--',
    ]),
  )
  const paths = []
  for (let i = 0; i < changes.length; i += 2) {
    const [from, to] = changes[i].slice(1).split(' ')
    const file = changes[i + 1]
    ensure(
      [from, to].every((mode) => ['000000', '100644', '100755'].includes(mode)) &&
        file &&
        !file.split('/').some((v) => !v || v === '..' || v.toLowerCase() === '.git'),
      'unsafe',
    )
    paths.push({ path: join(cwd, file), remove: to === '000000' })
  }
  for (let start = 0; start < paths.length; start += 20000) {
    ctx.signal.throwIfAborted()
    await ctx.resources.checkWrites(paths.slice(start, start + 20000))
  }
  ensure((await snapshot(git)).version === state.version, 'stale')
  ctx.job.phase('updatingFiles')
  if (action === 'switch') {
    const local = ref.startsWith('refs/heads/')
    const name = local ? ref.slice(11) : ref.slice(13)
    ensure(name && !name.startsWith('-') && !name.includes('@{') && name !== '@')
    const args = local ? ['--no-guess', '--', name] : ['--track', '--', ref]
    await git(
      ['switch', '--progress', '--no-recurse-submodules', '--no-overwrite-ignore', ...args],
      '',
      true,
    )
  } else {
    await git(
      [
        'merge',
        '--progress',
        '--no-edit',
        '--no-autostash',
        '--no-overwrite-ignore',
        action === 'pull' ? '--ff-only' : '--ff',
        '--',
        target,
      ],
      '',
      true,
    )
  }
}

async function operate(git, ctx, cwd, state, p, keys) {
  const { action, file } = p
  ensure(
    !keys.some((k) =>
      /^(merge\..*\.driver|branch\..*\.mergeoptions|core\.sshcommand|remote\..*\.(uploadpack|receivepack|vcs|mirror)|push\.pushoption)$/.test(
        k,
      ),
    ),
    'unsafe',
  )
  if (action === 'switch' || action === 'merge') {
    ensure(
      /^refs\/(heads|remotes)\//.test(file) &&
        !file.endsWith('/HEAD') &&
        file !== 'refs/heads/' + state.headers.head,
    )
    const row = state.branches.find(([, name]) => name === file)
    ensure(row, 'stale')
    await worktree(git, ctx, cwd, state, row[0], action, file)
    return
  }
  ensure(!file)
  const dest = await destination(git, state.headers)
  ensure(dest, 'noRemote')
  const { remote, ref, tracking } = dest
  const network = [
    '-c',
    'protocol.https.allow=always',
    '-c',
    'protocol.ssh.allow=always',
    '-c',
    'protocol.file.allow=always',
    '-c',
    'push.followTags=false',
  ]
  if (action === 'push') {
    const urls = await git(['remote', 'get-url', '--push', '--all', remote])
    ensure(urls.trim().split('\n').length === 1, 'unsafe')
    try {
      await git(
        [
          ...network,
          'push',
          '--progress',
          '--no-recurse-submodules',
          ...(tracking ? [] : ['--set-upstream']),
          '--',
          remote,
          'refs/heads/' + state.headers.head + ':' + ref,
        ],
        '',
        true,
      )
    } catch {
      throw Error('pushFailed')
    }
    return
  }
  if (action === 'pull') ensure(tracking, 'noUpstream')
  const local = 'refs/remotes/' + remote + '/' + ref.slice(11)
  try {
    await git(
      [
        ...network,
        'fetch',
        '--progress',
        '--no-tags',
        '--no-prune',
        '--no-recurse-submodules',
        '--refmap=',
        '--',
        remote,
        action === 'fetch' ? 'refs/heads/*:refs/remotes/' + remote + '/*' : ref + ':' + local,
      ],
      '',
      true,
    )
  } catch {
    throw Error('fetchFailed')
  }
  if (action === 'fetch') return
  ctx.signal.throwIfAborted()
  ctx.job.status = { phase: 'checkingRemote' }
  const next = await snapshot(git)
  ensure(
    next.headers.oid === state.headers.oid && next.headers.head === state.headers.head,
    'stale',
  )
  const target = (await git(['rev-parse', '--verify', local + '^{commit}'])).trim()
  await worktree(git, ctx, cwd, next, target, action)
}

// Build one index transaction. A failed read or stale selection leaves the index untouched.
async function updateIndex(git, ctx, cwd, state, p) {
  const staging = p.action === 'stage'
  const names = p.all
    ? state.files
        .filter(
          (row) => !row.conflict && (staging ? ['M', 'D', '?'].includes(row.y) : row.x !== '.'),
        )
        .map((row) => row.file)
    : (p.paths ?? [p.file])
  ensure(Array.isArray(names) && names.length && new Set(names).size === names.length)
  const byName = new Map(state.files.map((row) => [row.file, row]))
  const rows = names.map((file) => {
    const row = byName.get(file)
    ensure(
      row &&
        !row.conflict &&
        !file
          .split('/')
          .some((part) => !part || part === '.' || part === '..' || part.toLowerCase() === '.git'),
    )
    ensure(staging ? ['M', 'D', '?'].includes(row.y) : row.x !== '.')
    return row
  })
  const verify = async () => ensure((await snapshot(git)).version === state.version, 'stale')
  const { job, signal } = ctx
  function progress(phase, done, detail = {}) {
    signal.throwIfAborted()
    job.status = { phase, done, total: names.length, ...detail }
  }
  if (!staging) {
    progress('verifying', 0)
    await verify()
    progress('writing', names.length)
    const args =
      state.headers.oid === '(initial)'
        ? ['update-index', '--force-remove', '-z', '--stdin']
        : ['reset', '-q', '--pathspec-from-file=-', '--pathspec-file-nul', state.headers.oid]
    await git(args, names.join('\0') + '\0')
    return
  }
  const records = [],
    revisions = []
  const zeros = '0'.repeat(
    state.headers.oid === '(initial)'
      ? (await git(['rev-parse', '--show-object-format'])).trim() === 'sha256'
        ? 64
        : 40
      : state.headers.oid.length,
  )
  const additions = rows.filter((row) => row.y !== 'D')
  for (const row of rows) if (row.y === 'D') records.push('0 ' + zeros + '\t' + row.file + '\0')
  for (let offset = 0; offset < additions.length;) {
    const group = additions.slice(offset, offset + 128)
    const start = records.length
    progress('reading', start, { file: group[0].file })
    const snapshots = await ctx.resources.savedBytes(
      group.map((row) => join(cwd, row.file)),
      {
        signal,
        onProgress: ({ index, bytes, size }) =>
          progress('reading', start, { file: group[index].file, bytes, size }),
      },
    )
    ensure(snapshots.length > 0 && snapshots.length <= group.length)
    for (let i = 0; i < snapshots.length; i += 6) {
      const pending = new Set(
        group.slice(i, Math.min(i + 6, snapshots.length)).map((row) => row.file),
      )
      progress('hashing', records.length, { file: group[i].file })
      const results = await Promise.allSettled(
        snapshots.slice(i, i + 6).map(async (saved, j) => {
          const row = group[i + j]
          const { file } = row
          ensure(saved)
          const path = join(cwd, file)
          const { base64, revision, executable } = saved
          ensure(!p.revision || file !== p.file || revision === p.revision, 'stale')
          const mode = row.mode || (executable ? '100755' : '100644')
          ensure(['100644', '100755'].includes(mode))
          let oid
          if (saved.streamed) {
            // Let Git handle the working file and its attributes without a Base64 copy.
            oid = await git(['hash-object', '-w', '--', file])
          } else {
            const bytes = Buffer.from(base64, 'base64')
            ensure(digest(bytes) === revision)
            oid = await git(['hash-object', '-w', '--path=' + file, '--stdin'], bytes)
          }
          oid = oid.trim()
          revisions.push({ path, revision, stamp: saved.stamp })
          pending.delete(file)
          progress('hashing', rows.length - additions.length + revisions.length, {
            file: pending.values().next().value,
          })
          return mode + ' ' + oid + '\t' + file + '\0'
        }),
      )
      signal.throwIfAborted()
      for (const [j, item] of results.entries()) {
        if (item.status === 'rejected') {
          if (item.reason?.message === 'stale') throw item.reason
          return { error: names.length === 1 ? 'denied' : 'batchBlocked', file: group[i + j].file }
        }
        records.push(item.value)
      }
    }
    offset += snapshots.length
  }
  const deleted = names.length - revisions.length
  progress('verifying', deleted)
  for (let start = 0; start < revisions.length; start += 20000) {
    signal.throwIfAborted()
    ensure(
      await ctx.resources.verifySaved(revisions.slice(start, start + 20000), {
        signal,
        onProgress: ({ index, bytes, size }) =>
          progress('verifying', deleted + start + index, {
            file: revisions[start + index].path.slice(cwd.length + 1),
            bytes,
            size,
          }),
      }),
      'stale',
    )
  }
  progress('verifying', names.length)
  await verify()
  progress('writing', names.length)
  await git(['update-index', '-z', '--index-info'], records.join(''))
}

// Page numbers are view state. Only the host constructs Git options and revision arguments.
function pageRows(rows, page, size) {
  const index = Math.min(page, Math.max(0, Math.ceil(rows.length / size) - 1))
  const start = index * size
  return {
    rows: rows.slice(start, start + size),
    info: { index, size, more: start + size < rows.length, total: rows.length },
  }
}

function* segments(text, size) {
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + size, text.length)
    if (end < text.length && /[\ud800-\udbff]/.test(text[end - 1])) end--
    yield text.slice(start, end)
    start = end
  }
}

async function historyPage(git, ctx, cwd, state, page, search) {
  const labels = new Map()
  for (const [oid, name, peeled] of state.branches) {
    const id = peeled || oid
    if (!labels.has(id)) labels.set(id, [])
    labels.get(id).push(name)
  }
  const size = 60
  const rows = []
  let skip = search ? 0 : page * size
  let matches = 0
  const metadata = join(cwd, 'commit-message.txt')
  while (rows.length <= size) {
    ctx.signal.throwIfAborted()
    const fields = (
      await git([
        'log',
        '--max-count=' + (size + 1),
        '--skip=' + skip,
        '--topo-order',
        '--no-show-signature',
        '-z',
        '--format=%H%x00%ct%x00%P%x00%an%x00%s',
        'HEAD',
        '--branches',
        '--remotes',
        '--tags',
        '--',
      ])
    ).split('\0')
    fields.pop()
    if (!fields.length) break
    ensure(fields.length % 5 === 0)
    const names = fields.filter((_, i) => i % 5 >= 3).map((v) => v.replace(/[\r\n]/g, ' '))
    const safe = (await ctx.resources.previewText(metadata, names.join('\n'))).split('\n')
    ensure(safe.length === names.length)
    for (let i = 0; i < fields.length; i += 5) {
      const [id, date, parents] = fields.slice(i, i + 3)
      const author = safe[(i / 5) * 2],
        subject = safe[(i / 5) * 2 + 1],
        refs = (labels.get(id) ?? []).map(name => name.replace(/^refs\/(heads|remotes|tags)\//, '')).join(' · ')
      if (
        search &&
        (![id, author, subject, refs].some((v) => v.toLowerCase().includes(search)) ||
          matches++ < page * size)
      )
        continue
      // Keep list captions compact. The selected message has independent continuation pages.
      const caption = (v) => (v.length <= 1024 ? v : v.slice(0, 1024) + '…')
      rows.push([id, date, parents, caption(author), caption(subject), caption(refs)])
      if (rows.length > size) break
    }
    if (!search || fields.length < (size + 1) * 5) break
    skip += fields.length / 5
  }
  const history = rows.slice(0, size)
  const decorations = {}
  for (const [id] of history) {
    if (labels.has(id)) decorations[id] = { refs: labels.get(id) }
  }
  // Compare only the checked-out branch with its upstream. Other branch tips
  // in the all-refs history do not imply incoming or outgoing changes.
  if (history.length && state.headers.ab && state.headers.ab !== '+0 -0') {
    const visible = new Set(history.map(([id]) => id))
    const delta = await git(['rev-list', '--left-right', 'HEAD...@{upstream}', '--'])
    for (const line of delta.split('\n')) {
      const id = line.slice(1)
      if (visible.has(id)) (decorations[id] ??= {}).direction = line[0] === '<' ? 'outgoing' : 'incoming'
    }
  }
  return { history, decorations, listInfo: { index: page, size, more: rows.length > size } }
}

async function run(command, p, ctx, cwd) {
  const entries = await ctx.resources.list(join(cwd, '.git'))
  ensure(
    entries.some((e) => e.name === 'HEAD' && !e.dir) &&
      ['refs', 'objects'].every((name) => entries.some((e) => e.name === name && e.dir)),
  )
  const git = runner(cwd, ctx.signal, ctx.job)
  const config = await git(['config', '--includes', '--list', '-z'])
  const keys = split(config).map(entry => entry.split('\n', 1)[0])
  ensure(
    !keys.some((k) =>
      /^(filter\..*\.(process|clean|smudge)|core\.worktree|extensions\.partialclone|remote\..*\.promisor)$/.test(
        k,
      ),
    ),
    'unsafe',
  )
  const steps =
    p.page === 'changes'
      ? 3 + Number(!!p.detail)
      : p.page === 'history'
        ? 2 + Number(!!p.detail) + Number(!!p.detail && !!p.file)
        : 2
  if (command === 'inspect') ctx.job.phase('checkingRepo', 0, steps)
  else ctx.job.phase('checkingRepo')
  if (command === 'inspect' && p.page === 'refs') ctx.job.phase('loadingRefs', 1, steps)
  const state = await snapshot(git, config)
  const { files, headers, version } = state
  if (command === 'inspect') {
    const { listPage = 0, diffPage = 0, messagePage = 0, filesPage = 0 } = p
    for (const value of [listPage, diffPage, messagePage, filesPage])
      ensure(Number.isSafeInteger(value) && value >= 0 && Number.isSafeInteger(value * 1000))
    const search = (p.search ?? '').trim().toLowerCase()
    const changes = pageRows(files, listPage, 500)
    const result = {
      files: p.page === 'changes' ? changes.rows : [],
      fileCount: files.length,
      headers,
      version,
      name: basename(cwd),
      destination: await destination(git, headers),
    }
    // A working edit changes the transaction version without changing commit order.
    // Never reuse mutable worktree counts from the status codes alone.
    if (!p.detail && !p.file && (p.page === 'history' || p.page === 'refs')) {
      result.listToken = digest(JSON.stringify([p.page, listPage, search, headers, state.branches, config]))
      if (p.knownList === result.listToken) return { ...result, unchanged: true }
    }
    if (p.page === 'history' && headers.oid !== '(initial)') {
      ctx.job.phase('loadingHistory', 1, steps)
      const metadata = join(cwd, 'commit-message.txt')
      Object.assign(result, await historyPage(git, ctx, cwd, state, listPage, search))
      const selected = result.history.find(([id]) => id === p.detail)
      if (selected) {
        ctx.job.phase('loadingCommit', 2, steps)
        const parent = selected[2].split(' ')[0]
        const message = (
          await ctx.resources.previewText(
            metadata,
            await git(['log', '-1', '--no-show-signature', '--format=%B', p.detail, '--']),
          )
        ).trim()
        const parts = pageRows([...segments(message, 16000)], messagePage, 1)
        result.message = parts.rows[0] ?? ''
        result.messageInfo = parts.info
        result.summary = counts(
          await git([
            'diff-tree',
            '--no-commit-id',
            '--root',
            '-r',
            '--no-ext-diff',
            '--no-textconv',
            '--no-renames',
            '--numstat',
            '-z',
            ...(parent ? [parent] : []),
            p.detail,
            '--',
          ]),
        )
        result.totals = result.summary.reduce(
          ([added, removed], [, a, d]) => [added + (Number(a) || 0), removed + (Number(d) || 0)],
          [0, 0],
        )
        const summary = pageRows(result.summary, filesPage, 300)
        result.summary = summary.rows
        result.filesInfo = summary.info
        if (p.file && result.summary.some(([file]) => file === p.file)) {
          ctx.job.phase('loadingDiff', 3, steps)
          await compare(result, git, ctx, cwd, p.file, parent, p.detail, diffPage)
        }
      }
    } else if (p.page === 'refs') {
      ctx.job.phase('loadingRefs', 1, steps)
      const refs = pageRows(
        state.branches.filter(([, name]) => name.toLowerCase().includes(search)),
        listPage,
        150,
      )
      result.refs = refs.rows.map(([id, name]) => [id, name])
      result.listInfo = refs.info
      const locals = new Set(state.branches.map(([, name]) => name))
      result.tracked = result.refs
        .filter(
          ([, name]) =>
            name.startsWith('refs/remotes/') &&
            locals.has('refs/heads/' + name.split('/').slice(3).join('/')),
        )
        .map(([, name]) => name)
    } else if (p.page === 'stash') {
      ctx.job.phase('loadingStash', 1, steps)
      const stashes = (
        await git([
          'stash',
          'list',
          '--format=%H %ct',
          '--skip=' + listPage * 100,
          '--max-count=101',
        ])
      )
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => line.split(' '))
      result.stash = stashes.slice(0, 100)
      result.listInfo = { index: listPage, more: stashes.length > 100 }
    } else if (p.page === 'changes') {
      result.listInfo = changes.info
      result.conflictCount = files.filter((r) => r.conflict).length
      result.stagedCount = files.filter((r) => !r.conflict && r.x !== '.').length
      result.workingCount = files.filter((r) => !r.conflict && r.y !== '.').length
      const visible = new Set(changes.rows.map((r) => r.file))
      for (const cached of [false, true]) {
        ctx.job.phase(cached ? 'loadingIndex' : 'loadingChanges', cached ? 2 : 1, steps)
        const stats = []
        // Bound argv as well as the response. Ask Git only for this page's paths.
        const paths = changes.rows
          .filter(row => !row.conflict && (cached ? row.x !== '.' : row.y !== '.' && row.y !== '?'))
          .map(row => row.file)
        for (let start = 0; start < paths.length; start += 48) {
          stats.push(
            ...counts(
              await git([
                'diff',
                '--no-ext-diff',
                '--no-textconv',
                '--no-renames',
                '--ignore-submodules=dirty',
                '--numstat',
                '-z',
                ...(cached ? ['--cached'] : []),
                '--',
                ...paths.slice(start, start + 48),
              ]),
            ),
          )
        }
        result[cached ? 'staged' : 'working'] = stats.filter(([file]) => visible.has(file))
      }
      const staged = p.side === 'staged'
      const row = files.find((r) => r.file === p.detail && !r.conflict)
      if (
        row &&
        (staged
          ? result.staged.some(([file]) => file === p.detail)
          : ['?', 'M', 'D'].includes(row.y))
      ) {
        ctx.job.phase('loadingDiff', 3, steps)
        if (staged)
          await compare(
            result,
            git,
            ctx,
            cwd,
            p.detail,
            headers.oid === '(initial)' ? '' : headers.oid,
            'index',
            diffPage,
          )
        else
          await compare(
            result,
            git,
            ctx,
            cwd,
            p.detail,
            'index',
            row.y === 'D' ? '' : 'working',
            diffPage,
          )
      }
    }
    return result
  }
  ensure(command === 'change' && p.version === version, 'stale')
  if (p.action === 'stage' || p.action === 'unstage') {
    try {
      await ctx.resources.checkWrites(
        ['HEAD', 'index', 'index.lock'].map((name) => ({
          path: join(cwd, '.git', name),
          remove: false,
        })),
      )
    } catch {
      throw Error('indexProtected')
    }
  }
  await ctx.resources.read(join(cwd, '.git/HEAD'))
  ensure(
    !files.some((f) => f.conflict) &&
      !entries.some((e) =>
        /^(MERGE_HEAD|CHERRY_PICK_HEAD|REVERT_HEAD|rebase-apply|rebase-merge|sequencer|index.lock)$/.test(
          e.name,
        ),
      ),
    'busy',
  )
  if (['switch', 'merge', 'push', 'pull', 'fetch'].includes(p.action)) {
    ensure(typeof p.file === 'string' && (!['push', 'pull', 'fetch'].includes(p.action) || !p.file))
    ensure(keys.filter((k) => k === 'core.hookspath').length === 1, 'unsafe')
    if (entries.some((e) => e.name === 'hooks'))
      ensure(
        !(await ctx.resources.list(join(cwd, '.git/hooks'))).some(
          (e) => !e.name.endsWith('.sample'),
        ),
        'unsafe',
      )
    await operate(git, ctx, cwd, state, p, keys)
  } else if (p.action === 'deleteRef') {
    const row = state.branches.find(([, name]) => name === p.file)
    ensure(row && row[0] === p.target, 'stale')
    if (p.file.startsWith('refs/tags/')) {
      ctx.job.phase('updatingRef')
      await git(['update-ref', '-d', p.file, p.target])
    } else {
      ensure(p.file.startsWith('refs/heads/') && p.file !== 'refs/heads/' + headers.head)
      try {
        ensure((await git(['merge-base', headers.oid, row[0]])).trim() === row[0])
        ctx.job.phase('updatingRef')
        await git(['branch', '-d', '--', p.file.slice(11)])
      } catch {
        throw Error('notMerged')
      }
    }
  } else if (['branch', 'tag', 'rename'].includes(p.action)) {
    ensure(
      headers.oid !== '(initial)' &&
        typeof p.file === 'string' &&
        /^[^-.@\s][^\s]*$/u.test(p.file) &&
        !p.file.includes('\0'),
    )
    const tag = p.action === 'tag'
    await git(['check-ref-format', (tag ? 'refs/tags/' : 'refs/heads/') + p.file])
    if (p.action === 'rename') {
      ensure(
        p.target?.startsWith('refs/heads/') && state.branches.some(([, name]) => name === p.target),
      )
      ctx.job.phase('updatingRef')
      await git(['branch', '-m', '--', p.target.slice(11), p.file])
    } else {
      const target = p.target || headers.oid
      if (target !== headers.oid) {
        ensure(target.length === headers.oid.length && /^[a-f0-9]+$/.test(target))
        ensure((await git(['cat-file', '-t', target])).trim() === 'commit')
        // Only allow commits reachable through the same roots as the history view.
        const contains = await git([
          'for-each-ref',
          '--count=1',
          '--contains=' + target,
          '--format=%(refname)',
          'refs/heads',
          'refs/remotes',
          'refs/tags',
        ])
        if (!contains)
          ensure((await git(['merge-base', headers.oid, target])).trim() === target, 'stale')
      }
      ctx.job.phase('updatingRef')
      if (tag) await git(['tag', '--no-sign', '--', p.file, target])
      else await git(['branch', '--no-track', '--', p.file, target])
    }
  } else if (p.action === 'commit') {
    ensure(
      files.some((f) => f.x !== '.') &&
        typeof p.message === 'string' &&
        p.message.trim() &&
        !p.message.includes('\0'),
    )
    // Refuse repositories with custom commit policies rather than skipping them.
    ensure(
      !keys.includes('commit.gpgsign') && keys.filter((k) => k === 'core.hookspath').length === 1,
      'unsafe',
    )
    if (entries.some((e) => e.name === 'hooks'))
      ensure(
        !(await ctx.resources.list(join(cwd, '.git/hooks'))).some(
          (e) => !e.name.endsWith('.sample'),
        ),
        'unsafe',
      )
    ctx.job.phase('buildingTree')
    const tree = (await git(['write-tree'])).trim()
    ensure((await snapshot(git)).version === version, 'stale')
    const initial = headers.oid === '(initial)'
    ctx.job.phase('creatingCommit')
    const commit = (
      await git(
        ['commit-tree', tree, ...(initial ? [] : ['-p', headers.oid]), '-F', '-'],
        p.message.trim() + '\n',
      )
    ).trim()
    ensure((await snapshot(git)).version === version, 'stale')
    ctx.job.phase('updatingRef')
    await git([
      'update-ref',
      '-m',
      'commit via Studio',
      'HEAD',
      commit,
      initial ? '0'.repeat(commit.length) : headers.oid,
    ])
  } else {
    ensure(p.action === 'stage' || p.action === 'unstage')
    return (await updateIndex(git, ctx, cwd, state, p)) ?? { ok: true }
  }
  return { ok: true }
}
export async function execute({ command, payload: p }, ctx) {
  try {
    ensure(
      (ctx.root || p.project?.startsWith('/')) &&
        typeof p.project === 'string' &&
        basename(p.project) === '.git' &&
        !p.project.split('/').includes('..'),
    )
    const cwd = dirname(resolve(ctx.root || '', p.project))
    if (command === 'control' || command === 'query-progress') {
      const job = operations.get(p.operation)
      if (!job || job.cwd !== cwd || job.read !== (command === 'query-progress')) return 'null'
      if (!job.read && p.cancel) job.cancel()
      return JSON.stringify(job.status)
    }
    const read = command === 'inspect'
    ensure(read || command === 'change')
    if (!read) ensure(!running.has(cwd), 'busy')
    const controller = new AbortController()
    const job = {
      cwd,
      read,
      action: p.action,
      status:
        p.action === 'stage' || p.action === 'unstage'
          ? { phase: 'preparing', done: 0, total: p.all ? undefined : (p.paths?.length ?? 1) }
          : { phase: 'preparing' },
      phase(phase, done, total) {
        controller.signal.throwIfAborted()
        job.status = { phase, done, total }
      },
      cancel() {
        if (!['writing', 'updatingFiles', 'updatingRef'].includes(job.status.phase))
          controller.abort()
      },
    }
    ctx.signal?.throwIfAborted()
    if (p.operation) {
      ensure(typeof p.operation === 'string' && !operations.has(p.operation))
      operations.set(p.operation, job)
    }
    ctx.signal?.addEventListener('abort', job.cancel, { once: true })
    if (!read) running.add(cwd)
    try {
      const result = await run(command, p, { ...ctx, job, signal: controller.signal }, cwd)
      controller.signal.throwIfAborted()
      return JSON.stringify(result)
    } catch (error) {
      if (controller.signal.aborted)
        return JSON.stringify({ error: p.action === 'push' ? 'pushCancelled' : 'cancelled' })
      throw error
    } finally {
      ctx.signal?.removeEventListener('abort', job.cancel)
      if (p.operation) operations.delete(p.operation)
      if (!read) running.delete(cwd)
    }
  } catch (e) {
    return JSON.stringify({
      error: [
        'busy',
        'notMerged',
        'indexProtected',
        'unsafe',
        'stale',
        'missing',
        'failed',
        'dirty',
        'diverged',
        'mergeConflict',
        'noRemote',
        'noUpstream',
        'pushFailed',
        'fetchFailed',
      ].includes(e.message)
        ? e.message
        : 'denied',
    })
  }
}

// Resolve only regular blobs at paths returned by status or the selected commit.
async function compare(result, git, ctx, cwd, file, left, right, page) {
  try {
    ensure(
      !file.startsWith('/') &&
        !file.split('/').some((part) => !part || ['.', '..', '.git'].includes(part.toLowerCase())),
    )
    const path = join(cwd, file)
    async function read(source) {
      if (!source) return ''
      let text
      if (source === 'working') {
        const current = await ctx.resources.previewFile(path)
        result.revision = current.revision
        return current.text
      } else {
        const index = source === 'index'
        const entry = await git(
          index ? ['ls-files', '--stage', '-z', '--', file] : ['ls-tree', '-z', source, '--', file],
        )
        if (!entry) return ''
        const match = (
          index
            ? /^100(?:644|755) ([a-f0-9]{40,64}) 0\t/
            : /^100(?:644|755) blob ([a-f0-9]{40,64})\t/
        ).exec(entry)
        ensure(match && entry.slice(match[0].length) === file + '\0')
        text = await git(['cat-file', 'blob', match[1]])
      }
      return ctx.resources.previewText(path, text)
    }
    const before = await read(left)
    ctx.signal.throwIfAborted()
    const after = await read(right)
    ctx.signal.throwIfAborted()
    result.diffVersion = digest(before) + digest(after)
    Object.assign(result, await diffPage(before, after, page, ctx.signal))
  } catch {
    result.preview = null
  }
}

// Align unique common lines with a longest increasing subsequence of right-hand positions.
// Unmatched ranges are emitted lazily, without a quadratic LCS allocation.
function* edits(a, b) {
  let start = 0,
    m = a.length,
    n = b.length
  while (start < m && start < n && a[start] === b[start]) start++
  if (start === m && start === n) return
  while (m > start && n > start && a[m - 1] === b[n - 1]) {
    m--
    n--
  }
  function unique(lines, end) {
    const positions = new Map()
    for (let i = start; i < end; i++) positions.set(lines[i], positions.has(lines[i]) ? -1 : i)
    return positions
  }
  const tails = []
  if (start < m && start < n) {
    const left = unique(a, m),
      right = unique(b, n)
    for (const [text, x] of left) {
      const y = right.get(text)
      if (x < 0 || y === undefined || y < 0) continue
      let lo = 0,
        hi = tails.length
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        if (tails[mid].y < y) lo = mid + 1
        else hi = mid
      }
      tails[lo] = { x, y, previous: tails[lo - 1] }
    }
  }
  const anchors = []
  for (let item = tails.at(-1); item; item = item.previous) anchors.push(item)
  anchors.reverse()
  anchors.push({ x: m, y: n })
  let i = Math.max(0, start - 3),
    j = i
  for (let { x, y } of anchors) {
    const end = x
    while (i < x && j < y && a[i] === b[j]) yield [i + 1, ++j, a[i++]]
    while (i < x && j < y && a[x - 1] === b[y - 1]) {
      x--
      y--
    }
    while (i < x) yield [i + 1, 0, a[i++]]
    while (j < y) yield [0, j + 1, b[j++]]
    const until = end === m ? Math.min(m + 3, a.length) : end + 1
    while (i < until) yield [i + 1, ++j, a[i++]]
  }
}

function* contextual(rows) {
  const pending = []
  let after = 0
  for (const row of rows) {
    if (!row[0] || !row[1]) {
      yield* pending
      pending.length = 0
      after = 3
      yield row
    } else if (after > 0) {
      after--
      yield row
    } else {
      pending.push(row)
      if (pending.length > 3) pending.shift()
    }
  }
}

async function diffPage(before, after, page, signal) {
  const lines = (text) => text.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const preview = []
  let index = 0,
    count = 0,
    chars = 0,
    visited = 0
  for (const [a, b, text] of contextual(edits(lines(before), lines(after)))) {
    if (++visited % 2048 === 0) {
      await new Promise((resolve) => setImmediate(resolve))
      signal.throwIfAborted()
    }
    let offset = 0
    for (const part of segments(text, 32768)) {
      if (count >= 400 || chars + part.length > 128 * 1024) {
        if (index === page) return { preview, diffInfo: { index, more: true } }
        index++
        count = chars = 0
      }
      offset += part.length
      if (index === page) preview.push(offset < text.length ? [a, b, part, true] : [a, b, part])
      count++
      chars += part.length
    }
  }
  return { preview, diffInfo: { index: page, more: false } }
}
