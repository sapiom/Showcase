import { NextRequest, NextResponse } from 'next/server'
import { createHmac } from 'crypto'
import { validateSession } from '@/lib/auth'

// HMAC-sign the OAuth state so the callback can prove it was issued by this
// server for this session (prevents credential-planting and open redirects
// via forged base64 state).
function signState(payload: string): string {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET is not set')
  const sig = createHmac('sha256', secret).update(payload).digest('base64url')
  return `${Buffer.from(payload).toString('base64url')}.${sig}`
}

// Only allow local, same-site redirect targets.
function sanitizeReturnTo(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/dashboard'
  }
  return value
}

export async function GET(req: NextRequest) {
  const token = req.cookies.get('realism-session')?.value
  if (!token) {
    return NextResponse.redirect(new URL('/?auth=required', req.url))
  }

  const userId = await validateSession(token)
  if (!userId) {
    return NextResponse.redirect(new URL('/?auth=required', req.url))
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID
  if (!clientId) {
    return NextResponse.json(
      { error: 'Spotify is not configured on this server' },
      { status: 503 }
    )
  }

  const returnTo = sanitizeReturnTo(req.nextUrl.searchParams.get('returnTo'))
  const state = signState(`${userId}:${returnTo}`)

  const scopes = [
    'user-top-read',
    'user-read-recently-played',
    'user-read-private',
  ].join(' ')

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: `${process.env.NEXT_PUBLIC_APP_URL}/api/connectors/spotify/callback`,
    scope: scopes,
    state,
  })

  return NextResponse.redirect(
    `https://accounts.spotify.com/authorize?${params}`
  )
}
