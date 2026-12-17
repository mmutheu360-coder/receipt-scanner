'use client'
import { useState } from 'react'
import { supabase } from '../../../lib/supabase'

export default function DeleteReceipt({
  receiptId,
  imageUrl,
}: {
  receiptId: string
  imageUrl: string | null
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const handleDelete = async () => {
    setBusy(true)
    setMessage('Deleting...')

    try {
      // 1. Delete the receipt row first (its items are deleted with it)
      const { data: deleted, error } = await supabase
        .from('receipts')
        .delete()
        .eq('id', receiptId)
        .select()

      if (error) {
        console.error('RECEIPT DELETE ERROR:', error)
        throw error
      }

      if (!deleted || deleted.length === 0) {
        throw new Error('Nothing was deleted. The delete rule may be missing.')
      }

      // 2. Then remove the photo from storage
      if (imageUrl) {
        const fileName = decodeURIComponent(imageUrl.split('/').pop() || '')

        if (fileName) {
          const { error: photoError } = await supabase.storage
            .from('receipt-photos')
            .remove([fileName])

          if (photoError) {
            console.error('PHOTO DELETE ERROR:', photoError)
          }
        }
      }

      window.location.href = '/'
    } catch (err: any) {
      console.error('DELETE ERROR:', err)
      setMessage(`Error: ${err.message || 'Could not delete'}`)
      setBusy(false)
    }
  }

  if (!confirming) {
    return (
      <div className="mt-8">
        <button
          onClick={() => setConfirming(true)}
          className="border border-red-600 text-red-600 px-4 py-2 rounded text-sm"
        >
          Delete receipt
        </button>
      </div>
    )
  }

  return (
    <div className="mt-8 border border-red-300 rounded p-4">
      <p className="text-sm">
        Delete this receipt and its photo? This cannot be undone.
      </p>

      <div className="mt-3 flex gap-2">
        <button
          onClick={handleDelete}
          disabled={busy}
          className="bg-red-600 text-white px-4 py-2 rounded text-sm"
        >
          {busy ? 'Deleting...' : 'Yes, delete'}
        </button>

        <button
          onClick={() => {
            setConfirming(false)
            setMessage('')
          }}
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
