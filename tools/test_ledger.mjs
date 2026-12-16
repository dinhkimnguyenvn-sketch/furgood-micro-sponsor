import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { handleLedger } from '../worker/ledger.js'

const sqlite = new DatabaseSync(':memory:')
sqlite.exec(readFileSync(new URL('../drizzle/0000_furgood_ledger.sql', import.meta.url), 'utf8'))
sqlite.exec(`INSERT INTO sponsorships VALUES ('legacy', 'olive', 'vet', 'Wellness check-up', 10, 1, 'GrabPay', '2000-01-01', 'test')`)
sqlite.exec(readFileSync(new URL('../drizzle/0001_furgood_full_items.sql', import.meta.url), 'utf8'))
const db = {
  prepare(sql) {
    const statement = sqlite.prepare(sql)
    const query = (...params) => ({
      async first(column) {
        const row = statement.get(...params) ?? null
        return column ? row?.[column] ?? null : row
      },
      async all() { return { results: statement.all(...params) } },
      async run() { return statement.run(...params) },
    })
    return { ...query(), bind: query }
  },
}
const origin = 'https://demo.example'
const endpoint = origin + '/api/ledger'
const post = (data, ip = '192.0.2.1', suppliedOrigin = origin) =>
  handleLedger(new Request(endpoint, {
    method: 'POST',
    headers: { origin: suppliedOrigin, 'content-type': 'application/json', 'CF-Connecting-IP': ip },
    body: JSON.stringify(data),
  }), db)
const details = { requestId: crypto.randomUUID(), petId: 'max', itemId: 'vet', expectedAmount: 10, method: 'GrabPay' }

assert.equal((await post({ ...details, expectedAmount: 1 })).status, 409)
assert.equal((await post({ ...details, expectedAmount: 50 })).status, 409)
assert.equal((await post(details, '192.0.2.1', 'https://other.example')).status, 403)
const first = await post(details)
assert.equal(first.status, 201)
const recorded = await first.json()
assert.equal(recorded.receipt.amount, 10)
assert.equal(recorded.receipt.partial, true)
assert.equal(recorded.totals.max, 10)
const repeats = await Promise.all([post(details), post(details)])
for (const result of repeats) {
  assert.equal(result.status, 200)
  assert.equal((await result.json()).receipt.id, recorded.receipt.id)
}
assert.equal((await post({ ...details, method: 'Bank card' })).status, 409)
for (let n = 1; n < 10; n++) assert.equal((await post({ ...details, requestId: crypto.randomUUID() })).status, 201)
assert.equal((await post({ ...details, requestId: crypto.randomUUID() })).status, 429)
assert.equal((await post({ ...details, requestId: crypto.randomUUID() }, '192.0.2.2')).status, 201)
const race = await Promise.all([
  post({ ...details, requestId: crypto.randomUUID(), expectedAmount: 5 }, '192.0.2.2'),
  post({ ...details, requestId: crypto.randomUUID(), expectedAmount: 5 }, '192.0.2.3'),
])
assert.deepEqual(race.map(result => result.status).sort(), [201, 409])
const fromAnotherClient = await handleLedger(new Request(endpoint), db)
assert.deepEqual(await fromAnotherClient.json(), { totals: { max: 115, olive: 10 } })
const full = { ...details, requestId: crypto.randomUUID(), petId: 'luna', expectedAmount: 40, funding: 'full' }
const fullResult = await post(full, '192.0.2.4')
assert.equal(fullResult.status, 201)
const { receipt, totals } = await fullResult.json()
assert.equal(receipt.amount, 40)
assert.equal(receipt.partial, false)
assert.equal(totals.luna, 40)
assert.equal((await post(full, '192.0.2.4')).status, 200)
assert.equal((await post({ ...full, requestId: crypto.randomUUID(), expectedAmount: 39 }, '192.0.2.4')).status, 409)
const concurrentFull = { ...details, itemId: 'vet', funding: 'full', petId: 'olive', expectedAmount: 35 }
const pair = await Promise.all([
  post({ ...concurrentFull, requestId: crypto.randomUUID() }, '192.0.2.4'),
  post({ ...concurrentFull, requestId: crypto.randomUUID() }, '192.0.2.5'),
])
assert.deepEqual(pair.map(result => result.status).sort(), [201, 409])
assert.equal((await post({ ...concurrentFull, requestId: crypto.randomUUID() }, '192.0.2.5')).status, 409)
console.log('Verified legacy balance preservation, full-item and split pricing, idempotency, rate limiting, and campaign caps.')
