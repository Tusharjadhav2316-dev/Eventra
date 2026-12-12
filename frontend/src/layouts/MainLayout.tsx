import { LogOut, Menu, Ticket, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

interface MainLayoutProps {
  children: ReactNode
}

export function MainLayout({ children }: MainLayoutProps) {
  const { user, isAuthenticated, isLoading, logout } = useAuth()
  const location = useLocation()
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    setIsMobileMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!isMobileMenuOpen) {
      return
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsMobileMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isMobileMenuOpen])

  function handleLogout() {
    setIsMobileMenuOpen(false)
    logout()
  }

  function isActivePath(target: string): boolean {
    if (target === '/') {
      return location.pathname === '/'
    }
    return location.pathname === target || location.pathname.startsWith(`${target}/`)
  }

  function navLinkClass(target: string): string {
    const active = isActivePath(target)
    return `whitespace-nowrap text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
      active ? 'text-indigo-700 underline underline-offset-4' : 'text-slate-700 hover:text-indigo-600'
    }`
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2"
      >
        Skip to main content
      </a>

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 text-lg font-bold tracking-tight text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:text-xl"
          >
            <Ticket className="h-6 w-6 shrink-0 text-indigo-600" aria-hidden="true" />
            <span>Eventra</span>
          </Link>

          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-navigation"
            aria-label={isMobileMenuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 md:hidden"
          >
            {isMobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden min-w-0 items-center gap-4 md:flex lg:gap-5"
          >
            <Link
              to="/"
              aria-current={isActivePath('/') ? 'page' : undefined}
              className={navLinkClass('/')}
            >
              Home
            </Link>

            {!isLoading && !isAuthenticated && (
              <>
                <Link
                  to="/login"
                  aria-current={isActivePath('/login') ? 'page' : undefined}
                  className={navLinkClass('/login')}
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  aria-current={isActivePath('/register') ? 'page' : undefined}
                  className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                >
                  Register
                </Link>
              </>
            )}

            {!isLoading && isAuthenticated && user && (
              <div className="flex min-w-0 items-center gap-3 lg:gap-4">
                <Link
                  to="/bookings"
                  aria-current={isActivePath('/bookings') ? 'page' : undefined}
                  className={navLinkClass('/bookings')}
                >
                  My Bookings
                </Link>
                {user.role === 'admin' && (
                  <Link
                    to="/admin"
                    aria-current={isActivePath('/admin') ? 'page' : undefined}
                    className={navLinkClass('/admin')}
                  >
                    Admin Dashboard
                  </Link>
                )}
                <span className="max-w-[9rem] truncate text-sm font-medium text-slate-700 lg:max-w-[12rem]">
                  {user.name}
                </span>
                {user.role === 'admin' && (
                  <span className="shrink-0 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                    Admin
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Logout</span>
                </button>
              </div>
            )}
          </nav>
        </div>

        {isMobileMenuOpen && (
          <nav
            id="mobile-navigation"
            aria-label="Mobile navigation"
            className="border-t border-slate-200 bg-white px-4 py-3 md:hidden"
          >
            <div className="flex flex-col gap-1.5">
              <Link
                to="/"
                aria-current={isActivePath('/') ? 'page' : undefined}
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
              >
                Home
              </Link>
              {!isLoading && !isAuthenticated && (
                <>
                  <Link
                    to="/login"
                    aria-current={isActivePath('/login') ? 'page' : undefined}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
                  >
                    Login
                  </Link>
                  <Link
                    to="/register"
                    aria-current={isActivePath('/register') ? 'page' : undefined}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
                  >
                    Register
                  </Link>
                </>
              )}
              {!isLoading && isAuthenticated && user && (
                <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-2">
                  <Link
                    to="/bookings"
                    aria-current={isActivePath('/bookings') ? 'page' : undefined}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
                  >
                    My Bookings
                  </Link>
                  {user.role === 'admin' && (
                    <Link
                      to="/admin"
                      aria-current={isActivePath('/admin') ? 'page' : undefined}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
                    >
                      Admin Dashboard
                    </Link>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5">
                    <span className="min-w-0 break-words text-sm font-medium text-slate-700">
                      {user.name}
                    </span>
                    {user.role === 'admin' && (
                      <span className="shrink-0 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                        Admin
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          </nav>
        )}
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-8 focus:outline-none sm:px-6 sm:py-10 lg:px-8"
      >
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-6 text-center text-sm text-slate-500 sm:px-6 lg:px-8">
          Eventra &mdash; Event Ticket Booking System
        </div>
      </footer>
    </div>
  )
}
