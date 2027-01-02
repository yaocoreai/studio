import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { hostReader } from '@studio/sdk/server'

const mac = String.raw`
ObjC.import("LocalAuthentication")
function run(args){
 const ctx=$.LAContext.alloc.init
 if(!ctx.canEvaluatePolicyError(2,Ref())) return "unavailable"
 if(args[0]==="probe") return "available"
 var result=""
 ctx.evaluatePolicyLocalizedReasonReply(2, $(args[1]), function(ok,error){
   result=ok?"verified":"denied"
 })
 while(!result) $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.08))
 return result
}`

const windows = String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$verifier=[Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]
$available=[Windows.Security.Credentials.UI.UserConsentVerifierAvailability,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]
$result=[Windows.Security.Credentials.UI.UserConsentVerificationResult,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]
function Wait-Operation($op,$type) {
 $method=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name.StartsWith('IAsyncOperation' + [char]96) } | Select-Object -First 1
 $task=$method.MakeGenericMethod($type).Invoke($null,@($op))
 $task.GetAwaiter().GetResult().ToString()
}
if([Environment]::OSVersion.Version.Build -lt 22000){'unavailable';exit}
if((Wait-Operation ($verifier::CheckAvailabilityAsync()) $available) -ne 'Available'){'unavailable';exit}
if($env:STUDIO_OPERATION -eq 'probe'){'available';exit}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[ComImport, Guid("39E050C3-4E74-441A-8DC0-B81104DF949C"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
interface IConsent {
 [return: MarshalAs(UnmanagedType.IInspectable)]
 object Request(IntPtr window,[MarshalAs(UnmanagedType.HString)]string message,ref Guid iid);
}
public static class StudioHello {
 public static object Check(object factory, IntPtr window,string message,Guid iid) {
   return ((IConsent)factory).Request(window,message,ref iid);
 }
}
'@
$form=New-Object System.Windows.Forms.Form
try {
 $form.Text='Studio'
 $form.Width=340
 $form.Height=90
 $form.StartPosition='CenterScreen'
 $form.Show()
 $form.Activate()
 $factory=[System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeMarshal]::GetActivationFactory($verifier)
 $iid=$verifier.GetMethod('RequestVerificationAsync').ReturnType.GUID
 $op=[StudioHello]::Check($factory,$form.Handle,$env:STUDIO_REASON,$iid)
 if((Wait-Operation $op $result) -eq 'Verified'){'verified'}else{'denied'}
} finally { $form.Dispose() }
`
const execute = promisify(execFile)
const policy = 'ai.yaocore.studio.authorize'
export async function authenticateOS(
  operation,
  reason = '',
  signal,
  platform = process.platform,
  run = execute,
  read = hostReader.readFileSync,
) {
  const opts = {
    timeout: operation === 'probe' ? 10000 : 90000,
    windowsHide: true,
    signal,
    maxBuffer: 16384,
    cwd: platform === 'win32' ? process.env.SystemRoot : '/',
  }
  const probe = operation === 'probe'
  if (platform === 'darwin') {
    const { stdout } = await run(
      '/usr/bin/osascript',
      ['-l', 'JavaScript', '-e', mac, '--', operation, reason],
      opts,
    )
    return stdout.trim()
  }
  if (platform === 'win32') {
    const shell = join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    )
    const { stdout } = await run(
      shell,
      [
        '-STA',
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        Buffer.from(windows, 'utf16le').toString('base64'),
      ],
      { ...opts, env: { ...process.env, STUDIO_OPERATION: operation, STUDIO_REASON: reason } },
    )
    return stdout.trim()
  }
  if (platform === 'linux') {
    if (probe) {
      const { stdout } = await run('/usr/bin/pkaction', ['--action-id', policy, '--verbose'], {
        ...opts,
        env: { ...process.env, LC_ALL: 'C' },
      })
      return /implicit active:\s+auth_self\s/.test(stdout + '\n') ? 'available' : 'unavailable'
    }
    const stat = read('/proc/self/stat', 'utf8')
    const start = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]
    await run(
      '/usr/bin/pkcheck',
      [
        '--action-id',
        policy,
        '--process',
        [process.pid, start, process.getuid()].join(','),
        '--allow-user-interaction',
        ...(process.stdin.isTTY ? ['--enable-internal-agent'] : []),
      ],
      opts,
    )
    return 'verified'
  }
  return 'unavailable'
}
