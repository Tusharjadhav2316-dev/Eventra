import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../context/authContextValue'
import { EventDetailPage } from '../pages/EventDetailPage'
import * as bookingService from '../services/bookingService'
import * as eventService from '../services/eventService'
import type { BookingResponse } from '../types/booking'
import type { EventItem } from '../types/event'
import { ApiServiceError } from '../utils/errors'

const upcomingEvent: EventItem = {
  id: 7,
  event_code: 'EVT-2027-TECH-07',
  name: 'Craftsperson Systems Forum',
  venue: 'Bengaluru Convention Center',
  category: 'Technology',
  event_datetime: '2027-04-15T10:00:00Z',
  ticket_price: '499.00',
  available_seats: 12,
  created_at: '2026-12-12T07:00:00Z',
  updated_at: '2026-12-12T08:00:00Z',
}

const pastEvent: EventItem = {
  ...upcomingEvent,
  id: 8,
  event_code: 'EVT-2025-PAST-08',
  name: 'Archived Engineering Meetup',
  event_datetime: '2025-01-10T10:00:00Z',
}

const soldOutEvent: EventItem = {
  ...upcomingEvent,
  id: 9,
  event_code: 'EVT-2027-FULL-09',
  name: 'Sold Out Concert',
  available_seats: 0,
}

const confirmedBooking: BookingResponse = {
  id: 501,
  user_id: 1,
  event_id: 7,
  tickets: 2,
  unit_price: '499.00',
  total_price: '998.00',
  booking_datetime: '2026-12-12T12:00:00Z',
  status: 'CONFIRMED',
}

function LoginSpy() {
  const location = useLocation()
  const state = location.state as {
    from?: { pathname?: string; search?: string }
  } | null
  return (
    <div>
      <h1>Login Spy</h1>
      <span data-testid="login-from-path">{state?.from?.pathname ?? ''}</span>
      <span data-testid="login-from-search">{state?.from?.search ?? ''}</span>
    </div>
  )
}

function ConfirmationSpy() {
  const location = useLocation()
  const state = location.state as {
    booking?: BookingResponse
    event?: EventItem
  } | null
  return (
    <div>
      <h1>Confirmation Spy</h1>
      <span data-testid="confirmed-id">{state?.booking?.id ?? ''}</span>
      <span data-testid="confirmed-total">{state?.booking?.total_price ?? ''}</span>
      <span data-testid="confirmed-event">{state?.event?.name ?? ''}</span>
    </div>
  )
}

