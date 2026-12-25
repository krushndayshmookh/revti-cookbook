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
