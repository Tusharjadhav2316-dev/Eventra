import { Ticket } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { BookingFilterTab } from '../../types/booking'

interface BookingEmptyStateProps {
  activeFilter: BookingFilterTab
  onShowAll?: () => void
}

export function BookingEmptyState({
  activeFilter,
  onShowAll,
}: BookingEmptyStateProps) {
  const isFiltered = activeFilter !== 'all'

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center shadow-xs">
      <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-600">
        <Ticket className="h-6 w-6" aria-hidden="true" />
      </div>

      <h2 className="text-lg font-semibold text-slate-900">
        {activeFilter === 'confirmed'
          ? 'No active bookings'
          : activeFilter === 'cancelled'
            ? 'No cancelled bookings'
            : "You haven't booked any events yet"}
      </h2>

      <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
        {isFiltered
          ? 'Switch back to all bookings or browse upcoming events.'
          : 'Discover upcoming events and reserve tickets to see your history here.'}
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {isFiltered && onShowAll && (
          <button
            type="button"
            onClick={onShowAll}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            Show All Bookings
          </button>
        )}

        <Link
          to="/"
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          Explore Events
        </Link>
      </div>
    </div>
  )
}
