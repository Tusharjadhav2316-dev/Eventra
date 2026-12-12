import { AlertTriangle, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { EventItem } from '../../types/event'
import { ErrorAlert } from '../ErrorAlert'

interface DeleteEventDialogProps {
  event: EventItem | null
  isDeleting: boolean
  errorMessage: string
  onConfirm: () => void
  onCancel: () => void
}

export function DeleteEventDialog({
  event,
  isDeleting,
  errorMessage,
  onConfirm,
  onCancel,
}: DeleteEventDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!event) {
      return
    }
    cancelButtonRef.current?.focus()

    function handleKeyDown(keyEvent: KeyboardEvent) {
      if (keyEvent.key === 'Escape' && !isDeleting) {
        onCancel()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [event, isDeleting, onCancel])

  if (!event) {
    return null
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-event-dialog-title"
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="delete-event-dialog-title"
                className="text-lg font-semibold text-slate-900"
              >
                Delete Event
              </h2>
              <p className="font-mono text-xs text-slate-500">{event.event_code}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            aria-label="Close delete dialog"
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-2 text-sm text-slate-600">
          <p>
            You are about to permanently delete{' '}
            <strong className="font-semibold text-slate-900">{event.name}</strong> (
            <span className="font-mono text-xs">{event.event_code}</span>).
          </p>
          <p>
            This destructive action cannot be undone. Events with existing booking
            history cannot be deleted.
          </p>
        </div>

        {errorMessage && (
          <div className="mt-4">
            <ErrorAlert message={errorMessage} />
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={isDeleting}
            onClick={onConfirm}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isDeleting ? 'Deleting...' : 'Delete Event'}
          </button>
        </div>
      </div>
    </div>
  )
}
