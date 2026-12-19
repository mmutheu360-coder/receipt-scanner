import { supabase } from './supabase'

// Counts other receipts with the same shop, date and total.
export async function findDuplicates(r: {
  id: string
  merchant: string | null
  receipt_date: string | null
  total: number | null
}) {
  if (!r.merchant || !r.receipt_date || r.total === null) return 0

  // Escape characters that act as wildcards in a text match
  const escaped = r.merchant.replace(/[\\%_]/g, '\\$&')

  const { data, error } = await supabase
    .from('receipts')
    .select('id')
    .neq('id', r.id)
    .eq('read_status', 'read')
    .eq('receipt_date', r.receipt_date)
    .eq('total', r.total)
    .ilike('merchant', escaped)

  if (error) {
    console.error('DUPLICATE CHECK ERROR:', error)
    return 0
  }

  return data?.length ?? 0
}

export function duplicateReason(count: number) {
  return `Possible duplicate of ${count} other receipt${
    count === 1 ? '' : 's'
  } (same shop, date and total)`
}
