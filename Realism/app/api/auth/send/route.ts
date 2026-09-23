import { NextRequest, NextResponse } from 'next/server'
import { sapiomVerifySend, SapiomError } from '@/lib/sapiom'
import { rateLimit, setVerificationBinding } from '@/lib/upstash'

const E164_REGEX = /^\+[1-9]\d{1,14}$/
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(req: NextRequest) {
  let body: { phone?: string; email?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body.' },
      { status: 400 }
    )
  }

  const phone = body.phone?.trim()
  const email = body.email?.trim().toLowerCase()

  if (!phone && !email) {
    return NextResponse.json(
      { error: 'Phone number or email is required.' },
      { status: 400 }
    )
  }

  let contactValue: string
  let preludeType: 'phone_number' | 'email_address'

  if (email) {
    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: 'Invalid email address.' },
        { status: 400 }
      )
    }
    contactValue = email
    preludeType = 'email_address'
  } else {
    if (!phone || !E164_REGEX.test(phone)) {
      return NextResponse.json(
        { error: 'Invalid phone number format. Use E.164 format: +15551234567' },
        { status: 400 }
      )
    }
    contactValue = phone
    preludeType = 'phone_number'
  }

  // Per-contact rate limit: 5 code requests per hour (mitigates SMS pumping
  // and code flooding independent of upstream throttling).
  const rl = await rateLimit(`send:${contactValue}`, 5, 3600)
  if (!rl.success) {
    return NextResponse.json(
      { error: 'Too many attempts. Please wait before trying again.' },
      { status: 429 }
    )
  }

  try {
    const result = await sapiomVerifySend(contactValue, preludeType)
    console.log('[auth/send] Sapiom verification created, status:', result.status)

    if (!result.id) {
      console.error('[auth/send] Sapiom returned no verification ID:', result)
      return NextResponse.json(
        { error: 'Verification service did not return an ID. Please try again.' },
        { status: 502 }
      )
    }

    if (result.status === 'blocked') {
      console.warn('[auth/send] Prelude blocked delivery for contact type:', preludeType)
      return NextResponse.json(
        { error: 'Delivery was blocked. Please wait a few minutes and try again.' },
        { status: 429 }
      )
    }

    // Bind the verification ID to the contact server-side so /api/auth/verify
    // cannot be tricked into issuing a session for a different contact.
    await setVerificationBinding(
      result.id,
      contactValue,
      preludeType === 'email_address' ? 'email' : 'phone'
    )

    return NextResponse.json({ verificationId: result.id })
  } catch (err) {
    if (err instanceof SapiomError && err.status === 429) {
      return NextResponse.json(
        { error: 'Too many attempts. Please wait before trying again.' },
        { status: 429 }
      )
    }

    console.error('[auth/send] Sapiom Verify error:', err)
    return NextResponse.json(
      { error: 'Failed to send verification code. Please try again.' },
      { status: 500 }
    )
  }
}
