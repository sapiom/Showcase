import { NextRequest, NextResponse } from 'next/server'
import { setConnectorCredentials } from '@/lib/live-apps'
import { validateSession } from '@/lib/auth'

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const code = searchParams.get('code')
  const state = searchParams.get('state')
  const error = searchParams.get('error')

  if (error) {
    return NextResponse.redirect(
      new URL('/dashboard?connector_error=spotify_denied', req.url)
    )
  }

  if (!code || !state) {
    return NextResponse.redirect(
      new URL('/dashboard?connector_error=spotify_invalid', req.url)
    )
  }

  // SECURITY FIX: Account Takeover & Identity Confusion Prevention.
  // We do NOT trust the userId from the OAuth state parameter. 
  // Instead, we strictly re-validate the current user's session to ensure 
  // the credentials are bound to the genuinely authenticated user.
  const sessionToken = req.cookies.get('realism-session')?.value
  if (!sessionToken) {
    return NextResponse.redirect(new URL('/?auth=required', req.url))
  }

  const userId = await validateSession(sessionToken)
  if (!userId) {
    return NextResponse.redirect(new URL('/?auth=required', req.url))
  }

  let returnTo = '/dashboard'
  let nonce = ''

  try {
    const decoded = Buffer.from(state, 'base64url').toString()
    const payload = JSON.parse(decoded)
    returnTo = payload.returnTo || '/dashboard'
    nonce = payload.nonce || ''
  } catch {
    return NextResponse.redirect(
      new URL('/dashboard?connector_error=spotify_state', req.url)
    )
  }

  // SECURITY FIX: CSRF Prevention.
  // Verify that the nonce in the state payload strictly matches the nonce cookie.
  const cookieNonce = req.cookies.get('spotify-oauth-nonce')?.value
  if (!cookieNonce || nonce !== cookieNonce) {
    return NextResponse.redirect(
      new URL('/dashboard?connector_error=spotify_state_mismatch', req.url)
    )
  }

  // SECURITY FIX: Open Redirect Prevention.
  // Ensure the decoded returnTo path is strictly a relative local path.
  if (!returnTo.startsWith('/') || returnTo.startsWith('//')) {
    returnTo = '/dashboard'
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      new URL('/dashboard?connector_error=spotify_config', req.url)
    )
  }

  let tokenData: {
    access_token: string
    refresh_token: string
    expires_in: number
    token_type: string
  }

  try {
    const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: `${process.env.NEXT_PUBLIC_APP_URL}/api/connectors/spotify/callback`,
      }),
    })

    if (!tokenRes.ok) {
      const errText = await tokenRes.text()
      console.error('[spotify/callback] Token exchange failed:', errText)
      return NextResponse.redirect(
        new URL('/dashboard?connector_error=spotify_token', req.url)
      )
    }

    tokenData = await tokenRes.json()
  } catch (err) {
    console.error('[spotify/callback] Token exchange error:', err)
    return NextResponse.redirect(
      new URL('/dashboard?connector_error=spotify_token', req.url)
    )
  }

  await setConnectorCredentials(userId, 'spotify', {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    expiresAt: new Date(Date.now() + tokenData.expires_in * 1000).toISOString(),
  })

  const redirectUrl = new URL(returnTo, req.url)
  redirectUrl.searchParams.set('connector_connected', 'spotify')

  const response = NextResponse.redirect(redirectUrl)
  
  // SECURITY FIX: Clean up the nonce cookie after successful authentication to prevent reuse.
  response.cookies.delete('spotify-oauth-nonce')

  return response
}