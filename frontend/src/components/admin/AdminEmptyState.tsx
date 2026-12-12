import { CalendarPlus } from 'lucide-react'
import { Link } from 'react-router-dom'

export function AdminEmptyState() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center shadow-xs">
      <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
        <CalendarPlus className="h-6 w-6" aria-hidden="true" />
      </div>

      <h2 className="text-lg font-semibold text-slate-900">
        No upcoming events are scheduled yet
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
        Create an upcoming event to publish it to the Eventra marketplace and manage
        ticket inventory.
      </p>

      <Link
        to="/admin/events/new"
        className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
      >
        Create Event
      </Link>
    </div>
  )
}
