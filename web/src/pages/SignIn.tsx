import { CircleAlertIcon, EyeIcon, EyeOffIcon, Loader2Icon } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { errorMessage } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { SITE_NAME } from '@/lib/format'

export function SignInPage() {
  const { signedIn, signIn } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next')
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    document.title = `Sign in | ${SITE_NAME}`
  }, [])

  if (signedIn && !busy) return <Navigate to={target} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!password) {
      setError('Please type the password.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await signIn(password)
      toast.success('You are signed in. You can add and change recipes now.')
      navigate(target, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-md py-6 sm:py-12">
      <h1 className="text-[2rem] leading-tight font-semibold">Sign in</h1>
      <p className="mt-2 text-lg text-muted-foreground">
        For adding and changing recipes. Everyone can read the recipes without signing in.
      </p>
      <Card className="mt-6 gap-0 rounded-2xl p-5 ring-border sm:p-6">
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          {error && (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>Could not sign in</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="password" className="text-base font-semibold">
              Password
            </Label>
            <div className="flex gap-2">
              <Input
                id="password"
                name="password"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={error ? true : undefined}
              />
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label={show ? 'Hide the password' : 'Show the password'}
                aria-pressed={show}
                onClick={() => setShow((s) => !s)}
              >
                {show ? <EyeOffIcon /> : <EyeIcon />}
              </Button>
            </div>
            <p className="text-[0.95rem] text-muted-foreground">This phone will remember you for about three months.</p>
          </div>
          <Button type="submit" size="lg" disabled={busy}>
            {busy && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
            {busy ? 'Signing in' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </div>
  )
}
