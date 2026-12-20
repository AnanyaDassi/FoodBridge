import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError } from '../lib/api.ts'
import { AuthContext, type AuthState, type User } from '../lib/authContext.ts'

/** Knows who is logged in. On page load it asks the API (the cookie is the proof). */
export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api<{ user: User }>('/api/auth/me')
      .then((data) => setUser(data.user))
      .catch((err) => {
        // 401 just means "not logged in". Anything else we also treat as logged out.
        if (!(err instanceof ApiError)) console.error(err)
        setUser(null)
      })
      .finally(() => setLoading(false))
  }, [])

  const login = useCallback<AuthState['login']>(async (email, password) => {
    const data = await api<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    setUser(data.user)
  }, [])

  const register = useCallback<AuthState['register']>(async (input) => {
    const data = await api<{ user: User }>('/api/auth/register', { method: 'POST', body: input })
    setUser(data.user)
  }, [])

  const logout = useCallback<AuthState['logout']>(async () => {
    await api('/api/auth/logout', { method: 'POST' })
    setUser(null)
  }, [])

  const updateUser = useCallback<AuthState['updateUser']>((next) => setUser(next), [])

  const value = useMemo(
    () => ({ user, loading, login, register, logout, updateUser }),
    [user, loading, login, register, logout, updateUser],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
