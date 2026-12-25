import type { RecipeSummary } from './api'

export const SITE_NAME = "Revti's Cookbook"

export function formatMinutes(total: number | null | undefined): string {
  if (!total || total <= 0) return ''
  const h = Math.floor(total / 60)
  const m = total % 60
  if (!h) return `${m} min`
  return m ? `${h} hr ${m} min` : `${h} hr`
}

export function totalMinutes(r: Pick<RecipeSummary, 'prepMinutes' | 'cookMinutes'>): number {
  return (r.prepMinutes || 0) + (r.cookMinutes || 0)
}

/**
 * A language tag for Hindi or Marathi text, so browsers and screen readers treat it properly.
 * `context` is more text from the same recipe: a short title alone often cannot tell the two apart.
 */
export function langOf(text: string | null | undefined, context?: string): 'hi' | 'mr' | undefined {
  if (!text || !/[\u0900-\u097F]/.test(text)) return undefined
  // Letters and common words that Marathi uses and Hindi does not.
  return /ळ|ऱ|आणि|आहे|साठी|मध्ये|घाला|ठेवा|करा|वाट्या|च्या|ून /.test(`${text} ${context ?? ''}`) ? 'mr' : 'hi'
}
