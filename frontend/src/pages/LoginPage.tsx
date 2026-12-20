import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import AuthLayout from '../components/AuthLayout.tsx'
import TextField from '../components/TextField.tsx'
import { ApiError } from '../lib/api.ts'
import { useAuth } from '../lib/authContext.ts'
import { validateLogin, type Errors, type LoginValues } from '../lib/validation.ts'

export default function LoginPage() {
  const [values, setValues] = useState<LoginValues>({ email: '', password: '' })
  const [errors, setErrors] = useState<Errors<LoginValues>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const { user, login } = useAuth()

  // Already logged in (or just logged in): go to the home page.
  if (user) return <Navigate to="/" replace />

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    const found = validateLogin(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setBusy(true)
    try {
      await login(values.email.trim(), values.password)
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields)
        setFormError(Object.keys(err.fields).length > 0 ? '' : err.message)
      } else {
        setFormError('Something went wrong. Please try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <h1 className="sr-only">Log in</h1>

      <form onSubmit={handleSubmit} noValidate>
        <TextField
          label="Email"
          type="email"
          icon="mail"
          placeholder="Enter your email"
          autoComplete="email"
          value={values.email}
          onChange={(email) => setValues({ ...values, email })}
          error={errors.email}
        />
        <TextField
          label="Password"
          type="password"
          icon="lock"
          placeholder="Enter your password"
          autoComplete="current-password"
          value={values.password}
          onChange={(password) => setValues({ ...values, password })}
          error={errors.password}
        />
        <div className="form-actions">
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Logging in…' : 'Log in'}
          </button>
          <Link to="/forgot-password" className="text-link">
            Forgot password?
          </Link>
        </div>
      </form>

      {formError && (
        <p className="error form-error" role="alert">
          {formError}
        </p>
      )}
    </AuthLayout>
  )
}
