import axios from 'axios'
import { CalendarPlus, CheckCircle2, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AdminEmptyState } from '../components/admin/AdminEmptyState'
import { AdminEventTable } from '../components/admin/AdminEventTable'
import { AdminLoadingState } from '../components/admin/AdminLoadingState'
import { DeleteEventDialog } from '../components/admin/DeleteEventDialog'
import { ErrorAlert } from '../components/ErrorAlert'
import { deleteEvent, getAdminEvents } from '../services/eventService'
import type { EventItem } from '../types/event'
import { normalizeApiError } from '../utils/errors'

const ADMIN_PAGE_LIMIT = 100

interface AdminLocationState {
  notice?: string
}

export function AdminDashboardPage() {
  const location = useLocation()
  const locationState = (location.state as AdminLocationState | null) ?? null

  const [events, setEvents] = useState<EventItem[]>([])
  const [offset, setOffset] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState(locationState?.notice ?? '')

  const [eventToDelete, setEventToDelete] = useState<EventItem | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const isDeletingRef = useRef(false)

  const loadEvents = useCallback(
    async (nextOffset: number, signal?: AbortSignal) => {
      setIsLoading(true)
      setLoadError('')

      try {
        const fetched = await getAdminEvents(
          { limit: ADMIN_PAGE_LIMIT, offset: nextOffset },
          signal,
        )
        setEvents(fetched)
      } catch (error) {
        if (axios.isCancel(error)) {
          return
        }
        setLoadError(
          normalizeApiError(error, 'Unable to load upcoming events. Please try again.')
            .message,
        )
      } finally {
        setIsLoading(false)
      }
    },
    [],
  )

  useEffect(() => {
    const controller = new AbortController()
    void loadEvents(offset, controller.signal)
    return () => {
      controller.abort()
    }
  }, [loadEvents, offset])

  const totalSeatsListed = useMemo(
    () => events.reduce((acc, item) => acc + item.available_seats, 0),
    [events],
  )

  function handleRequestDelete(event: EventItem) {
    setDeleteError('')
    setEventToDelete(event)
  }

  function handleCancelDelete() {
    if (isDeletingRef.current) {
      return
    }
    setEventToDelete(null)
    setDeleteError('')
  }

  async function handleConfirmDelete() {
    if (!eventToDelete || isDeletingRef.current) {
      return
    }

    isDeletingRef.current = true
    setIsDeleting(true)
    setDeleteError('')

    const target = eventToDelete

    try {
      await deleteEvent(target.id)
      setEventToDelete(null)
      setNotice(`Event "${target.name}" (${target.event_code}) deleted.`)
      await loadEvents(offset)
    } catch (error) {
      setDeleteError(
        normalizeApiError(error, 'Unable to delete this event. Please try again.')
          .message,
      )
    } finally {
      isDeletingRef.current = false
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Admin Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage upcoming events, pricing, and available seat inventory.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void loadEvents(offset)}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Refresh</span>
          </button>

          <Link
            to="/admin/events/new"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:w-auto"
          >
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            <span>Create Event</span>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Upcoming Events Listed
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
            {isLoading ? '—' : events.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Displays upcoming events returned by the active events feed (past events are
            not listed here).
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Available Seats Across Listed Events
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
            {isLoading ? '—' : totalSeatsListed}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Sum of remaining seats across currently displayed upcoming events.
          </p>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <span>{notice}</span>
        </div>
      )}

      {isLoading && <AdminLoadingState />}

      {!isLoading && loadError && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
          <ErrorAlert message={loadError} />
          <button
            type="button"
            onClick={() => void loadEvents(offset)}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      {!isLoading && !loadError && events.length === 0 && <AdminEmptyState />}

      {!isLoading && !loadError && events.length > 0 && (
        <>
          <AdminEventTable events={events} onRequestDelete={handleRequestDelete} />

          {(offset > 0 || events.length === ADMIN_PAGE_LIMIT) && (
            <div className="flex items-center justify-between border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => setOffset((prev) => Math.max(0, prev - ADMIN_PAGE_LIMIT))}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={events.length < ADMIN_PAGE_LIMIT}
                onClick={() => setOffset((prev) => prev + ADMIN_PAGE_LIMIT)}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      <DeleteEventDialog
        event={eventToDelete}
        isDeleting={isDeleting}
        errorMessage={deleteError}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={handleCancelDelete}
      />
    </div>
  )
}
