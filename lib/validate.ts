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

// Allowed rounding gap: 5 cents, or 0.2% of the amount, whichever is bigger
function tolerance(amount: number) {
  return Math.max(0.05, Math.abs(amount) * 0.002)
}

export function cleanAndValidate(raw: any) {
  const reasons: string[] = []

  // Set when the numbers do not add up (a re-read might fix this)
  let mathProblem = false
  let mathGap = 0

  const merchant =
    typeof raw?.merchant === 'string' && raw.merchant.trim()
      ? raw.merchant.trim()
      : null

  const currency =
    typeof raw?.currency === 'string' && raw.currency.trim()
      ? raw.currency.trim().toUpperCase().slice(0, 3)
      : null

  const total = toNumber(raw?.total)
  const subtotal = toNumber(raw?.subtotal)
  const tax = toNumber(raw?.tax)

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
    mathProblem = true
    mathGap = 1e9
  }

  const itemsSum =
    items.length > 0 && items.every((i: any) => i.line_total !== null)
      ? items.reduce((s: number, i: any) => s + i.line_total, 0)
      : null

  // What the items should add up to
  let target: number | null = null
  let targetLabel = ''
  if (subtotal !== null) {
    target = subtotal
    targetLabel = 'subtotal'
  } else if (total !== null && tax !== null) {
    target = total - tax
    targetLabel = 'total minus tax'
  } else if (total !== null) {
    target = total
    targetLabel = 'total'
  }

  if (
    itemsSum !== null &&
    target !== null &&
    Math.abs(itemsSum - target) > tolerance(target)
  ) {
    reasons.push(
      `Items add up to ${itemsSum.toFixed(2)} but ${targetLabel} is ${target.toFixed(2)}`
    )
    mathProblem = true
    mathGap = Math.max(mathGap, Math.abs(itemsSum - target))
  }

  if (
    subtotal !== null &&
    tax !== null &&
    total !== null &&
    Math.abs(subtotal + tax - total) > tolerance(total)
  ) {
    reasons.push(
      `Subtotal plus tax is ${(subtotal + tax).toFixed(2)} but total is ${total.toFixed(2)}`
    )
    mathProblem = true
    mathGap = Math.max(mathGap, Math.abs(subtotal + tax - total))
  }

  if (receipt_date && new Date(receipt_date) > new Date()) {
    reasons.push('Date is in the future')
  }

  return {
    merchant,
    currency,
    total,
    subtotal,
    tax,
    receipt_date,
    items,
    needs_review: reasons.length > 0,
    review_reason: reasons.length > 0 ? reasons.join('; ') : null,
    math_problem: mathProblem,
    math_gap: mathGap,
  }
}
