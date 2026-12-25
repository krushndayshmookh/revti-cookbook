import type { Section } from './api'

/** The form edits a flat list of rows; a "heading" row starts a new section. */
export type Row = { key: string; kind: 'item' | 'heading'; text: string }

let counter = 0
export const newRow = (kind: Row['kind'] = 'item', text = ''): Row => ({ key: `r${Date.now().toString(36)}${counter++}`, kind, text })

export function sectionsToRows(sections: Section[]): Row[] {
  const rows: Row[] = []
  for (const s of sections) {
    if (s.heading) rows.push(newRow('heading', s.heading))
    for (const item of s.items) rows.push(newRow('item', item))
  }
  return rows
}

export function rowsToSections(rows: Row[]): Section[] {
  const sections: Section[] = []
  let current: Section | null = null
  for (const row of rows) {
    const text = row.text.trim()
    if (row.kind === 'heading') {
      current = { heading: text, items: [] }
      sections.push(current)
    } else if (text) {
      if (!current) {
        current = { heading: '', items: [] }
        sections.push(current)
      }
      current.items.push(text)
    }
  }
  return sections.filter((s) => s.items.length > 0)
}
