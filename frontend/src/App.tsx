import { NavLink, Route, Routes, useLocation } from 'react-router'
import AdminDashboard from './components/AdminDashboard.tsx'
import ApiStatus from './components/ApiStatus.tsx'
import DonorDashboard from './components/DonorDashboard.tsx'
import NgoApply from './components/NgoApply.tsx'
import VolunteerApply from './components/VolunteerApply.tsx'
import VolunteerDashboard from './components/VolunteerDashboard.tsx'
import NgoDashboard from './components/NgoDashboard.tsx'
import NotificationBell from './components/NotificationBell.tsx'
import SearchBar from './components/SearchBar.tsx'
import Sidebar from './components/Sidebar.tsx'
import UserMenu from './components/UserMenu.tsx'
import { useAuth } from './lib/authContext.ts'
import AboutPage from './pages/AboutPage.tsx'
import ForgotPasswordPage from './pages/ForgotPasswordPage.tsx'
import HistoryPage from './pages/HistoryPage.tsx'
import LoginPage from './pages/LoginPage.tsx'
import RolePage from './pages/RolePage.tsx'
import SettingsPage from './pages/SettingsPage.tsx'
import SignUpPage from './pages/SignUpPage.tsx'
import TrackPage from './pages/TrackPage.tsx'

// These pages bring their own logo and layout, so the site header and footer are hidden.
const AUTH_PATHS = ['/login', '/signup', '/forgot-password']

const routes = (
  <Routes>
    <Route path="/" element={<AboutPage />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/signup" element={<SignUpPage />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route
      path="/donor"
      element={
        <RolePage role="donor" hideTitle>
          <DonorDashboard />
        </RolePage>
      }
    />
    <Route
      path="/ngo"
      element={
        <RolePage role="ngo" hideTitle fallback={<NgoApply />}>
          <NgoDashboard />
        </RolePage>
      }
    />
    <Route
      path="/volunteer"
      element={
        <RolePage role="volunteer" hideTitle fallback={<VolunteerApply />}>
          <VolunteerDashboard />
        </RolePage>
      }
    />
    <Route path="/history" element={<HistoryPage />} />
    <Route path="/settings" element={<SettingsPage />} />
    <Route path="/track/:id" element={<TrackPage />} />
    <Route
      path="/admin"
      element={
        <RolePage role="admin" hideTitle>
          <AdminDashboard />
        </RolePage>
      }
    />
    <Route
      path="*"
      element={
        <section className="card">
          <h1>Page not found</h1>
          <p className="lead">That page does not exist.</p>
        </section>
      }
    />
  </Routes>
)

export default function App() {
  const { pathname } = useLocation()
  const isAuthPage = AUTH_PATHS.includes(pathname)
  const { user, loading } = useAuth()

  // Logged in: menu on the left, a slim top bar with the user on the right.
  if (user && !isAuthPage) {
    return (
      <div className="app-shell">
        <Sidebar />
        <div className="app-main">
          <header className="topbar">
            <SearchBar />
            <NotificationBell />
            <UserMenu />
          </header>
          <main>{routes}</main>
        </div>
      </div>
    )
  }

  // Logged out (or on a login page): the green header.
  return (
    <>
      {!isAuthPage && (
        <header className="site-header">
          <NavLink to="/" className="brand">
            <span className="brand-mark" aria-hidden="true" />
            FoodBridge
          </NavLink>
          <nav aria-label="Main">
            {!loading && (
              <>
                <NavLink to="/login">Log in</NavLink>
                <NavLink to="/signup" className="button primary small">
                  Sign up
                </NavLink>
              </>
            )}
          </nav>
        </header>
      )}
      <main>{routes}</main>
      {!isAuthPage && pathname !== '/' && (
        <footer className="site-footer">
          <span>FoodBridge, a food surplus redistribution project.</span>
          <ApiStatus />
        </footer>
      )}
    </>
  )
}
