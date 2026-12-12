import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { EventCard } from '../components/events/EventCard'
import { EventEmptyState } from '../components/events/EventEmptyState'
import { EventFilters } from '../components/events/EventFilters'
import { EventGrid } from '../components/events/EventGrid'
import { EventLoadingState } from '../components/events/EventLoadingState'
import {
  DEFAULT_EVENT_FILTER_VALUES,
  type EventItem,
} from '../types/event'

const techEvent: EventItem = {
  id: 10,
  event_code: 'EVT-2027-TECH-10',
  name: 'Architecture & Craft Summit',
  venue: 'Bengaluru Convention Center',
  category: 'Technology',
  event_datetime: '2027-02-15T10:00:00Z',
  ticket_price: '1499.00',
  available_seats: 25,
  created_at: '2026-12-12T07:00:00Z',
  updated_at: '2026-12-12T07:00:00Z',
}

const soldOutEvent: EventItem = {
  ...techEvent,
  id: 11,
  event_code: 'EVT-2027-MUS-11',
  name: 'Indie Acoustic Night',
  venue: 'Indiranagar Stage',
  category: 'Music',
  ticket_price: '799.00',
  available_seats: 0,
}

describe('Event Discovery Components', () => {
  it('EventCard renders verified backend fields, INR price, seats, and detail link', () => {
    render(
      <MemoryRouter>
        <EventCard event={techEvent} />
      </MemoryRouter>,
    )

    expect(
      screen.getByRole('heading', { name: 'Architecture & Craft Summit' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Technology')).toBeInTheDocument()
    expect(screen.getByText('EVT-2027-TECH-10')).toBeInTheDocument()
    expect(screen.getByText('Bengaluru Convention Center')).toBeInTheDocument()
    expect(screen.getByText('₹1,499.00')).toBeInTheDocument()
    expect(screen.getByText('25 seats available')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /view details/i })).toHaveAttribute(
      'href',
      '/events/10',
    )
  })

  it('EventCard marks zero seats as Sold Out', () => {
    render(
      <MemoryRouter>
        <EventCard event={soldOutEvent} />
      </MemoryRouter>,
    )

    expect(screen.getByText('Sold Out')).toBeInTheDocument()
  })

  it('EventGrid renders all provided event cards in a responsive list', () => {
    render(
      <MemoryRouter>
        <EventGrid events={[techEvent, soldOutEvent]} />
      </MemoryRouter>,
    )

    expect(
      screen.getByRole('heading', { name: 'Architecture & Craft Summit' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Indie Acoustic Night' }),
    ).toBeInTheDocument()
  })

  it('EventLoadingState renders accessible loading status', () => {
    render(<EventLoadingState />)

    expect(screen.getByRole('status')).toHaveTextContent(/loading upcoming events/i)
  })

  it('EventEmptyState displays helpful copy and Clear Filters CTA when filters active', async () => {
    const user = userEvent.setup()
    const onClearFilters = vi.fn()

    render(<EventEmptyState hasActiveFilters onClearFilters={onClearFilters} />)

    expect(
      screen.getByText(/no upcoming events match your search criteria/i),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /clear filters/i }))
    expect(onClearFilters).toHaveBeenCalledTimes(1)
  })

  it('EventFilters updates filter fields, validates ranges, and supports Clear Filters', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const onSubmit = vi.fn()
    const onClear = vi.fn()

    const { rerender } = render(
      <EventFilters
        values={DEFAULT_EVENT_FILTER_VALUES}
        onChange={onChange}
        onSubmit={onSubmit}
        onClear={onClear}
      />,
    )

    await user.type(screen.getByLabelText(/venue/i), 'Bengaluru')
    expect(onChange).toHaveBeenCalled()

    rerender(
      <EventFilters
        values={{
          ...DEFAULT_EVENT_FILTER_VALUES,
          minPrice: '2000',
          maxPrice: '500',
        }}
        onChange={onChange}
        onSubmit={onSubmit}
        onClear={onClear}
      />,
    )

    await user.click(screen.getByRole('button', { name: /apply filters/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      /minimum price cannot exceed maximum price/i,
    )
    expect(onSubmit).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /clear filters/i }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })
})
