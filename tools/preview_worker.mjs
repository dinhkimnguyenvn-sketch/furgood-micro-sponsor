import { readdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import worker from '../dist/server/index.js'

const db = new DatabaseSync(':memory:')
const migrations = new URL('../drizzle/', import.meta.url)
for (const filename of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
  db.exec(await readFile(new URL(filename, migrations), 'utf8'))
}

const DB = {
  prepare(sql) {
    const statement = db.prepare(sql)
    const bind = (...params) => ({
      async first(column) {
        const row = statement.get(...params) ?? null
        return column ? row?.[column] ?? null : row
      },
      async all() { return { results: statement.all(...params) } },
      async run() { return statement.run(...params) },
    })
    return { ...bind(), bind }
  },
}

const port = Number(process.argv[2] ?? 4182)
const origin = `http://127.0.0.1:${port}`
const server = createServer(async (incoming, outgoing) => {
  try {
    const headers = new Headers(incoming.headers)
    headers.set('CF-Connecting-IP', incoming.socket.remoteAddress)
    const body = ['GET', 'HEAD'].includes(incoming.method) ? {} : { body: Readable.toWeb(incoming), duplex: 'half' }
    const request = new Request(origin + incoming.url, { method: incoming.method, headers, ...body })
    const response = await worker.fetch(request, { DB })
    outgoing.writeHead(response.status, Object.fromEntries(response.headers))
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing)
    else outgoing.end()
  } catch (error) {
    console.error(error)
    outgoing.writeHead(500).end('Preview unavailable')
  }
})
server.listen(port, '127.0.0.1', () => console.log(`FurGood review: ${origin}/#dashboard`))
