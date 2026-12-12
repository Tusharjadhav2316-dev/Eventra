import axios from 'axios'
import { CheckCircle2, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookingCard } from '../components/bookings/BookingCard'
import { BookingEmptyState } from '../components/bookings/BookingEmptyState'
import { BookingLoadingState } from '../components/bookings/BookingLoadingState'
import { CancelBookingDialog } from '../components/bookings/CancelBookingDialog'
import { ErrorAlert } from '../components/ErrorAlert'
import { cancelBooking, getMyBookings } from '../services/bookingService'
import type { BookingFilterTab, BookingHistoryItem } from '../types/booking'
import { normalizeApiError } from '../utils/errors'

const UNCERTAIN_CANCELLATION_MESSAGE =
  'We could not confirm whether your cancellation completed due to a network or timeout error. Please refresh your booking history to check the current status before retrying.'

export function MyBookingsPage() {
  const [bookings, setBookings] = useState<BookingHistoryItem[]>([])
  const [activeTab, setActiveTab] = useState<BookingFilterTab>('all')
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [loadError, setLoadError] = useState<string>('')
  const [successNotice, setSuccessNotice] = useState<string>('')
  const [uncertainNotice, setUncertainNotice] = useState<string>('')

  const [bookingToCancel, setBookingToCancel] = useState<BookingHistoryItem | null>(null)
  const [isCancelling, setIsCancelling] = useState<boolean>(false)
  const [cancelError, setCancelError] = useState<string>('')
  const isCancellingRef = useRef<boolean>(false)

  const loadBookings = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true)
    setLoadError('')

    try {
      const items = await getMyBookings(signal)
      setBookings(items)
    } catch (error) {
      if (axios.isCancel(error)) {
        return
      }
      setLoadError(
        normalizeApiError(error, 'Unable to load your booking history. Please try again.')
          .message,
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadBookings(controller.signal)
    return () => {
      controller.abort()
    }
  }, [loadBookings])

  const counts = useMemo(() => {
    const confirmed = bookings.filter((b) => b.status === 'CONFIRMED').length
    const cancelled = bookings.filter((b) => b.status === 'CANCELLED').length
    return {
      all: bookings.length,
      confirmed,
      cancelled,
    }
  }, [bookings])

  const filteredBookings = useMemo(() => {
    if (activeTab === 'confirmed') {
      return bookings.filter((b) => b.status === 'CONFIRMED')
    }
    if (activeTab === 'cancelled') {
      return bookings.filter((b) => b.status === 'CANCELLED')
    }
    return bookings
  }, [activeTab, bookings])

  function handleOpenCancelDialog(booking: BookingHistoryItem) {
    setCancelError('')
    setUncertainNotice('')
    setSuccessNotice('')
    setBookingToCancel(booking)
  }

  function handleDismissDialog() {
    if (isCancellingRef.current) {
      return
    }
    setBookingToCancel(null)
    setCancelError('')
  }

  async function handleConfirmCancel() {
    if (!bookingToCancel || isCancellingRef.current) {
      return
    }

    isCancellingRef.current = true
    setIsCancelling(true)
    setCancelError('')

    const targetId = bookingToCancel.id

    try {
      const updated = await cancelBooking(targetId)
      setBookingToCancel(null)
      setSuccessNotice(
        `Booking #${updated.id} cancelled (${updated.status}). Seat availability has been restored.`,
      )
      await loadBookings()
    } catch (error) {
      const normalized = normalizeApiError(
        error,
        'Unable to cancel this booking. Please try again.',
      )
      if (normalized.isNetworkError) {
        setCancelError(UNCERTAIN_CANCELLATION_MESSAGE)
        setUncertainNotice(UNCERTAIN_CANCELLATION_MESSAGE)
      } else {
        setCancelError(normalized.message)
      }
    } finally {
      isCancellingRef.current = false
      setIsCancelling(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            My Bookings
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review your ticket reservations, booking-time price snapshots, and
            cancellations.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void loadBookings()}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Refresh Booking History</span>
          </button>

          <Link
            to="/"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:w-auto"
          >
            Browse Events
          </Link>
        </div>
      </div>

      {successNotice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <span>{successNotice}</span>
        </div>
      )}

      {uncertainNotice && !bookingToCancel && <ErrorAlert message={uncertainNotice} />}

      <div
        role="tablist"
        aria-label="Filter bookings by status"
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
      >
        {(
          [
            { key: 'all', label: `All (${counts.all})` },
            { key: 'confirmed', label: `Active (${counts.confirmed})` },
            { key: 'cancelled', label: `Cancelled (${counts.cancelled})` },
          ] as const
        ).map((tab) => {
          const isSelected = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex min-h-10 items-center rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                isSelected
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {isLoading && <BookingLoadingState />}

      {!isLoading && loadError && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
          <ErrorAlert message={loadError} />
          <button
            type="button"
            onClick={() => void loadBookings()}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      {!isLoading && !loadError && filteredBookings.length === 0 && (
        <BookingEmptyState
          activeFilter={activeTab}
          onShowAll={() => setActiveTab('all')}
        />
      )}

      {!isLoading && !loadError && filteredBookings.length > 0 && (
        <div className="space-y-4">
          {filteredBookings.map((booking) => (
            <BookingCard
              key={booking.id}
              booking={booking}
              onRequestCancel={handleOpenCancelDialog}
            />
          ))}
        </div>
      )}

      <CancelBookingDialog
        booking={bookingToCancel}
        isSubmitting={isCancelling}
        errorMessage={cancelError}
        onConfirm={() => void handleConfirmCancel()}
        onDismiss={handleDismissDialog}
      />
    </div>
  )
}
