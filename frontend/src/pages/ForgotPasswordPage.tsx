import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import AuthLayout from '../components/AuthLayout.tsx'
import TextField from '../components/TextField.tsx'
import { validateReset } from '../lib/validation.ts'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [submitted, setSubmitted] = useState(false)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const found = validateReset({ email })
    setError(found.email)
    // The API does not exist yet, so a valid form is not sent anywhere.
    setSubmitted(!found.email)
  }

  return (
    <AuthLayout tabs={false}>
      <h1 className="auth-heading">Reset your password</h1>
      <p className="lead">Enter your email and we will send you a link to choose a new password.</p>

      <form onSubmit={handleSubmit} noValidate>
        <TextField
          label="Email"
          type="email"
          icon="mail"
          placeholder="Enter your email"
          autoComplete="email"
          value={email}
          onChange={setEmail}
          error={error}
        />
        <div className="form-actions">
          <button type="submit" className="primary">
            Send reset link
          </button>
          <Link to="/login" className="text-link">
            Back to log in
          </Link>
        </div>
      </form>

      {submitted && (
        <p className="notice" role="status">
          Form looks good. Password reset is not connected to the API yet, so nothing was sent.
        </p>
      )}
    </AuthLayout>
  )
}
