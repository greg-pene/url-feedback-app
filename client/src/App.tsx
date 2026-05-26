import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

type Decision = 'positive' | 'negative' | 'unknown'

type RequestMessage = {
  type: 'REQUEST'
  id: string
  url: string
}

type AckMessage = {
  type: 'ACK'
  id: string
  decision: Decision
  reason?: string
}

type DecisionMessage = {
  type: 'DECISION'
  id: string
  decision: Decision
}

function defaultWsUrl(): string {
  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${protocol}//${window.location.host}`
  }
  return 'ws://localhost:3001'
}

export default function App() {
  const wsUrl = useMemo(() => {
    const fromEnv = import.meta.env.VITE_WS_URL
    if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv
    if (import.meta.env.DEV) return 'ws://localhost:3001'
    return defaultWsUrl()
  }, [])

  const wsRef = useRef<WebSocket | null>(null)
  const currentIdRef = useRef<string | null>(null)
  const sentDecisionForIdRef = useRef<string | null>(null)

  const [socketStatus, setSocketStatus] = useState<
    'connecting' | 'connected' | 'disconnected'
  >('connecting')
  const [current, setCurrent] = useState<{ id: string; url: string } | null>(null)
  const [decision, setDecision] = useState<Decision | null>(null)
  const [reason, setReason] = useState<string | null>(null)

  useEffect(() => {
    const ws = new WebSocket(wsUrl)
    wsRef.current = ws
    setSocketStatus('connecting')

    ws.onopen = () => setSocketStatus('connected')
    ws.onclose = () => setSocketStatus('disconnected')
    ws.onerror = () => setSocketStatus('disconnected')

    ws.onmessage = (event) => {
      let msg: unknown
      try {
        msg = JSON.parse(event.data)
      } catch {
        return
      }

      if (!msg || typeof msg !== 'object') return

      if ((msg as RequestMessage).type === 'REQUEST') {
        const m = msg as RequestMessage
        if (typeof m.id !== 'string' || typeof m.url !== 'string') return
        currentIdRef.current = m.id
        setCurrent({ id: m.id, url: m.url })
        setDecision(null)
        setReason(null)
        sentDecisionForIdRef.current = null
        return
      }

      if ((msg as AckMessage).type === 'ACK') {
        const m = msg as AckMessage
        if (typeof m.id !== 'string') return
        if (!currentIdRef.current || m.id !== currentIdRef.current) return
        setDecision(m.decision)
        setReason(typeof m.reason === 'string' ? m.reason : null)
      }
    }

    return () => {
      ws.close()
      wsRef.current = null
    }
  }, [wsUrl])

  useEffect(() => {
    currentIdRef.current = current?.id ?? null
  }, [current])

  const canDecide =
    Boolean(current) && sentDecisionForIdRef.current !== current?.id

  const sendDecision = (d: Decision) => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN) return
    if (!current) return
    if (sentDecisionForIdRef.current === current.id) return

    const payload: DecisionMessage = { type: 'DECISION', id: current.id, decision: d }
    try {
      ws.send(JSON.stringify(payload))
      sentDecisionForIdRef.current = current.id
    } catch {
      // If send fails (socket closed between click and send), do nothing;
      // the server will eventually time out and respond with `unknown`.
    }
  }

  const linkHref =
    current?.url?.startsWith('http://') || current?.url?.startsWith('https://')
      ? current.url
      : undefined

  return (
    <div className="page">
      <header className="header">
        <div className="title">URL Feedback Reviewer</div>
        <div className="status">
          WebSocket: <span className="statusValue">{socketStatus}</span>
        </div>
      </header>

      <main className="card">
        {!current ? (
          <p className="muted">Waiting for an incoming `POST /api/evaluate` call…</p>
        ) : (
          <>
            <div className="label">URL received</div>
            {linkHref ? (
              <a className="urlLink" href={linkHref} target="_blank" rel="noreferrer">
                {current.url}
              </a>
            ) : (
              <code className="urlText">{current.url}</code>
            )}

            <div className="actions">
              <button
                type="button"
                className="btn positive"
                disabled={!canDecide}
                onClick={() => sendDecision('positive')}
              >
                Positive
              </button>
              <button
                type="button"
                className="btn negative"
                disabled={!canDecide}
                onClick={() => sendDecision('negative')}
              >
                Negative
              </button>
              <button
                type="button"
                className="btn unknown"
                disabled={!canDecide}
                onClick={() => sendDecision('unknown')}
              >
                Unknown
              </button>
            </div>

            {decision ? (
              <div className="result">
                Recorded as <span className="resultDecision">{decision}</span>
                {reason ? <span className="resultReason"> ({reason})</span> : null}
              </div>
            ) : null}
          </>
        )}
      </main>
    </div>
  )
}

