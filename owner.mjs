import { randomBytes, createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const [action, arg] = process.argv.slice(2)
const wr = [
  'node_modules/wrangler/bin/wrangler.js',
  'pw/cloud/node_modules/wrangler/bin/wrangler.js',
].find(existsSync)
if (!wr) throw Error('Install the owner tools with npm ci first.')
function run(...args) {
  const r = spawnSync(process.execPath, [wr, ...args], {
    stdio: 'inherit',
    env: {
      ...process.env,
      WRANGLER_SEND_METRICS: 'false',
      WRANGLER_HIDE_BANNER: 'true',
    },
  })
  if (r.status !== 0) throw Error('Cloudflare command failed.')
}
if (action === 'issue') {
  const days = Number(arg || 0)
  if (!Number.isInteger(days) || days < 0 || days > 3650)
    throw Error('Choose 1 to 3650 days, or omit for no expiry.')
  const key = 'DI-' + randomBytes(32).toString('hex')
  const id = createHash('sha256').update(key).digest('hex')
  const folder = join(homedir(), 'DecayIndex-Private')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const file = join(folder, id + '.txt')
  writeFileSync(file, key, { mode: 0o600, flag: 'wx' })
  run(
    'kv',
    'key',
    'put',
    id,
    'active',
    '--binding',
    'KEYS',
    '--remote',
    ...(days ? ['--ttl', String(days * 86400)] : []),
  )
  console.log('Share only the contents of ' + file)
} else if (action === 'revoke' && /^[a-f0-9]{64}$/.test(arg)) {
  run('kv', 'key', 'delete', arg, '--binding', 'KEYS', '--remote')
} else if (action === 'list')
  run('kv', 'key', 'list', '--binding', 'KEYS', '--remote')
else if (action === 'login')
  run(
    'login',
    '--scopes',
    'account:read',
    'user:read',
    'workers:write',
    'workers_scripts:write',
    'workers_kv:write',
  )
else
  throw Error(
    'Usage: node owner.mjs issue [days] | list | revoke <hash> | login',
  )
