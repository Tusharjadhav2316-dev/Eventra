import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { BookingCard } from '../components/bookings/BookingCard'
import { BookingEmptyState } from '../components/bookings/BookingEmptyState'
import { BookingLoadingState } from '../components/bookings/BookingLoadingState'
import { BookingStatusBadge } from '../components/bookings/BookingStatusBadge'
import { CancelBookingDialog } from '../components/bookings/CancelBookingDialog'
import type { BookingHistoryItem } from '../types/booking'

const upcomingConfirmedBooking: BookingHistoryItem = {
  id: 21,
  user_id: 5,
  event_id: 10,
  tickets: 3,
  unit_price: '499.00',
  total_price: '1497.00',
  booking_datetime: '2026-12-12T08:00:00Z',
  status: 'CONFIRMED',
  event: {
    id: 10,
    event_code: 'EVT-TECH-10',
    name: 'Craftsmanship Conference',
    venue: 'Bengaluru Convention Center',
    category: 'Technology',
    event_datetime: '2027-06-20T10:00:00Z',
  },
}

const cancelledBooking: BookingHistoryItem = {
  ...upcomingConfirmedBooking,
  id: 22,
  status: 'CANCELLED',
}

const startedConfirmedBooking: BookingHistoryItem = {
  ...upcomingConfirmedBooking,
  id: 23,
  event: {
    ...upcomingConfirmedBooking.event,
    event_datetime: '2024-01-10T10:00:00Z',
  },
}

describe('Booking History Components', () => {
  it('BookingStatusBadge renders CONFIRMED and CANCELLED statuses cleanly', () => {
    const { rerender } = render(<BookingStatusBadge status="CONFIRMED" />)
    expect(screen.getByText('CONFIRMED')).toBeInTheDocument()

    rerender(<BookingStatusBadge status="CANCELLED" />)
    expect(screen.getByText('CANCELLED')).toBeInTheDocument()
  })

  it('BookingCard displays all verified fields and allows cancel only for upcoming confirmed bookings', async () => {
    const user = userEvent.setup()
    const onRequestCancel = vi.fn()

    const { rerender } = render(
      <MemoryRouter>
        <BookingCard
          booking={upcomingConfirmedBooking}
          onRequestCancel={onRequestCancel}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('#21')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Craftsmanship Conference' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Technology')).toBeInTheDocument()
    expect(screen.getByText('Bengaluru Convention Center')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('₹499.00')).toBeInTheDocument()
    expect(screen.getByText('₹1,497.00')).toBeInTheDocument()

    const cancelBtn = screen.getByRole('button', { name: /cancel booking/i })
    await user.click(cancelBtn)
    expect(onRequestCancel).toHaveBeenCalledWith(upcomingConfirmedBooking)

    rerender(
      <MemoryRouter>
        <BookingCard booking={cancelledBooking} onRequestCancel={onRequestCancel} />
      </MemoryRouter>,
    )
    expect(
      screen.queryByRole('button', { name: /cancel booking/i }),
    ).not.toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <BookingCard
          booking={startedConfirmedBooking}
          onRequestCancel={onRequestCancel}
        />
      </MemoryRouter>,
    )
    expect(
      screen.queryByRole('button', { name: /cancel booking/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(/event started.*cancellation closed/i),
    ).toBeInTheDocument()
  })

  it('BookingLoadingState and BookingEmptyState render accessible status and recovery CTA', () => {
    const { rerender } = render(<BookingLoadingState />)
    expect(screen.getByRole('status')).toHaveTextContent(/loading your bookings/i)

    rerender(
      <MemoryRouter>
        <BookingEmptyState activeFilter="all" />
      </MemoryRouter>,
    )
    expect(screen.getByText(/you haven't booked any events yet/i)).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /explore events/i }),
    ).toHaveAttribute('href', '/')
  })

  it('CancelBookingDialog handles keyboard Escape, Keep Booking, Confirm, and disabled loading state', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onDismiss = vi.fn()

    const { rerender } = render(
      <CancelBookingDialog
        booking={upcomingConfirmedBooking}
        isSubmitting={false}
        errorMessage=""
        onConfirm={onConfirm}
        onDismiss={onDismiss}
      />,
    )

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveTextContent('Craftsmanship Conference')
    expect(dialog).toHaveTextContent('3 tickets')
    expect(dialog).toHaveTextContent(/restores.*seat availability/i)

    await user.keyboard('{Escape}')
    expect(onDismiss).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: /keep booking/i }))
    expect(onDismiss).toHaveBeenCalledTimes(2)

    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }))
    expect(onConfirm).toHaveBeenCalledTimes(1)

    rerender(
      <CancelBookingDialog
        booking={upcomingConfirmedBooking}
        isSubmitting
        errorMessage=""
        onConfirm={onConfirm}
        onDismiss={onDismiss}
      />,
    )

    expect(screen.getByRole('button', { name: /cancelling/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /keep booking/i })).toBeDisabled()
  })
})
