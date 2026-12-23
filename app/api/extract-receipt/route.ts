import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '../../../lib/supabase'
import { cleanAndValidate } from '../../../lib/validate'
import { findDuplicates, duplicateReason } from '../../../lib/duplicates'

export const maxDuration = 60

// Cheap, fast model for the first reading
const FIRST_MODEL = 'gemini-flash-lite-latest'
const FIRST_TIMEOUT_MS = 18000

// Stronger model for re-reads, used only when the arithmetic fails
const REREAD_MODEL = 'gemini-flash-latest'
const REREAD_TIMEOUT_MS = 25000

const RETRY_DELAYS_MS = [800] // quick retry if an AI call itself fails
const MAX_REREADS = 2 // extra reads when the arithmetic does not add up
const DEADLINE_MS = 50000 // never start a call that could run past this

const PROMPT = `You are reading a photo of a shop receipt. Extract the data and respond ONLY with JSON in exactly this format, with no markdown:

{
  "merchant": "shop name, or null",
  "receipt_date": "YYYY-MM-DD, or null",
  "currency": "3-letter code such as KES, or null",
  "subtotal": 0,
  "tax": 0,
  "total": 0,
  "items": [
    { "name": "item name", "quantity": 1, "line_total": 0 }
  ]
}

Rules:
- Copy numbers exactly as printed. Never calculate, estimate or guess.
- Use null for anything you cannot clearly see. Do not invent items.
- subtotal is the amount before tax and tax is the total tax amount, but only if they are printed on the receipt. Otherwise use null.
- Numbers must be plain numbers: no currency symbols and no thousands separators.
- If a date like 03/04/2026 is ambiguous, read it as day/month/year.
- line_total is the total price printed for that line.
- If the image is not a receipt, return null values and an empty items list.`

// Added on re-reads. It does not reveal any expected totals.
const RETRY_NOTE = `

Note: an earlier reading of this receipt did not add up. Read it again slowly and check every line. Pay special attention to repeated identical lines, voided or returned entries (these are negative amounts), and digits that look alike. Only report what is actually printed.`

