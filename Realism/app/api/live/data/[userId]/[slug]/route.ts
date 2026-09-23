import { NextRequest, NextResponse } from 'next/server'
import { getDataPlan, getCachedData, setCachedData } from '@/lib/live-apps'
import { executeAllFetches } from '@/lib/live-data-executor'
import { rateLimit } from '@/lib/upstash'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string; slug: string }> }
) {
  const { userId, slug } = await params

  if (!userId || !slug) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
  }

  // This endpoint is intentionally public (shared live apps) but triggers paid
  // upstream fetches on cache miss. Apply a per-IP rate limit (60 req/min) as
  // a cost-amplification control.
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  const rl = await rateLimit(`live-data:${ip}`, 60, 60)
  if (!rl.success) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  const plan = await getDataPlan(userId, slug)
  if (!plan) {
    return NextResponse.json(
      { error: 'App not found or data plan missing' },
      { status: 404 }
    )
  }

  const cached = await getCachedData(userId, slug)
  if (cached) {
    return NextResponse.json(
      { ...cached, cached: true },
      {
        headers: {
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        },
      }
    )
  }

  const result = await executeAllFetches(plan)

  await setCachedData(userId, slug, result, plan.cacheTTL)

  return NextResponse.json(result, {
    headers: {
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    },
  })
}
