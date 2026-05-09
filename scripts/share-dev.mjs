import { spawn } from 'node:child_process'
import process from 'node:process'
import localtunnel from 'localtunnel'

const args = process.argv.slice(2)

function readFlag(name, fallback = undefined) {
  const index = args.indexOf(name)
  if (index === -1) return fallback
  return args[index + 1] ?? fallback
}

function hasFlag(name) {
  return args.includes(name)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForServer(url, timeoutMs = 60_000) {
  const startedAt = Date.now()

  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url, { method: 'HEAD' })
      if (response.ok) {
        return
      }
    } catch {
      // Keep polling until the server is ready or the timeout expires.
    }

    await sleep(1_000)
  }

  throw new Error(`Timed out waiting for TALY dev server at ${url}`)
}

const usingExistingServer = hasFlag('--existing')
const sharePort = Number(
  readFlag(
    '--port',
    process.env.TALY_SHARE_PORT || (usingExistingServer ? '5173' : '5174')
  )
)
const appHost = readFlag('--host', process.env.TALY_SHARE_APP_HOST || '0.0.0.0')
const requestedSubdomain = readFlag('--subdomain', process.env.TALY_SHARE_SUBDOMAIN || '')
const tunnelHost = readFlag(
  '--tunnel-host',
  process.env.TALY_SHARE_TUNNEL_HOST || 'https://localtunnel.me'
)
const localUrl = `http://127.0.0.1:${sharePort}`

let devServerProcess = null
let tunnel = null
let isCleaningUp = false

async function cleanup(exitCode = 0) {
  if (isCleaningUp) return
  isCleaningUp = true

  if (tunnel) {
    try {
      tunnel.close()
    } catch {
      // Ignore close errors during shutdown.
    }
  }

  if (devServerProcess && !devServerProcess.killed) {
    devServerProcess.kill('SIGTERM')
  }

  process.exit(exitCode)
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    console.log('\nStopping TALY share tunnel...')
    void cleanup(0)
  })
}

process.on('uncaughtException', (error) => {
  console.error('\nTALY share workflow crashed.')
  console.error(error)
  void cleanup(1)
})

process.on('unhandledRejection', (error) => {
  console.error('\nTALY share workflow hit an unhandled rejection.')
  console.error(error)
  void cleanup(1)
})

function startDevServer() {
  console.log(`Starting TALY dev server on ${localUrl}...`)

  devServerProcess = spawn(
    'npm',
    ['run', 'dev', '--', '--host', appHost, '--port', String(sharePort)],
    {
      stdio: 'inherit',
      shell: false,
    }
  )

  devServerProcess.on('exit', (code) => {
    if (!isCleaningUp) {
      console.error(`\nTALY dev server exited unexpectedly with code ${code ?? 'unknown'}.`)
      void cleanup(code ?? 1)
    }
  })
}

async function openTunnel() {
  if (requestedSubdomain) {
    try {
      return await localtunnel({
        port: sharePort,
        host: tunnelHost,
        subdomain: requestedSubdomain,
      })
    } catch (error) {
      console.warn(
        `Requested subdomain "${requestedSubdomain}" was unavailable. Falling back to a random TALY share URL.`
      )
      console.warn(error?.message || error)
    }
  }

  return localtunnel({
    port: sharePort,
    host: tunnelHost,
  })
}

async function main() {
  if (!usingExistingServer) {
    startDevServer()
  } else {
    console.log(`Using existing TALY server on ${localUrl}...`)
  }

  await waitForServer(localUrl)

  console.log('Opening TALY public tunnel...')
  tunnel = await openTunnel()

  console.log('\nTALY share link ready:')
  console.log(tunnel.url)
  console.log(`Local server: ${localUrl}`)

  if (requestedSubdomain && tunnel.url && !tunnel.url.includes(requestedSubdomain)) {
    console.log(`Requested subdomain: ${requestedSubdomain}`)
  }

  console.log('\nTips:')
  console.log('- Reuse a preferred URL when available: TALY_SHARE_SUBDOMAIN=my-taly-demo npm run share')
  console.log('- Tunnel your current 5173 server instead: npm run share:existing')
  console.log('- Press Ctrl+C to stop the tunnel.')

  await new Promise(() => {})
}

await main()
