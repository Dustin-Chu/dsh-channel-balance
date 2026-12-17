import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir, tmpdir } from 'node:os'

export const inject = ['webServer']

/* ------------------------------------------------------------------ *
 * Part 1 — standalone Loomy credits (unchanged behaviour).
 * Reads the signed-in Loomy key only in the host, never sends it to the
 * browser, and exposes it on /__loomy__/balance.
 * ------------------------------------------------------------------ */
const LOOMY_API = 'https://loomyad.xunfei.cn/api/v1/points/records?pageNo=1&pageSize=1&recordType=all'
const LOOMY_ROUTE = '/__loomy__/balance'
const CACHE_TTL_MS = 30_000

const isHex32 = (v) => typeof v === 'string' && /^[0-9a-fA-F]{32}$/.test(v)

function home() {
  try { return homedir() } catch { return '' }
}

function astrbotCandidates() {
  const h = home()
  return [
    'D:/dafeiyu/astrbot/data/cmd_config.json',
    h ? join(h, 'dafeiyu', 'astrbot', 'data', 'cmd_config.json') : '',
    h ? join(h, 'AppData', 'Roaming', 'Loomy', 'auth-session.json') : '',
    h ? join(h, 'AppData', 'Local', 'loomy', 'auth-session.json') : '',
    h ? join(h, 'AppData', 'Local', 'Loomy', 'auth-session.json') : '',
  ].filter(Boolean)
}

function findKey(obj) {
  if (!obj || typeof obj !== 'object') return null
  if (Array.isArray(obj)) {
    for (const v of obj) { const k = findKey(v); if (k) return k }
    return null
  }
  if (isHex32(obj.session)) return obj.session
  if (isHex32(obj.key)) return obj.key
  if (Array.isArray(obj.key) && isHex32(obj.key[0])) return obj.key[0]
  let mentionsLoomy = false
  try { mentionsLoomy = JSON.stringify(obj).includes('loomyad.xunfei.cn') } catch {}
  if (mentionsLoomy) {
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'key' || k === 'api_key' || k === 'apiKey' || k === 'token') {
        if (isHex32(v)) return v
        if (Array.isArray(v) && isHex32(v[0])) return v[0]
      }
    }
  }
  for (const v of Object.values(obj)) { const k = findKey(v); if (k) return k }
  return null
}

async function readJsonLoose(path) {
  const raw = await readFile(path, 'utf8')
  return JSON.parse(raw.replace(/^\uFEFF/, ''))
}

async function resolveLoomyKey() {
  const envKey = process.env.LOOMY_KEY
  if (isHex32(envKey)) return { key: envKey, source: 'env:LOOMY_KEY' }
  const envFile = process.env.LOOMY_AUTH_SESSION_FILE
  if (envFile) {
    try { const k = findKey(await readJsonLoose(envFile)); if (k) return { key: k, source: 'env:LOOMY_AUTH_SESSION_FILE' } } catch {}
  }
  for (const p of astrbotCandidates()) {
    try {
      const st = await stat(p)
      if (!st.isFile()) continue
      const k = findKey(await readJsonLoose(p))
      if (k) return { key: k, source: p }
    } catch {}
  }
  return null
}

