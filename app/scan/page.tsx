'use client'
import { useState } from 'react'
import { supabase } from '../../lib/supabase'

async function shrinkImage(file: File, maxSide = 2000, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not process the image')
  ctx.drawImage(bitmap, 0, 0, w, h)

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not compress the image'))),
      'image/jpeg',
      quality
    )
  })
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result as string
      resolve(result.split(',')[1])
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export default function ScanPage() {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (f) {
      setFile(f)
      setPreview(URL.createObjectURL(f))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!file) {
      setMessage('Please choose a receipt photo.')
      return
    }

    setLoading(true)

    try {
      setMessage('Preparing photo...')
      const small = await shrinkImage(file)

      setMessage('Uploading photo...')
      const fileName = `${crypto.randomUUID()}.jpg`

      const { error: uploadError } = await supabase.storage
        .from('receipt-photos')
        .upload(fileName, small, { contentType: 'image/jpeg' })

      if (uploadError) {
        console.error('UPLOAD ERROR:', uploadError)
        throw uploadError
      }

      const { data: urlData } = supabase.storage
        .from('receipt-photos')
        .getPublicUrl(fileName)

      const imageUrl = urlData.publicUrl

      setMessage('Reading receipt with AI...')
      const base64 = await blobToBase64(small)

      const res = await fetch('/api/extract-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType: 'image/jpeg' }),
      })

      const extracted = await res.json()

      if (!res.ok || extracted.error) {
        throw new Error(extracted.error || 'Extraction failed')
      }

      setMessage('Saving...')

      const { data: receipt, error: receiptError } = await supabase
        .from('receipts')
        .insert({
          image_url: imageUrl,
          merchant: extracted.merchant,
          receipt_date: extracted.receipt_date,
          currency: extracted.currency,
                    subtotal: extracted.subtotal,
          tax: extracted.tax,
          total: extracted.total,
          needs_review: extracted.needs_review,
          review_reason: extracted.review_reason,
          ai_raw: extracted.ai_raw,
        })
        .select()
        .single()

      if (receiptError) {
        console.error('RECEIPT INSERT ERROR:', receiptError)
        throw receiptError
      }

      if (extracted.items.length > 0) {
        const { error: itemsError } = await supabase
          .from('receipt_items')
          .insert(
            extracted.items.map((it: any) => ({
              receipt_id: receipt.id,
              name: it.name,
              quantity: it.quantity,
              line_total: it.line_total,
            }))
          )

        if (itemsError) {
          console.error('ITEMS INSERT ERROR:', itemsError)
          throw itemsError
        }
      }

      setMessage('Saved!')

      setTimeout(() => {
        window.location.href = '/'
      }, 600)
    } catch (err: any) {
      console.error('SCAN ERROR:', err)
      setMessage(`Error: ${err.name || 'Unknown'} - ${err.message || JSON.stringify(err)}`)
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="p-6 max-w-xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">Scan a Receipt</h1>

      <input
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="border p-2 w-full"
      />

      {preview && (
        <img src={preview} alt="Receipt preview" className="w-full rounded border" />
      )}

      <button
        type="submit"
        disabled={loading}
        className="bg-blue-600 text-white px-4 py-2 rounded w-full"
      >
        {loading ? 'Working...' : 'Scan and Save'}
      </button>

      {message && <p className="text-sm mt-2">{message}</p>}
    </form>
  )
}
