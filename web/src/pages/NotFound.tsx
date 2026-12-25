import { ArrowLeftIcon, SearchXIcon } from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { SITE_NAME } from '@/lib/format'

export function NotFound({ title = 'We could not find that page', children }: { title?: string; children?: React.ReactNode }) {
  useEffect(() => {
    document.title = `Not found | ${SITE_NAME}`
  }, [])
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <SearchXIcon aria-hidden className="size-12 text-primary/60" strokeWidth={1.25} />
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="text-lg text-muted-foreground">
        {children || 'The link may be old, or the recipe may have been removed.'}
      </p>
      <Button asChild size="lg" className="mt-2">
        <Link to="/">
          <ArrowLeftIcon data-icon="inline-start" />
          See all recipes
        </Link>
      </Button>
    </div>
  )
}

export const NotFoundPage = () => <NotFound />