async function fetchLoomyBalance(key) {
  const res = await fetch(LOOMY_API, {
    headers: { token: key, 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`upstream HTTP ${res.status}`)
  const body = await res.json()
  if (body && body.code !== '000000') throw new Error(`upstream ${body.code}: ${body.desc || ''}`)
  const d = body?.data || {}
  return {
    available: d.availableBalance ?? null,
    daily: d.dailyBalance ?? null,
    balance: d.balance ?? null,
  }
}

let loomyCache = { at: 0, payload: null }

/* ------------------------------------------------------------------ *
 * Part 2 — Our Free Model channel credits via kernel RPC.
 *
 * OFM locks its management surface behind browser auth. A plugin in the
 * same process may call it by handing the shared owner Peer to the kernel's
 * shared fetch handler and posting the `channel-pack` RPC envelope. This is
 * the same, proven path the community balance plugin uses; kept inline here
 * so this badge stays self-contained and needs no second plugin installed.
 * ------------------------------------------------------------------ */
const OFM_ROUTE = '/__ofm__/balance'

// ids/names/units mirrored verbatim from OFM's channel grid.
const OFM_CHANNELS = Object.freeze([
  { id: 'lobsterai', name: 'LobsterAI', unit: 'credits' },
  { id: 'qoder', name: 'Qoder', unit: 'credits' },
  { id: 'qodercn', name: 'Qoder 中国版', unit: 'credits' },
  { id: 'trae', name: 'TRAE', unit: 'credits' },
  { id: 'cline', name: 'Cline', unit: 'dollars' },
  { id: 'loomy', name: 'Loomy', unit: 'credits' },
  { id: 'raccoon', name: 'Raccoon', unit: 'credits' },
  { id: 'minimax', name: 'MiniMax Code', unit: 'credits' },
  { id: 'zcode', name: 'ZCode', unit: 'tokens' },
  { id: 'gemini', name: 'Gemini', unit: 'quota' },
])
const CHANNEL_IDS = OFM_CHANNELS.map((c) => c.id)
const OFM_TIMEOUT_MS = 20_000

function readConnection(ctx) {
  try { const v = typeof ctx.get === 'function' ? ctx.get('connection') : undefined; if (v !== undefined && v !== null) return v } catch {}
  try { return ctx.connection ?? undefined } catch { return undefined }
}

function ownerPeer(connection) {
  if (connection === null || connection === undefined) return undefined
  const peer = connection.browserPeer ?? connection.operator
  return peer === undefined || peer === null ? undefined : peer
}

function rpcId() {
  return `ofm-bal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

async function callPack(ctx, method, payload, signal) {
  const connection = readConnection(ctx)
  if (connection === null || connection === undefined) throw new Error('connection service unavailable')
  const handler = typeof connection.createSharedFetchHandler === 'function'
    ? connection.createSharedFetchHandler('/api') : undefined
  if (handler === undefined || typeof handler.fetch !== 'function') throw new Error('no shared fetch handler')
  const peer = ownerPeer(connection)
  if (peer === undefined) throw new Error('no owner peer (browserPeer/operator)')

  const envelope = {
    type: 'client-request',
    rpcId: rpcId(),
    method: 'channel-pack',
    payload: { method, payload },
  }
  const request = new Request('http://127.0.0.1/api/channel-pack', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(envelope),
    signal,
  })
  const response = await handler.fetch(request, peer)
  if (!response.ok) throw new Error(`channel-pack refused (HTTP ${response.status})`)
  const text = await response.text()
  let body
  try { body = JSON.parse(text) } catch { throw new Error('channel-pack answered non-JSON') }
  const result = body?.result ?? body
  if (result?.ok !== true) throw new Error(result?.error?.message ?? 'channel-pack refused')
  return result
}

function balanceTotal(balance) {
  if (typeof balance === 'number' && Number.isFinite(balance)) return balance
  if (balance !== null && typeof balance === 'object' && Number.isFinite(balance.total)) return balance.total
  return null
}

function fmtAmount(value) {
  if (!Number.isFinite(value)) return ''
  const whole = Math.round(value)
  if (Math.abs(whole) >= 1_000_000) return `${(whole / 1_000_000).toFixed(whole >= 10_000_000 ? 0 : 1)}M`
  if (Math.abs(whole) >= 1000) return `${(whole / 1000).toFixed(whole >= 10_000 ? 0 : 1)}K`
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

function blankRow(id, meta, state, extra = {}) {
  return { id, name: meta.name, unit: meta.unit, state, amount: '', exact: '', accounts: 0, loggedIn: false, ...extra }
}

async function fetchOfm(ctx) {
  // Discovery: one cheap call tells us which channels have accounts.
  const discovery = new AbortController()
  const dt = setTimeout(() => discovery.abort(), OFM_TIMEOUT_MS)
  let status
  try {
    status = await callPack(ctx, 'provider.status', { providers: [...CHANNEL_IDS] }, discovery.signal)
  } finally { clearTimeout(dt) }
  const statuses = status?.value?.statuses ?? {}
  const loggedIn = new Set()
  for (const [provider, info] of Object.entries(statuses)) {
    if (typeof info?.accounts?.total === 'number' && info.accounts.total > 0) loggedIn.add(provider)
  }

  const rows = await Promise.all(OFM_CHANNELS.map(async (meta) => {
    const id = meta.id
    if (!loggedIn.has(id)) return blankRow(id, meta, 'empty')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), OFM_TIMEOUT_MS)
    try {
      const reply = await callPack(ctx, 'credits.balances', { provider: id }, controller.signal)
      const accounts = Array.isArray(reply?.value?.accounts) ? reply.value.accounts : []
      const values = accounts.map((a) => balanceTotal(a?.balance)).filter((v) => v !== null)
      if (values.length === 0) return blankRow(id, meta, 'unknown', { loggedIn: true, reason: '余额未返回' })
      const total = values.reduce((s, v) => s + v, 0)
      return {
        ...blankRow(id, meta, 'ok', { loggedIn: true }),
        value: total,
        amount: fmtAmount(total),
        exact: total.toFixed(2),
        accounts: accounts.length,
      }
    } catch (err) {
      return blankRow(id, meta, 'failed', { loggedIn: true, reason: String(err?.message || err) })
    } finally { clearTimeout(timer) }
  }))

  return { ok: true, channels: rows, polledAt: Date.now() }
}

let ofmCache = { at: 0, payload: null }

/* ------------------------------------------------------------------ */
export function apply(ctx) {
  const disposeLoomy = ctx.webServer.register({
    kind: 'exact',
    path: LOOMY_ROUTE,
    auth: 'anonymous',
    resource: async () => {
      const now = Date.now()
      if (loomyCache.payload && now - loomyCache.at < CACHE_TTL_MS) {
        return json({ ...loomyCache.payload, cached: true })
      }
      const found = await resolveLoomyKey()
      if (!found) return json({ ok: false, error: 'no-loomy-key' })
      try {
        const nums = await fetchLoomyBalance(found.key)
        loomyCache = { at: Date.now(), payload: { ok: true, ...nums, source: found.source, cached: false } }
        return json(loomyCache.payload)
      } catch (err) {
        if (loomyCache.payload) return json({ ...loomyCache.payload, cached: true, stale: true })
        return json({ ok: false, error: String(err?.message || err) })
      }
    },
  })
  ctx.effect(() => disposeLoomy)

  const disposeOfm = ctx.webServer.register({
    kind: 'exact',
    path: OFM_ROUTE,
    auth: 'anonymous',
    resource: async () => {
      const now = Date.now()
      if (ofmCache.payload && now - ofmCache.at < CACHE_TTL_MS) {
        return json({ ...ofmCache.payload, cached: true })
      }
      try {
        const payload = await fetchOfm(ctx)
        ofmCache = { at: Date.now(), payload: { ...payload, cached: false } }
        return json(ofmCache.payload)
      } catch (err) {
        if (ofmCache.payload) return json({ ...ofmCache.payload, cached: true, stale: true })
        return json({ ok: false, error: String(err?.message || err) })
      }
    },
  })
  ctx.effect(() => disposeOfm)
}

function json(obj) {
  return new Response(JSON.stringify(obj), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}
