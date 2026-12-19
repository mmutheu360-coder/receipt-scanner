import Link from 'next/link'
import { supabase } from '../../lib/supabase'
import CleanupButton from './CleanupButton'

export const dynamic = 'force-dynamic'

const BUCKET = 'receipt-photos'
const MIN_AGE_MS = 60 * 60 * 1000 // never touch files younger than 1 hour

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Africa/Nairobi',
    dateStyle: 'medium',
    timeStyle: 'short',
  })

export default async function CleanupPage() {
  const { data: receipts, error: receiptsError } = await supabase
    .from('receipts')
    .select('id, image_url')

  const { data: files, error: filesError } = await supabase.storage
    .from(BUCKET)
    .list('', { limit: 1000, sortBy: { column: 'created_at', order: 'asc' } })

  if (receiptsError || filesError) {
    console.error('CLEANUP LOAD ERROR:', receiptsError || filesError)
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <p className="text-red-600">
          Could not read the receipts or the photos, so nothing is offered for
          deletion.
        </p>
      </div>
    )
  }

  const usedNames = new Set(
    (receipts ?? [])
      .map((r: any) =>
        decodeURIComponent((r.image_url || '').split('/').pop() || '')
      )
      .filter(Boolean)
  )

  const allFiles = (files ?? []).filter(
    (f) => f.name && !f.name.startsWith('.')
  )

  const now = Date.now()
  const isOld = (iso: string | null | undefined) => {
    const t = new Date(iso ?? '').getTime()
    return Number.isFinite(t) && now - t > MIN_AGE_MS
  }

  const unused = allFiles.filter((f) => !usedNames.has(f.name))
  const removable = unused.filter((f) => isOld(f.created_at))
  const recent = unused.filter((f) => !isOld(f.created_at))

  const receiptCount = receipts?.length ?? 0
  const safeToOffer = receiptCount > 0

  const urlFor = (name: string) =>
    supabase.storage.from(BUCKET).getPublicUrl(name).data.publicUrl

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <Link href="/" className="text-blue-600 underline text-sm">
        ← All receipts
      </Link>

      <h1 className="text-2xl font-bold mt-2">Clean up photos</h1>

      <p className="text-sm text-gray-600 mt-1">
        {allFiles.length} photo{allFiles.length === 1 ? '' : 's'} in storage ·{' '}
        {receiptCount} receipt{receiptCount === 1 ? '' : 's'} ·{' '}
        {removable.length} unused
        {recent.length > 0 && ` · ${recent.length} unused but too new to touch`}
      </p>

      {!safeToOffer && allFiles.length > 0 && (
        <p className="mt-4 text-sm bg-yellow-100 text-yellow-700 p-3 rounded">
          No receipts were found, so every photo would look unused. For safety,
          nothing is offered for deletion.
        </p>
      )}

      {safeToOffer && removable.length === 0 && (
        <p className="mt-4 text-sm bg-green-100 text-green-700 p-3 rounded">
          Nothing to clean up. Every photo belongs to a receipt.
        </p>
      )}

      {safeToOffer && removable.length > 0 && (
        <>
          <p className="mt-4 text-sm">
            These photos are not used by any receipt. Check them before you
            delete.
          </p>

          <div className="mt-3 space-y-2">
            {removable.map((f) => (
              <div key={f.name} className="flex gap-3 items-center border rounded p-2">
                <img
                  src={urlFor(f.name)}
                  alt=""
                  loading="lazy"
                  className="w-16 h-16 object-cover rounded border"
                />

                <div className="text-sm">
                  <p className="font-mono">{f.name.slice(0, 8)}…</p>
                  <p className="text-xs text-gray-500">
                    Added {when(f.created_at as string)}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <CleanupButton names={removable.map((f) => f.name)} />
        </>
      )}

      {recent.length > 0 && (
        <p className="mt-6 text-xs text-gray-500">
          Skipped because they are less than an hour old (a scan may still be
          in progress): {recent.map((f) => f.name.slice(0, 8)).join(', ')}
        </p>
      )}
    </div>
  )
}
