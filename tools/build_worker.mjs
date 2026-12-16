import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { extname, join, relative, sep } from 'node:path'
import { createRequire } from 'node:module'
import { build as buildUI } from 'vite'

const { build } = createRequire(import.meta.resolve('vite'))('esbuild')
process.env.VITE_FURGOOD_LEDGER = 'shared'
await buildUI()

const dist = 'dist'
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png',
}
const assets = {}
for (const filename of await readdir(dist, { recursive: true })) {
  const type = types[extname(filename)]
  if (!type || filename.startsWith('server' + sep)) continue
  const path = join(dist, filename)
  const url = '/' + relative(dist, path).split(sep).join('/')
  assets[url] = [type, (await readFile(path)).toString('base64')]
}
await mkdir(join(dist, 'server'), { recursive: true })
await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { handleLedger } from './worker/ledger.js'
    const assets = ${JSON.stringify(assets)}
    export default {
      fetch(request, env) {
        const path = new URL(request.url).pathname
        if (path.startsWith('/api/')) return handleLedger(request, env.DB)
        if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
        const asset = assets[path === '/' ? '/index.html' : path]
        if (!Array.isArray(asset)) return new Response('Not found', { status: 404 })
        const [type, base64] = asset
        const body = request.method === 'HEAD' ? null : Uint8Array.from(atob(base64), char => char.charCodeAt(0))
        return new Response(body, { headers: {
          'content-type': type, 'x-content-type-options': 'nosniff',
          'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        } })
      },
    }
  ` },
  outfile: join(dist, 'server/index.js'),
  bundle: true, format: 'esm', platform: 'browser', minify: true,
})
