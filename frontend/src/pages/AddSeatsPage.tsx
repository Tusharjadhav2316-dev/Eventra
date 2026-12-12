import axios from 'axios'
import { ArrowLeft, CheckCircle2, PlusCircle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ErrorAlert } from '../components/ErrorAlert'
import { addEventSeats, getEventById } from '../services/eventService'
import type { EventItem } from '../types/event'
import { parseStrictPositiveInteger } from '../utils/bookingPricing'
import { normalizeApiError } from '../utils/errors'
import { formatEventDateTime, formatPriceINR } from '../utils/formatters'

const POSTGRES_INT_MAX = 2_147_483_647

export function AddSeatsPage() {
  const { eventId } = useParams<{ eventId: string }>()
  const parsedEventId = eventId ? parseStrictPositiveInteger(eventId) : null

  const [event, setEvent] = useState<EventItem | null>(null)
  const [isLoading, setIsLoading] = useState(parsedEventId !== null)
  const [loadError, setLoadError] = useState('')
  const [loadErrorStatus, setLoadErrorStatus] = useState<number | null>(null)

  const [seatsInput, setSeatsInput] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const isSubmittingRef = useRef(false)

  const loadEvent = useCallback(
    async (signal?: AbortSignal) => {
      if (parsedEventId === null) {
        setIsLoading(false)
        setLoadError('Invalid event ID.')
        setLoadErrorStatus(null)
        return
      }

      setIsLoading(true)
      setLoadError('')
      setLoadErrorStatus(null)

      try {
        const fetched = await getEventById(parsedEventId, signal)
        setEvent(fetched)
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
    [parsedEventId],
  )

  useEffect(() => {
    const controller = new AbortController()
    void loadEvent(controller.signal)
    return () => {
      controller.abort()
    }
  }, [loadEvent])

  const parsedSeatsToAdd = parseStrictPositiveInteger(seatsInput)
  const validPreviewCount =
    event && parsedSeatsToAdd !== null && parsedSeatsToAdd <= POSTGRES_INT_MAX
      ? event.available_seats + parsedSeatsToAdd
      : null

  async function handleSubmit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault()
    if (!event || isSubmittingRef.current) {
      return
    }

    setSubmitError('')
    setSuccessMessage('')

    const quantity = parseStrictPositiveInteger(seatsInput)
    if (quantity === null || quantity > POSTGRES_INT_MAX) {
      setFieldError(
        `Enter a positive whole number between 1 and ${POSTGRES_INT_MAX}.`,
      )
      return
    }

    setFieldError('')
    isSubmittingRef.current = true
    setIsSubmitting(true)

    try {
      const updated = await addEventSeats(event.id, quantity)
      setEvent(updated)
      setSeatsInput('')
      setSuccessMessage(
        `Added ${quantity} ${quantity === 1 ? 'seat' : 'seats'}. Updated available seats: ${updated.available_seats}.`,
      )
    } catch (error) {
      const normalized = normalizeApiError(
        error,
        'Unable to add seats to this event. Please try again.',
      )
      if (normalized.fieldErrors.seats_to_add) {
        setFieldError(normalized.fieldErrors.seats_to_add)
      }
      setSubmitError(normalized.message)
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          to="/admin"
          className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-slate-700 transition-colors hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Admin Dashboard</span>
        </Link>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Add Event Seats
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Increase available seat inventory safely without modifying prices or event
            metadata.
          </p>
        </div>

        {isLoading && (
          <div role="status" className="text-sm font-medium text-slate-600">
            Loading event inventory&hellip;
          </div>
        )}

        {!isLoading && loadError && (
          <div className="space-y-4">
            <ErrorAlert message={loadError} />
            <div className="flex flex-wrap gap-3">
              <Link
                to="/admin"
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Return to Dashboard
              </Link>
              {parsedEventId !== null && loadErrorStatus !== 404 && (
                <button
                  type="button"
                  onClick={() => void loadEvent()}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Retry
                </button>
              )}
            </div>
          </div>
        )}

        {!isLoading && !loadError && event && (
          <div className="space-y-6">
            <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="min-w-0 break-words text-base font-semibold text-slate-900">
                  {event.name}
                </h2>
                <span className="break-all font-mono text-xs font-medium text-slate-600">
                  {event.event_code}
                </span>
              </div>

              <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs font-medium uppercase text-slate-500">
                    Schedule
                  </dt>
                  <dd className="mt-0.5 text-slate-800">
                    {formatEventDateTime(event.event_datetime)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase text-slate-500">
                    Ticket Price
                  </dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">
                    {formatPriceINR(event.ticket_price)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase text-slate-500">
                    Current Available Seats
                  </dt>
                  <dd
                    data-testid="current-available-seats"
                    className="mt-0.5 text-lg font-bold tabular-nums text-indigo-700"
                  >
                    {event.available_seats}
                  </dd>
                </div>
              </dl>
            </div>

            {successMessage && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span>{successMessage}</span>
              </div>
            )}

            {submitError && <ErrorAlert message={submitError} />}

            <form noValidate onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="seats-to-add"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Seats to Add
                </label>
                <input
                  id="seats-to-add"
                  name="seats_to_add"
                  type="number"
                  min={1}
                  step={1}
                  required
                  inputMode="numeric"
                  value={seatsInput}
                  onChange={(e) => {
                    setSeatsInput(e.target.value)
                    setFieldError('')
                    setSubmitError('')
                  }}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={fieldError ? 'seats-to-add-error' : 'seats-to-add-hint'}
                  placeholder="Enter positive whole number (e.g. 50)"
                  className={`min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                    fieldError
                      ? 'border-red-600 focus-visible:ring-red-600'
                      : 'border-slate-300 focus-visible:ring-indigo-600'
                  }`}
                />
                {fieldError && (
                  <p id="seats-to-add-error" className="mt-1.5 text-xs text-red-700">
                    {fieldError}
                  </p>
                )}
                {!fieldError && validPreviewCount !== null && (
                  <p id="seats-to-add-hint" className="mt-1.5 text-xs font-medium text-slate-600">
                    Preview: {validPreviewCount} seats after update (confirmed only upon
                    saving).
                  </p>
                )}
              </div>

              <div className="flex flex-col-reverse gap-2.5 border-t border-slate-100 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-3">
                <Link
                  to="/admin"
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:w-auto"
                >
                  Back to Dashboard
                </Link>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>{isSubmitting ? 'Adding Seats...' : 'Add Seats'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </section>
  )
}
