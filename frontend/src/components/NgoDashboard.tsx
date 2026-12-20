import { useEffect, useState } from 'react'
import { getMyOrganization, type Organization } from '../lib/organizations.ts'
import AvailableDonations from './AvailableDonations.tsx'
import MyRequests from './MyRequests.tsx'

/** The NGO's page: its name, the requests it has made, and the food it can ask for. */
export default function NgoDashboard() {
  const [organization, setOrganization] = useState<Organization | null>(null)
  // Bumped when a request is made, so "My requests" reloads.
  const [requestsKey, setRequestsKey] = useState(0)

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
  return (
    <>
      <h2 className="page-title">{organization.name}</h2>
      <MyRequests reloadKey={requestsKey} />
      <AvailableDonations onRequested={() => setRequestsKey((k) => k + 1)} />
    </>
  )
}
