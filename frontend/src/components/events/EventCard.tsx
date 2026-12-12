import { Calendar, MapPin, Ticket } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { EventItem } from '../../types/event'
import { formatEventDateTime, formatPriceINR } from '../../utils/formatters'
import { getCategoryTheme, getSeatAvailabilityBadge } from './eventCategoryTheme'

interface EventCardProps {
  event: EventItem
}

export function EventCard({ event }: EventCardProps) {
  const theme = getCategoryTheme(event.category)
  const CategoryIcon = theme.Icon
  const seatBadge = getSeatAvailabilityBadge(event.available_seats)

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs transition-colors hover:border-slate-300">
      <div className={`flex flex-wrap items-center justify-between gap-2 px-5 py-4 ${theme.bannerClass}`}>
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white shadow-xs">
            <CategoryIcon className={`h-5 w-5 ${theme.iconClass}`} aria-hidden="true" />
          </div>
          <span
            className={`inline-flex max-w-full items-center break-words rounded-full border px-2.5 py-0.5 text-xs font-semibold ${theme.chipClass}`}
          >
            {event.category}
          </span>
        </div>

        <span className="min-w-0 break-all font-mono text-xs font-medium text-slate-600">
          {event.event_code}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
        <div className="min-w-0">
          <h3 className="break-words text-lg font-semibold leading-snug text-slate-900">
            {event.name}
          </h3>

          <dl className="mt-4 space-y-2.5 text-sm text-slate-600">
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <dd className="min-w-0 break-words">{event.venue}</dd>
            </div>

            <div className="flex items-start gap-2">
              <Calendar
                className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                aria-hidden="true"
              />
              <dd>{formatEventDateTime(event.event_datetime)}</dd>
            </div>
          </dl>
        </div>

        <div className="mt-6 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-xs font-medium text-slate-500">Ticket price</span>
              <span className="text-lg font-bold tabular-nums text-slate-900">
                {formatPriceINR(event.ticket_price)}
              </span>
            </div>

            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums ${seatBadge.className}`}
            >
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
              {seatBadge.label}
            </span>
          </div>

          <Link
            to={`/events/${event.id}`}
            className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            View Details
          </Link>
        </div>
      </div>
    </article>
  )
}
