import path from 'node:path'
import compression from 'compression'
import express from 'express'
import helmet from 'helmet'
import { clientIp, createAuth } from './auth.js'
import { createCentralLogin } from './central-login.js'
import { createRenderer, SITE_DESCRIPTION, SITE_NAME } from './html.js'
import { createRecipeStore } from './recipes.js'
import { explain, idParam, listQuery, loginInput, recipeInput, sniffImage } from './validation.js'

const PHOTO_MAX = 3 * 1024 * 1024
const THUMB_MAX = 400 * 1024

export function createApp({ pool, config, log = console }) {
  const app = express()
  const auth = createAuth(config)
  const store = createRecipeStore(pool)
  const render = createRenderer(config.webDist)

  app.disable('x-powered-by')
  // The ingress and the Cloudflare tunnel sit on private addresses in front of the app.
  app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal'])

  app.get('/healthz', async (_req, res) => {
    try {
      await pool.query('select 1')
      res.json({ ok: true })
    } catch {
      res.status(503).json({ ok: false })
    }
  })

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // Component libraries set inline styles; scripts stay locked to our own files.
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  )
  app.use(compression())

  // ---------- API ----------
  const api = express.Router()
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  api.use(express.json({ limit: '200kb' }))

  api.post('/login', (req, res) => {
    const limit = auth.limiter(clientIp(req))
    if (limit.retryAfter) {
      const mins = Math.ceil(limit.retryAfter / 60)
      res.set('Retry-After', String(limit.retryAfter))
      return res.status(429).json({ error: `Too many wrong tries. Please wait ${mins} minute${mins === 1 ? '' : 's'} and try again.` })
    }
    const parsed = loginInput.safeParse(req.body)
    if (!parsed.success || !auth.checkPassword(parsed.data.password)) {
      limit.fail()
      return res.status(401).json({ error: 'That password is not right. Please try again.' })
    }
    res.json(auth.issueToken())
  })

  // Sign-in at the central login server. Who may add recipes that way is set there. The page
  // comes back to /sign-in and swaps its one-time ticket for the usual token.
  const central = createCentralLogin({ page: '/sign-in', env: config.central })
  api.get('/auth/login', central.login)
  api.get('/auth/callback', central.callback)
  api.get('/auth/status', (_req, res) => res.json({ central: central.enabled }))
  api.post('/login/central', (req, res) => {
    if (!central.takeTicket(req, res)) return res.status(401).json({ error: 'Signing in did not work. Please try again.' })
    res.json(auth.issueToken())
  })

  // A signed-in browser gets a fresh token on each visit, so it stays signed in while it is used.
  api.get('/session', (req, res) => {
    const signedIn = auth.isSignedIn(req)
    res.json(signedIn ? { signedIn, ...auth.issueToken() } : { signedIn })
  })

  api.get('/recipes', async (req, res) => {
    const parsed = listQuery.safeParse({ q: req.query.q, category: req.query.category })
    if (!parsed.success) return res.status(400).json({ error: 'That search is too long.' })
    res.json(await store.list({ ...parsed.data, includeDrafts: auth.isSignedIn(req) }))
  })

  api.get('/recipes/:slug', async (req, res) => {
    const recipe = req.params.slug.length <= 200 ? await store.getBySlug(req.params.slug, { includeDrafts: auth.isSignedIn(req) }) : null
    if (!recipe) return res.status(404).json({ error: 'We could not find that recipe.' })
    res.json({ recipe })
  })

  const parseRecipe = (req, res) => {
    const parsed = recipeInput.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: explain(parsed.error) })
      return null
    }
    return parsed.data
  }
  const parseId = (req, res) => {
    if (idParam.safeParse(req.params.id).success) return req.params.id
    res.status(404).json({ error: 'We could not find that recipe.' })
    return null
  }
  const notFound = (res) => res.status(404).json({ error: 'We could not find that recipe. It may have been deleted.' })

  api.post('/recipes', auth.requireAuth, async (req, res) => {
    const input = parseRecipe(req, res)
    if (!input) return
    res.status(201).json({ recipe: await store.create(input) })
  })

  api.put('/recipes/:id', auth.requireAuth, async (req, res) => {
    const id = parseId(req, res)
    const input = id && parseRecipe(req, res)
    if (!input) return
    const recipe = await store.update(id, input)
    if (!recipe) return notFound(res)
    res.json({ recipe })
  })

  api.delete('/recipes/:id', auth.requireAuth, async (req, res) => {
    const id = parseId(req, res)
    if (!id) return
    if (!(await store.remove(id))) return notFound(res)
    res.json({ ok: true })
  })

  // The photo arrives as the raw request body. ?variant=thumb stores the small copy
  // used on cards and in link previews.
  api.put('/recipes/:id/photo', auth.requireAuth, express.raw({ type: () => true, limit: PHOTO_MAX }), async (req, res) => {
    const id = parseId(req, res)
    if (!id) return
    const variant = req.query.variant === 'thumb' ? 'thumb' : 'photo'
    const body = Buffer.isBuffer(req.body) ? req.body : null
    const kind = body && sniffImage(body)
    if (!kind) return res.status(415).json({ error: 'That file is not a photo we can use. Please pick a JPEG, PNG or WebP picture.' })
    if (variant === 'thumb' && body.length > THUMB_MAX) return res.status(413).json({ error: 'The small copy of the photo is too large.' })
    const recipe = await store.setPhoto(id, variant, body, kind.type)
    if (!recipe) return notFound(res)
    res.json({ recipe })
  })

  api.delete('/recipes/:id/photo', auth.requireAuth, async (req, res) => {
    const id = parseId(req, res)
    if (!id) return
    const recipe = await store.clearPhoto(id)
    if (!recipe) return notFound(res)
    res.json({ recipe })
  })

  api.use((_req, res) => res.status(404).json({ error: 'Not found.' }))
  app.use('/api', api)

  // ---------- Photos ----------
  // The address contains a hash of the picture, so it can be cached for good.
  app.get('/photos/:name', async (req, res) => {
    const m = /^([0-9a-f]{32})(?:\.(?:jpg|png|webp))?$/.exec(req.params.name)
    const photo = m && (await store.photoByHash(m[1]))
    if (!photo) return res.status(404).type('text/plain').send('Not found')
    const etag = `"${m[1]}"`
    res.set({
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: etag,
      'Cross-Origin-Resource-Policy': 'cross-origin',
    })
    if ((req.get('if-none-match') || '').split(/\s*,\s*/).some((t) => t.replace(/^W\//, '') === etag)) return res.status(304).end()
    res.type(photo.type).send(photo.bytes)
  })

  // ---------- Frontend ----------
  app.use(
    express.static(config.webDist, {
      index: false,
      setHeaders(res, file) {
        const immutable = file.includes(`${path.sep}assets${path.sep}`)
        res.set('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache')
      },
    }),
  )

  const origin = (req) => config.publicUrl || `${req.protocol}://${req.get('host')}`
  const sendPage = (req, res, status, meta) => {
    const base = origin(req)
    res
      .status(status)
      .set('Cache-Control', 'no-cache')
      .type('html')
      .send(render({ title: SITE_NAME, description: SITE_DESCRIPTION, url: base + req.path, image: `${base}/og-default.png`, imageType: 'image/png', ...meta }))
  }

  app.get('/', (req, res) => sendPage(req, res, 200, {}))
  app.get(['/sign-in', '/new', '/edit/:slug'], (req, res) => sendPage(req, res, 200, { noindex: true }))

  app.get('/r/:slug', async (req, res) => {
    const base = origin(req)
    const recipe = req.params.slug.length <= 200 ? await store.getBySlug(req.params.slug) : null
    // Drafts and unknown links get the plain page; the app then shows the draft (when
    // signed in) or a friendly "not found".
    if (!recipe) return sendPage(req, res, 200, { noindex: true })
    const facts = [recipe.category, recipe.servings && `Serves ${recipe.servings}`].filter(Boolean).join(' · ')
    const image = recipe.thumbUrl || recipe.photoUrl
    sendPage(req, res, 200, {
      title: `${recipe.title} | ${SITE_NAME}`,
      description: recipe.description || [facts, `A recipe from ${SITE_NAME}.`].filter(Boolean).join(' · '),
      url: `${base}/r/${encodeURIComponent(recipe.slug)}`,
      type: 'article',
      ...(image ? { image: base + image, imageType: image.endsWith('.png') ? 'image/png' : image.endsWith('.webp') ? 'image/webp' : 'image/jpeg' } : {}),
    })
  })

  app.use((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(404).json({ error: 'Not found.' })
    if (path.extname(req.path)) return res.status(404).type('text/plain').send('Not found')
    sendPage(req, res, 404, { noindex: true })
  })

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: req.path.endsWith('/photo') ? 'That photo is too large. Please try a smaller one.' : 'That is too much text to save at once.' })
    }
    if (err.type === 'entity.parse.failed' || err.status === 400) return res.status(400).json({ error: 'We could not read that request.' })
    log.error(`${req.method} ${req.path}: ${err.stack || err}`)
    if (res.headersSent) return res.end()
    res.status(500).json({ error: 'Something went wrong on our side. Please try again in a moment.' })
  })

  return { app, store, auth }
}
