import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, readToken, writeToken } from './api'

type Auth = { signedIn: boolean; signIn: (password: string) => Promise<void>; finishCentral: () => Promise<void>; signOut: () => void }

const AuthContext = createContext<Auth>({ signedIn: false, signIn: async () => {}, finishCentral: async () => {}, signOut: () => {} })

let finishing: Promise<void> | null = null

export function AuthProvider({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(() => readToken() !== null)

  useEffect(() => {
    const sync = () => setSignedIn(readToken() !== null)
    window.addEventListener('cookbook:auth', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('cookbook:auth', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  // Each visit pushes the three months forward, so a phone that is used stays signed in.
  useEffect(() => {
    if (readToken() === null) return
    api
      .session()
      .then((s) => {
        if (!s.signedIn) writeToken(null)
        else if (s.token && s.expiresAt) writeToken({ token: s.token, expiresAt: s.expiresAt })
      })
      .catch(() => {})
  }, [])

  const signIn = useCallback(async (password: string) => {
    writeToken(await api.login(password))
  }, [])
  // The ticket from the central login server works once, so the request is shared.
  const finishCentral = useCallback(() => (finishing ??= api.centralLogin().then(writeToken).finally(() => (finishing = null))), [])
  const signOut = useCallback(() => writeToken(null), [])

  const value = useMemo(() => ({ signedIn, signIn, finishCentral, signOut }), [signedIn, signIn, finishCentral, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
