import { ArrowRight, Calendar, CheckCircle2, MapPin, Ticket } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import type { BookingResponse } from '../types/booking'
import type { EventItem } from '../types/event'
import { formatEventDateTime, formatPriceINR } from '../utils/formatters'

interface BookingConfirmationState {
  booking?: BookingResponse
  event?: EventItem
}

function isConfirmedBookingPayload(value: unknown): value is BookingResponse {
  if (!value || typeof value !== 'object') {
    return false
  }
  const candidate = value as Partial<BookingResponse>
  return (
    typeof candidate.id === 'number'
    && typeof candidate.event_id === 'number'
    && typeof candidate.tickets === 'number'
    && typeof candidate.unit_price === 'string'
    && typeof candidate.total_price === 'string'
    && typeof candidate.booking_datetime === 'string'
    && typeof candidate.status === 'string'
  )
}

export function BookingConfirmationPage() {
  const location = useLocation()
  const state = (location.state as BookingConfirmationState | null) ?? null
  const booking = state && isConfirmedBookingPayload(state.booking) ? state.booking : null
  const event = state?.event

  if (!booking) {
    return (
      <section className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-8">
        <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <Ticket className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900">
          Booking Confirmation Unavailable
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Confirmation details from this session are unavailable after a page reload.
          Your confirmed reservations remain stored safely in your booking history.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/bookings"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            Go to My Bookings
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            Browse Events
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-start gap-4 border-b border-slate-100 pb-6">
          <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Booking Confirmed
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Your tickets have been reserved and confirmed by Eventra.
            </p>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Booking Reference
            </dt>
            <dd className="mt-1 font-mono text-base font-bold text-slate-900">
              #{booking.id}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Status
            </dt>
            <dd className="mt-1">
              <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                {booking.status}
              </span>
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Tickets Booked
            </dt>
            <dd className="mt-1 text-base font-semibold tabular-nums text-slate-900">
              {booking.tickets}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Unit Price Snapshot
            </dt>
            <dd className="mt-1 text-base font-semibold tabular-nums text-slate-900">
              {formatPriceINR(booking.unit_price)}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total Paid
            </dt>
            <dd className="mt-1 text-lg font-bold tabular-nums text-indigo-700">
              {formatPriceINR(booking.total_price)}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Booking Date
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-800">
              {formatEventDateTime(booking.booking_datetime)}
            </dd>
          </div>
        </dl>

        {event && (
          <div className="mt-6 min-w-0 rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="min-w-0 break-words text-base font-semibold text-slate-900">
                {event.name}
              </h2>
              <span className="break-all font-mono text-xs font-medium text-slate-600">
                {event.event_code}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
              <span className="inline-flex min-w-0 items-center gap-1.5 break-words">
                <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                {event.venue}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                {formatEventDateTime(event.event_datetime)}
              </span>
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <Link
            to="/bookings"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:w-auto"
          >
            <span>View My Bookings</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>

          <Link
            to="/"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:w-auto"
          >
            Browse More Events
          </Link>
        </div>
      </div>
    </section>
  )
}
