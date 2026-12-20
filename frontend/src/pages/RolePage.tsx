import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useAuth, type Role } from '../lib/authContext.ts'

const TITLES: Record<Role, string> = {
  donor: 'Donor',
  ngo: 'NGO',
  volunteer: 'Volunteer',
  admin: 'Admin',
}

/**
 * One page per role. Without children it is an empty page with a title.
 * With children, they show only to people who hold the role.
 * hideTitle keeps the title for screen readers but removes it from the screen.
 * fallback replaces the "does not have the role" message for people without the role.
 */
export default function RolePage({
  role,
  hideTitle,
  fallback,
  children,
}: {
  role: Role
  hideTitle?: boolean
  fallback?: ReactNode
  children?: ReactNode
}) {
  const { user, loading } = useAuth()

  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  const hasRole = user.roles.includes(role)

  return (
    <section className="role-page">
      <h1 className={hideTitle && (hasRole ? children : fallback) ? 'sr-only' : undefined}>
        {TITLES[role]}
      </h1>
      {hasRole
        ? children
        : (fallback ?? <p className="lead">Your account does not have the {TITLES[role]} role.</p>)}
    </section>
  )
}
