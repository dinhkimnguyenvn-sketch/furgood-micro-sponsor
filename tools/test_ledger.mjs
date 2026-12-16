import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { handleLedger } from '../worker/ledger.js'

const sqlite = new DatabaseSync(':memory:')
sqlite.exec(readFileSync(new URL('../drizzle/0000_furgood_ledger.sql', import.meta.url), 'utf8'))
sqlite.exec(`INSERT INTO sponsorships VALUES ('legacy', 'olive', 'vet', 'Wellness check-up', 10, 1, 'GrabPay', '2000-01-01', 'test')`)
sqlite.exec(readFileSync(new URL('../drizzle/0001_furgood_full_items.sql', import.meta.url), 'utf8'))
sqlite.exec(readFileSync(new URL('../drizzle/0002_furgood_item_totals.sql', import.meta.url), 'utf8'))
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

const read = () => handleLedger(new Request(endpoint), db)
const requestFor = changes => ({ ...details, requestId: crypto.randomUUID(), ...changes })
assert.equal((await post({ ...details, expectedAmount: 1 })).status, 409)
assert.equal((await post(details, '192.0.2.1', 'https://other.example')).status, 403)
const migratedRead = await read()
assert.match(migratedRead.headers.get('cache-control'), /max-age=3/)
assert.deepEqual(await migratedRead.json(), { totals: { olive: 10 }, items: { olive: { vet: 10 } } })

const original = await post(details)
assert.equal(original.status, 201)
assert.equal(original.headers.get('cache-control'), 'no-store')
const recorded = await original.json()
assert.deepEqual([recorded.receipt.amount, recorded.receipt.partial, recorded.items.max.vet], [10, true, 10])
assert.equal((await post({ ...details, funding: 'full' })).status, 409)
assert.equal((await post({ ...details, method: 'Bank card' })).status, 409)
const repeats = await Promise.all(Array.from({ length: 100 }, () => post(details)))
for (const repeat of repeats) {
  assert.equal(repeat.status, 200)
  assert.equal((await repeat.json()).receipt.id, recorded.receipt.id)
}

const attempts = await Promise.all(Array.from({ length: 100 }, (_, index) =>
  post(requestFor({}), '192.0.2.' + (index + 2))))
assert.equal(attempts.filter(response => response.status === 201).length, 4)
const rejected = attempts.filter(response => response.status === 409)
assert.equal(rejected.length, 96)
for (const response of rejected) assert.equal((await response.json()).error, 'item')
assert.equal((await (await read()).json()).items.max.vet, 50)

const newKey = requestFor({ petId: 'luna', expectedAmount: 40, funding: 'full' })
const newKeyRaces = await Promise.all(Array.from({ length: 100 }, () => post(newKey, '198.51.100.10')))
assert.equal(newKeyRaces.filter(response => response.status === 201).length, 1)
assert.equal(newKeyRaces.filter(response => response.status === 200).length, 99)
const raceReceipts = await Promise.all(newKeyRaces.map(async response => (await response.json()).receipt.id))
assert.equal(new Set(raceReceipts).size, 1)

const remainingFull = requestFor({ petId: 'olive', expectedAmount: 25, funding: 'full' })
assert.equal((await post({ ...remainingFull, expectedAmount: 35 })).status, 409)
assert.equal((await post(remainingFull)).status, 201)
assert.equal((await post(remainingFull)).status, 200)
assert.equal((await (await read()).json()).items.olive.vet, 35)

const food = { itemId: 'food', expectedAmount: 10 }
for (let n = 0; n < 10; n++) assert.equal((await post(requestFor({ ...food, petId: 'pepper' }), '203.0.113.1')).status, 201)
assert.equal((await post(requestFor({ ...food, petId: 'pepper' }), '203.0.113.1')).status, 429)
for (let n = 0; n < 6; n++) assert.equal((await post(requestFor(food), '203.0.113.2')).status, 201)
const campaignRace = await Promise.all([
  post(requestFor({ ...food, expectedAmount: 5 }), '203.0.113.2'),
  post(requestFor({ ...food, expectedAmount: 5 }), '203.0.113.3'),
])
assert.deepEqual(campaignRace.map(response => response.status).sort(), [201, 409])
assert.deepEqual(await (await read()).json(), {
  totals: { luna: 40, max: 115, olive: 35, pepper: 100 },
  items: { luna: { vet: 40 }, max: { food: 65, vet: 50 }, olive: { vet: 35 }, pepper: { food: 100 } },
})
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sponsorships WHERE request_id = ?').get(newKey.requestId).n, 1)
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sponsorships WHERE pet_id = ? AND item_id = ?').get('max', 'vet').n, 5)
console.log('100 concurrent shares: 4 accepted after the initial share, 96 rejected at RM50.')
console.log('100 concurrent identical posts: 1 write and 99 replays with the same receipt.')
console.log('Verified 100 additional retries, migrated balances, full remainder, campaign cap and rate limit.')
