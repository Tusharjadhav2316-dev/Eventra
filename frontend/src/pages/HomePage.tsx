import axios from 'axios'
import { ArrowLeft, ArrowRight, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ErrorAlert } from '../components/ErrorAlert'
import { EventEmptyState } from '../components/events/EventEmptyState'
import { EventFilters } from '../components/events/EventFilters'
import { EventGrid } from '../components/events/EventGrid'
import { EventLoadingState } from '../components/events/EventLoadingState'
import { searchEvents } from '../services/eventService'
import {
  DEFAULT_EVENT_FILTER_VALUES,
  type EventFilterValues,
  type EventItem,
  type EventSearchParams,
} from '../types/event'
import { normalizeApiError } from '../utils/errors'
import { toEndOfDayIso, toStartOfDayIso } from '../utils/formatters'

const PAGE_LIMIT = 12

function buildApiQueryParams(
  filters: EventFilterValues,
  offset: number,
): EventSearchParams {
  return {
    name: filters.name.trim() || undefined,
    venue: filters.venue.trim() || undefined,
    category: filters.category.trim() || undefined,
    start_date: filters.startDate ? toStartOfDayIso(filters.startDate) : undefined,
    end_date: filters.endDate ? toEndOfDayIso(filters.endDate) : undefined,
    min_price: filters.minPrice.trim() || undefined,
    max_price: filters.maxPrice.trim() || undefined,
    limit: PAGE_LIMIT,
    offset,
  }
}

function checkHasActiveFilters(filters: EventFilterValues): boolean {
  return Boolean(
    filters.name.trim()
      || filters.venue.trim()
      || filters.category.trim()
      || filters.startDate
      || filters.endDate
      || filters.minPrice.trim()
      || filters.maxPrice.trim(),
  )
}

export function HomePage() {
  const [filterDraft, setFilterDraft] = useState<EventFilterValues>(
    DEFAULT_EVENT_FILTER_VALUES,
  )
  const [appliedFilters, setAppliedFilters] = useState<EventFilterValues>(
    DEFAULT_EVENT_FILTER_VALUES,
  )
  const [offset, setOffset] = useState(0)
  const [events, setEvents] = useState<EventItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  const requestIdRef = useRef(0)
  const abortControllerRef = useRef<AbortController | null>(null)

  const executeSearch = useCallback(
    async (nextFilters: EventFilterValues, nextOffset: number) => {
      abortControllerRef.current?.abort()
      const controller = new AbortController()
      abortControllerRef.current = controller

      const currentRequestId = ++requestIdRef.current
      setIsLoading(true)
      setErrorMessage('')

      try {
        const result = await searchEvents(
          buildApiQueryParams(nextFilters, nextOffset),
          controller.signal,
        )
        if (currentRequestId !== requestIdRef.current) {
          return
        }
        setEvents(result)
      } catch (error) {
        if (axios.isCancel(error) || currentRequestId !== requestIdRef.current) {
          return
        }
        setErrorMessage(
          normalizeApiError(error, 'Unable to load upcoming events. Please try again.')
            .message,
        )
      } finally {
        if (currentRequestId === requestIdRef.current) {
          setIsLoading(false)
        }
      }
    },
    [],
  )

  useEffect(() => {
    void executeSearch(DEFAULT_EVENT_FILTER_VALUES, 0)
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [executeSearch])

  const hasActiveFilters = useMemo(
    () => checkHasActiveFilters(appliedFilters),
    [appliedFilters],
  )

  function handleHeroSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAppliedFilters(filterDraft)
    setOffset(0)
    void executeSearch(filterDraft, 0)
  }

  function handleFiltersSubmit(submitted: EventFilterValues) {
    setAppliedFilters(submitted)
    setOffset(0)
    void executeSearch(submitted, 0)
  }

  function handleClearFilters() {
    setFilterDraft(DEFAULT_EVENT_FILTER_VALUES)
    setAppliedFilters(DEFAULT_EVENT_FILTER_VALUES)
    setOffset(0)
    void executeSearch(DEFAULT_EVENT_FILTER_VALUES, 0)
  }

  function handleRetry() {
    void executeSearch(appliedFilters, offset)
  }

  function handlePreviousPage() {
    if (offset <= 0) {
      return
    }
    const nextOffset = Math.max(0, offset - PAGE_LIMIT)
    setOffset(nextOffset)
    void executeSearch(appliedFilters, nextOffset)
  }

  function handleNextPage() {
    if (events.length < PAGE_LIMIT) {
      return
    }
    const nextOffset = offset + PAGE_LIMIT
    setOffset(nextOffset)
    void executeSearch(appliedFilters, nextOffset)
  }

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-slate-200 bg-white px-4 py-7 shadow-xs sm:px-8 sm:py-10">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Discover upcoming events on Eventra
          </h1>
          <p className="mt-3 text-base text-slate-600">
            Browse upcoming live conferences, workshops, concerts, and community gatherings
            with real-time seat availability.
          </p>

          <form
            onSubmit={handleHeroSearchSubmit}
            className="mt-6 flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative min-w-0 flex-1">
              <label htmlFor="hero-search-name" className="sr-only">
                Search events by name
              </label>
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="hero-search-name"
                name="name"
                type="search"
                value={filterDraft.name}
                onChange={(e) =>
                  setFilterDraft((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="Search upcoming events by name..."
                className="min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 pl-10 pr-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              Search
            </button>
          </form>
        </div>
      </section>

      <EventFilters
        values={filterDraft}
        onChange={setFilterDraft}
        onSubmit={handleFiltersSubmit}
        onClear={handleClearFilters}
        isLoading={isLoading}
      />

      <section aria-label="Upcoming events catalog" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold text-slate-900">Upcoming Events</h2>
          {!isLoading && !errorMessage && (
            <p className="text-sm text-slate-600" aria-live="polite">
              Showing {events.length} {events.length === 1 ? 'event' : 'events'}
              {offset > 0 ? ` (starting from #${offset + 1})` : ''}
            </p>
          )}
        </div>

        {errorMessage && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
            <ErrorAlert message={errorMessage} />
            <div>
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {isLoading && <EventLoadingState />}

        {!isLoading && !errorMessage && events.length === 0 && (
          <EventEmptyState
            hasActiveFilters={hasActiveFilters}
            onClearFilters={handleClearFilters}
          />
        )}

        {!isLoading && !errorMessage && events.length > 0 && (
          <>
            <EventGrid events={events} />

            {(offset > 0 || events.length === PAGE_LIMIT) && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={handlePreviousPage}
                  disabled={offset === 0}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Previous</span>
                </button>

                <button
                  type="button"
                  onClick={handleNextPage}
                  disabled={events.length < PAGE_LIMIT}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Next</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
