'use client'
import { useEffect, useRef, useState } from 'react'

export default function ReadReceipt({
  receiptId,
  autoStart,
}: {
  receiptId: string
  autoStart: boolean
}) {
  const [message, setMessage] = useState(
    autoStart ? 'Reading receipt with AI...' : 'This receipt has not been read yet.'
  )
  const [busy, setBusy] = useState(autoStart)
  const [failed, setFailed] = useState(false)
  const started = useRef(false)

  const run = async () => {
    setBusy(true)
    setFailed(false)
    setMessage('Reading receipt with AI... this can take up to 40 seconds.')

    try {
      const res = await fetch('/api/extract-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receiptId }),
      })

      const data = await res.json()

      if (!res.ok || data.error) {
        throw new Error(data.error || 'Reading failed')
      }

      window.location.reload()
    } catch (err: any) {
      setFailed(true)
      setMessage(err.message || 'Reading failed')
      setBusy(false)
    }
  }

  useEffect(() => {
    if (autoStart && !started.current) {
      started.current = true
      run()
    }
  }, [])

  return (
    <div className="mt-4 border rounded p-4 bg-gray-50">
      <p className="text-sm">{message}</p>

      {!busy && (
        <button
          onClick={run}
          className="mt-3 bg-blue-600 text-white px-4 py-2 rounded text-sm"
        >
          {failed ? 'Try again' : 'Read receipt'}
        </button>
      )}
    </div>
  )
}
