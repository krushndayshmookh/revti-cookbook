import { CircleAlertIcon, HistoryIcon, Loader2Icon, LockIcon, SaveIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PhotoPicker } from '@/components/PhotoPicker'
import { RowsEditor } from '@/components/RowsEditor'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { api, ApiError, errorMessage, type Recipe, type RecipeInput } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { clearDraft, fingerprint, loadDraft, saveDraft, saveDraftPhoto, type FormState } from '@/lib/draft'
import { SITE_NAME } from '@/lib/format'
import { blobToDataUrl, dataUrlToBlob, type PreparedPhoto } from '@/lib/image'
import { newRow, rowsToSections, sectionsToRows } from '@/lib/rows'
import { NotFound } from './NotFound'

const blank = (): FormState => ({
  title: '',
  category: '',
  description: '',
  servings: '',
  prep: '',
  cook: '',
  ingredients: [newRow(), newRow(), newRow()],
  steps: [newRow(), newRow()],
  notes: '',
  published: true,
})

const fromRecipe = (r: Recipe): FormState => ({
  title: r.title,
  category: r.category,
  description: r.description,
  servings: r.servings,
  prep: r.prepMinutes == null ? '' : String(r.prepMinutes),
  cook: r.cookMinutes == null ? '' : String(r.cookMinutes),
  ingredients: sectionsToRows(r.ingredients),
  steps: sectionsToRows(r.steps),
  notes: r.notes,
  published: r.published,
})

const minutes = (s: string): number | null => {
  const n = Number.parseInt(s, 10)
  return Number.isFinite(n) && n > 0 ? Math.min(n, 10_000) : null
}

const toInput = (f: FormState): RecipeInput => ({
  title: f.title.trim(),
  category: f.category.trim(),
  description: f.description.trim(),
  servings: f.servings.trim(),
  prepMinutes: minutes(f.prep),
  cookMinutes: minutes(f.cook),
  ingredients: rowsToSections(f.ingredients),
  steps: rowsToSections(f.steps),
  notes: f.notes.trim(),
  published: f.published,
})

type PhotoState = { kind: 'keep' } | { kind: 'new'; prepared: PreparedPhoto; url: string } | { kind: 'removed' }

export function EditorPage() {
  const { slug } = useParams()
  const { signedIn } = useAuth()
  const location = useLocation()

  if (!signedIn) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
        <LockIcon aria-hidden className="size-12 text-primary/60" strokeWidth={1.25} />
        <h1 className="text-3xl font-semibold">Please sign in first</h1>
        <p className="text-lg text-muted-foreground">Adding and changing recipes needs the password. Anything you were writing is kept on this phone.</p>
        <Button asChild size="lg">
          <Link to={`/sign-in?next=${encodeURIComponent(location.pathname)}`}>Sign in</Link>
        </Button>
      </div>
    )
  }
  // A fresh form per recipe: the key resets all state when moving between them.
  return <Editor key={slug ?? 'new'} slug={slug} />
}

