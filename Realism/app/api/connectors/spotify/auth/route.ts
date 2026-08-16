import { NextRequest, NextResponse } from 'next/server'
import { validateSession } from '@/lib/auth'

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

  let returnTo = req.nextUrl.searchParams.get('returnTo') ?? '/dashboard'
  
  // SECURITY FIX: Open Redirect Prevention.
  // Ensure the returnTo path is strictly a relative local path.
  // Reject absolute URLs or protocol-relative URLs (//evil.com).
  if (!returnTo.startsWith('/') || returnTo.startsWith('//')) {
    returnTo = '/dashboard'
  }

  // SECURITY FIX: CSRF Prevention.
  // Generate a random nonce to securely bind the OAuth flow to the current browser session.
  // We no longer expose the userId in the unsigned state parameter to prevent spoofing.
  const nonce = crypto.randomUUID()
  const statePayload = JSON.stringify({ returnTo, nonce })
  const state = Buffer.from(statePayload).toString('base64url')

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

  const response = NextResponse.redirect(
    `https://accounts.spotify.com/authorize?${params}`
  )

  // SECURITY FIX: Set the nonce in a short-lived, HTTP-only, secure cookie.
  response.cookies.set({
    name: 'spotify-oauth-nonce',
    value: nonce,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 600, // Valid for 10 minutes
  })

  return response
}