async function callGemini(
  imageBase64: string,
  mimeType: string,
  model: string,
  timeoutMs: number,
  retryHint: boolean
) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const started = Date.now()

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: retryHint ? PROMPT + RETRY_NOTE : PROMPT },
                { inline_data: { mime_type: mimeType, data: imageBase64 } },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    )

    const data = await response.json()

    if (data.error) {
      throw new Error(data.error.message || 'Gemini error')
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text
    if (!text) {
      throw new Error('Empty reply from the AI')
    }

    console.log(`GEMINI OK (${model}) in ${Date.now() - started}ms`)
    return text as string
  } catch (err: any) {
    console.error(
      `GEMINI FAILED (${model}) after ${Date.now() - started}ms:`,
      err.message
    )
    if (err.name === 'AbortError') {
      throw new Error(`The AI did not answer within ${timeoutMs / 1000} seconds`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

async function loadImage(url: string) {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) {
    throw new Error('Could not load the receipt photo')
  }
  const buffer = await res.arrayBuffer()
  return {
    base64: Buffer.from(buffer).toString('base64'),
    mimeType: res.headers.get('content-type') || 'image/jpeg',
  }
}

type Reading = {
  result: ReturnType<typeof cleanAndValidate>
  raw: string
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now()

  try {
    const { receiptId } = await req.json()

    if (!receiptId) {
      return NextResponse.json({ error: 'No receipt id' }, { status: 400 })
    }

    const { data: receipt, error: loadError } = await supabase
      .from('receipts')
      .select('id, image_url, read_status')
      .eq('id', receiptId)
      .single()

    if (loadError || !receipt) {
      return NextResponse.json({ error: 'Receipt not found' }, { status: 404 })
    }

    if (receipt.read_status === 'read') {
      return NextResponse.json({ ok: true })
    }

    if (!receipt.image_url) {
      return NextResponse.json({ error: 'This receipt has no photo' }, { status: 400 })
    }

    const { base64, mimeType } = await loadImage(receipt.image_url)

    let lastError = 'Unknown error'

    // Is there time for one more AI call before the 60 second limit?
    const canAffordAnother = (timeoutMs: number) =>
      Date.now() - startedAt + timeoutMs < DEADLINE_MS

    // One reading of the photo, with a quick retry if the AI call itself fails
    const readOnce = async (
      model: string,
      timeoutMs: number,
      retryHint: boolean
    ): Promise<Reading | null> => {
      for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
        try {
          const text = await callGemini(base64, mimeType, model, timeoutMs, retryHint)
          const cleaned = text.replace(/```json/g, '').replace(/```/g, '').trim()
          return { result: cleanAndValidate(JSON.parse(cleaned)), raw: text }
        } catch (err: any) {
          lastError = err.message || 'Unknown error'
          const isLast = attempt === RETRY_DELAYS_MS.length
          if (isLast || !canAffordAnother(timeoutMs)) break
          await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]))
        }
      }
      return null
    }

    let best = await readOnce(FIRST_MODEL, FIRST_TIMEOUT_MS, false)

    if (!best) {
      return NextResponse.json(
        { error: `Could not read this receipt (${lastError}). Try again in a few minutes.` },
        { status: 503 }
      )
    }

    // If the numbers do not add up, re-read with the stronger model and keep the best reading
    let reads = 1
    let bestFrom = 1

    while (
      best.result.math_problem &&
      reads <= MAX_REREADS &&
      canAffordAnother(REREAD_TIMEOUT_MS)
    ) {
      const again = await readOnce(REREAD_MODEL, REREAD_TIMEOUT_MS, true)
      reads += 1

      if (!again) break

      console.log(
        `REREAD ${reads} with ${REREAD_MODEL}: gap ${again.result.math_gap} (best so far ${best.result.math_gap})`
      )

      const better =
        (!again.result.math_problem && best.result.math_problem) ||
        (again.result.math_problem &&
          best.result.math_problem &&
          again.result.math_gap < best.result.math_gap)

      if (better) {
        best = again
        bestFrom = reads
      }
    }

    const result = best.result
    const rawText = best.raw

    console.log(
      `READS: ${reads}, used reading ${bestFrom}, still a math problem: ${result.math_problem}`
    )

    if (result.math_problem && reads > 1) {
      result.needs_review = true
      result.review_reason = [
        result.review_reason,
        `Read ${reads} times and none added up`,
      ]
        .filter(Boolean)
        .join('; ')
    }

    // Flag possible duplicates (same shop, date and total as another receipt)
    const dupes = await findDuplicates({
      id: receiptId,
      merchant: result.merchant,
      receipt_date: result.receipt_date,
      total: result.total,
    })

    if (dupes > 0) {
      result.needs_review = true
      result.review_reason = [result.review_reason, duplicateReason(dupes)]
        .filter(Boolean)
        .join('; ')
    }

    // Save the items first, but only if none exist yet (prevents duplicates on a retry)
    const { count: existing } = await supabase
      .from('receipt_items')
      .select('id', { count: 'exact', head: true })
      .eq('receipt_id', receiptId)

    if (!existing && result.items.length > 0) {
      const { error: itemsError } = await supabase.from('receipt_items').insert(
        result.items.map((it: any, i: number) => ({
          receipt_id: receiptId,
          name: it.name,
          quantity: it.quantity,
          line_total: it.line_total,
          position: i,
        }))
      )

      if (itemsError) {
        console.error('ITEMS INSERT ERROR:', itemsError)
        return NextResponse.json({ error: 'Could not save the items' }, { status: 500 })
      }
    }

    // Mark the receipt as read last
    const { error: updateError } = await supabase
      .from('receipts')
      .update({
        merchant: result.merchant,
        receipt_date: result.receipt_date,
        currency: result.currency,
        subtotal: result.subtotal,
        tax: result.tax,
        total: result.total,
        needs_review: result.needs_review,
        review_reason: result.review_reason,
        ai_raw: rawText,
        read_status: 'read',
      })
      .eq('id', receiptId)

    if (updateError) {
      console.error('RECEIPT UPDATE ERROR:', updateError)
      return NextResponse.json({ error: 'Could not save the receipt' }, { status: 500 })
    }

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error('EXTRACT ROUTE ERROR:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
