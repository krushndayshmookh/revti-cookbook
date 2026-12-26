import { CircleAlertIcon, EyeIcon, EyeOffIcon, Loader2Icon } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, errorMessage } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { SITE_NAME } from '@/lib/format'

// Why a trip to the central login server came back without a sign-in (?signin=...).
const PROBLEMS: Record<string, string> = {
  denied: 'Your account cannot add recipes yet. Please ask Krushn.',
  expired: 'Signing in took too long. Please try again.',
  failed: 'Signing in did not work. Please try again.',
  unavailable: 'The login server is not answering. Use the password for now.',
}

export function SignInPage() {
  const { signedIn, signIn, finishCentral } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const next = params.get('next')
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result] = useState(() => params.get('signin'))
  const [error, setError] = useState(PROBLEMS[result ?? ''] ?? '')
  const [central, setCentral] = useState(true)
  const [usePassword, setUsePassword] = useState(false)

  useEffect(() => {
    api
      .authStatus()
      .then((s) => {
        setCentral(s.central)
        if (!s.central) setUsePassword(true)
      })
      .catch(() => {})
    if (!result) return
    if (result !== 'done') {
      setParams(next ? { next } : {}, { replace: true })
      return
    }
    setBusy(true)
    finishCentral()
      .then(() => {
        toast.success('You are signed in. You can add and change recipes now.', { id: 'signed-in' })
        navigate(target, { replace: true })
      })
      .catch((err) => {
        setError(errorMessage(err))
        setBusy(false)
      })
    // Once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function goCentral() {
    setBusy(true)
    window.location.assign(`/api/auth/login?next=${encodeURIComponent(`/sign-in${next ? `?next=${encodeURIComponent(next)}` : ''}`)}`)
  }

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
        <div className="flex flex-col gap-5">
          {error && (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>Could not sign in</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {central && (
            <Button type="button" size="lg" disabled={busy} onClick={goCentral}>
              {busy && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
              {busy ? 'Signing in' : 'Sign in'}
            </Button>
          )}
          {central && !usePassword && (
            <Button type="button" size="lg" variant="ghost" onClick={() => setUsePassword(true)}>
              Use the password
            </Button>
          )}
          {usePassword && (
          <form onSubmit={submit} noValidate className="flex flex-col gap-5">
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
          <Button type="submit" size="lg" variant={central ? 'outline' : 'default'} disabled={busy}>
            Sign in with the password
          </Button>
          </form>
          )}
        </div>
      </Card>
    </div>
  )
}
