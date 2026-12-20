// Client-side form checks. These only give quick feedback while typing.
// The API must repeat every check, because anyone can bypass the browser.

export const MIN_PASSWORD_LENGTH = 12

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type LoginValues = { email: string; password: string }
export type SignUpValues = {
  name: string
  email: string
  password: string
  confirmPassword: string
}

export type Errors<T> = Partial<Record<keyof T, string>>

export function validateLogin(values: LoginValues): Errors<LoginValues> {
  const errors: Errors<LoginValues> = {}
  if (!values.email.trim()) errors.email = 'Enter your email address.'
  else if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = 'Enter a valid email address.'
  if (!values.password) errors.password = 'Enter your password.'
  return errors
}

export function validateReset(values: { email: string }): Errors<{ email: string }> {
  const errors: Errors<{ email: string }> = {}
  if (!values.email.trim()) errors.email = 'Enter your email address.'
  else if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = 'Enter a valid email address.'
  return errors
}

export function validateSignUp(values: SignUpValues): Errors<SignUpValues> {
  const errors: Errors<SignUpValues> = {}
  if (!values.name.trim()) errors.name = 'Enter your name.'
  if (!values.email.trim()) errors.email = 'Enter your email address.'
  else if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = 'Enter a valid email address.'
  if (values.password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`
  }
  if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'The passwords do not match.'
  }
  return errors
}
