import { ArrowLeftIcon, CircleCheckIcon, ClockIcon, FlameIcon, PencilIcon, PlusIcon, PrinterIcon, Share2Icon, UsersIcon, WifiOffIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { api, ApiError, errorMessage, type Recipe, type Section } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatMinutes, langOf, SITE_NAME, totalMinutes } from '@/lib/format'
import { NotFound } from './NotFound'

export function RecipePage() {
  const { slug = '' } = useParams()
  const { signedIn } = useAuth()
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  // Set by the editor right after a save, so the page can say plainly what happened.
  const justSaved = (useLocation().state as { saved?: 'public' | 'draft' } | null)?.saved
  const [done, setDone] = useState<Set<string>>(() => new Set())
  const toggleDone = (key: string) =>
    setDone((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  useEffect(() => {
    const ctrl = new AbortController()
    setStatus('loading')
    api
      .get(slug, ctrl.signal)
      .then(({ recipe }) => {
        setRecipe(recipe)
        setStatus('ready')
        document.title = `${recipe.title} | ${SITE_NAME}`
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return
        if (err instanceof ApiError && err.status === 404) return setStatus('missing')
        setError(errorMessage(err))
        setStatus('error')
      })
    return () => ctrl.abort()
  }, [slug, signedIn, attempt])

  if (status === 'missing') return <NotFound title="We could not find that recipe" />
  if (status === 'error')
    return (
      <Alert className="mx-auto max-w-xl">
        <WifiOffIcon />
        <AlertTitle>The recipe did not load</AlertTitle>
        <AlertDescription>
          <p>{error}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    )
  if (status === 'loading' || !recipe) return <RecipeSkeleton />

  const total = totalMinutes(recipe)
  // All the words of the recipe together decide between Hindi and Marathi.
  const all = [recipe.title, recipe.description, recipe.notes, ...recipe.ingredients.flatMap((x) => [x.heading, ...x.items]), ...recipe.steps.flatMap((x) => [x.heading, ...x.items])].join(' ')
  const facts = [
    recipe.prepMinutes ? { icon: ClockIcon, label: 'Preparation', value: formatMinutes(recipe.prepMinutes) } : null,
    recipe.cookMinutes ? { icon: FlameIcon, label: 'Cooking', value: formatMinutes(recipe.cookMinutes) } : null,
    recipe.prepMinutes && recipe.cookMinutes ? { icon: ClockIcon, label: 'Total', value: formatMinutes(total) } : null,
    recipe.servings ? { icon: UsersIcon, label: 'Serves', value: recipe.servings } : null,
  ].filter((f) => f !== null)

  async function share() {
    const url = window.location.href
    if (navigator.share) {
      try {
        await navigator.share({ title: recipe!.title, text: `${recipe!.title}, from ${SITE_NAME}`, url })
      } catch {
        // Closing the share sheet is not an error.
      }
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copied. You can paste it in a message.')
    } catch {
      toast.error('Could not copy the link. You can copy it from the address bar.')
    }
  }

  return (
    <article className="mx-auto max-w-4xl">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <Button asChild variant="ghost" size="sm" className="-ml-3 text-muted-foreground">
          <Link to="/">
            <ArrowLeftIcon data-icon="inline-start" />
            All recipes
          </Link>
        </Button>
        {signedIn && (
          <Button asChild variant="outline" size="sm">
            <Link to={`/edit/${encodeURIComponent(recipe.slug)}`}>
              <PencilIcon data-icon="inline-start" />
              Edit
            </Link>
          </Button>
        )}
      </div>

      {justSaved && signedIn && (
        <Alert className="mt-3 border-primary/40 bg-accent/60 print:hidden">
          <CircleCheckIcon />
          <AlertTitle className="text-lg">{justSaved === 'public' ? 'Saved. Everyone can see this recipe now.' : 'Saved as a draft. Only you can see it.'}</AlertTitle>
          <AlertDescription>
            <p>
              {justSaved === 'public'
                ? 'This is how it looks to others. Use Edit to change anything.'
                : 'To show it to everyone, tap Edit and turn on "Show on the website".'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {justSaved === 'public' && (
                <Button onClick={share}>
                  <Share2Icon data-icon="inline-start" />
                  Share with family
                </Button>
              )}
              <Button asChild variant="outline" className="!text-foreground !no-underline">
                <Link to="/new">
                  <PlusIcon data-icon="inline-start" />
                  Add another recipe
                </Link>
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      <header className="mt-4 flex flex-col gap-3 sm:mt-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {recipe.category && (
            <Link
              to={`/?category=${encodeURIComponent(recipe.category)}`}
              lang={langOf(recipe.category, all)}
              className="-mx-2 -my-1 flex min-h-11 items-center rounded px-2 text-[0.85rem] font-semibold tracking-[0.1em] text-primary uppercase underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 print:min-h-0 print:no-underline"
            >
              {recipe.category}
            </Link>
          )}
          {!recipe.published && <Badge className="bg-foreground text-background print:hidden">Draft, only you can see it</Badge>}
        </div>
        <h1 lang={langOf(recipe.title, all)} className="text-[2.35rem] leading-[1.08] font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-[3.25rem] print:text-3xl">{recipe.title}</h1>
        {recipe.description && (
          <p lang={langOf(recipe.description, all)} className="max-w-2xl text-xl leading-relaxed whitespace-pre-line text-muted-foreground print:text-base">{recipe.description}</p>
        )}

        {facts.length > 0 && (
          <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-3 border-y py-4">
            {facts.map((f) => (
              <div key={f.label} className="flex items-center gap-2.5">
                <f.icon aria-hidden className="size-5 text-primary print:hidden" />
                <div>
                  <dt className="text-[0.8rem] leading-tight font-semibold tracking-[0.08em] text-muted-foreground uppercase">{f.label}</dt>
                  <dd className="text-lg leading-tight font-semibold">{f.value}</dd>
                </div>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-1 flex flex-wrap gap-2 print:hidden">
          <Button variant="outline" onClick={share}>
            <Share2Icon data-icon="inline-start" />
            Share
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <PrinterIcon data-icon="inline-start" />
            Print
          </Button>
        </div>
        <KeepAwake />
      </header>

      {recipe.photoUrl && (
        <img
          src={recipe.photoUrl}
          alt={`Photo of ${recipe.title}`}
          decoding="async"
          className="mt-6 -mx-4 aspect-[4/3] w-[calc(100%+2rem)] max-w-none bg-secondary object-cover sm:mx-0 sm:aspect-[16/9] sm:w-full sm:rounded-2xl print:mx-0 print:mt-4 print:aspect-auto print:max-h-[70mm] print:w-auto print:rounded-none"
        />
      )}

      <div className="mt-8 grid gap-10 sm:mt-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 print:mt-5 print:block">
        <section aria-labelledby="ingredients-heading" className="print:mb-5">
          <div className="lg:sticky lg:top-24">
            <SectionHeading id="ingredients-heading">Ingredients</SectionHeading>
            {recipe.ingredients.length > 0 && (
              <p className="-mt-1 mb-2 text-[0.95rem] text-muted-foreground print:hidden">Tap an ingredient to tick it off as you go.</p>
            )}
            {recipe.ingredients.length === 0 ? (
              <Missing>No ingredients written yet.</Missing>
            ) : (
              recipe.ingredients.map((s, i) => (
                <div key={i} className="mt-4 first:mt-0">
                  {s.heading && <SubHeading context={all}>{s.heading}</SubHeading>}
                  <ul className="print:columns-2 print:gap-8">
                    {s.items.map((item, j) => {
                      const key = `${i}:${j}`
                      const checked = done.has(key)
                      return (
                        <li key={j} className="print-avoid-break border-b border-dashed border-input/70 last:border-b-0 print:border-0">
                          <Label
                            lang={langOf(item, all)}
                            className="min-h-11 cursor-pointer items-start gap-3 py-2.5 text-[1.15rem] leading-snug font-normal select-text print:min-h-0 print:py-0.5 print:text-[11pt]"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleDone(key)}
                              className="mt-px print:hidden"
                            />
                            <span className={checked ? 'text-muted-foreground line-through decoration-1 print:text-foreground print:no-underline' : undefined}>{item}</span>
                          </Label>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))
            )}
          </div>
        </section>

        <section aria-labelledby="method-heading">
          <SectionHeading id="method-heading">Method</SectionHeading>
          {recipe.steps.length === 0 ? (
            <Missing>No steps written yet.</Missing>
          ) : (
            recipe.steps.map((s, i) => <Steps key={i} section={s} context={all} />)
          )}

          {recipe.notes && (
            <aside aria-labelledby="notes-heading" className="print-avoid-break mt-8 rounded-2xl bg-accent/70 p-5 print:mt-4 print:rounded-none print:border print:bg-transparent print:p-3">
              <h2 id="notes-heading" className="text-xl font-semibold">
                Notes
              </h2>
              <p lang={langOf(recipe.notes, all)} className="mt-1.5 text-[1.1rem] leading-relaxed whitespace-pre-line first-letter:uppercase print:text-[11pt]">{recipe.notes}</p>
            </aside>
          )}
        </section>
      </div>

      <p className="mt-6 hidden text-[9pt] text-muted-foreground print:block">
        {SITE_NAME} · {window.location.host}
        {window.location.pathname}
      </p>
    </article>
  )
}

/** A switch that stops the phone screen from going dark while cooking. Shown only where the browser can do it. */
function KeepAwake() {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator
  const [on, setOn] = useState(false)
  const lock = useRef<WakeLockSentinel | null>(null)

  useEffect(() => {
    if (!on) return
    let cancelled = false
    const acquire = async () => {
      try {
        const sentinel = await navigator.wakeLock.request('screen')
        if (cancelled) void sentinel.release()
        else lock.current = sentinel
      } catch {
        // Low battery or a hidden tab: the browser said no.
        if (!cancelled && document.visibilityState === 'visible') {
          setOn(false)
          toast.error('This phone could not keep the screen on just now.')
        }
      }
    }
    // The lock is dropped whenever the page is hidden; take it again on return.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void acquire()
    }
    void acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      void lock.current?.release().catch(() => {})
      lock.current = null
    }
  }, [on])

  if (!supported) return null
  return (
    <Label htmlFor="keep-awake" className="mt-1 min-h-11 cursor-pointer justify-between gap-4 rounded-xl border bg-card px-4 py-2.5 font-normal sm:self-start print:hidden">
      <span>
        <span className="font-semibold">Cooking now?</span> Keep the screen on
      </span>
      <Switch id="keep-awake" checked={on} onCheckedChange={setOn} />
    </Label>
  )
}

function Steps({ section, context }: { section: Section; context: string }) {
  return (
    <div className="mt-6 first:mt-0 print:mt-3">
      {section.heading && <SubHeading context={context}>{section.heading}</SubHeading>}
      <ol className="flex flex-col gap-4 print:gap-1.5">
        {section.items.map((step, i) => (
          <li key={i} className="print-avoid-break flex gap-4 print:gap-2">
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 font-heading text-lg font-semibold text-primary print:size-auto print:w-5 print:justify-start print:bg-transparent print:text-[11pt] print:text-foreground"
            >
              {i + 1}
            </span>
            <p lang={langOf(step, context)} className="pt-0.5 text-[1.2rem] leading-[1.55] whitespace-pre-line first-letter:uppercase print:pt-0 print:text-[11pt] print:leading-snug">
              <span className="sr-only">Step {i + 1}: </span>
              {step}
            </p>
          </li>
        ))}
      </ol>
    </div>
  )
}

const SectionHeading = ({ id, children }: { id: string; children: React.ReactNode }) => (
  <h2 id={id} className="mb-3 flex items-center gap-3 text-[1.75rem] font-semibold print:mb-1.5 print:text-lg">
    {children}
    <span aria-hidden className="h-px flex-1 bg-border print:hidden" />
  </h2>
)

const SubHeading = ({ children, context }: { children: React.ReactNode; context?: string }) => (
  <h3 lang={typeof children === 'string' ? langOf(children, context) : undefined} className="!leading-normal mt-5 mb-1.5 font-sans text-[0.9rem] font-bold tracking-[0.09em] text-primary uppercase first:mt-0 print:mt-2 print:mb-0.5 print:text-[9.5pt] print:text-foreground">
    {children}
  </h3>
)

const Missing = ({ children }: { children: React.ReactNode }) => <p className="text-lg text-muted-foreground">{children}</p>

function RecipeSkeleton() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4" aria-busy="true">
      <p className="sr-only" role="status">
        Loading the recipe
      </p>
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-12 w-4/5" />
      <Skeleton className="h-5 w-3/5" />
      <Skeleton className="mt-4 aspect-[4/3] w-full rounded-2xl sm:aspect-[16/9]" />
      <div className="mt-6 grid gap-10 lg:grid-cols-[5fr_7fr]">
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      </div>
    </div>
  )
}
