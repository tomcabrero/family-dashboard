import { defineSecret } from 'firebase-functions/params'
import { onRequest } from 'firebase-functions/v2/https'

const appsScriptUrl = defineSecret('APPS_SCRIPT_URL')
const UPSTREAM_TIMEOUT_MS = 18_000
const SUCCESS_CACHE_CONTROL = 'public, max-age=300, s-maxage=900, stale-while-revalidate=300'

function isValidCalendarPayload(payload: unknown): boolean {
  if (Array.isArray(payload)) return true
  if (payload !== null && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    if (typeof record.error === 'string') return false
    return Array.isArray(record.events)
  }
  return false
}

export const calendarProxy = onRequest(
  {
    region: 'us-central1',
    secrets: [appsScriptUrl],
    cors: false,
  },
  async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.set('Allow', 'GET, HEAD')
      res.set('Cache-Control', 'no-store')
      res.status(405).json({ error: 'Method not allowed' })
      return
    }

    const targetUrl = appsScriptUrl.value().trim()
    if (!targetUrl) {
      res.set('Cache-Control', 'no-store')
      res.status(502).json({ error: 'Upstream calendar service unavailable' })
      return
    }

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)

    try {
      const upstreamRes = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })

      if (!upstreamRes.ok) {
        res.set('Cache-Control', 'no-store')
        res.status(502).json({ error: 'Upstream calendar service unavailable' })
        return
      }

      const payload: unknown = await upstreamRes.json()
      if (!isValidCalendarPayload(payload)) {
        res.set('Cache-Control', 'no-store')
        res.status(502).json({ error: 'Upstream calendar service unavailable' })
        return
      }

      res.set('Cache-Control', SUCCESS_CACHE_CONTROL)
      res.set('Content-Type', 'application/json; charset=utf-8')
      res.status(200).send(JSON.stringify(payload))
    } catch {
      res.set('Cache-Control', 'no-store')
      res.status(502).json({ error: 'Upstream calendar service unavailable' })
    } finally {
      clearTimeout(timeoutId)
    }
  },
)
