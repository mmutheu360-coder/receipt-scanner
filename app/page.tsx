import Link from 'next/link'
import { supabase } from '../lib/supabase'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const { data: receipts, error } = await supabase
    .from('receipts')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('RECEIPTS LOAD ERROR:', error)
    return (
      <div className="p-6">
        <p className="text-red-600">Error loading receipts: {error.message}</p>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <h1 className="text-3xl font-bold mb-4">Receipt Scanner</h1>

            <Link
        href="/scan"
        className="inline-block bg-blue-600 text-white px-4 py-2 rounded"
      >
        + Scan Receipt
      </Link>

      <Link
        href="/totals"
        className="inline-block ml-2 bg-gray-700 text-white px-4 py-2 rounded"
      >
        Totals
      </Link>

      <div className="mt-6 space-y-3">
        {receipts?.length === 0 && <p>No receipts yet.</p>}

        {receipts?.map((r) => (
          <Link
            key={r.id}
            href={`/receipt/${r.id}`}
            className="block border p-3 rounded hover:bg-gray-50"
          >
            <div className="flex justify-between">
              <h2 className="font-bold">
                {r.merchant || (r.read_status === 'read' ? 'Unknown shop' : 'Not read yet')}
              </h2>
              <span>
                {r.currency || ''} {r.total ?? '-'}
              </span>
            </div>

            <p className="text-sm text-gray-600">{r.receipt_date || 'No date'}</p>

            {r.read_status !== 'read' && (
              <p className="text-xs mt-1 bg-blue-100 text-blue-700 inline-block px-2 py-1 rounded">
                Waiting to be read. Open it to try again.
              </p>
            )}

            {r.needs_review && (
              <p className="text-xs mt-1 bg-yellow-100 text-yellow-700 inline-block px-2 py-1 rounded">
                Needs review: {r.review_reason}
              </p>
            )}
          </Link>
        ))}
      </div>
    </div>
  )
}
