import axios from 'axios'
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  Ticket,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { TicketQuantitySelector } from '../components/bookings/TicketQuantitySelector'
import { ErrorAlert } from '../components/ErrorAlert'
import {
  getCategoryTheme,
  getSeatAvailabilityBadge,
} from '../components/events/eventCategoryTheme'
import { useAuth } from '../hooks/useAuth'
import { createBooking } from '../services/bookingService'
import { getEventById } from '../services/eventService'
import type { EventItem } from '../types/event'
import { parseStrictPositiveInteger } from '../utils/bookingPricing'
import { normalizeApiError } from '../utils/errors'
import { formatEventDateTime, formatPriceINR } from '../utils/formatters'

const POSITIVE_ID_PATTERN = /^\d+$/

export function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth()

  const parsedEventId = eventId && POSITIVE_ID_PATTERN.test(eventId)
    ? Number(eventId)
    : null
  const isValidId = parsedEventId !== null && Number.isSafeInteger(parsedEventId) && parsedEventId > 0

  const [event, setEvent] = useState<EventItem | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(isValidId)
  const [loadError, setLoadError] = useState<string>('')
  const [loadErrorStatus, setLoadErrorStatus] = useState<number | null>(null)

  const [quantity, setQuantity] = useState<number>(1)
  const [isQuantityValid, setIsQuantityValid] = useState<boolean>(true)
  const [isBooking, setIsBooking] = useState<boolean>(false)
  const [bookingError, setBookingError] = useState<string>('')

  const isSubmittingRef = useRef(false)
  const initialTicketsParam = searchParams.get('tickets')

  const loadEvent = useCallback(
    async (signal?: AbortSignal) => {
      if (!isValidId || parsedEventId === null) {
        setIsLoading(false)
        setLoadError('Invalid event ID. Please choose a valid event from the catalog.')
        setLoadErrorStatus(null)
        return
      }

      setIsLoading(true)
      setLoadError('')
      setLoadErrorStatus(null)

      try {
        const fetched = await getEventById(parsedEventId, signal)
        setEvent(fetched)

        if (fetched.available_seats > 0) {
          const requestedTickets = initialTicketsParam
            ? parseStrictPositiveInteger(initialTicketsParam)
            : null
          const initialQty = requestedTickets
            ? Math.min(fetched.available_seats, requestedTickets)
            : 1
          setQuantity(initialQty)
        } else {
          setQuantity(1)
        }
      } catch (error) {
        if (axios.isCancel(error)) {
          return
        }
        const normalized = normalizeApiError(
          error,
          'Unable to load event details. Please try again.',
        )
        setLoadError(normalized.message)
        setLoadErrorStatus(normalized.status)
      } finally {
        setIsLoading(false)
      }
    },
    [initialTicketsParam, isValidId, parsedEventId],
  )

  useEffect(() => {
    const controller = new AbortController()
    void loadEvent(controller.signal)
    return () => {
      controller.abort()
    }
  }, [loadEvent])

  async function refreshSeatsAfterConflict(targetId: number) {
    try {
      const latest = await getEventById(targetId)
      setEvent(latest)
      if (latest.available_seats > 0) {
        setQuantity((prev) => Math.min(latest.available_seats, Math.max(1, prev)))
      }
    } catch {
      // Preserve the conflict banner if background refresh fails
    }
  }

  function handleGuestSignInRedirect() {
    navigate('/login', {
      state: {
        from: {
          pathname: location.pathname,
          search: `?tickets=${quantity}`,
          hash: location.hash,
        },
      },
    })
  }

  async function handleBookSubmit() {
    if (!event || !isQuantityValid || isSubmittingRef.current) {
      return
    }

    if (!isAuthenticated) {
      handleGuestSignInRedirect()
      return
    }

    isSubmittingRef.current = true
    setIsBooking(true)
    setBookingError('')

    try {
      const booking = await createBooking(event.id, quantity)
      navigate('/bookings/confirmation', {
        state: {
          booking,
          event,
        },
      })
    } catch (error) {
      const normalized = normalizeApiError(
        error,
        'Unable to complete booking. Please try again.',
      )
      setBookingError(normalized.message)
      if (normalized.status === 409) {
        await refreshSeatsAfterConflict(event.id)
      }
    } finally {
      isSubmittingRef.current = false
      setIsBooking(false)
    }
  }

  if (isLoading) {
    return (
      <section className="mx-auto max-w-5xl space-y-6">
        <div role="status" aria-live="polite" className="text-sm font-medium text-slate-600">
          Loading event details&hellip;
        </div>
        <div
          aria-hidden="true"
          className="grid grid-cols-1 gap-8 lg:grid-cols-12"
        >
          <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-7 motion-reduce:animate-none" />
          <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-5 motion-reduce:animate-none" />
        </div>
      </section>
    )
  }

  if (loadError || !event) {
    return (
      <section className="mx-auto max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <ErrorAlert message={loadError || 'Event not found.'} />
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Browse Upcoming Events</span>
          </Link>

          {isValidId && loadErrorStatus !== 404 && (
            <button
              type="button"
              onClick={() => void loadEvent()}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              Retry
            </button>
          )}
        </div>
      </section>
    )
  }

  const theme = getCategoryTheme(event.category)
  const CategoryIcon = theme.Icon
  const seatBadge = getSeatAvailabilityBadge(event.available_seats)
  const hasStarted = new Date(event.event_datetime).getTime() <= Date.now()
  const isSoldOut = event.available_seats <= 0

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link
          to="/"
          className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-slate-700 transition-colors hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Events</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-7">
          <div className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6 sm:py-5 ${theme.bannerClass}`}>
            <div className="flex min-w-0 items-center gap-3">
              <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white shadow-xs">
                <CategoryIcon className={`h-6 w-6 ${theme.iconClass}`} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <span
                  className={`inline-flex max-w-full items-center break-words rounded-full border px-2.5 py-0.5 text-xs font-semibold ${theme.chipClass}`}
                >
                  {event.category}
                </span>
              </div>
            </div>

            <span className="max-w-full break-all rounded-md bg-white/80 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700">
              {event.event_code}
            </span>
          </div>

          <div className="space-y-6 p-5 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {event.name}
              </h1>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums ${
                  hasStarted
                    ? 'border-slate-200 bg-slate-100 text-slate-700'
                    : seatBadge.className
                }`}
              >
                <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                {hasStarted ? 'Event Started / Ended' : seatBadge.label}
              </span>
            </div>

            <dl className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
              <div className="flex min-w-0 items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Venue
                  </dt>
                  <dd className="mt-0.5 break-words text-sm font-semibold text-slate-900">
                    {event.venue}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Calendar
                  className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"
                  aria-hidden="true"
                />
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Date &amp; Time
                  </dt>
                  <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                    {formatEventDateTime(event.event_datetime)}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Ticket className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Price per Ticket
                  </dt>
                  <dd className="mt-0.5 text-base font-bold tabular-nums text-slate-900">
                    {formatPriceINR(event.ticket_price)}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Last Updated
                  </dt>
                  <dd className="mt-0.5 text-sm font-medium text-slate-700">
                    {formatEventDateTime(event.updated_at)}
                  </dd>
                </div>
              </div>
            </dl>
          </div>
        </section>

        <aside
          aria-label="Ticket booking"
          className="h-fit min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 lg:col-span-5"
        >
          <h2 className="text-lg font-semibold text-slate-900">Book Tickets</h2>

          {hasStarted ? (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              This event has already started or ended. Ticket booking is closed.
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              <TicketQuantitySelector
                quantity={quantity}
                availableSeats={event.available_seats}
                unitPrice={event.ticket_price}
                disabled={isBooking}
                onChange={setQuantity}
                onValidityChange={setIsQuantityValid}
              />

              {bookingError && <ErrorAlert message={bookingError} />}

              {!isAuthLoading && !isAuthenticated ? (
                <button
                  type="button"
                  disabled={isSoldOut}
                  onClick={handleGuestSignInRedirect}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Sign in to Book Tickets
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSoldOut || !isQuantityValid || isBooking || isAuthLoading}
                  onClick={() => void handleBookSubmit()}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isBooking ? 'Booking tickets...' : 'Book Tickets'}
                </button>
              )}

              <p className="text-xs text-slate-500">
                Seat availability is confirmed atomically by the server when you submit
                your booking.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
