import { ShieldAlert } from 'lucide-react'
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { AuthLoadingState } from './AuthLoadingState'

export function AdminRoute() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return <AuthLoadingState />
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (user.role !== 'admin') {
    return (
      <section
        role="alert"
        className="mx-auto max-w-lg rounded-xl border border-red-200 bg-red-50 p-6 text-center"
      >
        <div className="mx-auto mb-3 inline-flex rounded-full bg-red-100 p-3 text-red-700">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Access Denied</h1>
        <p className="mt-2 text-sm text-red-800">
          Administrator privileges are required to view this page.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 border border-slate-300 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          Back to Home
        </Link>
      </section>
    )
  }

  return <Outlet />
}
