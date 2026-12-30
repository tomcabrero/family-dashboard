import { type Plugin, defineConfig, loadEnv } from 'vite'

function calendarDevProxy(mode: string): Plugin {
  return {
    name: 'calendar-dev-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqUrl = req.url ?? ''
        const pathname = new URL(reqUrl, 'http://localhost').pathname
        if (pathname !== '/api/calendar') {
          next()
          return
        }

        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.statusCode = 405
          res.setHeader('Allow', 'GET, HEAD')
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(JSON.stringify({ error: 'Method not allowed' }))
          return
        }

        const env = loadEnv(mode, process.cwd(), '')
        const targetUrl = (env.APPS_SCRIPT_URL || env.VITE_API_URL || '').trim()

        if (!targetUrl) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(
            JSON.stringify({
              error: 'Missing APPS_SCRIPT_URL in .env.local',
            }),
          )
          return
        }

        try {
          const upstreamRes = await fetch(targetUrl, {
            method: 'GET',
            redirect: 'follow',
            headers: { Accept: 'application/json' },
          })
          const body = await upstreamRes.text()
          res.statusCode = upstreamRes.status
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(req.method === 'HEAD' ? undefined : body)
        } catch {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(
            JSON.stringify({
              error: 'Upstream calendar service unavailable',
            }),
          )
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  return {
    devtools: {
      // Remove this `apply` property to enable devtools for build as well
      apply: 'serve',
    },
    plugins: [calendarDevProxy(mode)],
  }
})
