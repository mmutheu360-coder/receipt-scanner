import Link from 'next/link'
import { supabase } from '../../../lib/supabase'
import ReadReceipt from './ReadReceipt'
import ReceiptEditor from './ReceiptEditor'
import DeleteReceipt from './DeleteReceipt'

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

  const items: any[] = [...(receipt.receipt_items ?? [])].sort(
    (a, b) => (a.position ?? 9999) - (b.position ?? 9999)
  )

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
        <ReceiptEditor receipt={receipt} items={items} />
      )}

      {receipt.image_url && (
        <>
          <h2 className="text-sm text-gray-500 mt-6 mb-1">Original photo</h2>
          <img
            src={receipt.image_url}
            alt="Receipt"
            className="w-full rounded border"
          />
        </>
      )}

      <DeleteReceipt receiptId={receipt.id} imageUrl={receipt.image_url} />
    </div>
  )
}
