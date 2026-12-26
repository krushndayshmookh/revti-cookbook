// Sign-in through the central login server (Pocket ID, OpenID Connect) for an app that has
// its own sessions. It handles the trip to the login server and back; the app then starts
// its own session. No framework needed: the handlers take Node's request and response.
//
//   const central = createCentralLogin({ page: '/sign-in', onSignIn })
//   GET /api/auth/login     central.login      go to the login server, come back to ?next=/path
//   GET /api/auth/callback  central.callback   the address registered at the login server
//
// Two ways to start the app's session:
//   Cookie apps pass onSignIn, which sets the app's cookie. Return false to refuse the person.
//   Token apps leave it out. The browser comes back with ?signin=done and posts to a route of
//   the app that calls central.takeTicket(req, res), which gives the person once.
//
// A sign-in that did not work comes back to `page` with ?signin=denied|expired|failed|unavailable.
// Who may use the app is decided at the login server (the app's allowed groups).
// Settings: APP_URL, OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET. With no OIDC setting,
// central.enabled is false.
import crypto from 'node:crypto'
import * as oidc from 'openid-client'

const LOGIN_SECONDS = 10 * 60
const TICKET_SECONDS = 60

export function createCentralLogin({ page = '/', onSignIn, env = process.env } = {}) {
  const names = ['OIDC_ISSUER', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET']
  const enabled = names.some((name) => env[name])
  const missing = ['APP_URL', ...names].filter((name) => !env[name])
  if (enabled && missing.length) throw new Error(`central sign-in needs ${missing.join(', ')}`)

  const base = new URL(env.APP_URL || 'http://localhost')
  const secure = base.protocol === 'https:'
  const callbackUrl = new URL('/api/auth/callback', base).href
  const key = crypto.createHash('sha256').update(`central-login:${env.OIDC_CLIENT_SECRET}`).digest()

  // Values are signed, not encrypted. `kind` keeps one kind of cookie from passing as another.
  const mac = (kind, body) => crypto.createHmac('sha256', key).update(`${kind}.${body}`).digest()
  function seal(kind, value, seconds) {
    const body = Buffer.from(JSON.stringify({ ...value, exp: Date.now() + seconds * 1000 })).toString('base64url')
    return `${body}.${mac(kind, body).toString('base64url')}`
  }
  function open(kind, text) {
    const [body, signature] = text.split('.')
    if (!body || !signature) return null
    const given = Buffer.from(signature, 'base64url')
    const expected = mac(kind, body)
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null
    const value = JSON.parse(Buffer.from(body, 'base64url').toString())
    return value.exp > Date.now() ? value : null
  }

  const cookieName = (kind) => (secure ? `__Host-central-${kind}` : `central-${kind}`)
  function setCookie(res, kind, value, seconds) {
    res.appendHeader('Set-Cookie', `${cookieName(kind)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? '; Secure' : ''}`)
  }
  function readCookie(req, kind) {
    for (const part of (req.headers.cookie || '').split(';')) {
      const at = part.indexOf('=')
      if (part.slice(0, at).trim() === cookieName(kind)) return open(kind, part.slice(at + 1).trim())
    }
    return null
  }

  // Looked up on first use, so the app starts and its own login works while the login
  // server is down. A failed lookup is retried on the next request.
  let discovery
  function provider() {
    discovery ??= oidc
      .discovery(new URL(env.OIDC_ISSUER), env.OIDC_CLIENT_ID, env.OIDC_CLIENT_SECRET)
      .catch((err) => {
        discovery = undefined
        throw err
      })
    return discovery
  }

  // Only paths on this app, so ?next= cannot send people elsewhere.
  function safeNext(value) {
    try {
      const url = new URL(value || '/', base)
      if (url.origin === base.origin && !/^\/(\/|api\/)/.test(url.pathname)) return url.pathname + url.search
    } catch {}
    return '/'
  }
  const withResult = (path, result) => {
    const url = new URL(path, base)
    url.searchParams.set('signin', result)
    return url.pathname + url.search
  }
  const requestUrl = (req) => new URL(req.originalUrl || req.url || '/', base)
  function redirect(res, to) {
    res.statusCode = 302
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Location', to)
    res.end()
  }

  async function login(req, res) {
    if (!enabled) return redirect(res, withResult(page, 'unavailable'))
    try {
      const config = await provider()
      const verifier = oidc.randomPKCECodeVerifier()
      const state = oidc.randomState()
      const nonce = oidc.randomNonce()
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: callbackUrl,
        scope: 'openid profile',
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
        state,
        nonce,
      })
      const next = safeNext(requestUrl(req).searchParams.get('next'))
      setCookie(res, 'login', seal('login', { verifier, state, nonce, next }, LOGIN_SECONDS), LOGIN_SECONDS)
      redirect(res, url.href)
    } catch (err) {
      console.error('central sign-in: cannot reach the login server:', err.message)
      redirect(res, withResult(page, 'unavailable'))
    }
  }

  async function callback(req, res) {
    const started = enabled ? readCookie(req, 'login') : null
    if (!started) return redirect(res, withResult(page, 'expired'))
    let to = withResult(page, 'failed')
    try {
      const tokens = await oidc.authorizationCodeGrant(await provider(), requestUrl(req), {
        pkceCodeVerifier: started.verifier,
        expectedState: started.state,
        expectedNonce: started.nonce,
        idTokenExpected: true,
      })
      const claims = tokens.claims()
      const username = claims.preferred_username ?? null
      const user = { id: claims.sub, username, name: claims.name ?? username }
      if (!onSignIn) {
        setCookie(res, 'ticket', seal('ticket', { user }, TICKET_SECONDS), TICKET_SECONDS)
        to = withResult(started.next, 'done')
      } else {
        to = (await onSignIn(req, res, user)) === false ? withResult(page, 'denied') : started.next
      }
    } catch (err) {
      console.error('central sign-in failed:', err.error || err.code || err.message)
      if (err.error === 'access_denied') to = withResult(page, 'denied')
    }
    setCookie(res, 'login', '', 0)
    redirect(res, to)
  }

  /** The person who just signed in, or null. Other apps under the same domain count as same-site, so the origin is checked too. */
  function takeTicket(req, res) {
    if (!enabled || req.method !== 'POST' || req.headers.origin !== base.origin) return null
    const ticket = readCookie(req, 'ticket')
    setCookie(res, 'ticket', '', 0)
    return ticket?.user ?? null
  }

  return { enabled, login, callback, takeTicket }
}
