import { ClockIcon, CookingPotIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { RecipeSummary } from '@/lib/api'
import { formatMinutes, langOf, totalMinutes } from '@/lib/format'
import { cn } from '@/lib/utils'

export function RecipeCard({ recipe, eager = false }: { recipe: RecipeSummary; eager?: boolean }) {
  const time = formatMinutes(totalMinutes(recipe))
  const hasPhoto = Boolean(recipe.thumbUrl)
  const all = `${recipe.title} ${recipe.description}`
  return (
    <Link
      to={`/r/${encodeURIComponent(recipe.slug)}`}
      className="group block h-full rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
    >
      {/* Without a photo the card is a short row on phones, so the list is not mostly empty boxes. */}
      <Card
        className={cn(
          'h-full gap-0 rounded-2xl py-0 shadow-[0_1px_2px_oklch(0.25_0.02_48/0.06)] ring-border transition-shadow group-hover:shadow-[0_6px_24px_-8px_oklch(0.25_0.02_48/0.25)]',
          !hasPhoto && 'flex-row sm:flex-col',
        )}
      >
        {hasPhoto ? (
          <div className="relative aspect-[4/3] overflow-hidden bg-secondary">
            <img
              src={recipe.thumbUrl!}
              alt=""
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
              className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          </div>
        ) : (
          <div className="flex w-24 shrink-0 items-center justify-center bg-[radial-gradient(circle_at_30%_20%,var(--accent),var(--secondary))] sm:aspect-[4/3] sm:w-auto">
            <CookingPotIcon aria-hidden className="size-9 text-primary/45 sm:size-14" strokeWidth={1.25} />
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-4 pb-5">
          {!recipe.published && <Badge className="mb-1 self-start bg-foreground text-background">Draft, only you can see it</Badge>}
          {recipe.category && (
            <p lang={langOf(recipe.category, all)} className="text-[0.8rem] font-semibold tracking-[0.08em] text-primary uppercase">
              {recipe.category}
            </p>
          )}
          <h3 lang={langOf(recipe.title, all)} className="text-[1.4rem] leading-snug font-semibold [overflow-wrap:anywhere]">
            {recipe.title}
          </h3>
          {recipe.description && (
            <p lang={langOf(recipe.description, all)} className="line-clamp-2 text-base text-muted-foreground">
              {recipe.description}
            </p>
          )}
          {time && (
            <p className="mt-1 flex items-center gap-1.5 text-[0.95rem] text-muted-foreground">
              <ClockIcon aria-hidden className="size-4" />
              <span className="sr-only">Total time:</span>
              {time}
            </p>
          )}
        </div>
      </Card>
    </Link>
  )
}

export function RecipeCardSkeleton() {
  return (
    <Card className="gap-0 rounded-2xl py-0 ring-border">
      <Skeleton className="aspect-[4/3] rounded-none" />
      <div className="flex flex-col gap-3 p-4 pb-5">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-7 w-3/4" />
        <Skeleton className="h-4 w-1/3" />
      </div>
    </Card>
  )
}
