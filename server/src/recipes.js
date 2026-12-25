import crypto from 'node:crypto'
import { extForType } from './validation.js'

const summaryCols = `id, slug, title, category, description, servings, prep_minutes, cook_minutes,
  published, photo_hash, photo_type, thumb_hash, thumb_type, created_at, updated_at`
const fullCols = `${summaryCols}, ingredients, steps, notes`

const photoUrl = (hash, type) => (hash ? `/photos/${hash}.${extForType[type] || 'jpg'}` : null)

function toSummary(row) {
  return {
    id: String(row.id),
    slug: row.slug,
    title: row.title,
    category: row.category,
    description: row.description,
    servings: row.servings,
    prepMinutes: row.prep_minutes,
    cookMinutes: row.cook_minutes,
    published: row.published,
    photoUrl: photoUrl(row.photo_hash, row.photo_type),
    thumbUrl: photoUrl(row.thumb_hash, row.thumb_type) || photoUrl(row.photo_hash, row.photo_type),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const toFull = (row) => ({ ...toSummary(row), ingredients: row.ingredients, steps: row.steps, notes: row.notes })

/** Keeps letters and digits of any script, so a Hindi or Marathi name stays readable in the link. */
export function slugify(title) {
  const s = title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['\u2019`]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
  return s || 'recipe'
}

export const normalizeSearch = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()

function searchText(r) {
  const parts = [r.title, r.category, r.description]
  for (const s of r.ingredients) parts.push(s.heading, ...s.items)
  return normalizeSearch(parts.join(' \n '))
}

const likePattern = (q) => `%${normalizeSearch(q).replace(/[\\%_]/g, '\\$&')}%`

export function createRecipeStore(pool) {
  async function uniqueSlug(db, title) {
    const base = slugify(title)
    const { rows } = await db.query('select slug from recipes where slug = $1 or slug like $2', [
      base,
      `${base.replace(/[\\%_]/g, '\\$&')}-%`,
    ])
    const taken = new Set(rows.map((r) => r.slug))
    if (!taken.has(base)) return base
    for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
  }

  return {
    async list({ q = '', category = '', includeDrafts = false } = {}) {
      const where = ['($1 or published)']
      const args = [includeDrafts]
      if (q) {
        args.push(likePattern(q))
        where.push(`search_text like $${args.length}`)
      }
      if (category) {
        args.push(category)
        where.push(`lower(category) = lower($${args.length})`)
      }
      const [recipes, categories] = await Promise.all([
        pool.query(`select ${summaryCols} from recipes where ${where.join(' and ')} order by created_at desc, id desc limit 500`, args),
        pool.query(
          `select category as name, count(*)::int as count from recipes
           where ($1 or published) and category <> '' group by category order by lower(category)`,
          [includeDrafts],
        ),
      ])
      return { recipes: recipes.rows.map(toSummary), categories: categories.rows }
    },

    async getBySlug(slug, { includeDrafts = false } = {}) {
      const { rows } = await pool.query(`select ${fullCols} from recipes where slug = $1 and ($2 or published)`, [
        slug.normalize('NFC'),
        includeDrafts,
      ])
      return rows[0] ? toFull(rows[0]) : null
    },

    async create(input, { createdAt = null } = {}) {
      // Two saves of the same name at the same moment could pick the same link; retry once.
      for (let attempt = 0; ; attempt++) {
        const slug = await uniqueSlug(pool, input.title)
        try {
          const { rows } = await pool.query(
            `insert into recipes (slug, title, category, description, servings, prep_minutes, cook_minutes,
               ingredients, steps, notes, published, search_text, created_at)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, coalesce($13, now())) returning ${fullCols}`,
            [slug, input.title, input.category, input.description, input.servings, input.prepMinutes, input.cookMinutes,
              JSON.stringify(input.ingredients), JSON.stringify(input.steps), input.notes, input.published, searchText(input), createdAt],
          )
          return toFull(rows[0])
        } catch (err) {
          if (err.code === '23505' && attempt < 3) continue
          throw err
        }
      }
    },

    /** The link (slug) is kept when a recipe is renamed, so shared links keep working. */
    async update(id, input) {
      const { rows } = await pool.query(
        `update recipes set title=$2, category=$3, description=$4, servings=$5, prep_minutes=$6, cook_minutes=$7,
           ingredients=$8, steps=$9, notes=$10, published=$11, search_text=$12, updated_at=now()
         where id=$1 returning ${fullCols}`,
        [id, input.title, input.category, input.description, input.servings, input.prepMinutes, input.cookMinutes,
          JSON.stringify(input.ingredients), JSON.stringify(input.steps), input.notes, input.published, searchText(input)],
      )
      return rows[0] ? toFull(rows[0]) : null
    },

    async remove(id) {
      const { rowCount } = await pool.query('delete from recipes where id = $1', [id])
      return rowCount > 0
    },

    async setPhoto(id, variant, bytes, type) {
      const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32)
      const col = variant === 'thumb' ? 'thumb' : 'photo'
      const { rows } = await pool.query(
        `update recipes set ${col}=$2, ${col}_type=$3, ${col}_hash=$4, updated_at=now() where id=$1 returning ${fullCols}`,
        [id, bytes, type, hash],
      )
      return rows[0] ? toFull(rows[0]) : null
    },

    async clearPhoto(id) {
      const { rows } = await pool.query(
        `update recipes set photo=null, photo_type=null, photo_hash=null, thumb=null, thumb_type=null, thumb_hash=null,
           updated_at=now() where id=$1 returning ${fullCols}`,
        [id],
      )
      return rows[0] ? toFull(rows[0]) : null
    },

    async photoByHash(hash) {
      const { rows } = await pool.query(
        `select photo as bytes, photo_type as type from recipes where photo_hash = $1
         union all
         select thumb, thumb_type from recipes where thumb_hash = $1
         limit 1`,
        [hash],
      )
      return rows[0] || null
    },

    async count() {
      const { rows } = await pool.query('select count(*)::int as n from recipes')
      return rows[0].n
    },
  }
}
