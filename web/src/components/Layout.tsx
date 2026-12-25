import { LogInIcon, LogOutIcon, PlusIcon } from 'lucide-react'
import { useEffect } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth'

export function Layout() {
  const { signedIn, signOut } = useAuth()
  const { pathname } = useLocation()
  const editing = pathname === '/new' || pathname.startsWith('/edit/')

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        Skip to the recipes
      </a>
      <header className="sticky top-0 z-30 border-b bg-background/92 backdrop-blur print:hidden">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            to="/"
            className="-mx-2 flex min-h-11 items-center rounded-lg px-2 font-heading text-[1.45rem] leading-none font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Revti&rsquo;s&nbsp;<span className="font-normal text-primary italic">Cookbook</span>
          </Link>
          {signedIn && !editing && (
            <Button asChild size="sm">
              <Link to="/new">
                <PlusIcon data-icon="inline-start" />
                Add recipe
              </Link>
            </Button>
          )}
          {!signedIn && pathname !== '/sign-in' && (
            <Button asChild variant="ghost" size="sm" className="-mr-3 text-muted-foreground">
              <Link to="/sign-in">
                <LogInIcon data-icon="inline-start" />
                Sign in
              </Link>
            </Button>
          )}
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10 print:max-w-none print:p-0">
        <Outlet />
      </main>

      <footer className="border-t print:hidden">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-5 text-[0.95rem] text-muted-foreground sm:px-6">
          <p>Home recipes from Revti&rsquo;s kitchen.</p>
          {signedIn ? (
            <Button
              variant="ghost"
              size="sm"
              className="-mx-3 text-muted-foreground"
              onClick={() => {
                signOut()
                toast('You are signed out.')
              }}
            >
              <LogOutIcon data-icon="inline-start" />
              Sign out
            </Button>
          ) : (
            <Button asChild variant="ghost" size="sm" className="-mx-3 text-muted-foreground">
              <Link to="/sign-in">Sign in</Link>
            </Button>
          )}
        </div>
      </footer>
    </div>
  )
}
