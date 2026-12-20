import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import AuthLayout from '../components/AuthLayout.tsx'
import TextField from '../components/TextField.tsx'
import { ApiError } from '../lib/api.ts'
import { useAuth } from '../lib/authContext.ts'
import {
  MIN_PASSWORD_LENGTH,
  validateSignUp,
  type Errors,
  type SignUpValues,
} from '../lib/validation.ts'

export default function SignUpPage() {
  const [values, setValues] = useState<SignUpValues>({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  })
  const [errors, setErrors] = useState<Errors<SignUpValues>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const { user, register } = useAuth()

  // Already logged in (or just signed up): go to the home page.
  if (user) return <Navigate to="/" replace />

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    const found = validateSignUp(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setBusy(true)
    try {
      await register({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
        roles: ['donor'], // NGO and volunteer will need an application and approval
      })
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
      <h1 className="sr-only">Create your account</h1>

      <form onSubmit={handleSubmit} noValidate>
        <TextField
          label="Full name"
          icon="user"
          placeholder="Your full name"
          autoComplete="name"
          value={values.name}
          onChange={(name) => setValues({ ...values, name })}
          error={errors.name}
        />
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
          placeholder="Create a password"
          autoComplete="new-password"
          hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
          value={values.password}
          onChange={(password) => setValues({ ...values, password })}
          error={errors.password}
        />
        <TextField
          label="Confirm password"
          type="password"
          icon="lock"
          placeholder="Repeat your password"
          autoComplete="new-password"
          value={values.confirmPassword}
          onChange={(confirmPassword) => setValues({ ...values, confirmPassword })}
          error={errors.confirmPassword}
        />

        <p className="join-note">
          You will join as a <strong>donor</strong>: list surplus food from your restaurant, shop or
          event for NGOs to collect.
        </p>

        <div className="form-actions">
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Creating account…' : 'Create account'}
          </button>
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
