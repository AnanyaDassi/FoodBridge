import { createContext, useContext } from 'react'

export type Role = 'donor' | 'ngo' | 'volunteer' | 'admin'
export type User = { id: string; email: string; name: string; roles: Role[] }

export type AuthState = {
  /** null = not logged in. */
  user: User | null
  /** True until the first "who am I?" answer arrives. */
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (input: {
    name: string
    email: string
    password: string
    roles: string[]
  }) => Promise<void>
  logout: () => Promise<void>
  /** Use after changing the person's details, so the top bar shows the new ones. */
  updateUser: (user: User) => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
