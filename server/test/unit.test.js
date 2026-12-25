import assert from 'node:assert/strict'
import test from 'node:test'
import { createAuth } from '../src/auth.js'
import { loadConfig } from '../src/config.js'
import { slugify } from '../src/recipes.js'
import { parseRecipeMarkdown } from '../src/seed.js'
import { recipeInput, sniffImage } from '../src/validation.js'
import { JPEG, PNG, WEBP } from './helpers.js'

const base = { sessionSecret: 's'.repeat(40), password: 'correct horse', sessionDays: 90, login: { windowMs: 1000, maxPerIp: 2, maxGlobal: 3 } }

test('production refuses to start without a password and a session secret', () => {
  const env = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x' }
  assert.throws(() => loadConfig(env), /COOKBOOK_PASSWORD/)
  assert.throws(() => loadConfig({ ...env, COOKBOOK_PASSWORD: 'short', SESSION_SECRET: 'y'.repeat(32) }), /COOKBOOK_PASSWORD/)
  assert.throws(() => loadConfig({ ...env, COOKBOOK_PASSWORD: 'long enough', SESSION_SECRET: 'short' }), /SESSION_SECRET/)
  assert.throws(() => loadConfig({ NODE_ENV: 'production', COOKBOOK_PASSWORD: 'long enough', SESSION_SECRET: 'y'.repeat(32) }), /DATABASE_URL/)
  const ok = loadConfig({ ...env, COOKBOOK_PASSWORD: 'long enough', SESSION_SECRET: 'y'.repeat(32) })
  assert.equal(ok.production, true)
})

test('tokens: valid, tampered, expired, signed with another password', () => {
  let now = 1_000_000
  const auth = createAuth(base, () => now)
  const { token, expiresAt } = auth.issueToken()
  assert.equal(expiresAt, now + 90 * 86_400_000)
  assert.equal(auth.verifyToken(token), true)
  assert.equal(auth.verifyToken(token.slice(0, -2) + 'xx'), false)
  const [v, exp, sig] = token.split('.')
  assert.equal(auth.verifyToken(`${v}.${Number(exp) + 1}.${sig}`), false)
  assert.equal(auth.verifyToken(''), false)
  assert.equal(auth.verifyToken(undefined), false)
  assert.equal(createAuth({ ...base, password: 'another one' }, () => now).verifyToken(token), false)
  now = expiresAt + 1
  assert.equal(auth.verifyToken(token), false)
})

test('password check', () => {
  const auth = createAuth(base)
  assert.equal(auth.checkPassword('correct horse'), true)
  assert.equal(auth.checkPassword('correct horse '), false)
  assert.equal(auth.checkPassword(''), false)
  assert.equal(auth.checkPassword(null), false)
})

test('failed sign-ins are limited per address and overall, and the window resets', () => {
  let now = 0
  const auth = createAuth(base, () => now)
  auth.limiter('1.1.1.1').fail()
  assert.equal(auth.limiter('1.1.1.1').retryAfter, 0)
  auth.limiter('1.1.1.1').fail()
  assert.ok(auth.limiter('1.1.1.1').retryAfter > 0)
  assert.equal(auth.limiter('2.2.2.2').retryAfter, 0)
  auth.limiter('2.2.2.2').fail() // third failure overall
  assert.ok(auth.limiter('3.3.3.3').retryAfter > 0, 'global cap')
  now = 1001
  assert.equal(auth.limiter('1.1.1.1').retryAfter, 0)
  assert.equal(auth.limiter('3.3.3.3').retryAfter, 0)
})

test('photo type is decided by the leading bytes', () => {
  assert.equal(sniffImage(PNG).type, 'image/png')
  assert.equal(sniffImage(JPEG).type, 'image/jpeg')
  assert.equal(sniffImage(WEBP).type, 'image/webp')
  assert.equal(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null)
  assert.equal(sniffImage(Buffer.from('GIF89a..............')), null)
  assert.equal(sniffImage(Buffer.alloc(3)), null)
})

test('recipe input: trims, drops empty rows, rejects bad values', () => {
  const ok = recipeInput.parse({
    title: '  Poha  ',
    ingredients: [{ heading: '', items: ['  poha 2 cups ', '', '   '] }, { heading: 'empty', items: [] }],
    steps: [{ items: ['wash'] }],
  })
  assert.equal(ok.title, 'Poha')
  assert.deepEqual(ok.ingredients, [{ heading: '', items: ['poha 2 cups'] }])
  assert.deepEqual(ok.steps, [{ heading: '', items: ['wash'] }])
  assert.equal(ok.published, true)
  assert.equal(ok.prepMinutes, null)

  assert.equal(recipeInput.safeParse({ title: '   ' }).success, false)
  assert.equal(recipeInput.safeParse({ title: 'x'.repeat(161) }).success, false)
  assert.equal(recipeInput.safeParse({ title: 'ok', prepMinutes: -1 }).success, false)
  assert.equal(recipeInput.safeParse({ title: 'ok', cookMinutes: '10' }).success, false)
  assert.equal(recipeInput.safeParse({ title: 'ok', slug: 'mine' }).success, false)
  assert.equal(recipeInput.safeParse({ title: 'ok', notes: 'n'.repeat(4001) }).success, false)
  assert.equal(recipeInput.safeParse({ title: 'ok', ingredients: [{ items: Array(101).fill('a') }] }).success, false)
})

test('links keep Devanagari readable', () => {
  assert.equal(slugify("Revti's Noodles"), 'revtis-noodles')
  assert.equal(slugify('कांदा पोहे'), 'कांदा-पोहे')
  assert.equal(slugify('  Dal -- Tadka!  '), 'dal-tadka')
  assert.equal(slugify('!!!'), 'recipe')
})

test('markdown import understands sections', () => {
  const r = parseRecipeMarkdown('# my dish\n\ncategory: Snacks\nprep: 10\n\n## Ingredients\n### base\n* a\n* b\n## method\n1. one\n2. two\n## notes\n* careful\n')
  assert.equal(r.title, 'My Dish')
  assert.equal(r.category, 'Snacks')
  assert.equal(r.prepMinutes, 10)
  assert.deepEqual(r.ingredients, [{ heading: 'base', items: ['a', 'b'] }])
  assert.deepEqual(r.steps, [{ heading: '', items: ['one', 'two'] }])
  assert.equal(r.notes, 'careful')
})
