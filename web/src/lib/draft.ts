import type { Row } from './rows'

/** What the form holds while a recipe is being written. Times stay text until saving. */
export type FormState = {
  title: string
  category: string
  description: string
  servings: string
  prep: string
  cook: string
  ingredients: Row[]
  steps: Row[]
  notes: string
  published: boolean
}

export type PhotoDraft = { photo: string; thumb: string } | 'removed'

const key = (id: string | null) => `cookbook:draft:${id ?? 'new'}`

/** Row keys are only for the screen; two forms with the same words are the same. */
export const fingerprint = (f: FormState) =>
  JSON.stringify({ ...f, ingredients: f.ingredients.map((r) => [r.kind, r.text]), steps: f.steps.map((r) => [r.kind, r.text]) })

export function loadDraft(id: string | null): { form: FormState; photo: PhotoDraft | null } | null {
  try {
    const form = JSON.parse(localStorage.getItem(key(id)) || 'null') as FormState | null
    if (!form || typeof form.title !== 'string' || !Array.isArray(form.ingredients) || !Array.isArray(form.steps)) return null
    const photo = JSON.parse(localStorage.getItem(`${key(id)}:photo`) || 'null') as PhotoDraft | null
    return { form, photo }
  } catch {
    return null
  }
}

export function saveDraft(id: string | null, form: FormState) {
  try {
    localStorage.setItem(key(id), JSON.stringify(form))
  } catch {
    // Storage full or unavailable: the form still works, it is just not kept.
  }
}

export function saveDraftPhoto(id: string | null, photo: PhotoDraft | null) {
  try {
    if (photo) localStorage.setItem(`${key(id)}:photo`, JSON.stringify(photo))
    else localStorage.removeItem(`${key(id)}:photo`)
  } catch {
    // A large photo may not fit; the words are still kept.
    try {
      localStorage.removeItem(`${key(id)}:photo`)
    } catch {
      // Nothing more to do.
    }
  }
}

export function clearDraft(id: string | null) {
  try {
    localStorage.removeItem(key(id))
    localStorage.removeItem(`${key(id)}:photo`)
  } catch {
    // Nothing to clear.
  }
}
