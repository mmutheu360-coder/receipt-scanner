import Link from 'next/link'
import { supabase } from '../../../lib/supabase'
import ReadReceipt from './ReadReceipt'

export const dynamic = 'force-dynamic'

export default async function ReceiptDetail({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams: { read?: string }
}) {
  const { data: receipt, error } = await supabase
    .from('receipts')
    .select('*, receipt_items(*)')
    .eq('id', params.id)
    .single()

  if (error) {
    console.error('RECEIPT LOAD ERROR:', error)
  }

  if (!receipt) {
    return <p className="p-6">Receipt not found</p>
  }

  const items: any[] = receipt.receipt_items ?? []
  const cur = receipt.currency || ''
  const money = (n: number | null | undefined) =>
    n === null || n === undefined ? '-' : `${cur} ${Number(n).toFixed(2)}`.trim()

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <Link href="/" className="text-blue-600 underline text-sm">
        ← All receipts
      </Link>

      {receipt.read_status !== 'read' ? (
        <ReadReceipt
          receiptId={receipt.id}
          autoStart={searchParams?.read === '1'}
        />
      ) : (
        <div className="mt-4">
          <h1 className="text-2xl font-bold">
            {receipt.merchant || 'Unknown shop'}
          </h1>

          <p className="text-sm text-gray-600">
            {receipt.receipt_date || 'No date'}
          </p>

          {receipt.needs_review && (
            <p className="mt-2 text-sm bg-yellow-100 text-yellow-700 inline-block px-2 py-1 rounded">
              Needs review: {receipt.review_reason}
            </p>
          )}

          <table className="w-full mt-4 text-sm">
            <thead>
              <tr className="text-left border-b">
                <th className="py-1">Item</th>
                <th className="py-1">Qty</th>
                <th className="py-1 text-right">Price</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-2 text-gray-500">
                    No items found
                  </td>
                </tr>
              )}

              {items.map((it) => (
                <tr key={it.id} className="border-b">
                  <td className="py-1">{it.name}</td>
                  <td className="py-1">{it.quantity}</td>
                  <td className="py-1 text-right">{money(it.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-3 text-sm space-y-1">
            <p className="flex justify-between">
              <span>Subtotal</span>
              <span>{money(receipt.subtotal)}</span>
            </p>
            <p className="flex justify-between">
              <span>Tax</span>
              <span>{money(receipt.tax)}</span>
            </p>
            <p className="flex justify-between font-bold">
              <span>Total</span>
              <span>{money(receipt.total)}</span>
            </p>
          </div>
        </div>
      )}

      <h2 className="text-sm text-gray-500 mt-6 mb-1">Original photo</h2>
      <img src={receipt.image_url} alt="Receipt" className="w-full rounded border" />
    </div>
  )
      }
