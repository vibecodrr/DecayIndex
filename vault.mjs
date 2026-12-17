import { execFile } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const providers = ['gemini', 'mapillary', 'google', 'tavily', 'serper']
// Always pass secrets on stdin, never in command line arguments or a script.
function dpapi(input, protect) {
  if (process.platform !== 'win32')
    throw Error('Windows key storage unavailable. Use a local .env file.')
  const method = protect ? 'Protect' : 'Unprotect'
  const script =
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $result=[Security.Cryptography.ProtectedData]::" +
    method +
    "($bytes,[Text.Encoding]::UTF8.GetBytes('DecayIndex API keys v1'),[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($result))"
  return new Promise((resolve, reject) => {
    const proc = execFile(
      join(
        process.env.SystemRoot,
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe',
      ),
      ['-NoLogo', '-NonInteractive', '-NoProfile', '-Command', script],
      { windowsHide: true, timeout: 12000 },
      (err, output) => {
        if (err || !output.trim())
          reject(Error('Windows could not access the encrypted API keys.'))
        else resolve(Buffer.from(output.trim(), 'base64'))
      },
    )
    proc.stdin.on('error', () => {})
    proc.stdin.end(input.toString('base64'))
  })
}
export function vault(
  folder = join(process.env.LOCALAPPDATA || '.', 'DecayIndex'),
) {
  const path = join(folder, 'providers.dpapi')
  let cached,
    queue = Promise.resolve()
  async function load() {
    if (cached) return cached
    let bytes
    try {
      bytes = await readFile(path)
    } catch (e) {
      if (e.code === 'ENOENT') return (cached = {})
      throw Error('Could not read API settings.')
    }
    return (cached = JSON.parse((await dpapi(bytes, false)).toString()))
  }
  function save(patch) {
    const work = queue.then(async () => {
      const next = { ...(await load()) }
      for (const k of providers) {
        if (!Object.hasOwn(patch, k)) continue
        if (
          typeof patch[k] !== 'string' ||
          patch[k].length > 2048 ||
          /[\r\n]/.test(patch[k])
        )
          throw Error('Invalid key format.')
        if (patch[k].trim()) next[k] = patch[k].trim()
        else delete next[k]
      }
      const encrypted = await dpapi(Buffer.from(JSON.stringify(next)), true)
      await mkdir(folder, { recursive: true })
      const temp = path + '.' + randomUUID()
      await writeFile(temp, encrypted, { flag: 'wx' })
      await rename(temp, path)
      cached = next
    })
    queue = work.catch(() => {})
    return work
  }
  return { load, save }
}
