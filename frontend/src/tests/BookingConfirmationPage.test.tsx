import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { BookingConfirmationPage } from '../pages/BookingConfirmationPage'
import type { BookingResponse } from '../types/booking'
import type { EventItem } from '../types/event'

const sampleBooking: BookingResponse = {
  id: 804,
  user_id: 2,
  event_id: 7,
  tickets: 3,
  unit_price: '499.00',
  total_price: '1497.00',
  booking_datetime: '2026-12-12T12:15:00Z',
  status: 'CONFIRMED',
}

const sampleEvent: EventItem = {
  id: 7,
  event_code: 'EVT-2027-TECH-07',
  name: 'Craftsperson Systems Forum',
  venue: 'Bengaluru Convention Center',
  category: 'Technology',
  event_datetime: '2027-04-15T10:00:00Z',
  ticket_price: '499.00',
  available_seats: 9,
  created_at: '2026-12-12T07:00:00Z',
  updated_at: '2026-12-12T08:00:00Z',
}

function renderConfirmation(state?: unknown) {
  return render(
    <MemoryRouter
      initialEntries={[{ pathname: '/bookings/confirmation', state }]}
    >
      <Routes>
        <Route
          path="/bookings/confirmation"
          element={<BookingConfirmationPage />}
        />
        <Route path="/bookings" element={<div>My Bookings Target</div>} />
        <Route path="/" element={<div>Events Home</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('BookingConfirmationPage', () => {
  it('displays exact confirmed backend booking snapshot and event details', () => {
    renderConfirmation({ booking: sampleBooking, event: sampleEvent })

    expect(
      screen.getByRole('heading', { name: /booking confirmed/i }),
    ).toBeInTheDocument()
    expect(screen.getByText('#804')).toBeInTheDocument()
    expect(screen.getByText('CONFIRMED')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('₹499.00')).toBeInTheDocument()
    expect(screen.getByText('₹1,497.00')).toBeInTheDocument()
    expect(screen.getByText('Craftsperson Systems Forum')).toBeInTheDocument()
    expect(screen.getByText('EVT-2027-TECH-07')).toBeInTheDocument()
    expect(screen.getByText('Bengaluru Convention Center')).toBeInTheDocument()

    expect(screen.getByRole('link', { name: /view my bookings/i })).toHaveAttribute(
      'href',
      '/bookings',
    )
    expect(screen.getByRole('link', { name: /browse more events/i })).toHaveAttribute(
      'href',
      '/',
    )
  })

  it('displays safe recovery state without fabricating data when location state is missing on reload', () => {
    renderConfirmation(null)

    expect(
      screen.getByRole('heading', { name: /booking confirmation unavailable/i }),
    ).toBeInTheDocument()
    expect(screen.queryByText('#804')).not.toBeInTheDocument()
    expect(screen.queryByText('CONFIRMED')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /go to my bookings/i })).toHaveAttribute(
      'href',
      '/bookings',
    )
    expect(screen.getByRole('link', { name: /browse events/i })).toHaveAttribute(
      'href',
      '/',
    )
  })
})
