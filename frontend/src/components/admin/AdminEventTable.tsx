import { Pencil, PlusCircle, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { EventItem } from '../../types/event'
import { formatEventDateTime, formatPriceINR } from '../../utils/formatters'
import { getSeatAvailabilityBadge } from '../events/eventCategoryTheme'

interface AdminEventTableProps {
  events: EventItem[]
  onRequestDelete: (event: EventItem) => void
}

export function AdminEventTable({ events, onRequestDelete }: AdminEventTableProps) {
  return (
    <div className="md:overflow-x-auto md:rounded-xl md:border md:border-slate-200 md:bg-white md:shadow-xs">
      <table className="block w-full border-collapse text-left text-sm md:table">
        <thead className="hidden border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 md:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-3.5">
              Event
            </th>
            <th scope="col" className="px-4 py-3.5">
              Category &amp; Venue
            </th>
            <th scope="col" className="px-4 py-3.5">
              Schedule
            </th>
            <th scope="col" className="px-4 py-3.5">
              Price
            </th>
            <th scope="col" className="px-4 py-3.5">
              Seats
            </th>
            <th scope="col" className="px-4 py-3.5 text-right">
              Actions
            </th>
          </tr>
        </thead>

        <tbody className="block space-y-4 md:table-row-group md:space-y-0 md:divide-y md:divide-slate-200">
          {events.map((event) => {
            const seatBadge = getSeatAvailabilityBadge(event.available_seats)

            return (
              <tr
                key={event.id}
                className="block rounded-xl border border-slate-200 bg-white p-4 shadow-xs md:table-row md:rounded-none md:border-0 md:p-0 md:shadow-none md:hover:bg-slate-50/70"
              >
                <td className="flex items-start justify-between gap-2 pb-2 md:table-cell md:px-4 md:py-4">
                  <span className="text-xs font-semibold uppercase text-slate-500 md:hidden">
                    Event
                  </span>
                  <div className="text-right md:text-left">
                    <div className="font-semibold text-slate-900">{event.name}</div>
                    <div className="mt-0.5 font-mono text-xs text-slate-500">
                      {event.event_code}
                    </div>
                  </div>
                </td>

                <td className="flex items-start justify-between gap-2 py-2 md:table-cell md:px-4 md:py-4">
                  <span className="text-xs font-semibold uppercase text-slate-500 md:hidden">
                    Category &amp; Venue
                  </span>
                  <div className="text-right md:text-left">
                    <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                      {event.category}
                    </span>
                    <div className="mt-1 text-slate-700">{event.venue}</div>
                  </div>
                </td>

                <td className="flex items-start justify-between gap-2 py-2 md:table-cell md:px-4 md:py-4">
                  <span className="text-xs font-semibold uppercase text-slate-500 md:hidden">
                    Schedule
                  </span>
                  <span className="text-right text-slate-700 md:text-left">
                    {formatEventDateTime(event.event_datetime)}
                  </span>
                </td>

                <td className="flex items-center justify-between gap-2 py-2 md:table-cell md:px-4 md:py-4">
                  <span className="text-xs font-semibold uppercase text-slate-500 md:hidden">
                    Price
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {formatPriceINR(event.ticket_price)}
                  </span>
                </td>

                <td className="flex items-center justify-between gap-2 py-2 md:table-cell md:px-4 md:py-4">
                  <span className="text-xs font-semibold uppercase text-slate-500 md:hidden">
                    Seats
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${seatBadge.className}`}
                  >
                    {seatBadge.label}
                  </span>
                </td>

                <td className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3 md:mt-0 md:table-cell md:border-t-0 md:px-4 md:py-4 md:text-right">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Link
                      to={`/admin/events/${event.id}/edit`}
                      aria-label={`Edit ${event.name}`}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Link>

                    <Link
                      to={`/admin/events/${event.id}/seats`}
                      aria-label={`Add seats for ${event.name}`}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1"
                    >
                      <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Seats</span>
                    </Link>

                    <button
                      type="button"
                      aria-label={`Delete ${event.name}`}
                      onClick={() => onRequestDelete(event)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
