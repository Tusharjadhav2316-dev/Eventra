import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { AuthContext, type AuthContextValue } from '../context/authContextValue'
import { MainLayout } from '../layouts/MainLayout'
import { MyBookingsPage } from '../pages/MyBookingsPage'
import * as bookingService from '../services/bookingService'
import type { BookingHistoryItem, BookingResponse } from '../types/booking'
import { ApiServiceError } from '../utils/errors'

const confirmedItem: BookingHistoryItem = {
  id: 301,
  user_id: 2,
  event_id: 10,
  tickets: 2,
  unit_price: '499.00',
  total_price: '998.00',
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

const cancelledItem: BookingHistoryItem = {
  id: 300,
  user_id: 2,
  event_id: 11,
  tickets: 2,
  unit_price: '799.00',
  total_price: '1598.00',
  booking_datetime: '2026-12-11T08:00:00Z',
  status: 'CANCELLED',
  event: {
    id: 11,
    event_code: 'EVT-MUS-11',
    name: 'Acoustic Evening',
    venue: 'Indiranagar Hall',
    category: 'Music',
    event_datetime: '2027-07-10T18:30:00Z',
  },
}

function renderMyBookings(authOverrides: Partial<AuthContextValue> = {}) {
  const value: AuthContextValue = {
    user: {
      id: 2,
      name: 'Aarav Sharma',
      email: 'aarav@example.com',
      role: 'customer',
      created_at: '2026-12-12T07:00:00Z',
    },
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    ...authOverrides,
  }

  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={['/bookings']}>
        <MainLayout>
          <Routes>
            <Route path="/" element={<div>Events Home</div>} />
            <Route path="/login" element={<div>Login Page</div>} />
            <Route element={<ProtectedRoute />}>
              <Route path="/bookings" element={<MyBookingsPage />} />
            </Route>
          </Routes>
        </MainLayout>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('MyBookingsPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads booking history, preserves price snapshots, and filters All / Active / Cancelled', async () => {
    const user = userEvent.setup()
    const historySpy = vi
      .spyOn(bookingService, 'getMyBookings')
      .mockResolvedValueOnce([confirmedItem, cancelledItem])

    renderMyBookings()

    expect(screen.getByRole('status')).toHaveTextContent(/loading your bookings/i)
    expect(
      await screen.findByRole('heading', { name: 'Craftsmanship Conference' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Acoustic Evening' }),
    ).toBeInTheDocument()
    expect(screen.getByText('₹998.00')).toBeInTheDocument()
    expect(screen.getByText('₹799.00')).toBeInTheDocument()
    expect(screen.getByText('₹1,598.00')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /my bookings/i })).toHaveAttribute(
      'href',
      '/bookings',
    )
    expect(historySpy).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('tab', { name: /active \(1\)/i }))
    expect(
      screen.getByRole('heading', { name: 'Craftsmanship Conference' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Acoustic Evening' }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /cancelled \(1\)/i }))
    expect(
      screen.queryByRole('heading', { name: 'Craftsmanship Conference' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Acoustic Evening' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /all \(2\)/i }))
    expect(
      screen.getByRole('heading', { name: 'Craftsmanship Conference' }),
    ).toBeInTheDocument()
  })

  it('handles empty booking list and API load failure with Retry', async () => {
    const user = userEvent.setup()
    vi.spyOn(bookingService, 'getMyBookings')
      .mockRejectedValueOnce(
        new ApiServiceError({
          status: null,
          message: 'Unable to reach the server. Please check your connection and try again.',
          fieldErrors: {},
          isUnauthorized: false,
          isNetworkError: true,
        }),
      )
      .mockResolvedValueOnce([])

    renderMyBookings()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /unable to reach the server/i,
    )

    await user.click(screen.getByRole('button', { name: /retry/i }))

    expect(
      await screen.findByText(/you haven't booked any events yet/i),
    ).toBeInTheDocument()
  })

  it('confirms cancellation, prevents duplicate POSTs, refreshes history, and preserves cancelled entry', async () => {
    const user = userEvent.setup()
    const updatedCancelled: BookingHistoryItem = {
      ...confirmedItem,
      status: 'CANCELLED',
    }
    const historySpy = vi
      .spyOn(bookingService, 'getMyBookings')
      .mockResolvedValueOnce([confirmedItem])
      .mockResolvedValueOnce([updatedCancelled])

    let resolveCancel!: (booking: BookingResponse) => void
    const pendingCancel = new Promise<BookingResponse>((resolve) => {
      resolveCancel = resolve
    })
    const cancelSpy = vi
      .spyOn(bookingService, 'cancelBooking')
      .mockReturnValueOnce(pendingCancel)

    renderMyBookings()
    await screen.findByRole('heading', { name: 'Craftsmanship Conference' })

    await user.click(screen.getByRole('button', { name: /cancel booking/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    const confirmBtn = screen.getByRole('button', { name: /confirm cancellation/i })
    await user.click(confirmBtn)

    const cancellingBtn = screen.getByRole('button', { name: /cancelling/i })
    expect(cancellingBtn).toBeDisabled()
    await user.click(cancellingBtn)
    expect(cancelSpy).toHaveBeenCalledTimes(1)
    expect(cancelSpy).toHaveBeenCalledWith(301)

    resolveCancel({
      id: 301,
      user_id: 2,
      event_id: 10,
      tickets: 2,
      unit_price: '499.00',
      total_price: '998.00',
      booking_datetime: '2026-12-12T08:00:00Z',
      status: 'CANCELLED',
    })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(historySpy).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('status')).toHaveTextContent(
      /booking #301 cancelled/i,
    )
    expect(screen.getByText('CANCELLED')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /cancel booking/i }),
    ).not.toBeInTheDocument()
  })

  it('surfaces backend 409 conflicts and uncertain network errors without optimistic cancellation', async () => {
    const user = userEvent.setup()
    const historySpy = vi
      .spyOn(bookingService, 'getMyBookings')
      .mockResolvedValueOnce([confirmedItem])
      .mockResolvedValueOnce([confirmedItem])

    const cancelSpy = vi
      .spyOn(bookingService, 'cancelBooking')
      .mockRejectedValueOnce(
        new ApiServiceError({
          status: 409,
          message: 'Event has already started.',
          fieldErrors: {},
          isUnauthorized: false,
          isNetworkError: false,
        }),
      )
      .mockRejectedValueOnce(
        new ApiServiceError({
          status: null,
          message: 'Request timed out. Please try again.',
          fieldErrors: {},
          isUnauthorized: false,
          isNetworkError: true,
        }),
      )

    renderMyBookings()
    await screen.findByRole('heading', { name: 'Craftsmanship Conference' })

    await user.click(screen.getByRole('button', { name: /cancel booking/i }))
    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Event has already started.',
    )
    expect(screen.getByText('CONFIRMED')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /refresh your booking history/i,
    )
    expect(cancelSpy).toHaveBeenCalledTimes(2)

    await user.click(screen.getByRole('button', { name: /keep booking/i }))
    await user.click(screen.getByRole('button', { name: /refresh booking history/i }))
    expect(historySpy).toHaveBeenCalledTimes(2)
  })
})
