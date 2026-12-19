'use client'
import { findDuplicates, duplicateReason } from '../../../lib/duplicates'
import { useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { cleanAndValidate } from '../../../lib/validate'

type EditRow = {
  key: string
  name: string
  quantity: string
  line_total: string
}

function rowsFromItems(items: any[]): EditRow[] {
  return items.map((it) => ({
    key: it.id,
    name: it.name ?? '',
    quantity: it.quantity?.toString() ?? '1',
    line_total: it.line_total?.toString() ?? '',
  }))
}

const num = (s: string) =>
  s.trim() === '' || isNaN(Number(s)) ? null : Number(s)

export default function ReceiptEditor({
  receipt,
  items,
}: {
  receipt: any
  items: any[]
}) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const [merchant, setMerchant] = useState(receipt.merchant ?? '')
  const [receiptDate, setReceiptDate] = useState(receipt.receipt_date ?? '')
  const [currency, setCurrency] = useState(receipt.currency ?? '')
  const [subtotal, setSubtotal] = useState(receipt.subtotal?.toString() ?? '')
  const [tax, setTax] = useState(receipt.tax?.toString() ?? '')
  const [total, setTotal] = useState(receipt.total?.toString() ?? '')
  const [rows, setRows] = useState<EditRow[]>(rowsFromItems(items))

  const resetForm = () => {
    setMerchant(receipt.merchant ?? '')
    setReceiptDate(receipt.receipt_date ?? '')
    setCurrency(receipt.currency ?? '')
    setSubtotal(receipt.subtotal?.toString() ?? '')
    setTax(receipt.tax?.toString() ?? '')
    setTotal(receipt.total?.toString() ?? '')
    setRows(rowsFromItems(items))
    setMessage('')
  }

  const updateRow = (
    key: string,
    field: 'name' | 'quantity' | 'line_total',
    value: string
  ) => {
    setRows(rows.map((r) => (r.key === key ? { ...r, [field]: value } : r)))
  }

  const removeRow = (key: string) => {
    setRows(rows.filter((r) => r.key !== key))
  }

  const addRow = () => {
    setRows([
      ...rows,
      { key: crypto.randomUUID(), name: '', quantity: '1', line_total: '' },
    ])
  }

  const markReviewed = async () => {
    setBusy(true)
    setMessage('')

    const { data, error } = await supabase
      .from('receipts')
      .update({
        needs_review: false,
        review_reason: null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', receipt.id)
      .select()

    if (error || !data || data.length === 0) {
      console.error('MARK REVIEWED ERROR:', error)
      setMessage('Could not mark as reviewed.')
      setBusy(false)
      return
    }

    window.location.reload()
  }

  const handleSave = async () => {
    setBusy(true)
    setMessage('Saving...')

    try {
      const keptRows = rows.filter(
        (r) => r.name.trim() !== '' || r.line_total.trim() !== ''
      )

      const cleaned = cleanAndValidate({
        merchant,
        receipt_date: receiptDate,
        currency,
        subtotal,
        tax,
        total,
        items: keptRows.map((r) => ({
          name: r.name,
          quantity: r.quantity,
          line_total: r.line_total,
        })),
      })
            // Keep the duplicate warning unless a person has already reviewed this receipt
      if (!receipt.reviewed_at) {
        const dupes = await findDuplicates({
          id: receipt.id,
          merchant: cleaned.merchant,
          receipt_date: cleaned.receipt_date,
          total: cleaned.total,
        })

        if (dupes > 0) {
          cleaned.needs_review = true
          cleaned.review_reason = [cleaned.review_reason, duplicateReason(dupes)]
            .filter(Boolean)
            .join('; ')
        }
      }

      const oldIds = items.map((it) => it.id)

      // 1. Add the new item rows first, so a failure here loses nothing
      if (cleaned.items.length > 0) {
        const { error: insertError } = await supabase
          .from('receipt_items')
          .insert(
            cleaned.items.map((it: any, i: number) => ({
              receipt_id: receipt.id,
              name: it.name,
              quantity: it.quantity,
              line_total: it.line_total,
              position: i,
            }))
          )

        if (insertError) {
          console.error('ITEMS INSERT ERROR:', insertError)
          throw insertError
        }
      }

      // 2. Remove the old item rows
      if (oldIds.length > 0) {
        const { data: removed, error: deleteError } = await supabase
          .from('receipt_items')
          .delete()
          .in('id', oldIds)
          .select('id')

        if (deleteError) {
          console.error('ITEMS DELETE ERROR:', deleteError)
          throw deleteError
        }

        if ((removed?.length ?? 0) !== oldIds.length) {
          throw new Error(
            'Could not remove the old items (check the delete rule). Save again after fixing it.'
          )
        }
      }

      // 3. Update the receipt itself
      const { error: updateError } = await supabase
        .from('receipts')
        .update({
          merchant: cleaned.merchant,
          receipt_date: cleaned.receipt_date,
          currency: cleaned.currency,
          subtotal: cleaned.subtotal,
          tax: cleaned.tax,
          total: cleaned.total,
          needs_review: cleaned.needs_review,
          review_reason: cleaned.review_reason,
        })
        .eq('id', receipt.id)

      if (updateError) {
        console.error('RECEIPT UPDATE ERROR:', updateError)
        throw updateError
      }

      window.location.reload()
    } catch (err: any) {
      console.error('SAVE ERROR:', err)
      setMessage(`Error: ${err.message || 'Could not save'}`)
      setBusy(false)
    }
  }

  const cur = receipt.currency || ''
  const money = (n: number | null | undefined) =>
    n === null || n === undefined ? '-' : `${cur} ${Number(n).toFixed(2)}`.trim()

  // ---------- View mode ----------
  if (!editing) {
    return (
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

        {receipt.reviewed_at && !receipt.needs_review && (
          <p className="mt-2 text-sm bg-green-100 text-green-700 inline-block px-2 py-1 rounded">
            ✓ Reviewed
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

        <div className="mt-4 flex gap-2 flex-wrap">
          <button
            onClick={() => {
              setMessage('')
              setEditing(true)
            }}
            className="bg-blue-600 text-white px-4 py-2 rounded text-sm"
          >
            Edit
          </button>

          {receipt.needs_review && (
            <button
              onClick={markReviewed}
              disabled={busy}
              className="border border-green-600 text-green-700 px-4 py-2 rounded text-sm"
            >
              Mark as reviewed
            </button>
          )}
        </div>

        {message && <p className="text-sm mt-2 text-red-600">{message}</p>}
      </div>
    )
  }

  // ---------- Edit mode ----------
  const itemsSum = rows.reduce((sum, r) => sum + (num(r.line_total) ?? 0), 0)
  const sub = num(subtotal)
  const tx = num(tax)
  const tot = num(total)

  let target: number | null = null
  let targetLabel = 'total'
  if (sub !== null) {
    target = sub
    targetLabel = 'subtotal'
  } else if (tot !== null && tx !== null) {
    target = tot - tx
    targetLabel = 'total minus tax'
  } else if (tot !== null) {
    target = tot
  }

  const gap = target !== null ? itemsSum - target : null
  const tolerance = target !== null ? Math.max(0.05, Math.abs(target) * 0.002) : 0
  const matches = gap !== null && Math.abs(gap) <= tolerance

  return (
    <div className="mt-4 space-y-3">
      <h1 className="text-xl font-bold">Edit receipt</h1>

      <div>
        <label className="block text-xs text-gray-500">Shop</label>
        <input
          value={merchant}
          onChange={(e) => setMerchant(e.target.value)}
          className="border p-2 w-full rounded"
        />
      </div>

      <div className="flex gap-2">
        <div className="flex-1">
          <label className="block text-xs text-gray-500">Date</label>
          <input
            type="date"
            value={receiptDate}
            onChange={(e) => setReceiptDate(e.target.value)}
            className="border p-2 w-full rounded"
          />
        </div>

        <div className="w-24">
          <label className="block text-xs text-gray-500">Currency</label>
          <input
            value={currency}
            maxLength={3}
            onChange={(e) => setCurrency(e.target.value.toUpperCase())}
            className="border p-2 w-full rounded"
          />
        </div>
      </div>

      <h2 className="text-sm font-bold pt-2">Items</h2>

      {rows.map((r) => (
        <div key={r.key} className="border rounded p-2 space-y-2">
          <input
            placeholder="Item name"
            value={r.name}
            onChange={(e) => updateRow(r.key, 'name', e.target.value)}
            className="border p-2 w-full rounded"
          />

          <div className="flex gap-2 items-center">
            <input
              type="number"
              step="any"
              placeholder="Qty"
              value={r.quantity}
              onChange={(e) => updateRow(r.key, 'quantity', e.target.value)}
              className="border p-2 w-20 rounded"
            />

            <input
              type="number"
              step="any"
              placeholder="Price"
              value={r.line_total}
              onChange={(e) => updateRow(r.key, 'line_total', e.target.value)}
              className="border p-2 flex-1 rounded"
            />

            <button
              type="button"
              onClick={() => removeRow(r.key)}
              className="text-red-600 text-sm px-2"
            >
              Remove
            </button>
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={addRow}
        className="text-blue-600 underline text-sm"
      >
        + Add item
      </button>

      <div
        className={`text-sm p-2 rounded ${
          gap === null
            ? 'bg-gray-100 text-gray-600'
            : matches
            ? 'bg-green-100 text-green-700'
            : 'bg-yellow-100 text-yellow-700'
        }`}
      >
        Items add up to {itemsSum.toFixed(2)}
        {gap !== null && target !== null && (
          <>
            {' '}
            · {targetLabel} is {target.toFixed(2)} · gap {gap.toFixed(2)}
          </>
        )}
      </div>

      <div className="flex gap-2">
        <div className="flex-1">
          <label className="block text-xs text-gray-500">Subtotal</label>
          <input
            type="number"
            step="any"
            value={subtotal}
            onChange={(e) => setSubtotal(e.target.value)}
            className="border p-2 w-full rounded"
          />
        </div>

        <div className="flex-1">
          <label className="block text-xs text-gray-500">Tax</label>
          <input
            type="number"
            step="any"
            value={tax}
            onChange={(e) => setTax(e.target.value)}
            className="border p-2 w-full rounded"
          />
        </div>

        <div className="flex-1">
          <label className="block text-xs text-gray-500">Total</label>
          <input
            type="number"
            step="any"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
            className="border p-2 w-full rounded"
          />
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={busy}
          className="bg-blue-600 text-white px-4 py-2 rounded text-sm"
        >
          {busy ? 'Saving...' : 'Save changes'}
        </button>

        <button
          onClick={() => {
            resetForm()
            setEditing(false)
          }}
          disabled={busy}
          className="px-4 py-2 text-sm text-gray-600"
        >
          Cancel
        </button>
      </div>

      {message && <p className="text-sm text-red-600">{message}</p>}
    </div>
  )
       }
