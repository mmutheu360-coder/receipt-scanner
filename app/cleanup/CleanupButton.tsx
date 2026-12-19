'use client'
import { useState } from 'react'
import { supabase } from '../../lib/supabase'

export default function CleanupButton({ names }: { names: string[] }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  // Delete at most 100 per tap; tap again if there are more
  const batch = names.slice(0, 100)

  const run = async () => {
    setBusy(true)
    setMessage('Deleting...')

    try {
      const { data, error } = await supabase.storage
        .from('receipt-photos')
        .remove(batch)

      if (error) {
        console.error('CLEANUP ERROR:', error)
        throw error
      }

      const removed = data?.length ?? 0

      if (removed !== batch.length) {
        setMessage(
          `Removed ${removed} of ${batch.length}. Reload the page to see what is left.`
        )
        setBusy(false)
        setConfirming(false)
        return
      }

      window.location.reload()
    } catch (err: any) {
      setMessage(`Error: ${err.message || 'Could not delete'}`)
      setBusy(false)
    }
  }

  if (!confirming) {
    return (
      <div className="mt-4">
        <button
          onClick={() => setConfirming(true)}
          className="bg-red-600 text-white px-4 py-2 rounded text-sm"
        >
          Delete {batch.length} unused photo{batch.length === 1 ? '' : 's'}
        </button>

        {message && <p className="text-sm mt-2">{message}</p>}
      </div>
    )
  }

  return (
    <div className="mt-4 border border-red-300 rounded p-4">
      <p className="text-sm">
        Permanently delete these {batch.length} photo
        {batch.length === 1 ? '' : 's'}? This cannot be undone.
      </p>

      <div className="mt-3 flex gap-2">
        <button
          onClick={run}
          disabled={busy}
          className="bg-red-600 text-white px-4 py-2 rounded text-sm"
        >
          {busy ? 'Deleting...' : 'Yes, delete them'}
        </button>

        <button
          onClick={() => setConfirming(false)}
          disabled={busy}
          className="px-4 py-2 text-sm text-gray-600"
        >
          Cancel
        </button>
      </div>

      {message && <p className="text-sm mt-2">{message}</p>}
    </div>
  )
}