function Editor({ slug }: { slug?: string }) {
  const navigate = useNavigate()
  const [original, setOriginal] = useState<Recipe | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>(slug ? 'loading' : 'ready')
  const [loadError, setLoadError] = useState('')
  const [form, setForm] = useState<FormState>(blank)
  const [photo, setPhoto] = useState<PhotoState>({ kind: 'keep' })
  const [restored, setRestored] = useState(false)
  const [categories, setCategories] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [titleMissing, setTitleMissing] = useState(false)
  const [confirm, setConfirm] = useState<'delete' | 'discard' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const baseline = useRef<string>('')
  const ready = useRef(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const id = original?.id ?? null
  const draftId = slug ? id : null

  useEffect(() => {
    document.title = `${slug ? 'Edit recipe' : 'Add a recipe'} | ${SITE_NAME}`
  }, [slug])

  useEffect(() => {
    api
      .list('', '')
      .then((res) => setCategories(res.categories.map((c) => c.name)))
      .catch(() => {})
  }, [])

  // Start from the saved recipe (or a blank form), then bring back unsaved writing if there is any.
  useEffect(() => {
    let cancelled = false
    const begin = (start: FormState, recipeId: string | null) => {
      baseline.current = fingerprint(start)
      const draft = loadDraft(recipeId)
      if (draft && fingerprint(draft.form) !== baseline.current) {
        setForm(draft.form)
        setRestored(true)
      } else {
        setForm(start)
      }
      if (draft?.photo === 'removed') setPhoto({ kind: 'removed' })
      else if (draft?.photo) {
        const p = dataUrlToBlob(draft.photo.photo)
        const t = dataUrlToBlob(draft.photo.thumb)
        if (p && t) {
          setPhoto({ kind: 'new', prepared: { photo: p, thumb: t }, url: URL.createObjectURL(p) })
          setRestored(true)
        }
      }
      ready.current = true
      setStatus('ready')
    }
    if (!slug) {
      begin(blank(), null)
      return
    }
    api
      .get(slug)
      .then(({ recipe }) => {
        if (cancelled) return
        setOriginal(recipe)
        begin(fromRecipe(recipe), recipe.id)
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof ApiError && err.status === 404) return setStatus('missing')
        setLoadError(errorMessage(err))
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [slug])

  const dirty = useMemo(() => fingerprint(form) !== baseline.current || photo.kind !== 'keep', [form, photo])

  // Keep the writing on this device as it changes, so a lost connection or a closed tab loses nothing.
  useEffect(() => {
    if (!ready.current || status !== 'ready') return
    const t = setTimeout(() => {
      if (fingerprint(form) === baseline.current) {
        if (photo.kind === 'keep') clearDraft(draftId)
      } else {
        saveDraft(draftId, form)
      }
    }, 300)
    return () => clearTimeout(t)
  }, [form, photo.kind, draftId, status])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }))

  async function pickPhoto(prepared: PreparedPhoto) {
    if (photo.kind === 'new') URL.revokeObjectURL(photo.url)
    setPhoto({ kind: 'new', prepared, url: URL.createObjectURL(prepared.photo) })
    saveDraft(draftId, form)
    try {
      saveDraftPhoto(draftId, { photo: await blobToDataUrl(prepared.photo), thumb: await blobToDataUrl(prepared.thumb) })
    } catch {
      // The picture stays in the form even if it cannot be kept for later.
    }
  }

  function removePhoto() {
    if (photo.kind === 'new') URL.revokeObjectURL(photo.url)
    if (original?.photoUrl) {
      setPhoto({ kind: 'removed' })
      saveDraft(draftId, form)
      saveDraftPhoto(draftId, 'removed')
    } else {
      setPhoto({ kind: 'keep' })
      saveDraftPhoto(draftId, null)
    }
  }

  function showError(message: string) {
    setError(message)
    requestAnimationFrame(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    const input = toInput(form)
    if (!input.title) {
      setTitleMissing(true)
      titleRef.current?.focus()
      showError('Please give the recipe a name before saving.')
      return
    }
    setSaving(true)
    setError('')
    let saved: Recipe
    try {
      saved = (id ? await api.update(id, input) : await api.create(input)).recipe
    } catch (err) {
      setSaving(false)
      if (err instanceof ApiError && err.status === 401) {
        toast.error('Please sign in again. What you wrote is kept on this phone.')
        return
      }
      showError(`${errorMessage(err)} What you wrote is kept on this phone.`)
      return
    }
    // The words are safe on the server now; the photo follows.
    try {
      if (photo.kind === 'new') {
        await api.setPhoto(saved.id, photo.prepared.photo, 'photo')
        await api.setPhoto(saved.id, photo.prepared.thumb, 'thumb')
      } else if (photo.kind === 'removed') {
        await api.clearPhoto(saved.id)
      }
    } catch (err) {
      // Move the unsent photo to the saved recipe's draft so the edit page offers it again.
      clearDraft(draftId)
      if (photo.kind === 'new') {
        try {
          saveDraftPhoto(saved.id, { photo: await blobToDataUrl(photo.prepared.photo), thumb: await blobToDataUrl(photo.prepared.thumb) })
        } catch {
          // Not kept; the message below asks to add it again.
        }
      }
      toast.error(`The recipe is saved, but the photo was not. ${errorMessage(err)}`, { duration: 9000 })
      navigate(`/edit/${encodeURIComponent(saved.slug)}`, { replace: true })
      return
    }
    clearDraft(draftId)
    // The recipe page itself says that it is saved and who can see it.
    navigate(`/r/${encodeURIComponent(saved.slug)}`, { replace: true, state: { saved: saved.published ? 'public' : 'draft' } })
  }

  function discard() {
    clearDraft(draftId)
    if (photo.kind === 'new') URL.revokeObjectURL(photo.url)
    navigate(original ? `/r/${encodeURIComponent(original.slug)}` : '/', { replace: true })
  }

  function startOver() {
    clearDraft(draftId)
    if (photo.kind === 'new') URL.revokeObjectURL(photo.url)
    setPhoto({ kind: 'keep' })
    setForm(original ? fromRecipe(original) : blank())
    setRestored(false)
    setError('')
  }

  async function remove() {
    if (!id) return
    setDeleting(true)
    try {
      await api.remove(id)
      clearDraft(draftId)
      toast.success('The recipe is deleted.')
      navigate('/', { replace: true })
    } catch (err) {
      setDeleting(false)
      setConfirm(null)
      showError(errorMessage(err))
    }
  }

  if (status === 'missing') return <NotFound title="We could not find that recipe" />
  if (status === 'error')
    return (
      <Alert className="mx-auto max-w-xl">
        <CircleAlertIcon />
        <AlertTitle>The recipe did not load</AlertTitle>
        <AlertDescription>{loadError}</AlertDescription>
      </Alert>
    )
  if (status === 'loading')
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-5" aria-busy="true">
        <p className="sr-only" role="status">
          Loading the recipe
        </p>
        <Skeleton className="h-10 w-2/3" />
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    )

  const previewUrl = photo.kind === 'new' ? photo.url : photo.kind === 'removed' ? null : (original?.photoUrl ?? null)
  const otherCategories = categories.filter((c) => c.toLowerCase() !== form.category.trim().toLowerCase())

  return (
    <form onSubmit={submit} noValidate className="mx-auto flex max-w-2xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-[2rem] leading-tight font-semibold sm:text-4xl">{slug ? 'Edit recipe' : 'Add a recipe'}</h1>
        <p className="text-lg text-muted-foreground">Only the name is needed. Fill in the rest as you like; you can always come back and change it.</p>
      </header>

      {restored && (
        <Alert>
          <HistoryIcon />
          <AlertTitle>We brought back what you were writing</AlertTitle>
          <AlertDescription>
            <p>It was not saved last time, so it was kept on this phone.</p>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={startOver}>
              {original ? 'Go back to the saved recipe' : 'Clear and start again'}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive" ref={errorRef}>
          <CircleAlertIcon />
          <AlertTitle>Not saved yet</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Group title="About the dish">
        <Field id="title" label="Name of the dish" error={titleMissing && !form.title.trim() ? 'Please type the name of the dish.' : undefined}>
          <Input
            ref={titleRef}
            id="title"
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
            maxLength={160}
            autoComplete="off"
            aria-invalid={titleMissing && !form.title.trim() ? true : undefined}
            aria-describedby={titleMissing && !form.title.trim() ? 'title-error' : undefined}
            placeholder="For example: Kanda Poha"
          />
        </Field>

        <Field id="category" label="Kind of dish" hint="Type a kind, or tap one already used. For example: Breakfast, Sweets, Sabzi.">
          <Input id="category" value={form.category} onChange={(e) => set('category', e.target.value)} maxLength={60} autoComplete="off" />
          {otherCategories.length > 0 && (
            <div role="group" aria-label="Kinds already used" className="flex flex-wrap gap-2 pt-1">
              {otherCategories.map((c) => (
                <Button key={c} type="button" variant="outline" size="sm" className="rounded-full px-4" onClick={() => set('category', c)}>
                  {c}
                </Button>
              ))}
            </div>
          )}
        </Field>

        <Field id="description" label="A few words about it" hint="Optional. When do you make it? What is special about it?">
          <Textarea id="description" rows={2} value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={600} />
        </Field>

        <div className="grid gap-5 sm:grid-cols-3">
          <Field id="servings" label="Serves" hint="For example: 4 people">
            <Input id="servings" value={form.servings} onChange={(e) => set('servings', e.target.value)} maxLength={60} autoComplete="off" />
          </Field>
          <Field id="prep" label="Preparation" hint="Minutes">
            <Input id="prep" inputMode="numeric" pattern="[0-9]*" value={form.prep} onChange={(e) => set('prep', e.target.value.replace(/\D/g, '').slice(0, 4))} autoComplete="off" />
          </Field>
          <Field id="cook" label="Cooking" hint="Minutes">
            <Input id="cook" inputMode="numeric" pattern="[0-9]*" value={form.cook} onChange={(e) => set('cook', e.target.value.replace(/\D/g, '').slice(0, 4))} autoComplete="off" />
          </Field>
        </div>
      </Group>

      <Group title="Photo">
        <PhotoPicker previewUrl={previewUrl} onPick={pickPhoto} onRemove={removePhoto} />
      </Group>

      <Group title="Ingredients" hint="One ingredient on each line, with how much. Press Enter for the next one.">
        <RowsEditor
          rows={form.ingredients}
          onChange={(rows) => set('ingredients', rows)}
          noun="ingredient"
          placeholder="For example: Rice 2 cups"
          headingPlaceholder="Section name, for example: For the tadka"
        />
      </Group>

      <Group title="Method" hint="One step on each line, in the order you do them.">
        <RowsEditor
          rows={form.steps}
          onChange={(rows) => set('steps', rows)}
          noun="step"
          numbered
          placeholder="For example: Wash the rice and soak it for 20 minutes"
          headingPlaceholder="Section name, for example: Making the gravy"
        />
      </Group>

      <Group title="Notes">
        <Field id="notes" label="Tips and notes" hint="Optional. Anything to remember next time.">
          <Textarea id="notes" rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={4000} />
        </Field>
      </Group>

      <Separator />

      <Label htmlFor="published" className="cursor-pointer justify-between gap-4 rounded-2xl border bg-card p-4">
        <span className="flex flex-col gap-1">
          <span className="text-lg">Show on the website</span>
          <span id="published-hint" className="text-[0.95rem] font-normal text-muted-foreground">
            {form.published ? 'On: everyone can see this recipe after you save.' : 'Off: kept as a draft. Only you can see it until you turn this on.'}
          </span>
        </span>
        <Switch id="published" aria-describedby="published-hint" checked={form.published} onCheckedChange={(v) => set('published', v)} />
      </Label>

      <div className="sticky bottom-0 z-20 -mx-4 flex gap-2 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:rounded-t-2xl sm:border-x sm:px-4">
        <Button type="submit" size="lg" className="flex-1" disabled={saving}>
          {saving ? <Loader2Icon data-icon="inline-start" className="animate-spin" /> : <SaveIcon data-icon="inline-start" />}
          {saving ? 'Saving' : form.published ? 'Save recipe' : 'Save as draft'}
        </Button>
        <Button type="button" size="lg" variant="outline" disabled={saving} onClick={() => (dirty ? setConfirm('discard') : discard())}>
          Cancel
        </Button>
      </div>

      {original && (
        <div className="flex flex-col items-start gap-2 pt-2">
          <p className="text-[0.95rem] text-muted-foreground">Do you not want this recipe any more?</p>
          <Button type="button" variant="destructive" onClick={() => setConfirm('delete')}>
            <Trash2Icon data-icon="inline-start" />
            Delete this recipe
          </Button>
        </div>
      )}

      <AlertDialog open={confirm === 'delete'} onOpenChange={(open) => !open && !deleting && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this recipe?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{original?.title}&rdquo; and its photo will be removed for everyone. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Keep the recipe</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault()
                void remove()
              }}
            >
              {deleting ? 'Deleting' : 'Yes, delete it'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirm === 'discard'} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              {original ? 'The changes you made just now will be lost. The saved recipe stays as it was.' : 'What you wrote here will be lost.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep writing</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={discard}>
              Leave without saving
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  )
}

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="text-2xl font-semibold">{title}</h2>
        {hint && <p className="mt-1 text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-[0.95rem] font-semibold text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="text-[0.95rem] text-muted-foreground">{hint}</p>
      )}
    </div>
  )
}
