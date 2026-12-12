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
    <div className="lg:overflow-x-auto lg:rounded-xl lg:border lg:border-slate-200 lg:bg-white lg:shadow-xs">
      <table className="block w-full border-collapse text-left text-sm lg:table">
        <thead className="hidden border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 lg:table-header-group">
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

        <tbody className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:table-row-group lg:divide-y lg:divide-slate-200">
          {events.map((event) => {
            const seatBadge = getSeatAvailabilityBadge(event.available_seats)

            return (
              <tr
                key={event.id}
                className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:table-row lg:rounded-none lg:border-0 lg:p-0 lg:shadow-none lg:hover:bg-slate-50/70"
              >
                <td className="flex min-w-0 flex-col gap-1 pb-2.5 lg:table-cell lg:px-4 lg:py-4">
                  <span className="text-xs font-semibold uppercase text-slate-500 lg:hidden">
                    Event
                  </span>
                  <div className="min-w-0">
                    <div className="break-words font-semibold text-slate-900">
                      {event.name}
                    </div>
                    <div className="mt-0.5 break-all font-mono text-xs text-slate-500">
                      {event.event_code}
                    </div>
                  </div>
                </td>

                <td className="flex min-w-0 flex-col gap-1 py-2 lg:table-cell lg:px-4 lg:py-4">
                  <span className="text-xs font-semibold uppercase text-slate-500 lg:hidden">
                    Category &amp; Venue
                  </span>
                  <div className="min-w-0">
                    <span className="inline-flex max-w-full items-center break-words rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                      {event.category}
                    </span>
                    <div className="mt-1 break-words text-slate-700">{event.venue}</div>
                  </div>
                </td>

                <td className="flex min-w-0 flex-col gap-1 py-2 lg:table-cell lg:px-4 lg:py-4">
                  <span className="text-xs font-semibold uppercase text-slate-500 lg:hidden">
                    Schedule
                  </span>
                  <span className="text-slate-700">
                    {formatEventDateTime(event.event_datetime)}
                  </span>
                </td>

                <td className="flex items-center justify-between gap-2 py-2 lg:table-cell lg:px-4 lg:py-4">
                  <span className="text-xs font-semibold uppercase text-slate-500 lg:hidden">
                    Price
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {formatPriceINR(event.ticket_price)}
                  </span>
                </td>

                <td className="flex items-center justify-between gap-2 py-2 lg:table-cell lg:px-4 lg:py-4">
                  <span className="text-xs font-semibold uppercase text-slate-500 lg:hidden">
                    Seats
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${seatBadge.className}`}
                  >
                    {seatBadge.label}
                  </span>
                </td>

                <td className="mt-3 border-t border-slate-100 pt-3 lg:mt-0 lg:table-cell lg:border-t-0 lg:px-4 lg:py-4 lg:text-right">
                  <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                    <Link
                      to={`/admin/events/${event.id}/edit`}
                      aria-label={`Edit ${event.name}`}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1 lg:min-h-10 lg:flex-none"
                    >
                      <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Edit</span>
                    </Link>

                    <Link
                      to={`/admin/events/${event.id}/seats`}
                      aria-label={`Add seats for ${event.name}`}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1 lg:min-h-10 lg:flex-none"
                    >
                      <PlusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Add Seats</span>
                    </Link>

                    <button
                      type="button"
                      aria-label={`Delete ${event.name}`}
                      onClick={() => onRequestDelete(event)}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1 lg:min-h-10 lg:flex-none"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
