import { useEffect, useState } from 'react'
import { getMyOrganization, type Organization } from '../lib/organizations.ts'

/** The NGO's page. For now it only shows the organization's name. */
export default function NgoDashboard() {
  const [organization, setOrganization] = useState<Organization | null>(null)

  useEffect(() => {
    let cancelled = false
    getMyOrganization()
      .then((data) => {
        if (!cancelled) setOrganization(data.organization)
      })
      .catch(() => {
        // No organization linked yet: leave the heading empty.
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!organization) return null
  return <h2 className="page-title">{organization.name}</h2>
}
