import { useCallback, useEffect, useRef } from 'react'
import { applyLiveEvent } from '../lib/liveEvents.js'

const SSE_RECONNECT_MS = 3_000
const SSE_LIVENESS_MS = 35_000

// Keeps the list in step with other devices over /api/events: applies each change, reconnects after errors,
// and reconnects when the app wakes up and the stream has gone quiet. `reload` re-fetches the whole list and
// must be stable, as must `setTodos`.
export default function useLiveSync({ setTodos, reload }) {
  const eventSourceRef = useRef(null)
  const reconnectTimerRef = useRef(null)
  const connectInFlightRef = useRef(false)
  const lastResumeAtRef = useRef(0)
  const lastEventIdRef = useRef(null)
  const lastActivityRef = useRef(Date.now())

  // connectSSE reuses the last seen event ID so reconnects can replay missed
  // events without forcing a full refetch.
  const connectSSE = useCallback(async () => {
    if (connectInFlightRef.current) return
    connectInFlightRef.current = true

    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }

    if (eventSourceRef.current) {
      eventSourceRef.current.close()
      eventSourceRef.current = null
    }

    try {
      const lastEventId = lastEventIdRef.current
      const url = typeof lastEventId === 'number'
        ? `/api/events?last_event_id=${lastEventId}`
        : '/api/events'
      const es = new EventSource(url)
      eventSourceRef.current = es

      es.addEventListener('open', () => {
        lastActivityRef.current = Date.now()
      })

      es.addEventListener('keepalive', () => {
        lastActivityRef.current = Date.now()
      })

      es.addEventListener('message', (e) => {
        lastActivityRef.current = Date.now()

        const parsedEventId = Number.parseInt(e.lastEventId, 10)
        if (Number.isFinite(parsedEventId)) {
          lastEventIdRef.current = parsedEventId
        }

        let msg
        try {
          msg = JSON.parse(e.data)
        } catch {
          reload()
          return
        }

        const update = applyLiveEvent(msg)
        if (update) setTodos(update)
        else reload()
      })

      es.addEventListener('error', (e) => {
        if (import.meta.env.DEV) console.warn('SSE error, reconnecting...', e)
        es.close()
        eventSourceRef.current = null
        reconnectTimerRef.current = setTimeout(() => { void connectSSE() }, SSE_RECONNECT_MS)
      })
    } finally {
      connectInFlightRef.current = false
    }
  }, [reload, setTodos])

  // Connect once on mount; close on unmount.
  useEffect(() => {
    void connectSSE()
    return () => {
      eventSourceRef.current?.close()
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
    }
  }, [connectSSE])

  // On visibility/focus resume, reconnect only when SSE activity has gone
  // quiet long enough to treat the stream as dead.
  useEffect(() => {
    function handleResume() {
      const now = Date.now()
      if (now - lastResumeAtRef.current < 250) return
      lastResumeAtRef.current = now

      const recentlyActive = now - lastActivityRef.current < SSE_LIVENESS_MS
      const connectionOpen = eventSourceRef.current && eventSourceRef.current.readyState !== EventSource.CLOSED
      if (recentlyActive && connectionOpen) return

      void connectSSE()
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') handleResume()
    }

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', handleResume)
    window.addEventListener('pageshow', handleResume)

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', handleResume)
      window.removeEventListener('pageshow', handleResume)
    }
  }, [connectSSE])
}
