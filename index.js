/**
 * dsh-ru-tools host side.
 *
 * Small helper routes for the composer toolbox. No API keys: the spelling
 * check proxies the free Yandex Speller service and keeps a short-lived
 * in-memory cache so repeated checks do not hammer it.
 *
 * Routes:
 *   GET /ru-tools/health                      -> { ok: true }
 *   GET /ru-tools/spell?text=<urlencoded>&lang=ru
 *        -> { errors: [{ word, pos, len, suggestions: string[] }] }
 */
const SPELL_ENDPOINT = 'https://speller.yandex.net/services/spellservice.json/checkText'
const MAX_TEXT = 6000
const CACHE_TTL_MS = 10 * 60 * 1000
const CACHE_MAX = 200

export const name = 'ru-tools'

export const inject = ['webServer']

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload)
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(body)
}

function readQuery(url) {
  const query = url.includes('?') ? url.slice(url.indexOf('?') + 1) : ''
  return new URLSearchParams(query)
}

async function checkSpelling(text, lang) {
  const url = `${SPELL_ENDPOINT}?${new URLSearchParams({ text, lang, options: '30' })}`
  const result = await fetch(url, {
    signal: AbortSignal.timeout(9000),
    headers: { accept: 'application/json' },
  })
  if (!result.ok) throw new Error(`speller responded ${result.status}`)
  const payload = await result.json()
  if (!Array.isArray(payload)) throw new Error('unexpected speller payload')
  return payload.map((item) => ({
    word: String(item?.word ?? ''),
    pos: Number(item?.pos ?? 0),
    len: Number(item?.len ?? 0),
    suggestions: Array.isArray(item?.s) ? item.s.map(String) : [],
  }))
}

export function apply(ctx) {
  const cache = new Map()

  const remember = (key, value) => {
    if (cache.size >= CACHE_MAX) {
      const oldest = cache.keys().next().value
      if (oldest !== undefined) cache.delete(oldest)
    }
    cache.set(key, { value, at: Date.now() })
  }

  const healthRoute = ctx.webServer.register({
    kind: 'exact',
    path: '/ru-tools/health',
    handler: (request, response) => {
      sendJson(response, 200, { ok: true, name })
    },
  })
  ctx.effect(() => healthRoute)

  const spellRoute = ctx.webServer.register({
    kind: 'exact',
    path: '/ru-tools/spell',
    handler: async (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'method not allowed' })
        return
      }
      const query = readQuery(request.url ?? '')
      const text = (query.get('text') ?? '').trim()
      const lang = (query.get('lang') ?? 'ru') === 'en' ? 'en' : 'ru'
      if (!text) {
        sendJson(response, 200, { errors: [] })
        return
      }
      if (text.length > MAX_TEXT) {
        sendJson(response, 413, { error: `text longer than ${MAX_TEXT} characters` })
        return
      }
      const key = `${lang}::${text}`
      const hit = cache.get(key)
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
        sendJson(response, 200, { errors: hit.value })
        return
      }
      try {
        const errors = await checkSpelling(text, lang)
        remember(key, errors)
        sendJson(response, 200, { errors })
      } catch (error) {
        sendJson(response, 502, { error: String(error?.message ?? error) })
      }
    },
  })
  ctx.effect(() => spellRoute)
}
