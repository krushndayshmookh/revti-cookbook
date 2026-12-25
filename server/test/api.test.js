import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { seedIfEmpty } from '../src/seed.js'
import { JPEG, PASSWORD, PNG, startServer, WEBP } from './helpers.js'

let s
let token
const quiet = { warn() {}, info() {} }

before(async () => {
  s = await startServer()
  await seedIfEmpty(s.store, s.config.seedDir, quiet)
  token = await s.login()
})
after(() => s.close())

const sample = (over = {}) => ({
  title: 'Masala Chai',
  category: 'Drinks',
  description: 'Strong, sweet and spiced.',
  servings: '2 cups',
  prepMinutes: 2,
  cookMinutes: 8,
  ingredients: [{ heading: '', items: ['water 1 cup', 'milk 1 cup', 'tea 2 tsp'] }],
  steps: [{ heading: '', items: ['boil water with spices', 'add tea and milk', 'strain'] }],
  notes: 'More ginger in winter.',
  published: true,
  ...over,
})

test('healthz checks the database', async () => {
  const r = await s.call('GET', '/healthz')
  assert.equal(r.status, 200)
  assert.deepEqual(r.data, { ok: true })
})

test('seed: the noodles recipe is imported once, published, with its sections', async () => {
  assert.equal(await seedIfEmpty(s.store, s.config.seedDir, quiet), 0, 'second run imports nothing')
  const list = await s.call('GET', '/api/recipes')
  assert.equal(list.status, 200)
  assert.equal(list.data.recipes.length, 1)
  assert.equal(list.data.recipes[0].title, "Revti's Noodles")
  assert.equal(list.data.recipes[0].slug, 'revtis-noodles')
  const one = await s.call('GET', '/api/recipes/revtis-noodles')
  assert.equal(one.data.recipe.published, true)
  assert.deepEqual(one.data.recipe.ingredients.map((x) => x.heading), ['for boiling noodles', 'for saute'])
  assert.equal(one.data.recipe.ingredients[1].items.length, 14)
  assert.equal(one.data.recipe.steps[1].items.length, 10)
  assert.match(one.data.recipe.notes, /adjust chilly/)
})

test('login: wrong password, malformed body, right password', async () => {
  assert.equal((await s.call('POST', '/api/login', { json: { password: 'nope' } })).status, 401)
  assert.equal((await s.call('POST', '/api/login', { json: {} })).status, 401)
  assert.equal((await s.call('POST', '/api/login', { body: '{bad', headers: { 'content-type': 'application/json' } })).status, 400)
  const ok = await s.call('POST', '/api/login', { json: { password: PASSWORD } })
  assert.equal(ok.status, 200)
  assert.match(ok.data.token, /^v1\.\d+\./)
  assert.ok(ok.data.expiresAt > Date.now() + 89 * 86_400_000)
  assert.equal((await s.call('GET', '/api/session', { token: ok.data.token })).data.signedIn, true)
  assert.equal((await s.call('GET', '/api/session')).data.signedIn, false)
  assert.equal((await s.call('GET', '/api/session', { token: 'v1.9999999999999.AAAA' })).data.signedIn, false)
})

test('a signed-in visit renews the session; a signed-out one gets no token', async () => {
  const first = (await s.call('POST', '/api/login', { json: { password: PASSWORD } })).data
  const renewed = (await s.call('GET', '/api/session', { token: first.token })).data
  assert.equal(renewed.signedIn, true)
  assert.match(renewed.token, /^v1\.\d+\./)
  assert.ok(renewed.expiresAt >= first.expiresAt)
  const made = await s.call('POST', '/api/recipes', { token: renewed.token, json: { ...sample(), title: 'Renewed token works' } })
  assert.equal(made.status, 201)
  assert.equal((await s.call('DELETE', `/api/recipes/${made.data.recipe.id}`, { token: renewed.token })).status, 200)
  for (const t of [undefined, 'v1.9999999999999.AAAA']) {
    const out = (await s.call('GET', '/api/session', { token: t })).data
    assert.deepEqual(out, { signedIn: false })
  }
})

