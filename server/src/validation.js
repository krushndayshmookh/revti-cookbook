import { z } from 'zod'

const clean = (s) => s.normalize('NFC').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
const text = (max) => z.string().transform(clean).pipe(z.string().trim().max(max))
const line = (max) => z.string().transform((s) => clean(s).replace(/\s*[\r\n]+\s*/g, ' ')).pipe(z.string().trim().max(max))
const minutes = z.number().int().min(0).max(10_000).nullable().default(null)

const section = z.object({
  heading: line(120).default(''),
  items: z.array(text(1000)).max(100).default([]),
})

const sections = z
  .array(section)
  .max(30)
  .default([])
  .transform((list) =>
    list
      .map((s) => ({ heading: s.heading, items: s.items.filter((i) => i.length > 0) }))
      .filter((s) => s.items.length > 0),
  )

export const recipeInput = z
  .object({
    title: line(160).pipe(z.string().min(1, 'Please give the recipe a name.')),
    category: line(60).default(''),
    description: text(600).default(''),
    servings: line(60).default(''),
    prepMinutes: minutes,
    cookMinutes: minutes,
    ingredients: sections,
    steps: sections,
    notes: text(4000).default(''),
    published: z.boolean().default(true),
  })
  .strict()

export const loginInput = z.object({ password: z.string().min(1).max(200) }).strict()

export const listQuery = z.object({
  q: z.string().max(100).optional().transform((s) => (s ? clean(s).trim() : '')),
  category: z.string().max(60).optional().transform((s) => (s ? clean(s).trim() : '')),
})

export const idParam = z.string().regex(/^\d{1,15}$/)

/** Turns a zod error into one plain sentence. */
export function explain(error) {
  const issue = error.issues?.[0]
  if (!issue) return 'Something in the form is not right.'
  if (issue.message && !/^(Invalid|Too|Unrecognized|Expected)/i.test(issue.message)) return issue.message
  const field = String(issue.path?.[0] ?? '')
  const names = {
    title: 'The name', category: 'The category', description: 'The description', servings: 'Servings',
    prepMinutes: 'Preparation time', cookMinutes: 'Cooking time', ingredients: 'The ingredients',
    steps: 'The steps', notes: 'The notes', password: 'The password',
  }
  if (issue.code === 'too_big') return `${names[field] || 'One of the fields'} is too long.`
  return `${names[field] || 'Something in the form'} is not right. Please check and try again.`
}

/** Looks at the first bytes; the declared content type is not trusted. */
export function sniffImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' }
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: 'image/png', ext: 'png' }
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' }
  return null
}

export const extForType = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
