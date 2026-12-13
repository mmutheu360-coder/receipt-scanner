function toNumber(v: unknown): number | null {
  if (typeof v === 'number' && isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.replace(/[^0-9.\-]/g, ''))
    return isFinite(n) ? n : null
  }
  return null
}

function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export function cleanAndValidate(raw: any) {
  const reasons: string[] = []

  const merchant =
    typeof raw?.merchant === 'string' && raw.merchant.trim()
      ? raw.merchant.trim()
      : null

  const currency =
    typeof raw?.currency === 'string' && raw.currency.trim()
      ? raw.currency.trim().toUpperCase().slice(0, 3)
      : null

  const total = toNumber(raw?.total)

  let receipt_date: string | null = null
  if (isValidDate(raw?.receipt_date)) {
    receipt_date = raw.receipt_date
  } else if (raw?.receipt_date) {
    reasons.push('Date could not be read')
  } else {
    reasons.push('Date missing')
  }

  const rawItems = Array.isArray(raw?.items) ? raw.items : []
  const items = rawItems.map((it: any) => ({
    name:
      typeof it?.name === 'string' && it.name.trim()
        ? it.name.trim()
        : 'Unknown item',
    quantity: toNumber(it?.quantity) ?? 1,
    line_total: toNumber(it?.line_total),
  }))

  if (!merchant) reasons.push('Shop name missing')
  if (total === null) reasons.push('Total missing')
  if (items.length === 0) reasons.push('No items found')
  if (items.some((i: any) => i.line_total === null)) {
    reasons.push('Some item prices missing')
  }

  if (
    total !== null &&
    items.length > 0 &&
    items.every((i: any) => i.line_total !== null)
  ) {
    const sum = items.reduce((s: number, i: any) => s + i.line_total, 0)
    if (Math.abs(sum - total) > 1) {
      reasons.push(
        `Items add up to ${sum.toFixed(2)} but total is ${total.toFixed(2)}`
      )
    }
  }

  if (receipt_date && new Date(receipt_date) > new Date()) {
    reasons.push('Date is in the future')
  }

  return {
    merchant,
    currency,
    total,
    receipt_date,
    items,
    needs_review: reasons.length > 0,
    review_reason: reasons.length > 0 ? reasons.join('; ') : null,
  }
    }
