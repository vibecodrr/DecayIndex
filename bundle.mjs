import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
await build({
  entryPoints: ['footprints.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: 'footprints.bundle.mjs',
})
let notes = ''
for (const pkg of [
  '@mapbox/point-geometry',
  '@mapbox/vector-tile',
  'pbf',
  'resolve-protobuf-schema',
  'protocol-buffers-schema',
]) {
  for (const file of ['LICENSE', 'LICENSE.txt', 'LICENSE.md']) {
    try {
      notes +=
        pkg +
        '\n' +
        (await readFile('node_modules/' + pkg + '/' + file, 'utf8')) +
        '\n'
      break
    } catch {}
  }
}
await writeFile('TILES-LICENSE.txt', notes)
