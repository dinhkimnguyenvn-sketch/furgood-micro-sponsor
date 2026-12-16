import pets from '../src/pets.json' with { type: 'json' }

const catalog = new Map(pets.map(pet => [pet.id, pet]))
const methods = new Set(["Touch ’n Go eWallet", 'GrabPay', 'Bank card', 'PayPal Sandbox'])
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const encoder = new TextEncoder()
const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }

function reply(data, status = 200, cache = headers['cache-control']) {
  return Response.json(data, { status, headers: { ...headers, 'cache-control': cache } })
}

async function balances(db) {
  const { results } = await db.prepare('SELECT pet_id, item_id, raised FROM sponsorship_item_totals').all()
  const totals = Object.create(null)
  const items = Object.create(null)
  for (const row of results) {
    totals[row.pet_id] = (totals[row.pet_id] ?? 0) + row.raised
    items[row.pet_id] ??= Object.create(null)
    items[row.pet_id][row.item_id] = row.raised
  }
  return { totals, items }
}

async function abuseKey(db, request, timestamp) {
  const address = request.headers.get('CF-Connecting-IP')
  if (!address) return 'no-edge-address'
  let stored = await db.prepare('SELECT secret FROM ledger_config WHERE id = 1').first('secret')
  if (!stored) {
    await db.prepare('INSERT OR IGNORE INTO ledger_config VALUES (1, lower(hex(randomblob(32))) )').run()
    stored = await db.prepare('SELECT secret FROM ledger_config WHERE id = 1').first('secret')
  }
  const key = await crypto.subtle.importKey('raw', encoder.encode(stored), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(timestamp.slice(0, 10) + '|' + address))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function receipt(row, pet) {
  return {
    id: 'FG-' + row.request_id.toUpperCase(), petId: pet.id, petName: pet.name, itemId: row.item_id,
    item: row.item_title, partial: Boolean(row.partial), amount: row.amount + row.extra_amount,
    shelter: pet.shelter, method: row.method, date: row.created_at,
  }
}

export async function handleLedger(request, db) {
  const url = new URL(request.url)
  if (url.pathname !== '/api/ledger') return reply({ error: 'not_found' }, 404)
  if (!db) return reply({ error: 'unavailable' }, 503)
  try {
    if (request.method === 'GET') return reply(await balances(db), 200, 'public, max-age=3')
    if (request.method !== 'POST') return reply({ error: 'method' }, 405)
    if (request.headers.get('origin') !== url.origin) return reply({ error: 'origin' }, 403)
    if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({ error: 'invalid' }, 415)
    if (!request.body || Number(request.headers.get('content-length')) > 2048) return reply({ error: 'invalid' }, 413)
    const reader = request.body.getReader()
    const decoder = new TextDecoder()
    let bytes = 0
    let body = ''
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      bytes += chunk.value.byteLength
      if (bytes > 2048) {
        await reader.cancel()
        return reply({ error: 'invalid' }, 413)
      }
      body += decoder.decode(chunk.value, { stream: true })
    }
    body += decoder.decode()
    let input
    try { input = JSON.parse(body) } catch { return reply({ error: 'invalid' }, 400) }
    if (!input || typeof input !== 'object') return reply({ error: 'invalid' }, 400)
    const { requestId, petId, itemId, expectedAmount, method, funding = 'share' } = input
    const pet = catalog.get(petId)
    if (typeof requestId !== 'string' || !uuid.test(requestId) || !pet || !methods.has(method)
        || !['share', 'full'].includes(funding)
        || !Number.isInteger(expectedAmount) || expectedAmount < 1) return reply({ error: 'invalid' }, 400)
    const key = requestId.toLowerCase()
    const item = pet.basket.find(option => option.id === itemId)
    const load = () => db.prepare('SELECT * FROM sponsorships WHERE request_id = ?').bind(key).first()
    const existing = await load()
    const matching = row => row.pet_id === petId && row.item_id === itemId && row.method === method
      && row.amount + row.extra_amount === expectedAmount && (row.funding === null || row.funding === funding)
    if (existing) return matching(existing)
      ? reply({ receipt: receipt(existing, pet), ...await balances(db) })
      : reply({ error: 'conflict' }, 409)
    if (!item) return reply({ error: 'invalid' }, 400)

    const cap = pet.goal - pet.raised
    const timestamp = new Date().toISOString()
    const client = await abuseKey(db, request, timestamp)
    const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    const inserted = await db.prepare(`
      WITH remaining AS (
        SELECT ? - COALESCE(SUM(raised), 0) AS campaign,
          ? - COALESCE(SUM(CASE WHEN item_id = ? THEN raised ELSE 0 END), 0) AS care_item
        FROM sponsorship_item_totals WHERE pet_id = ?
      )
      INSERT INTO sponsorships (request_id, pet_id, item_id, item_title, amount, extra_amount, partial, method, created_at, client_key, funding)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM remaining
      WHERE ? <= campaign AND ? = CASE WHEN ? = 'full' THEN care_item ELSE MIN(10, campaign, care_item) END
        AND (SELECT COUNT(*) FROM sponsorships WHERE client_key = ? AND created_at >= ?) < 10
      ON CONFLICT(request_id) DO NOTHING
      RETURNING *
    `).bind(cap, item.price, itemId, petId,
      key, petId, itemId, item.title, Math.min(expectedAmount, 10), Math.max(0, expectedAmount - 10),
      Number(funding === 'share' && expectedAmount < item.price), method, timestamp, client, funding,
      expectedAmount, expectedAmount, funding, client, cutoff).first()
    const row = inserted ?? await load()
    if (row) return matching(row)
      ? reply({ receipt: receipt(row, pet), ...await balances(db) }, inserted ? 201 : 200)
      : reply({ error: 'conflict' }, 409)
    const snapshot = await balances(db)
    const campaign = cap - (snapshot.totals[petId] ?? 0)
    const careItem = item.price - (snapshot.items[petId]?.[itemId] ?? 0)
    if (expectedAmount > campaign) return reply({ error: 'goal', ...snapshot }, 409)
    if (expectedAmount !== (funding === 'full' ? careItem : Math.min(10, campaign, careItem))) {
      return reply({ error: 'item', ...snapshot }, 409)
    }
    return reply({ error: 'rate', ...snapshot }, 429)
  } catch {
    return reply({ error: 'unavailable' }, 503)
  }
}
