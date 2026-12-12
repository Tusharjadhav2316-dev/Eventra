import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { EventItem, EventWritePayload } from '../../types/event'
import { normalizeApiError } from '../../utils/errors'
import {
  normalizeDecimalPriceInput,
  toDateTimeLocalInputValue,
} from '../../utils/formatters'
import { ErrorAlert } from '../ErrorAlert'
import { EVENT_CATEGORY_PRESETS } from '../events/eventCategoryTheme'

interface EventFormProps {
  mode: 'create' | 'edit'
  initialEvent?: EventItem
  onSubmitPayload: (payload: EventWritePayload) => Promise<void>
}

const NON_NEGATIVE_INT_PATTERN = /^(0|[1-9]\d*)$/
const POSTGRES_INT_MAX = 2_147_483_647

export function EventForm({ mode, initialEvent, onSubmitPayload }: EventFormProps) {
  const [eventCode, setEventCode] = useState(initialEvent?.event_code ?? '')
  const [name, setName] = useState(initialEvent?.name ?? '')
  const [venue, setVenue] = useState(initialEvent?.venue ?? '')
  const [category, setCategory] = useState(initialEvent?.category ?? '')
  const [eventDatetime, setEventDatetime] = useState(
    initialEvent ? toDateTimeLocalInputValue(initialEvent.event_datetime) : '',
  )
  const [ticketPrice, setTicketPrice] = useState(initialEvent?.ticket_price ?? '')
  const [availableSeats, setAvailableSeats] = useState(
    initialEvent !== undefined ? String(initialEvent.available_seats) : '',
  )

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const isSubmittingRef = useRef(false)

  function validate(): { errors: Record<string, string>; payload?: EventWritePayload } {
    const errors: Record<string, string> = {}

    const trimmedCode = eventCode.trim()
    if (!trimmedCode) {
      errors.event_code = 'Event code is required.'
    } else if (trimmedCode.length > 50) {
      errors.event_code = 'Event code must be 50 characters or fewer.'
    }

    const trimmedName = name.trim()
    if (!trimmedName) {
      errors.name = 'Event name is required.'
    } else if (trimmedName.length > 200) {
      errors.name = 'Event name must be 200 characters or fewer.'
    }

    const trimmedVenue = venue.trim()
    if (!trimmedVenue) {
      errors.venue = 'Venue is required.'
    } else if (trimmedVenue.length > 200) {
      errors.venue = 'Venue must be 200 characters or fewer.'
    }

    const trimmedCategory = category.trim()
    if (!trimmedCategory) {
      errors.category = 'Category is required.'
    } else if (trimmedCategory.length > 100) {
      errors.category = 'Category must be 100 characters or fewer.'
    }

    let isoDatetime = ''
    if (!eventDatetime.trim()) {
      errors.event_datetime = 'Event date & time is required.'
    } else {
      const parsedDate = new Date(eventDatetime)
      if (Number.isNaN(parsedDate.getTime())) {
        errors.event_datetime = 'Enter a valid date and time.'
      } else if (parsedDate.getTime() <= Date.now()) {
        errors.event_datetime = 'Event date & time must be in the future.'
      } else {
        isoDatetime = parsedDate.toISOString()
      }
    }

    const normalizedPrice = normalizeDecimalPriceInput(ticketPrice)
    if (normalizedPrice === null) {
      errors.ticket_price =
        'Enter a valid non-negative price (up to 2 decimal places).'
    }

    const trimmedSeats = availableSeats.trim()
    let parsedSeats = -1
    if (!NON_NEGATIVE_INT_PATTERN.test(trimmedSeats)) {
      errors.available_seats = 'Enter a whole number (0 or greater).'
    } else {
      parsedSeats = Number(trimmedSeats)
      if (!Number.isSafeInteger(parsedSeats) || parsedSeats > POSTGRES_INT_MAX) {
        errors.available_seats = 'Seat count exceeds supported integer range.'
      }
    }

    if (Object.keys(errors).length > 0 || normalizedPrice === null) {
      return { errors }
    }

    return {
      errors,
      payload: {
        event_code: trimmedCode,
        name: trimmedName,
        venue: trimmedVenue,
        category: trimmedCategory,
        event_datetime: isoDatetime,
        ticket_price: normalizedPrice,
        available_seats: parsedSeats,
      },
    }
  }

  async function handleSubmit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault()
    if (isSubmittingRef.current) {
      return
    }

    setFormError('')
    const { errors, payload } = validate()
    if (!payload || Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})
    isSubmittingRef.current = true
    setIsSubmitting(true)

    try {
      await onSubmitPayload(payload)
    } catch (error) {
      const normalized = normalizeApiError(
        error,
        'Unable to save event changes. Please try again.',
      )
      setFieldErrors(normalized.fieldErrors)
      setFormError(normalized.message)
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }

  function inputClassName(field: string): string {
    return `min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
      fieldErrors[field]
        ? 'border-red-600 focus-visible:ring-red-600'
        : 'border-slate-300 focus-visible:ring-indigo-600'
    }`
  }

  const submitLabel =
    mode === 'create'
      ? isSubmitting
        ? 'Creating Event...'
        : 'Create Event'
      : isSubmitting
        ? 'Saving Changes...'
        : 'Save Changes'

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5">
      <p className="text-xs text-slate-500">All fields are required.</p>
      {formError && <ErrorAlert message={formError} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <label
            htmlFor="event-code"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Event Code
          </label>
          <input
            id="event-code"
            name="event_code"
            type="text"
            required
            value={eventCode}
            onChange={(e) => setEventCode(e.target.value)}
            aria-invalid={Boolean(fieldErrors.event_code)}
            aria-describedby={fieldErrors.event_code ? 'event-code-error' : undefined}
            placeholder="EVT-2027-TECH-01"
            className={inputClassName('event_code')}
          />
          {fieldErrors.event_code && (
            <p id="event-code-error" className="mt-1.5 text-xs text-red-700">
              {fieldErrors.event_code}
            </p>
          )}
        </div>

        <div className="min-w-0">
          <label
            htmlFor="event-category"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Category
          </label>
          <input
            id="event-category"
            name="category"
            type="text"
            required
            list="admin-event-category-presets"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-invalid={Boolean(fieldErrors.category)}
            aria-describedby={fieldErrors.category ? 'event-category-error' : undefined}
            placeholder="Technology"
            className={inputClassName('category')}
          />
          <datalist id="admin-event-category-presets">
            {EVENT_CATEGORY_PRESETS.map((preset) => (
              <option key={preset} value={preset} />
            ))}
          </datalist>
          {fieldErrors.category && (
            <p id="event-category-error" className="mt-1.5 text-xs text-red-700">
              {fieldErrors.category}
            </p>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <label
          htmlFor="event-name"
          className="mb-1.5 block text-sm font-medium text-slate-700"
        >
          Event Name
        </label>
        <input
          id="event-name"
          name="name"
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={Boolean(fieldErrors.name)}
          aria-describedby={fieldErrors.name ? 'event-name-error' : undefined}
          placeholder="Craftsperson Engineering Summit"
          className={inputClassName('name')}
        />
        {fieldErrors.name && (
          <p id="event-name-error" className="mt-1.5 text-xs text-red-700">
            {fieldErrors.name}
          </p>
        )}
      </div>

      <div className="min-w-0">
        <label
          htmlFor="event-venue"
          className="mb-1.5 block text-sm font-medium text-slate-700"
        >
          Venue
        </label>
        <input
          id="event-venue"
          name="venue"
          type="text"
          required
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
          aria-invalid={Boolean(fieldErrors.venue)}
          aria-describedby={fieldErrors.venue ? 'event-venue-error' : undefined}
          placeholder="Bengaluru Convention Center"
          className={inputClassName('venue')}
        />
        {fieldErrors.venue && (
          <p id="event-venue-error" className="mt-1.5 text-xs text-red-700">
            {fieldErrors.venue}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="min-w-0 sm:col-span-2">
          <label
            htmlFor="event-datetime"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Event Date &amp; Time
          </label>
          <input
            id="event-datetime"
            name="event_datetime"
            type="datetime-local"
            required
            value={eventDatetime}
            onChange={(e) => setEventDatetime(e.target.value)}
            aria-invalid={Boolean(fieldErrors.event_datetime)}
            aria-describedby={
              fieldErrors.event_datetime ? 'event-datetime-error' : undefined
            }
            className={inputClassName('event_datetime')}
          />
          {fieldErrors.event_datetime && (
            <p id="event-datetime-error" className="mt-1.5 text-xs text-red-700">
              {fieldErrors.event_datetime}
            </p>
          )}
        </div>

        <div className="min-w-0">
          <label
            htmlFor="event-price"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Ticket Price (INR)
          </label>
          <input
            id="event-price"
            name="ticket_price"
            type="number"
            min="0"
            step="0.01"
            required
            value={ticketPrice}
            onChange={(e) => setTicketPrice(e.target.value)}
            aria-invalid={Boolean(fieldErrors.ticket_price)}
            aria-describedby={fieldErrors.ticket_price ? 'event-price-error' : undefined}
            placeholder="1499.00"
            className={inputClassName('ticket_price')}
          />
          {fieldErrors.ticket_price && (
            <p id="event-price-error" className="mt-1.5 text-xs text-red-700">
              {fieldErrors.ticket_price}
            </p>
          )}
        </div>

        <div className="min-w-0">
          <label
            htmlFor="event-seats"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Available Seats
          </label>
          <input
            id="event-seats"
            name="available_seats"
            type="number"
            min="0"
            step="1"
            required
            value={availableSeats}
            onChange={(e) => setAvailableSeats(e.target.value)}
            aria-invalid={Boolean(fieldErrors.available_seats)}
            aria-describedby={
              fieldErrors.available_seats ? 'event-seats-error' : 'event-seats-hint'
            }
            placeholder="100"
            className={inputClassName('available_seats')}
          />
          {fieldErrors.available_seats && (
            <p id="event-seats-error" className="mt-1.5 text-xs text-red-700">
              {fieldErrors.available_seats}
            </p>
          )}
          {mode === 'edit' && initialEvent && (
            <p id="event-seats-hint" className="mt-1.5 text-xs text-slate-500">
              Seats can be reduced here; to increase inventory,{' '}
              <Link
                to={`/admin/events/${initialEvent.id}/seats`}
                className="font-semibold text-indigo-600 hover:text-indigo-700"
              >
                use Add Seats
              </Link>
              .
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2.5 border-t border-slate-100 pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-3">
        <Link
          to="/admin"
          className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:w-auto"
        >
          Cancel
        </Link>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
