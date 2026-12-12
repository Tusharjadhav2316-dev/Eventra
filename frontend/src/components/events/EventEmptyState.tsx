import { CalendarX2, SearchX } from 'lucide-react'

interface EventEmptyStateProps {
  hasActiveFilters: boolean
  onClearFilters: () => void
}

export function EventEmptyState({
  hasActiveFilters,
  onClearFilters,
}: EventEmptyStateProps) {
  const Icon = hasActiveFilters ? SearchX : CalendarX2

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center shadow-xs">
      <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-600">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>

      <h3 className="text-lg font-semibold text-slate-900">
        {hasActiveFilters
          ? 'No upcoming events match your search criteria'
          : 'No upcoming events available right now'}
      </h3>

      <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
        {hasActiveFilters
          ? 'Try adjusting or clearing your filters to view all upcoming events.'
          : 'Check back soon for newly scheduled events.'}
      </p>

      {hasActiveFilters && (
        <button
          type="button"
          onClick={onClearFilters}
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          Clear Filters
        </button>
      )}
    </div>
  )
}
