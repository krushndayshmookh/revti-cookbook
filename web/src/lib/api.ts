export type Section = { heading: string; items: string[] }

export type RecipeSummary = {
  id: string
  slug: string
  title: string
  category: string
  description: string
  servings: string
  prepMinutes: number | null
  cookMinutes: number | null
  published: boolean
  photoUrl: string | null
  thumbUrl: string | null
  createdAt: string
  updatedAt: string
}

export type Recipe = RecipeSummary & { ingredients: Section[]; steps: Section[]; notes: string }

export type RecipeInput = Pick<
  Recipe,
  'title' | 'category' | 'description' | 'servings' | 'prepMinutes' | 'cookMinutes' | 'ingredients' | 'steps' | 'notes' | 'published'
>

export type Category = { name: string; count: number }

const TOKEN_KEY = 'cookbook:token'

type Stored = { token: string; expiresAt: number }

export function readToken(): string | null {
  try {
    const stored = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null') as Stored | null
    if (stored && typeof stored.token === 'string' && stored.expiresAt > Date.now()) return stored.token
  } catch {
    // Unreadable storage counts as signed out.
  }
  return null
}

export function writeToken(value: Stored | null) {
  try {
    if (value) localStorage.setItem(TOKEN_KEY, JSON.stringify(value))
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Private browsing can refuse storage; the session then lasts until the tab closes.
  }
  window.dispatchEvent(new Event('cookbook:auth'))
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export const OFFLINE_MESSAGE = 'Could not reach the cookbook. Please check the internet connection and try again.'

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const token = readToken()
  const isBlob = body instanceof Blob
  let res: Response
  try {
    res = await fetch(path, {
      method,
      signal,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': isBlob ? body.type || 'application/octet-stream' : 'application/json' } : {}),
      },
      body: body === undefined ? undefined : isBlob ? body : JSON.stringify(body),
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(OFFLINE_MESSAGE, 0)
  }
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    // Not JSON: handled below by status.
  }
  if (!res.ok) {
    // A session the server no longer accepts is dropped, so the app shows "Sign in" again.
    if (res.status === 401 && token && path !== '/api/login') writeToken(null)
    const message = (data as { error?: string } | null)?.error
    throw new ApiError(message || 'Something went wrong. Please try again in a moment.', res.status)
  }
  return data as T
}

export const api = {
  login: (password: string) => request<Stored>('POST', '/api/login', { password }),
  centralLogin: () => request<Stored>('POST', '/api/login/central'),
  authStatus: () => request<{ central: boolean }>('GET', '/api/auth/status'),
  session: () => request<{ signedIn: boolean; token?: string; expiresAt?: number }>('GET', '/api/session'),
  list: (q: string, category: string, signal?: AbortSignal) => {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (category) params.set('category', category)
    const qs = params.toString()
    return request<{ recipes: RecipeSummary[]; categories: Category[] }>('GET', `/api/recipes${qs ? `?${qs}` : ''}`, undefined, signal)
  },
  get: (slug: string, signal?: AbortSignal) =>
    request<{ recipe: Recipe }>('GET', `/api/recipes/${encodeURIComponent(slug)}`, undefined, signal),
  create: (input: RecipeInput) => request<{ recipe: Recipe }>('POST', '/api/recipes', input),
  update: (id: string, input: RecipeInput) => request<{ recipe: Recipe }>('PUT', `/api/recipes/${id}`, input),
  remove: (id: string) => request<{ ok: true }>('DELETE', `/api/recipes/${id}`),
  setPhoto: (id: string, blob: Blob, variant: 'photo' | 'thumb') =>
    request<{ recipe: Recipe }>('PUT', `/api/recipes/${id}/photo${variant === 'thumb' ? '?variant=thumb' : ''}`, blob),
  clearPhoto: (id: string) => request<{ recipe: Recipe }>('DELETE', `/api/recipes/${id}/photo`),
}

export const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Something went wrong. Please try again in a moment.'
