import { NextRequest, NextResponse } from 'next/server'
import { cleanAndValidate } from '../../../lib/validate'

export const maxDuration = 60

// 3 attempts x 18s + short pauses stays under the 60s limit
const ATTEMPT_TIMEOUT_MS = 18000
const RETRY_DELAYS_MS = [500, 1000]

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

async function callGemini(imageBase64: string, mimeType: string) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS)
  const started = Date.now()

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: PROMPT },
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

    console.log(`GEMINI OK in ${Date.now() - started}ms`)
    return text as string
  } catch (err: any) {
    console.error(`GEMINI FAILED after ${Date.now() - started}ms:`, err.message)
    if (err.name === 'AbortError') {
      throw new Error(`The AI did not answer within ${ATTEMPT_TIMEOUT_MS / 1000} seconds`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export async function POST(req: NextRequest) {
  try {
    const { imageBase64, mimeType } = await req.json()

    if (!imageBase64 || !mimeType) {
      return NextResponse.json({ error: 'No image received' }, { status: 400 })
    }

    let lastError = 'Unknown error'

    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      try {
        const text = await callGemini(imageBase64, mimeType)
        const cleaned = text.replace(/```json/g, '').replace(/```/g, '').trim()
        const parsed = JSON.parse(cleaned)
        const result = cleanAndValidate(parsed)
        return NextResponse.json({ ...result, ai_raw: text })
      } catch (err: any) {
        lastError = err.message || 'Unknown error'
        if (attempt < RETRY_DELAYS_MS.length) {
          await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]))
        }
      }
    }

    return NextResponse.json(
      { error: `Could not read this receipt (${lastError}). Please try again.` },
      { status: 503 }
    )
  } catch (err: any) {
    console.error('EXTRACT ROUTE ERROR:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
         }
