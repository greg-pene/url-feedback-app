const express = require('express')
const cors = require('cors')
const http = require('http')
const crypto = require('crypto')
const path = require('path')
const fs = require('fs')
const { WebSocketServer } = require('ws')

const app = express()
app.use(cors())
app.use(express.json({ limit: '1mb' }))

const PORT = process.env.PORT ? Number(process.env.PORT) : 3001
const WS_DECISION_TIMEOUT_MS = process.env.WS_DECISION_TIMEOUT_MS
  ? Number(process.env.WS_DECISION_TIMEOUT_MS)
  : 30_000

const httpServer = http.createServer(app)
const wss = new WebSocketServer({ server: httpServer })

// Connected UI clients.
const uiClients = new Set()

// FIFO of incoming HTTP requests waiting for a UI decision.
const queue = []

// Currently active request (only one decision can be taken at a time).
let active = null
// active: { id, url, resolve, resolved: boolean, timeoutHandle }

function broadcast(payload) {
  const message = JSON.stringify(payload)
  for (const ws of uiClients) {
    if (ws.readyState === 1 /* WebSocket.OPEN */) {
      ws.send(message)
    }
  }
}

function sendActiveToUi() {
  if (!active) return
  broadcast({ type: 'REQUEST', id: active.id, url: active.url })
}

function resolveActive(result) {
  if (!active || active.resolved) return
  active.resolved = true
  clearTimeout(active.timeoutHandle)

  const { id, resolve } = active
  const response = { decision: result.decision, reason: result.reason }
  resolve(response)
  broadcast({ type: 'ACK', id, decision: result.decision, reason: result.reason })

  active = null
  activateNextIfIdle()
}

function activateNextIfIdle() {
  if (active) return
  const next = queue.shift()
  if (!next) return

  active = next
  active.resolved = false

  const requestId = active.id
  active.timeoutHandle = setTimeout(() => {
    if (active && active.id === requestId && !active.resolved) {
      resolveActive({ decision: 'unknown', reason: 'timeout' })
    }
  }, WS_DECISION_TIMEOUT_MS)

  // If no UI is connected yet, the request will still be active and will be sent
  // immediately when a UI client connects.
  sendActiveToUi()
}

wss.on('connection', (ws) => {
  uiClients.add(ws)

  ws.on('close', () => {
    uiClients.delete(ws)
  })

  ws.on('message', (raw) => {
    let msg
    try {
      msg = JSON.parse(raw.toString('utf8'))
    } catch {
      return
    }

    if (!msg || msg.type !== 'DECISION') return
    if (!active || typeof msg.id !== 'string' || msg.id !== active.id) return

    const decision = msg.decision
    if (decision !== 'positive' && decision !== 'negative' && decision !== 'unknown') return

    resolveActive({ decision })
  })

  // Send currently active request to newly connected UI.
  if (active) {
    ws.send(JSON.stringify({ type: 'REQUEST', id: active.id, url: active.url }))
  }
})

app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

// Incoming API call:
// POST /api/evaluate
// JSON body: { "url": "https://example.com/..." }
// Returns: { id, decision: 'positive'|'negative'|'unknown', reason? }
app.post('/api/evaluate', async (req, res) => {
  const url = req.body?.url
  if (typeof url !== 'string' || !url.trim()) {
    return res.status(400).json({ error: 'Expected JSON body { url: string }' })
  }

  const id = crypto.randomUUID()

  const result = await new Promise((resolve) => {
    queue.push({ id, url, resolve })
    activateNextIfIdle()
  })

  res.json({ id, ...result })
})

// Production: serve built React UI from the same origin (API + WebSocket + UI).
const clientDist = path.join(__dirname, '../client/dist')
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist))
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'))
  })
} else {
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' })
  })
}

const host = process.env.HOST || '0.0.0.0'
httpServer.listen(PORT, host, () => {
  // eslint-disable-next-line no-console
  console.log(`Server listening on http://${host}:${PORT}`)
  // eslint-disable-next-line no-console
  console.log(`WebSocket ready on the same host/port`)
})

