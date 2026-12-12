import axios from 'axios'
import { ArrowLeft } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { EventForm } from '../components/admin/EventForm'
import { ErrorAlert } from '../components/ErrorAlert'
import { getEventById, updateEvent } from '../services/eventService'
import type { EventItem, EventWritePayload } from '../types/event'
import { parseStrictPositiveInteger } from '../utils/bookingPricing'
import { normalizeApiError } from '../utils/errors'

export function EditEventPage() {
  const { eventId } = useParams<{ eventId: string }>()
  const navigate = useNavigate()

  const parsedEventId = eventId ? parseStrictPositiveInteger(eventId) : null

  const [event, setEvent] = useState<EventItem | null>(null)
  const [isLoading, setIsLoading] = useState(parsedEventId !== null)
  const [loadError, setLoadError] = useState('')
  const [loadErrorStatus, setLoadErrorStatus] = useState<number | null>(null)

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

  async function handleUpdate(payload: EventWritePayload) {
    if (parsedEventId === null) {
      return
    }
    const updated = await updateEvent(parsedEventId, payload)
    navigate('/admin', {
      replace: true,
      state: {
        notice: `Event "${updated.name}" (${updated.event_code}) updated successfully.`,
      },
    })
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
            Edit Event
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Update event details. Existing customer bookings keep their original price
            snapshots.
          </p>
        </div>

        {isLoading && (
          <div role="status" className="text-sm font-medium text-slate-600">
            Loading event details&hellip;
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
          <EventForm
            mode="edit"
            initialEvent={event}
            onSubmitPayload={handleUpdate}
          />
        )}
      </div>
    </section>
  )
}
