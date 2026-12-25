import { CookingPotIcon, PlusIcon, SearchIcon, WifiOffIcon, XIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { RecipeCard, RecipeCardSkeleton } from '@/components/RecipeCard'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, errorMessage, type Category, type RecipeSummary } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { SITE_NAME } from '@/lib/format'

type State = { recipes: RecipeSummary[]; categories: Category[] } | null

export function HomePage() {
  const { signedIn } = useAuth()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') || ''
  const category = params.get('category') || ''
  const [typed, setTyped] = useState(q)
  const [data, setData] = useState<State>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    document.title = SITE_NAME
  }, [])

  const setParam = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  // Search as you type, after a short pause.
  useEffect(() => {
    if (typed.trim() === q) return
    const t = setTimeout(() => setParam('q', typed.trim()), 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed])

  useEffect(() => {
    const ctrl = new AbortController()
    setLoading(true)
    api
      .list(q, category, ctrl.signal)
      .then((res) => {
        setData(res)
        setError('')
        setLoading(false)
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return
        setError(errorMessage(err))
        setLoading(false)
      })
    return () => ctrl.abort()
  }, [q, category, signedIn, attempt])

  const filtering = Boolean(q || category)
  const clear = () => {
    setTyped('')
    setParams({}, { replace: true })
    searchRef.current?.focus()
  }

  return (
    <div className="flex flex-col gap-7">
      <section className="flex flex-col gap-2 sm:gap-3">
        <h1 className="text-[2.1rem] leading-[1.1] font-semibold tracking-tight sm:text-5xl">
          Recipes from <span className="font-normal text-primary italic">Revti&rsquo;s kitchen</span>
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          Everyday home cooking, written down to make again and to share.
        </p>
      </section>

      <section aria-label="Find a recipe" className="flex flex-col gap-3">
        <Label htmlFor="search" className="sr-only">
          Search recipes by name or ingredient
        </Label>
        <div className="relative max-w-xl">
          <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            id="search"
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Search by name or ingredient"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="h-13 rounded-full pr-13 pl-12 [&::-webkit-search-cancel-button]:hidden"
          />
          {typed && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Clear the search"
              className="absolute top-1/2 right-1 -translate-y-1/2 rounded-full"
              onClick={() => {
                setTyped('')
                setParam('q', '')
                searchRef.current?.focus()
              }}
            >
              <XIcon />
            </Button>
          )}
        </div>

        {data && data.categories.length > 0 && (
          <div
            role="group"
            aria-label="Show one kind of recipe"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden"
          >
            <Chip active={!category} onClick={() => setParam('category', '')}>
              All
            </Chip>
            {data.categories.map((c) => (
              <Chip key={c.name} active={category.toLowerCase() === c.name.toLowerCase()} onClick={() => setParam('category', c.name)}>
                {c.name}
              </Chip>
            ))}
          </div>
        )}
      </section>

      {error && (
        <Alert>
          <WifiOffIcon />
          <AlertTitle>The recipes did not load</AlertTitle>
          <AlertDescription>
            <p>{error}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <section aria-label="Recipes" aria-busy={loading}>
        <p className="sr-only" role="status">
          {loading ? 'Loading recipes' : data ? `${data.recipes.length} recipes shown` : ''}
        </p>
        {!data && loading ? (
          <Grid>
            {[0, 1, 2].map((i) => (
              <li key={i}>
                <RecipeCardSkeleton />
              </li>
            ))}
          </Grid>
        ) : data && data.recipes.length > 0 ? (
          <Grid>
            {data.recipes.map((r, i) => (
              <li key={r.id}>
                <RecipeCard recipe={r} eager={i < 3} />
              </li>
            ))}
          </Grid>
        ) : data && filtering ? (
          <Empty title="Nothing matches yet">
            <p>
              No recipe matches {q ? <>&ldquo;{q}&rdquo;</> : 'this choice'}
              {q && category ? ` in ${category}` : ''}. Try a shorter word, or another spelling.
            </p>
            <Button variant="outline" onClick={clear}>
              Show all recipes
            </Button>
          </Empty>
        ) : data ? (
          <Empty title="No recipes here yet">
            {signedIn ? (
              <>
                <p>Add the first one. It only takes a few minutes.</p>
                <Button asChild size="lg">
                  <Link to="/new">
                    <PlusIcon data-icon="inline-start" />
                    Add the first recipe
                  </Link>
                </Button>
              </>
            ) : (
              <p>The first recipes are on their way. Please come back soon.</p>
            )}
          </Empty>
        ) : null}
      </section>
    </div>
  )
}

function Grid({ children }: { children: React.ReactNode }) {
  return <ul className="grid gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">{children}</ul>
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button
      type="button"
      size="sm"
      variant={active ? 'default' : 'outline'}
      aria-pressed={active}
      onClick={onClick}
      className="shrink-0 rounded-full px-4.5"
    >
      {children}
    </Button>
  )
}

function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-input bg-card/60 px-6 py-12 text-center text-lg text-muted-foreground">
      <CookingPotIcon aria-hidden className="size-12 text-primary/50" strokeWidth={1.25} />
      <h2 className="text-2xl font-semibold text-foreground">{title}</h2>
      {children}
    </div>
  )
}
