import fs from 'node:fs/promises'
import path from 'node:path'
import { recipeInput } from './validation.js'

const titleCase = (s) => s.replace(/(^|\s)(\p{Ll})/gu, (_, sp, ch) => sp + ch.toUpperCase())

/**
 * Reads the simple Markdown the first recipes were written in:
 * "# name", then "## ingredients", "## method" and "## notes", with optional "### section"
 * headings and list items. Optional "key: value" lines right under the name set
 * category, description, servings, prep and cook (minutes).
 */
export function parseRecipeMarkdown(md) {
  const recipe = { title: '', category: '', description: '', servings: '', prepMinutes: null, cookMinutes: null, ingredients: [], steps: [], notes: '', published: true }
  let part = 'meta'
  let section = null
  const notes = []
  const push = (list, heading) => {
    section = { heading, items: [] }
    list.push(section)
  }
  for (const raw of md.split(/\r?\n/)) {
    const lineText = raw.trim()
    if (!lineText) continue
    let m
    if ((m = /^#\s+(.+)$/.exec(lineText))) {
      recipe.title = titleCase(m[1].trim())
    } else if ((m = /^##\s+(.+)$/.exec(lineText))) {
      const name = m[1].trim().toLowerCase()
      part = /ingredient/.test(name) ? 'ingredients' : /method|step|direction|instruction/.test(name) ? 'steps' : /note|tip/.test(name) ? 'notes' : 'other'
      section = null
    } else if ((m = /^###\s+(.+)$/.exec(lineText))) {
      if (part === 'ingredients' || part === 'steps') push(recipe[part], m[1].trim())
    } else if (part === 'meta' && (m = /^(category|description|servings|prep|cook)\s*:\s*(.+)$/i.exec(lineText))) {
      const key = m[1].toLowerCase()
      if (key === 'prep') recipe.prepMinutes = Number.parseInt(m[2], 10) || null
      else if (key === 'cook') recipe.cookMinutes = Number.parseInt(m[2], 10) || null
      else recipe[key] = m[2].trim()
    } else {
      const item = lineText.replace(/^([*+-]|\d+[.)])\s+/, '').trim()
      if (!item) continue
      if (part === 'ingredients' || part === 'steps') {
        if (!section) push(recipe[part], '')
        section.items.push(item)
      } else if (part === 'notes') {
        notes.push(item)
      }
    }
  }
  recipe.notes = notes.join('\n')
  return recipe
}

/** Imports the Markdown recipes once, when the table is empty. */
export async function seedIfEmpty(store, dir, log = console) {
  if ((await store.count()) > 0) return 0
  let files
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith('.md')).sort()
  } catch {
    return 0
  }
  let n = 0
  for (const file of files) {
    try {
      const parsed = recipeInput.parse(parseRecipeMarkdown(await fs.readFile(path.join(dir, file), 'utf8')))
      await store.create(parsed)
      n += 1
    } catch (err) {
      log.warn(`seed: skipped ${file}: ${err.message}`)
    }
  }
  if (n) log.info(`seed: imported ${n} recipe(s) from ${dir}`)
  return n
}
