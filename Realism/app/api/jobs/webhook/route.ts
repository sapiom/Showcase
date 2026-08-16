import { NextRequest, NextResponse } from 'next/server'
import { inngest } from '@/lib/inngest'
import { Receiver } from '@upstash/qstash'
import { checkAndLockMessage, unlockMessage } from '@/lib/jobs'

// SECURITY FIX: Initialize QStash receiver for signature verification
const receiver = new Receiver({
  currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY || '',
  nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY || '',
})

export async function POST(req: NextRequest) {
  // SECURITY FIX: Verify provider signatures to reject unsigned/unauthenticated requests.
  const signature = req.headers.get('Upstash-Signature')
  const messageId = req.headers.get('Upstash-Message-Id')

  if (!signature || !messageId) {
    return NextResponse.json({ error: 'Missing QStash signature or message ID' }, { status: 401 })
  }

  const bodyText = await req.text()

  try {
    const isValid = await receiver.verify({ signature, body: bodyText })
    if (!isValid) throw new Error("Invalid signature")
  } catch (err) {
    return NextResponse.json({ error: 'Unauthorized: Invalid signature' }, { status: 401 })
  }

  let jobId: string | undefined

  try {
    const body = JSON.parse(bodyText)
    jobId = body.jobId
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!jobId) {
    return NextResponse.json({ error: 'jobId required' }, { status: 400 })
  }

  // SECURITY FIX: Persist a one-time delivery ID (Idempotency Key) with SETNX.
  // This prevents the same webhook request from being processed multiple times.
  const isDuplicate = await checkAndLockMessage(messageId)
  if (isDuplicate) {
    return NextResponse.json({ ok: true, note: 'Message already processed' })
  }

  try {
    await inngest.send({
      name: 'job/webhook',
      data: { jobId },
    })
  } catch (err) {
    console.error('[webhook] Failed to send Inngest event:', err)
    
    // SECURITY FIX: Do NOT swallow errors. If delivery fails, we release the idempotency lock 
    // and return a 500 status code so the upstream scheduler can properly retry the failed delivery.
    await unlockMessage(messageId)
    return NextResponse.json({ error: 'Event delivery failed' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}