test('every write needs the token', async () => {
  const bad = 'v1.9999999999999.bm90LWEtc2lnbmF0dXJl'
  for (const t of [undefined, bad]) {
    assert.equal((await s.call('POST', '/api/recipes', { token: t, json: sample() })).status, 401)
    assert.equal((await s.call('PUT', '/api/recipes/1', { token: t, json: sample() })).status, 401)
    assert.equal((await s.call('DELETE', '/api/recipes/1', { token: t })).status, 401)
    assert.equal((await s.call('PUT', '/api/recipes/1/photo', { token: t, body: PNG, headers: { 'content-type': 'image/png' } })).status, 401)
    assert.equal((await s.call('DELETE', '/api/recipes/1/photo', { token: t })).status, 401)
  }
  assert.equal((await s.call('GET', '/api/recipes')).data.recipes.length, 1, 'nothing was written')
})

test('create, read, edit, delete', async () => {
  const created = await s.call('POST', '/api/recipes', { token, json: sample() })
  assert.equal(created.status, 201)
  const r = created.data.recipe
  assert.equal(r.slug, 'masala-chai')
  assert.equal(r.cookMinutes, 8)

  const again = await s.call('POST', '/api/recipes', { token, json: sample() })
  assert.equal(again.data.recipe.slug, 'masala-chai-2', 'same name gets its own link')

  const edited = await s.call('PUT', `/api/recipes/${r.id}`, { token, json: sample({ title: 'Ginger Chai', cookMinutes: null }) })
  assert.equal(edited.status, 200)
  assert.equal(edited.data.recipe.title, 'Ginger Chai')
  assert.equal(edited.data.recipe.slug, 'masala-chai', 'the link survives a rename')
  assert.equal(edited.data.recipe.cookMinutes, null)
  assert.equal((await s.call('GET', '/api/recipes/masala-chai')).data.recipe.title, 'Ginger Chai')

  assert.equal((await s.call('DELETE', `/api/recipes/${r.id}`, { token })).status, 200)
  assert.equal((await s.call('GET', '/api/recipes/masala-chai')).status, 404)
  assert.equal((await s.call('DELETE', `/api/recipes/${r.id}`, { token })).status, 404)
  assert.equal((await s.call('PUT', `/api/recipes/${r.id}`, { token, json: sample() })).status, 404)
  assert.equal((await s.call('DELETE', `/api/recipes/${again.data.recipe.id}`, { token })).status, 200)
  assert.equal((await s.call('DELETE', '/api/recipes/abc', { token })).status, 404)
})

test('validation errors come back as plain sentences', async () => {
  const noTitle = await s.call('POST', '/api/recipes', { token, json: sample({ title: '  ' }) })
  assert.equal(noTitle.status, 400)
  assert.equal(noTitle.data.error, 'Please give the recipe a name.')
  const long = await s.call('POST', '/api/recipes', { token, json: sample({ description: 'd'.repeat(601) }) })
  assert.equal(long.status, 400)
  assert.equal(long.data.error, 'The description is too long.')
  assert.equal((await s.call('POST', '/api/recipes', { token, json: sample({ extra: 1 }) })).status, 400)
  assert.equal((await s.call('POST', '/api/recipes', { token, json: sample({ prepMinutes: 'ten' }) })).status, 400)
  const huge = await s.call('POST', '/api/recipes', { token, json: sample({ notes: 'n'.repeat(300_000) }) })
  assert.equal(huge.status, 413)
  assert.equal((await s.call('GET', `/api/recipes?q=${'x'.repeat(101)}`)).status, 400)
})

test('drafts are visible only when signed in', async () => {
  const draft = (await s.call('POST', '/api/recipes', { token, json: sample({ title: 'Secret Biryani', published: false }) })).data.recipe
  assert.equal(draft.published, false)

  const pub = await s.call('GET', '/api/recipes')
  assert.ok(!pub.data.recipes.some((x) => x.slug === draft.slug))
  assert.ok(!pub.data.categories.some((c) => c.name === 'Drinks'), 'a draft does not reveal its category')
  assert.equal((await s.call('GET', `/api/recipes/${draft.slug}`)).status, 404)
  assert.equal((await s.call('GET', '/api/recipes?q=biryani')).data.recipes.length, 0)
  const page = await s.call('GET', `/r/${draft.slug}`)
  assert.ok(!page.text.includes('Secret Biryani'), 'the public page head does not leak the draft')

  const mine = await s.call('GET', '/api/recipes', { token })
  assert.ok(mine.data.recipes.some((x) => x.slug === draft.slug))
  assert.equal((await s.call('GET', `/api/recipes/${draft.slug}`, { token })).status, 200)

  await s.call('PUT', `/api/recipes/${draft.id}`, { token, json: sample({ title: 'Secret Biryani', published: true }) })
  assert.equal((await s.call('GET', `/api/recipes/${draft.slug}`)).status, 200)
  await s.call('DELETE', `/api/recipes/${draft.id}`, { token })
})

