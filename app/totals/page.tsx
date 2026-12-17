import Link from 'next/link'
import { supabase } from '../../lib/supabase'

export const dynamic = 'force-dynamic'

type Bucket = { cents: number; count: number; review: number }
type Store = Record<string, Record<string, Bucket>>

const NO_CURRENCY = '-'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function monthLabel(key: string) {
  if (key === 'none') return 'No date'
  const [y, m] = key.split('-')
  return `${MONTHS[Number(m) - 1]} ${y}`
}

function fmt(cents: number) {
  return (cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function add(store: Store, key: string, cur: string, r: any) {
  if (!store[key]) store[key] = {}
  if (!store[key][cur]) store[key][cur] = { cents: 0, count: 0, review: 0 }

  const b = store[key][cur]
  b.cents += Math.round(Number(r.total) * 100)
  b.count += 1
  if (r.needs_review) b.review += 1
}

function Section({
  title,
  keys,
  store,
  label,
}: {
  title: string
  keys: string[]
  store: Store
  label: (key: string) => string
}) {
  return (
    <>
      <h2 className="text-lg font-bold mt-6 mb-2">{title}</h2>

      {keys.length === 0 && (
        <p className="text-sm text-gray-500">Nothing to show yet.</p>
      )}

      {keys.map((key) => (
        <div key={key} className="border rounded p-3 mb-3">
          <h3 className="font-bold">{label(key)}</h3>

          {Object.keys(store[key])
            .sort()
            .map((cur) => {
              const b = store[key][cur]
              return (
                <div key={cur} className="mt-1">
                  <div className="flex justify-between text-sm">
                    <span>
                      {cur === NO_CURRENCY ? 'No currency' : cur} · {b.count}{' '}
                      receipt{b.count === 1 ? '' : 's'}
                    </span>
                    <span className="font-bold">{fmt(b.cents)}</span>
                  </div>

                  {b.review > 0 && (
                    <p className="text-xs text-yellow-700">
                      ⚠ {b.review} of these still need review
                    </p>
                  )}
                </div>
              )
            })}
        </div>
      ))}
    </>
  )
}

export default async function TotalsPage() {
  const { data: receipts, error } = await supabase
    .from('receipts')
    .select('id, merchant, receipt_date, currency, total, needs_review, read_status')

  if (error) {
    console.error('TOTALS LOAD ERROR:', error)
    return (
      <div className="p-6">
        <p className="text-red-600">Error loading totals: {error.message}</p>
      </div>
    )
  }

  const all = receipts ?? []
  const waiting = all.filter((r) => r.read_status !== 'read').length
  const readOnes = all.filter((r) => r.read_status === 'read')
  const counted = readOnes.filter((r) => r.total !== null)
  const noTotal = readOnes.length - counted.length

  const byMonth: Store = {}
  const byShop: Store = {}

  for (const r of counted) {
    const cur = r.currency || NO_CURRENCY
    const month = r.receipt_date ? r.receipt_date.slice(0, 7) : 'none'
    const shop = (r.merchant || 'Unknown shop').trim().toUpperCase()

    add(byMonth, month, cur, r)
    add(byShop, shop, cur, r)
  }

  const months = Object.keys(byMonth).sort((a, b) =>
    a === 'none' ? 1 : b === 'none' ? -1 : b.localeCompare(a)
  )

  const shopCount = (key: string) =>
    Object.values(byShop[key]).reduce((n, b) => n + b.count, 0)

  const shops = Object.keys(byShop).sort(
    (a, b) => shopCount(b) - shopCount(a) || a.localeCompare(b)
  )

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <Link href="/" className="text-blue-600 underline text-sm">
        ← All receipts
      </Link>

      <h1 className="text-2xl font-bold mt-2">Totals</h1>

      <p className="text-sm text-gray-600 mt-1">
        {counted.length} receipt{counted.length === 1 ? '' : 's'} counted
        {waiting > 0 && ` · ${waiting} waiting to be read`}
        {noTotal > 0 && ` · ${noTotal} without a total`}
      </p>

      <p className="text-xs text-gray-500 mt-1">
        Receipts that still need review are included and marked.
      </p>

      <Section
        title="By month"
        keys={months}
        store={byMonth}
        label={monthLabel}
      />

      <Section
        title="By shop"
        keys={shops}
        store={byShop}
        label={(k) => k}
      />
    </div>
  )
                 }
