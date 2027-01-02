import fs from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import assert from 'node:assert/strict'

export async function createClient(product, sdk) {
  return {
    id: 'orbit',
    view: sdk.bundledView('orbit'),
    async openSession(session) {
      assert.equal(session.clientId, 'orbit')
      process.stdout.write('ORBIT ' + (await sdk.launchUrl(session, 'window')) + '\n')
    },
    request(context, message) {
      assert.equal(context.mode, 'window')
      if (message.action === 'identify') return { name: 'Orbit' }
      assert.equal(message.action, 'mounted')
      assert.equal(message.name, 'Orbit')
      fs.writeFileSync(
        join(homedir(), 'mounted.json'),
        JSON.stringify({
          ...context,
          theme: message.theme,
          pid: process.pid,
          executable: process.execPath,
          release: product.release,
        }),
      )
      return { ok: true }
    },
  }
}
export async function productLauncher(stage, product, prepare) {
  assert.equal(product.id, 'org.example.orbit')
  const contents = join(stage, 'Contents'),
    resources = join(contents, 'Resources'),
    bin = join(contents, 'MacOS')
  fs.mkdirSync(resources, { recursive: true })
  fs.mkdirSync(bin)
  await prepare(resources)
  fs.writeFileSync(
    join(contents, 'Info.plist'),
    `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
 <key>CFBundleIdentifier</key><string>org.example.orbit</string>
 <key>CFBundleExecutable</key><string>Orbit</string>
 <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/><key>NSExceptionDomains</key><dict><key>localhost</key><dict><key>NSIncludesSubdomains</key><true/><key>NSExceptionAllowsInsecureHTTPLoads</key><true/></dict></dict></dict>
 <key>CFBundleDocumentTypes</key><array><dict>
 <key>CFBundleTypeRole</key><string>Viewer</string>
 <key>LSHandlerRank</key><string>None</string>
 <key>LSItemContentTypes</key><array><string>public.folder</string><string>public.text</string></array>
 </dict></array>
 <key>CFBundleName</key><string>Orbit</string>
 <key>CFBundleVersion</key><string>1</string>
 <key>CFBundlePackageType</key><string>APPL</string>
 </dict></plist>`,
  )
  execFileSync('/usr/bin/swiftc', [
    '-target',
    (process.arch === 'arm64' ? 'arm64' : 'x86_64') + '-apple-macosx13.0',
    join(import.meta.dirname, 'Orbit.swift'),
    '-module-cache-path',
    join(process.env.TMPDIR, 'modules'),
    '-o',
    join(bin, 'Orbit'),
  ])
  execFileSync('/usr/bin/codesign', ['--sign', '-', '--timestamp=none', stage])
}