test('Devanagari round-trips and is found by search; search covers ingredients and categories filter', async () => {
  const title = 'कांदा पोहे'
  const made = await s.call('POST', '/api/recipes', {
    token,
    json: sample({ title, category: 'नाश्ता', description: 'महाराष्ट्रीयन नाश्ता', ingredients: [{ heading: 'साहित्य', items: ['जाड पोहे २ वाट्या', 'कांदा १', 'शेंगदाणे'] }], steps: [{ heading: '', items: ['पोहे धुवून घ्या'] }] }),
  })
  assert.equal(made.status, 201)
  const slug = made.data.recipe.slug
  assert.equal(slug, 'कांदा-पोहे')

  const got = await s.call('GET', `/api/recipes/${encodeURIComponent(slug)}`)
  assert.equal(got.status, 200)
  assert.equal(got.data.recipe.title, title)
  assert.equal(got.data.recipe.ingredients[0].items[0], 'जाड पोहे २ वाट्या')

  const find = async (q) => (await s.call('GET', `/api/recipes?q=${encodeURIComponent(q)}`)).data.recipes.map((x) => x.title)
  assert.deepEqual(await find('पोहे'), [title])
  assert.deepEqual(await find('शेंगदाणे'), [title], 'by ingredient')
  assert.deepEqual(await find('CABBAGE'), ["Revti's Noodles"], 'by ingredient, any letter case')
  assert.deepEqual(await find('noodles'), ["Revti's Noodles"])
  assert.deepEqual(await find('100%'), [], 'wildcards are taken literally')
  assert.deepEqual(await find('zzz'), [])

  const byCat = await s.call('GET', `/api/recipes?category=${encodeURIComponent('नाश्ता')}`)
  assert.deepEqual(byCat.data.recipes.map((x) => x.title), [title])
  assert.deepEqual(byCat.data.categories.map((c) => c.name).sort(), ['Noodles', 'नाश्ता'].sort())

  const page = await s.call('GET', `/r/${encodeURIComponent(slug)}`)
  assert.match(page.text, /<title>कांदा पोहे \| Revti&#39;s Cookbook<\/title>/)
  await s.call('DELETE', `/api/recipes/${made.data.recipe.id}`, { token })
})

test('photos: type check by content, size limit, caching, removal', async () => {
  const r = (await s.call('POST', '/api/recipes', { token, json: sample({ title: 'Photo Test' }) })).data.recipe
  const put = (body, type, variant = '') => s.call('PUT', `/api/recipes/${r.id}/photo${variant}`, { token, body, headers: { 'content-type': type } })

  const svg = await put(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/png')
  assert.equal(svg.status, 415, 'a lying content type does not help')
  assert.equal((await put(Buffer.from('GIF89a' + 'x'.repeat(40)), 'image/gif')).status, 415)
  assert.equal((await put(Buffer.alloc(0), 'image/jpeg')).status, 415)
  const tooBig = await put(Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)]), 'image/png')
  assert.equal(tooBig.status, 413)
  assert.equal((await put(Buffer.concat([PNG, Buffer.alloc(401 * 1024)]), 'image/png', '?variant=thumb')).status, 413)

  for (const [bytes, type, ext] of [[JPEG, 'image/jpeg', 'jpg'], [WEBP, 'image/webp', 'webp'], [PNG, 'application/octet-stream', 'png']]) {
    const ok = await put(bytes, type)
    assert.equal(ok.status, 200)
    assert.match(ok.data.recipe.photoUrl, new RegExp(`^/photos/[0-9a-f]{32}\\.${ext}$`))
  }
  const thumb = await put(JPEG, 'image/jpeg', '?variant=thumb')
  assert.match(thumb.data.recipe.thumbUrl, /\.jpg$/)

  const url = thumb.data.recipe.photoUrl
  const res = await fetch(s.base + url)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'image/png')
  assert.equal(res.headers.get('cache-control'), 'public, max-age=31536000, immutable')
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
  const etag = res.headers.get('etag')
  assert.ok(etag)
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), PNG)
  const cached = await fetch(s.base + url, { headers: { 'if-none-match': etag } })
  assert.equal(cached.status, 304)

  const page = await s.call('GET', `/r/${r.slug}`)
  assert.ok(page.text.includes(`<meta property="og:image" content="https://cookbook.example${thumb.data.recipe.thumbUrl}">`))

  assert.equal((await fetch(`${s.base}/photos/${'0'.repeat(32)}.jpg`)).status, 404)
  assert.equal((await fetch(`${s.base}/photos/nope`)).status, 404)
  assert.equal((await put(PNG, 'image/png')).status, 200)
  const cleared = await s.call('DELETE', `/api/recipes/${r.id}/photo`, { token })
  assert.equal(cleared.data.recipe.photoUrl, null)
  assert.equal(cleared.data.recipe.thumbUrl, null)
  assert.equal((await fetch(s.base + url)).status, 404)
  await s.call('DELETE', `/api/recipes/${r.id}`, { token })
  assert.equal((await s.call('PUT', '/api/recipes/999999/photo', { token, body: PNG })).status, 404)
})

