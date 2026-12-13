import { CheckCircle2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ErrorAlert } from '../components/ErrorAlert'
import { useAuth } from '../hooks/useAuth'
import { normalizeApiError } from '../utils/errors'

interface LoginLocationState {
  from?: {
    pathname?: string
    search?: string
    hash?: string
  }
  message?: string
}

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/

function resolvePostLoginPath(
  locationState: LoginLocationState | null,
  role?: string | null,
): string {
  const pathname = locationState?.from?.pathname
  if (pathname && pathname.startsWith('/') && !pathname.startsWith('//')) {
    return `${pathname}${locationState?.from?.search ?? ''}${locationState?.from?.hash ?? ''}`
  }
  return role === 'admin' ? '/admin' : '/'
}

export function LoginPage() {
  const { user, isAuthenticated, isLoading, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const locationState = (location.state as LoginLocationState | null) ?? null

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!isLoading && isAuthenticated) {
    return (
      <Navigate
        to={resolvePostLoginPath(locationState, user?.role)}
        replace
      />
    )
  }

  function validate(): Record<string, string> {
    const errors: Record<string, string> = {}
    const trimmedEmail = email.trim()
    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.'
    }
    if (!password) {
      errors.password = 'Password is required.'
    }
    return errors
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')

    const errors = validate()
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})
    setIsSubmitting(true)

    try {
      const authenticatedUser = await login({
        email: email.trim(),
        password,
      })
      navigate(resolvePostLoginPath(locationState, authenticatedUser.role), {
        replace: true,
      })
    } catch (error) {
      const normalized = normalizeApiError(error, 'Unable to sign in. Please try again.')
      setFieldErrors(normalized.fieldErrors)
      setFormError(normalized.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="mx-auto max-w-md">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Sign in to Eventra
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Access your bookings or manage upcoming events.
          </p>
        </div>

        {locationState?.message && !formError && (
          <div
            role="status"
            className="mb-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <span>{locationState.message}</span>
          </div>
        )}

        {formError && (
          <div className="mb-5">
            <ErrorAlert message={formError} />
          </div>
        )}

        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
              className={`min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                fieldErrors.email
                  ? 'border-red-600 focus-visible:ring-red-600'
                  : 'border-slate-300 focus-visible:ring-indigo-600'
              }`}
              placeholder="you@example.com"
            />
            {fieldErrors.email && (
              <p id="login-email-error" className="mt-1.5 text-xs text-red-700">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password ? 'login-password-error' : undefined
              }
              className={`min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                fieldErrors.password
                  ? 'border-red-600 focus-visible:ring-red-600'
                  : 'border-slate-300 focus-visible:ring-indigo-600'
              }`}
              placeholder="Enter your password"
            />
            {fieldErrors.password && (
              <p id="login-password-error" className="mt-1.5 text-xs text-red-700">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          New to Eventra?{' '}
          <Link
            to="/register"
            className="font-semibold text-indigo-600 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            Create an account
          </Link>
        </p>
      </div>
    </section>
  )
}
