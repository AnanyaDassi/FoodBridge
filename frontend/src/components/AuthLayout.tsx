import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import signinImage from '../assets/images/signin.jpg'

type Props = {
  children: ReactNode
  /** Show the "Sign up | Log in" tabs above the form. */
  tabs?: boolean
}

/**
 * Log in / sign up / reset password: a dark green panel with the photo and a big
 * tagline on the left (slanted edge), and the form on a white right side.
 */
export default function AuthLayout({ children, tabs = true }: Props) {
  return (
    <div className="auth">
      <div className="auth-stripe" aria-hidden="true" />

      <div className="auth-media">
        {/* Decorative: the page makes sense without it, so no alt text. */}
        <img src={signinImage} alt="" />
        <div className="auth-shade" aria-hidden="true" />
        <Link to="/" className="auth-logo">
          <span className="brand-mark" aria-hidden="true" />
          FoodBridge
        </Link>
        <p className="auth-tagline">
          <span>Turn surplus</span>
          <span>into meals</span>
          <span className="accent">with FoodBridge</span>
        </p>
      </div>

      <div className="auth-side">
        {/* Decorative sparkle, bottom-right */}
        <svg className="auth-sparkle" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 0c0 6.6 5.4 12 12 12-6.6 0-12 5.4-12 12 0-6.6-5.4-12-12-12 6.6 0 12-5.4 12-12Z" />
        </svg>
        <section className="auth-panel">
          {tabs && (
            <nav className="auth-tabs" aria-label="Account">
              <NavLink to="/signup">Sign up</NavLink>
              <NavLink to="/login">Log in</NavLink>
            </nav>
          )}
          {children}
        </section>
      </div>
    </div>
  )
}
