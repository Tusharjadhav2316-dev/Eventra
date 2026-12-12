import { RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type { EventFilterValues } from '../../types/event'
import { ErrorAlert } from '../ErrorAlert'
import { EVENT_CATEGORY_PRESETS } from './eventCategoryTheme'

interface EventFiltersProps {
  values: EventFilterValues
  onChange: (nextValues: EventFilterValues) => void
  onSubmit: (submittedValues: EventFilterValues) => void
  onClear: () => void
  isLoading?: boolean
}

function parseNonNegativeNumber(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

function validateFilters(values: EventFilterValues): string {
  const min = parseNonNegativeNumber(values.minPrice)
  const max = parseNonNegativeNumber(values.maxPrice)

  if (min !== null && (Number.isNaN(min) || min < 0)) {
    return 'Minimum price must be zero or greater.'
  }
  if (max !== null && (Number.isNaN(max) || max < 0)) {
    return 'Maximum price must be zero or greater.'
  }
  if (min !== null && max !== null && min > max) {
    return 'Minimum price cannot exceed maximum price.'
  }

  if (values.startDate && values.endDate && values.startDate > values.endDate) {
    return 'Start date cannot be after end date.'
  }

  return ''
}

export function EventFilters({
  values,
  onChange,
  onSubmit,
  onClear,
  isLoading = false,
}: EventFiltersProps) {
  const [validationError, setValidationError] = useState('')

  function updateField<K extends keyof EventFilterValues>(
    field: K,
    nextValue: EventFilterValues[K],
  ) {
    setValidationError('')
    onChange({
      ...values,
      [field]: nextValue,
    })
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const error = validateFilters(values)
    if (error) {
      setValidationError(error)
      return
    }
    setValidationError('')
    onSubmit(values)
  }

  function handleCategoryChipClick(category: string) {
    const nextCategory = values.category.toLowerCase() === category.toLowerCase() ? '' : category
    const updated = { ...values, category: nextCategory }
    setValidationError('')
    onChange(updated)
    const error = validateFilters(updated)
    if (!error) {
      onSubmit(updated)
    }
  }

  function handleClear() {
    setValidationError('')
    onClear()
  }

  const inputClass =
    'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1'

  return (
    <section
      aria-label="Event search and filters"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">Filter Events</h2>
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Quick category filters">
          {EVENT_CATEGORY_PRESETS.map((preset) => {
            const isActive = values.category.trim().toLowerCase() === preset.toLowerCase()
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleCategoryChipClick(preset)}
                className={`inline-flex min-h-9 items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1 ${
                  isActive
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {preset}
              </button>
            )
          })}
        </div>
      </div>

      {validationError && (
        <div className="mb-4">
          <ErrorAlert message={validationError} />
        </div>
      )}

      <form noValidate onSubmit={handleFormSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="min-w-0">
            <label
              htmlFor="filter-venue"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Venue
            </label>
            <input
              id="filter-venue"
              name="venue"
              type="text"
              value={values.venue}
              onChange={(e) => updateField('venue', e.target.value)}
              placeholder="City or venue name"
              className={inputClass}
            />
          </div>

          <div className="min-w-0">
            <label
              htmlFor="filter-category"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Category
            </label>
            <input
              id="filter-category"
              name="category"
              type="text"
              list="eventra-category-presets"
              value={values.category}
              onChange={(e) => updateField('category', e.target.value)}
              placeholder="e.g. Technology"
              className={inputClass}
            />
            <datalist id="eventra-category-presets">
              {EVENT_CATEGORY_PRESETS.map((preset) => (
                <option key={preset} value={preset} />
              ))}
            </datalist>
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
            <div className="min-w-0">
              <label
                htmlFor="filter-min-price"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Min price (₹)
              </label>
              <input
                id="filter-min-price"
                name="minPrice"
                type="number"
                min="0"
                step="0.01"
                value={values.minPrice}
                onChange={(e) => updateField('minPrice', e.target.value)}
                placeholder="0"
                className={inputClass}
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="filter-max-price"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Max price (₹)
              </label>
              <input
                id="filter-max-price"
                name="maxPrice"
                type="number"
                min="0"
                step="0.01"
                value={values.maxPrice}
                onChange={(e) => updateField('maxPrice', e.target.value)}
                placeholder="Any"
                className={inputClass}
              />
            </div>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="filter-start-date"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Start date
            </label>
            <input
              id="filter-start-date"
              name="startDate"
              type="date"
              value={values.startDate}
              onChange={(e) => updateField('startDate', e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="min-w-0">
            <label
              htmlFor="filter-end-date"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              End date
            </label>
            <input
              id="filter-end-date"
              name="endDate"
              type="date"
              value={values.endDate}
              onChange={(e) => updateField('endDate', e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-1"
            >
              Apply Filters
            </button>

            <button
              type="button"
              onClick={handleClear}
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:w-auto"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Clear Filters</span>
            </button>
          </div>
        </div>
      </form>
    </section>
  )
}
