import { Minus, Plus } from 'lucide-react'
import { useEffect, useState, type ChangeEvent } from 'react'
import { calculateBookingTotalDecimal, parseStrictPositiveInteger } from '../../utils/bookingPricing'
import { formatPriceINR } from '../../utils/formatters'

interface TicketQuantitySelectorProps {
  quantity: number
  availableSeats: number
  unitPrice: string
  disabled?: boolean
  onChange: (nextQuantity: number) => void
  onValidityChange?: (isValid: boolean) => void
}

export function TicketQuantitySelector({
  quantity,
  availableSeats,
  unitPrice,
  disabled = false,
  onChange,
  onValidityChange,
}: TicketQuantitySelectorProps) {
  const [inputText, setInputText] = useState(String(quantity))
  const [validationMessage, setValidationMessage] = useState('')

  useEffect(() => {
    setInputText(String(quantity))
    setValidationMessage('')
    onValidityChange?.(availableSeats > 0)
  }, [quantity, availableSeats, onValidityChange])

  const hasSeats = availableSeats > 0
  const maxSeats = Math.max(0, availableSeats)
  const totalDecimal = calculateBookingTotalDecimal(unitPrice, quantity)

  function handleStep(delta: number) {
    if (!hasSeats || disabled) {
      return
    }
    const next = Math.min(maxSeats, Math.max(1, quantity + delta))
    setInputText(String(next))
    setValidationMessage('')
    onValidityChange?.(true)
    onChange(next)
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const raw = event.target.value
    setInputText(raw)

    if (!hasSeats) {
      return
    }

    const parsed = parseStrictPositiveInteger(raw)
    if (parsed === null || parsed > maxSeats) {
      setValidationMessage(`Enter a whole number between 1 and ${maxSeats}.`)
      onValidityChange?.(false)
      return
    }

    setValidationMessage('')
    onValidityChange?.(true)
    onChange(parsed)
  }

  return (
    <div className="space-y-4">
      <div>
        <label
          htmlFor="ticket-quantity"
          className="mb-2 block text-sm font-medium text-slate-700"
        >
          Number of tickets
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label="Decrease ticket quantity"
            disabled={disabled || !hasSeats || quantity <= 1}
            onClick={() => handleStep(-1)}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>

          <input
            id="ticket-quantity"
            name="tickets"
            type="number"
            inputMode="numeric"
            min={1}
            max={hasSeats ? maxSeats : 1}
            step={1}
            disabled={disabled || !hasSeats}
            value={inputText}
            onChange={handleInputChange}
            aria-invalid={Boolean(validationMessage)}
            aria-describedby={validationMessage ? 'ticket-quantity-error' : undefined}
            className={`min-h-11 min-w-0 flex-1 max-w-28 rounded-lg border bg-white px-3 py-2 text-center text-sm font-semibold tabular-nums text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-slate-100 ${
              validationMessage
                ? 'border-red-600 focus-visible:ring-red-600'
                : 'border-slate-300 focus-visible:ring-indigo-600'
            }`}
          />

          <button
            type="button"
            aria-label="Increase ticket quantity"
            disabled={disabled || !hasSeats || quantity >= maxSeats}
            onClick={() => handleStep(1)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!hasSeats && (
          <p className="mt-2 text-xs font-medium text-red-700">
            No seats are currently available for this event.
          </p>
        )}

        {validationMessage && (
          <p
            id="ticket-quantity-error"
            role="alert"
            className="mt-2 text-xs font-medium text-red-700"
          >
            {validationMessage}
          </p>
        )}
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
        <dl className="space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-slate-600">Unit ticket price</dt>
            <dd className="font-medium tabular-nums text-slate-900">
              {formatPriceINR(unitPrice)}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-slate-600">Selected tickets</dt>
            <dd className="font-medium tabular-nums text-slate-900">
              {hasSeats ? quantity : 0}
            </dd>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 pt-2">
            <dt className="font-semibold text-slate-900">Total amount</dt>
            <span className="text-lg font-bold tabular-nums text-indigo-700">
              {hasSeats && totalDecimal ? formatPriceINR(totalDecimal) : '₹0.00'}
            </span>
          </div>
        </dl>
      </div>
    </div>
  )
}
