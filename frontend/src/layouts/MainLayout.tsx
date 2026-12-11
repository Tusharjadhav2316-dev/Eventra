import { Ticket } from 'lucide-react'
import { ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface MainLayoutProps {
  children: ReactNode
}

export function MainLayout({ children }: MainLayoutProps) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900"
          >
            <Ticket className="h-6 w-6 text-indigo-600" aria-hidden="true" />
            <span>Eventra</span>
          </Link>

          <nav aria-label="Primary navigation" className="flex items-center gap-6">
            <Link
              to="/"
              className="text-sm font-medium text-slate-700 transition-colors hover:text-indigo-600"
            >
              Home
            </Link>
            <span className="text-sm font-medium text-slate-400">
              Events (Coming Soon)
            </span>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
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
