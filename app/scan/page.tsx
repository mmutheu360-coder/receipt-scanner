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

      setMessage('Saving...')

      const { data: receipt, error: receiptError } = await supabase
        .from('receipts')
        .insert({ image_url: urlData.publicUrl, read_status: 'unread' })
        .select()
        .single()

      if (receiptError) {
        console.error('RECEIPT INSERT ERROR:', receiptError)
        throw receiptError
      }

      setMessage('Saved! Opening your receipt...')
      window.location.href = `/receipt/${receipt.id}?read=1`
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
