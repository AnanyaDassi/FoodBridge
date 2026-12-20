import { Navigate } from 'react-router'
import DonorHistory from '../components/DonorHistory.tsx'
import NgoHistory from '../components/NgoHistory.tsx'
import VolunteerHistory from '../components/VolunteerHistory.tsx'
import { useAuth } from '../lib/authContext.ts'

/** What is over: finished donations, requests and pickups, for each role the person has. */
export default function HistoryPage() {
  const { user, loading } = useAuth()
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  return (
    <section className="role-page history-page">
      <h1>History</h1>
      <p className="lead">
        Everything that is finished. What is still going on stays on your dashboards.
      </p>
      {user.roles.includes('donor') && <DonorHistory />}
      {user.roles.includes('ngo') && <NgoHistory />}
      {user.roles.includes('volunteer') && <VolunteerHistory />}
    </section>
  )
}
