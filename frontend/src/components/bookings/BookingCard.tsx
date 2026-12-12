import { Calendar, Clock, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { BookingHistoryItem } from '../../types/booking'
import { formatEventDateTime, formatPriceINR } from '../../utils/formatters'
import { BookingStatusBadge } from './BookingStatusBadge'

interface BookingCardProps {
  booking: BookingHistoryItem
  onRequestCancel: (booking: BookingHistoryItem) => void
}

export function BookingCard({ booking, onRequestCancel }: BookingCardProps) {
  const hasEventStarted =
    new Date(booking.event.event_datetime).getTime() <= Date.now()
  const isEligibleForCancel = booking.status === 'CONFIRMED' && !hasEventStarted

  return (
    <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-600">
              #{booking.id}
            </span>
            <span className="max-w-full break-words rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              {booking.event.category}
            </span>
            <span className="break-all font-mono text-xs text-slate-500">
              {booking.event.event_code}
            </span>
          </div>

          <h2 className="break-words text-lg font-semibold text-slate-900">
            <Link
              to={`/events/${booking.event_id}`}
              className="hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              {booking.event.name}
            </Link>
          </h2>
        </div>

        <BookingStatusBadge status={booking.status} />
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="min-w-0">
          <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Venue</span>
          </dt>
          <dd className="mt-1 break-words font-medium text-slate-900">
            {booking.event.venue}
          </dd>
        </div>

        <div className="min-w-0">
          <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Event Date</span>
          </dt>
          <dd className="mt-1 font-medium text-slate-900">
            {formatEventDateTime(booking.event.event_datetime)}
          </dd>
        </div>

        <div className="min-w-0">
          <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Booked On</span>
          </dt>
          <dd className="mt-1 text-slate-700">
            {formatEventDateTime(booking.booking_datetime)}
          </dd>
        </div>

        <div className="min-w-0">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Tickets &amp; Snapshot
          </dt>
          <dd className="mt-1 space-y-0.5 tabular-nums">
            <div className="text-slate-700">
              Qty: <span className="font-semibold text-slate-900">{booking.tickets}</span>
              {' · '}
              Unit: <span className="font-medium">{formatPriceINR(booking.unit_price)}</span>
            </div>
            <div className="text-base font-bold text-slate-900">
              {formatPriceINR(booking.total_price)}
            </div>
          </dd>
        </div>
      </dl>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <Link
          to={`/events/${booking.event_id}`}
          className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          View Event
        </Link>

        {isEligibleForCancel ? (
          <button
            type="button"
            onClick={() => onRequestCancel(booking)}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
          >
            Cancel Booking
          </button>
        ) : (
          booking.status === 'CONFIRMED' &&
          hasEventStarted && (
            <span className="text-xs font-medium text-slate-500">
              Event started — cancellation closed
            </span>
          )
        )}
      </div>
    </article>
  )
}
