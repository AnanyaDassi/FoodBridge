import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import Field from '../components/Field.tsx'
import NgoSettings from '../components/NgoSettings.tsx'
import SaveRow from '../components/SaveRow.tsx'
import VolunteerSettings from '../components/VolunteerSettings.tsx'
import { ApiError } from '../lib/api.ts'
import { useAuth } from '../lib/authContext.ts'
import { updateName } from '../lib/settings.ts'

/** A page where people see and edit their own details. */
export default function SettingsPage() {
  const { user, loading } = useAuth()
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  return (
    <section className="role-page settings-page">
      <h1>Settings</h1>
      <p className="lead">
        Your details. A new NGO name, address or phone, or a new volunteer phone number, needs an
        admin's approval.
      </p>
      <AccountSettings />
      {user.roles.includes('ngo') && <NgoSettings />}
      {user.roles.includes('volunteer') && <VolunteerSettings />}
    </section>
  )
}

function AccountSettings() {
  const { user, updateUser } = useAuth()
  const [name, setName] = useState(user?.name ?? '')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSaved('')
    setError('')
    if (!name.trim()) {
      setError('Enter your name.')
      return
    }
    setBusy(true)
    try {
      const data = await updateName(name.trim())
      updateUser(data.user)
      setName(data.user.name)
      setSaved('Saved.')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="settings-section" aria-labelledby="settings-account">
      <h2 id="settings-account">Account</h2>
      <form className="settings-form" onSubmit={handleSubmit} noValidate>
        <Field label="Name">
          {(props) => (
            <input
              {...props}
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setSaved('')
                setError('')
              }}
            />
          )}
        </Field>
        <Field label="Email" hint="Your email is how you log in. It cannot be changed here.">
          {(props) => <input {...props} type="email" value={user?.email ?? ''} readOnly disabled />}
        </Field>
        <SaveRow busy={busy} saved={saved} error={error} />
      </form>
    </section>
  )
}