function renderEventDetail(
  route = '/events/7',
  authOverrides: Partial<AuthContextValue> = {},
) {
  const value: AuthContextValue = {
    user: null,
    isAuthenticated: false,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    ...authOverrides,
  }

  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/" element={<div>Events Home</div>} />
          <Route path="/login" element={<LoginSpy />} />
          <Route path="/events/:eventId" element={<EventDetailPage />} />
          <Route path="/bookings/confirmation" element={<ConfirmationSpy />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('EventDetailPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows loading state and then renders real backend event details with back link', async () => {
    let resolveEvent!: (event: EventItem) => void
    const pendingEvent = new Promise<EventItem>((resolve) => {
      resolveEvent = resolve
    })
    vi.spyOn(eventService, 'getEventById').mockReturnValueOnce(pendingEvent)

    renderEventDetail('/events/7')

    expect(screen.getByRole('status')).toHaveTextContent(/loading event details/i)

    resolveEvent(upcomingEvent)

    expect(
      await screen.findByRole('heading', { name: 'Craftsperson Systems Forum' }),
    ).toBeInTheDocument()
    expect(screen.getByText('EVT-2027-TECH-07')).toBeInTheDocument()
    expect(screen.getByText('Bengaluru Convention Center')).toBeInTheDocument()
    expect(screen.getByText('Technology')).toBeInTheDocument()
    expect(screen.getByText('12 seats available')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to events/i })).toHaveAttribute(
      'href',
      '/',
    )
  })

  it('handles invalid event IDs, 404 not found, and network error with Retry', async () => {
    const user = userEvent.setup()
    const getSpy = vi.spyOn(eventService, 'getEventById')

    const { unmount } = renderEventDetail('/events/not-a-number')
    expect(screen.getByRole('alert')).toHaveTextContent(/invalid event id/i)
    expect(getSpy).not.toHaveBeenCalled()
    unmount()

    getSpy.mockRejectedValueOnce(
      new ApiServiceError({
        status: 404,
        message: 'Event not found.',
        fieldErrors: {},
        isUnauthorized: false,
        isNetworkError: false,
      }),
    )

    const { unmount: unmount404 } = renderEventDetail('/events/999')
    expect(await screen.findByRole('alert')).toHaveTextContent('Event not found.')
    expect(screen.getByRole('link', { name: /browse upcoming events/i })).toHaveAttribute(
      'href',
      '/',
    )
    unmount404()

    getSpy
      .mockRejectedValueOnce(
        new ApiServiceError({
          status: null,
          message: 'Unable to reach the server. Please check your connection and try again.',
          fieldErrors: {},
          isUnauthorized: false,
          isNetworkError: true,
        }),
      )
      .mockResolvedValueOnce(upcomingEvent)

    renderEventDetail('/events/7')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /unable to reach the server/i,
    )

    await user.click(screen.getByRole('button', { name: /retry/i }))
    expect(
      await screen.findByRole('heading', { name: 'Craftsperson Systems Forum' }),
    ).toBeInTheDocument()
  })

  it('marks past and sold-out events as non-bookable', async () => {
    vi.spyOn(eventService, 'getEventById').mockResolvedValueOnce(pastEvent)
    const { unmount } = renderEventDetail('/events/8', {
      isAuthenticated: true,
      user: {
        id: 1,
        name: 'Aarav',
        email: 'aarav@example.com',
        role: 'customer',
        created_at: '2026-12-12T07:00:00Z',
      },
    })

    expect(
      await screen.findByText(/this event has already started or ended/i),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /book tickets/i })).not.toBeInTheDocument()
    unmount()

    vi.spyOn(eventService, 'getEventById').mockResolvedValueOnce(soldOutEvent)
    renderEventDetail('/events/9', {
      isAuthenticated: true,
      user: {
        id: 1,
        name: 'Aarav',
        email: 'aarav@example.com',
        role: 'customer',
        created_at: '2026-12-12T07:00:00Z',
      },
    })

    expect(await screen.findByText(/^sold out$/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /book tickets/i })).toBeDisabled()
  })

  it('redirects unauthenticated guests to /login while preserving event path and selected quantity', async () => {
    const user = userEvent.setup()
    vi.spyOn(eventService, 'getEventById').mockResolvedValueOnce(upcomingEvent)

    renderEventDetail('/events/7', { isAuthenticated: false, user: null })
    await screen.findByRole('heading', { name: 'Craftsperson Systems Forum' })

    await user.click(screen.getByRole('button', { name: /increase ticket quantity/i }))
    await user.click(screen.getByRole('button', { name: /sign in to book tickets/i }))

    expect(screen.getByRole('heading', { name: /login spy/i })).toBeInTheDocument()
    expect(screen.getByTestId('login-from-path')).toHaveTextContent('/events/7')
    expect(screen.getByTestId('login-from-search')).toHaveTextContent('?tickets=2')
  })

  it('prevents duplicate booking submissions and navigates to confirmation on backend 201', async () => {
    const user = userEvent.setup()
    vi.spyOn(eventService, 'getEventById').mockResolvedValueOnce(upcomingEvent)

    let resolveBooking!: (booking: BookingResponse) => void
    const pendingBooking = new Promise<BookingResponse>((resolve) => {
      resolveBooking = resolve
    })
    const createSpy = vi
      .spyOn(bookingService, 'createBooking')
      .mockReturnValueOnce(pendingBooking)

    renderEventDetail('/events/7?tickets=2', {
      isAuthenticated: true,
      user: {
        id: 1,
        name: 'Aarav',
        email: 'aarav@example.com',
        role: 'customer',
        created_at: '2026-12-12T07:00:00Z',
      },
    })

    await screen.findByRole('heading', { name: 'Craftsperson Systems Forum' })
    expect(screen.getByLabelText(/number of tickets/i)).toHaveValue(2)

    const bookBtn = screen.getByRole('button', { name: /book tickets/i })
    await user.click(bookBtn)

    const pendingBtn = screen.getByRole('button', { name: /booking tickets/i })
    expect(pendingBtn).toBeDisabled()
    await user.click(pendingBtn)
    expect(createSpy).toHaveBeenCalledTimes(1)
    expect(createSpy).toHaveBeenCalledWith(7, 2)

    resolveBooking(confirmedBooking)

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /confirmation spy/i })).toBeInTheDocument()
    })
    expect(screen.getByTestId('confirmed-id')).toHaveTextContent('501')
    expect(screen.getByTestId('confirmed-total')).toHaveTextContent('998.00')
    expect(screen.getByTestId('confirmed-event')).toHaveTextContent(
      'Craftsperson Systems Forum',
    )
  })

  it('displays backend 409 conflicts and network errors without showing confirmation and refreshes seats on 409', async () => {
    const user = userEvent.setup()
    const getSpy = vi
      .spyOn(eventService, 'getEventById')
      .mockResolvedValueOnce(upcomingEvent)
      .mockResolvedValueOnce({ ...upcomingEvent, available_seats: 1 })

    const createSpy = vi
      .spyOn(bookingService, 'createBooking')
      .mockRejectedValueOnce(
        new ApiServiceError({
          status: 409,
          message: 'Insufficient seats available.',
          fieldErrors: {},
          isUnauthorized: false,
          isNetworkError: false,
        }),
      )
      .mockRejectedValueOnce(
        new ApiServiceError({
          status: null,
          message: 'Unable to reach the server. Please check your connection and try again.',
          fieldErrors: {},
          isUnauthorized: false,
          isNetworkError: true,
        }),
      )

    renderEventDetail('/events/7', {
      isAuthenticated: true,
      user: {
        id: 1,
        name: 'Aarav',
        email: 'aarav@example.com',
        role: 'customer',
        created_at: '2026-12-12T07:00:00Z',
      },
    })

    await screen.findByRole('heading', { name: 'Craftsperson Systems Forum' })
    await user.click(screen.getByRole('button', { name: /book tickets/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Insufficient seats available.',
    )
    expect(await screen.findByText('Only 1 seat left')).toBeInTheDocument()
    expect(getSpy).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('heading', { name: /confirmation spy/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /book tickets/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /unable to reach the server/i,
    )
    expect(createSpy).toHaveBeenCalledTimes(2)
  })
})