test('recipe pages carry their own title and preview tags, safely escaped', async () => {
  const page = await s.call('GET', '/r/revtis-noodles')
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-type'), /text\/html/)
  assert.ok(page.text.includes('<title>Revti&#39;s Noodles | Revti&#39;s Cookbook</title>'))
  assert.ok(page.text.includes('<meta property="og:title" content="Revti&#39;s Noodles | Revti&#39;s Cookbook">'))
  assert.ok(page.text.includes('<meta property="og:url" content="https://cookbook.example/r/revtis-noodles">'))
  assert.ok(page.text.includes('<meta property="og:image" content="https://cookbook.example/og-default.png">'))
  assert.ok(page.text.includes('<meta property="og:type" content="article">'))

  const evil = (await s.call('POST', '/api/recipes', { token, json: sample({ title: '"><script>alert(1)</script>', description: '<img src=x onerror=alert(1)>' }) })).data.recipe
  const evilPage = await s.call('GET', `/r/${encodeURIComponent(evil.slug)}`)
  assert.ok(!evilPage.text.includes('<script>alert(1)'))
  assert.ok(!evilPage.text.includes('<img src=x'))
  assert.ok(evilPage.text.includes('&lt;script&gt;'))
  await s.call('DELETE', `/api/recipes/${evil.id}`, { token })

  const home = await s.call('GET', '/')
  assert.ok(home.text.includes('<title>Revti&#39;s Cookbook</title>'))
  assert.match(home.headers.get('content-security-policy'), /script-src 'self'/)
  assert.equal((await s.call('GET', '/nowhere')).status, 404)
  assert.equal((await s.call('GET', '/api/nowhere')).status, 404)
  assert.equal((await s.call('GET', '/r/no-such-recipe')).status, 200)
})

test('too many wrong passwords are refused for a while, per visitor address', async () => {
  const limited = await startServer({ login: { windowMs: 60_000, maxPerIp: 3, maxGlobal: 5 } }, { reset: false })
  try {
    const attempt = (password, ip) => limited.call('POST', '/api/login', { json: { password }, headers: { 'cf-connecting-ip': ip } })
    for (let i = 0; i < 3; i++) assert.equal((await attempt('wrong', '203.0.113.5')).status, 401)
    const blocked = await attempt(PASSWORD, '203.0.113.5')
    assert.equal(blocked.status, 429, 'even the right password waits')
    assert.ok(Number(blocked.headers.get('retry-after')) > 0)
    assert.match(blocked.data.error, /wait/)
    assert.equal((await attempt(PASSWORD, '203.0.113.6')).status, 200, 'another visitor is not affected')
    assert.equal((await attempt('wrong', '203.0.113.7')).status, 401)
    assert.equal((await attempt('wrong', '203.0.113.8')).status, 401)
    assert.equal((await attempt(PASSWORD, '203.0.113.9')).status, 429, 'overall cap')
  } finally {
    await limited.close()
  }
})
