import { AlertTriangle, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { BookingHistoryItem } from '../../types/booking'
import { ErrorAlert } from '../ErrorAlert'

interface CancelBookingDialogProps {
  booking: BookingHistoryItem | null
  isSubmitting: boolean
  errorMessage: string
  onConfirm: () => void
  onDismiss: () => void
}

export function CancelBookingDialog({
  booking,
  isSubmitting,
  errorMessage,
  onConfirm,
  onDismiss,
}: CancelBookingDialogProps) {
  const keepButtonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!booking) {
      return
    }
    keepButtonRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isSubmitting) {
        onDismiss()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [booking, isSubmitting, onDismiss])

  if (!booking) {
    return null
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-booking-title"
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2
              id="cancel-booking-title"
              className="text-lg font-semibold text-slate-900"
            >
              Cancel Booking #{booking.id}
            </h2>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onDismiss}
            aria-label="Close cancellation dialog"
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-2 text-sm text-slate-600">
          <p>
            Are you sure you want to cancel your reservation for{' '}
            <strong className="font-semibold text-slate-900">
              {booking.event.name}
            </strong>{' '}
            ({booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'})?
          </p>
          <p>
            Cancellation restores seat availability for this event according to backend
            rules and cannot be undone.
          </p>
        </div>

        {errorMessage && (
          <div className="mt-4">
            <ErrorAlert message={errorMessage} />
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            ref={keepButtonRef}
            type="button"
            disabled={isSubmitting}
            onClick={onDismiss}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Keep Booking
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}
          </button>
        </div>
      </div>
    </div>
  )
}
