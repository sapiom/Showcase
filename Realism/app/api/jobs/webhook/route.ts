import { NextRequest, NextResponse } from 'next/server'
import { inngest } from '@/lib/inngest'
import { getJob } from '@/lib/jobs'

export async function POST(req: NextRequest) {
  let jobId: string | undefined

  try {
    const body = await req.json()
    jobId = body.jobId
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  if (!jobId) {
    return NextResponse.json({ error: 'jobId required' }, { status: 400 })
  }

  // NOTE: QStash request signatures cannot be verified here because the
  // signing keys are managed by the Sapiom proxy (not available to this app).
  // Compensating control: only dispatch executions for jobs that actually
  // exist, are persistent (scheduled), and are not paused — so a forged POST
  // cannot run arbitrary or completed jobs even if a jobId leaks.
  const job = await getJob(jobId)
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }
  if (job.type !== 'persistent' || job.status === 'paused') {
    return NextResponse.json({ ok: true, skipped: true })
  }

  try {
    await inngest.send({
      name: 'job/webhook',
      data: { jobId },
    })
  } catch (err) {
    console.error('[webhook] Failed to send Inngest event:', err)
  }

  // Always 200 to prevent QStash retries
  return NextResponse.json({ ok: true })
}
