import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { resolve } from 'path'

function talyStudioRenderApiPlugin() {
  return {
    name: 'taly-studio-render-api',
    configureServer(server) {
      const formRoutes = {
        '/api/dmca': 'dmca',
        '/api/dmca-counter': 'dmca-counter',
        '/api/privacy': 'privacy',
        '/api/contact': 'contact',
        '/api/support': 'support',
        '/api/accessibility': 'accessibility',
        '/api/safety': 'safety',
      }

      Object.entries(formRoutes).forEach(([path, form]) => {
        server.middlewares.use(path, async (req, res) => {
          try {
            const requestUrl = new URL(req.url || '/', 'http://localhost')
            requestUrl.searchParams.set('form', form)
            req.url = `${requestUrl.pathname}${requestUrl.search}`
            req.query = {}
            const { default: handler } = await import('./api/forms.js')
            await handler(req, res)
          } catch (error) {
            if (!res.headersSent) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json; charset=utf-8')
            }
            res.end(JSON.stringify({ error: error?.message || 'Unable to submit this request right now.' }))
          }
        })
      })

      server.middlewares.use('/api/telemetry/events', async (req, res) => {
        try {
          req.query = {}
          const { default: handler } = await import('./api/telemetry/events.js')
          await handler(req, res)
        } catch (error) {
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
          }
          res.end(JSON.stringify({ error: error?.message || 'Unable to record telemetry right now.' }))
        }
      })

      server.middlewares.use('/api/economy/public-feed', async (req, res) => {
        try {
          const requestUrl = new URL(req.url || '/', 'http://localhost')
          requestUrl.searchParams.set('action', 'public_feed')
          req.url = `${requestUrl.pathname}${requestUrl.search}`
          req.query = {}
          const { default: handler } = await import('./api/economy-router.js')
          await handler(req, res)
        } catch (error) {
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
          }
          res.end(JSON.stringify({ error: error?.message || 'Unable to load public battles right now.' }))
        }
      })

      server.middlewares.use('/api/economy/public-profiles', async (req, res) => {
        try {
          const requestUrl = new URL(req.url || '/', 'http://localhost')
          requestUrl.searchParams.set('action', 'public_profiles')
          req.url = `${requestUrl.pathname}${requestUrl.search}`
          req.query = {}
          const { default: handler } = await import('./api/economy-router.js')
          await handler(req, res)
        } catch (error) {
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
          }
          res.end(JSON.stringify({ error: error?.message || 'Unable to load public profiles right now.' }))
        }
      })

      server.middlewares.use('/api/studio/render-mp4', async (req, res) => {
        try {
          req.query = {}
          const { default: handler } = await import('./api/studio/render-mp4.js')
          await handler(req, res)
        } catch (error) {
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
          }
          res.end(JSON.stringify({ error: error?.message || 'MP4 conversion failed.' }))
        }
      })
    },
  }
}

const tunnelAllowedHosts = [
  '.loca.lt',
  '.localtunnel.me',
  '.trycloudflare.com',
  ...String(process.env.TALY_DEV_ALLOWED_HOSTS || '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean)
]

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  server: {
    allowedHosts: tunnelAllowedHosts
  },
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        lite: resolve(__dirname, 'lite.html'),
        whatIsTaly: resolve(__dirname, 'what-is-taly.html'),
        talyApp: resolve(__dirname, 'taly-app.html'),
        talyVideoApp: resolve(__dirname, 'taly-video-app.html'),
        talyVotingApp: resolve(__dirname, 'taly-voting-app.html'),
      },
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return undefined
          }

          if (id.includes('/react') || id.includes('/react-dom') || id.includes('/scheduler')) {
            return 'react-vendor'
          }

          if (id.includes('@supabase')) {
            return 'supabase-vendor'
          }

          if (id.includes('@stripe')) {
            return 'stripe-vendor'
          }

          if (id.includes('lucide-react')) {
            return 'icons-vendor'
          }

          if (id.includes('framer-motion') || id.includes('@hello-pangea') || id.includes('recharts')) {
            return 'ui-vendor'
          }

          return 'vendor'
        },
      },
    },
  },
  plugins: [
    talyStudioRenderApiPlugin(),
    react(),
  ]
});
