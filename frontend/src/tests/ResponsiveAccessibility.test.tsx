import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AdminEventTable } from '../components/admin/AdminEventTable'
import { AuthContext, type AuthContextValue } from '../context/authContextValue'
import { MainLayout } from '../layouts/MainLayout'
import { AddSeatsPage } from '../pages/AddSeatsPage'
import { AdminDashboardPage } from '../pages/AdminDashboardPage'
import { CreateEventPage } from '../pages/CreateEventPage'
import { LoginPage } from '../pages/LoginPage'
import { MyBookingsPage } from '../pages/MyBookingsPage'
import { RegisterPage } from '../pages/RegisterPage'
import * as bookingService from '../services/bookingService'
import * as eventService from '../services/eventService'
import type { BookingHistoryItem } from '../types/booking'
import type { EventItem } from '../types/event'

const sampleEvent: EventItem = {
  id: 15,
  event_code: 'EVT-2027-CONF-15',
  name: 'Systems Craft Summit',
  venue: 'Bengaluru Convention Center',
  category: 'Technology',
  event_datetime: '2027-06-15T10:30:00Z',
  ticket_price: '1499.00',
  available_seats: 80,
  created_at: '2026-12-12T08:00:00Z',
  updated_at: '2026-12-12T08:00:00Z',
}

const longEvent: EventItem = {
  id: 99,
  event_code: 'EVT-2027-SUPER-LONG-EVENT-CODE-000123456789',
  name: 'InternationalSoftwareCraftsmanshipAndDistributedArchitectureSymposium2027',
  venue: 'UltraLongUnbrokenVenueNameWithoutSpacesAtAllFor320pxOverflowProtection',
  category: 'EngineeringSymposium',
  event_datetime: '2027-08-20T14:00:00Z',
  ticket_price: '2499.00',
  available_seats: 12,
  created_at: '2026-12-12T08:00:00Z',
  updated_at: '2026-12-12T08:00:00Z',
}

const confirmedBooking: BookingHistoryItem = {
  id: 301,
  user_id: 2,
  event_id: 15,
  tickets: 2,
  unit_price: '1499.00',
  total_price: '2998.00',
  booking_datetime: '2026-12-12T08:00:00Z',
  status: 'CONFIRMED',
  event: {
    id: 15,
    event_code: 'EVT-2027-CONF-15',
    name: 'Systems Craft Summit',
    venue: 'Bengaluru Convention Center',
    category: 'Technology',
    event_datetime: '2027-06-15T10:30:00Z',
  },
}

function makeAuthValue(
  role: 'customer' | 'admin',
): AuthContextValue {
  return {
    user: {
      id: role === 'admin' ? 1 : 2,
      name: role === 'admin' ? 'Neha Admin' : 'Aarav Sharma',
      email: role === 'admin' ? 'neha@example.com' : 'aarav@example.com',
      role,
      created_at: '2026-12-12T07:00:00Z',
    },
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  }
}

describe('Responsive & Accessibility Hardening', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('restores focus to trigger button when CancelBookingDialog closes via Keep Booking or Escape', async () => {
    const user = userEvent.setup()
    vi.spyOn(bookingService, 'getMyBookings').mockResolvedValue([confirmedBooking])

    render(
      <AuthContext.Provider value={makeAuthValue('customer')}>
        <MemoryRouter initialEntries={['/bookings']}>
          <MyBookingsPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    const cancelTrigger = await screen.findByRole('button', { name: /cancel booking/i })
    await user.click(cancelTrigger)

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')

    await user.click(within(dialog).getByRole('button', { name: /keep booking/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(cancelTrigger).toHaveFocus()

    await user.click(cancelTrigger)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(cancelTrigger).toHaveFocus()
  })

  it('restores focus to Delete trigger button when DeleteEventDialog closes via Escape', async () => {
    const user = userEvent.setup()
    vi.spyOn(eventService, 'getAdminEvents').mockResolvedValue([sampleEvent])

    render(
      <AuthContext.Provider value={makeAuthValue('admin')}>
        <MemoryRouter initialEntries={['/admin']}>
          <AdminDashboardPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    const deleteTrigger = await screen.findByRole('button', {
      name: `Delete ${sampleEvent.name}`,
    })
    await user.click(deleteTrigger)

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')

    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(deleteTrigger).toHaveFocus()
  })

  it('renders AdminEventTable as a single semantic responsive table with wrapping classes and unique actions', () => {
    render(
      <MemoryRouter>
        <AdminEventTable events={[longEvent]} onRequestDelete={vi.fn()} />
      </MemoryRouter>,
    )

    const tables = screen.getAllByRole('table')
    expect(tables).toHaveLength(1)

    const headers = within(tables[0]).getAllByRole('columnheader')
    expect(headers).toHaveLength(6)
    headers.forEach((header) => {
      expect(header).toHaveAttribute('scope', 'col')
    })

    const codeCell = screen.getByText(longEvent.event_code)
    const nameText = screen.getByText(longEvent.name)
    const venueText = screen.getByText(longEvent.venue)

    expect(codeCell).toHaveClass('break-all')
    expect(nameText).toHaveClass('break-words')
    expect(venueText).toHaveClass('break-words')

    expect(
      screen.getByRole('link', { name: `Edit ${longEvent.name}` }),
    ).toHaveAttribute('href', `/admin/events/${longEvent.id}/edit`)
    expect(
      screen.getByRole('link', { name: `Add seats for ${longEvent.name}` }),
    ).toHaveAttribute('href', `/admin/events/${longEvent.id}/seats`)
    expect(
      screen.getByRole('button', { name: `Delete ${longEvent.name}` }),
    ).toBeInTheDocument()
  })

  it('marks required form controls with native required semantics and paired labels', async () => {
    const { unmount: unmountLogin } = render(
      <AuthContext.Provider
        value={{
          user: null,
          isAuthenticated: false,
          isLoading: false,
          login: vi.fn(),
          register: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    )
    expect(screen.getByLabelText(/email/i)).toBeRequired()
    expect(screen.getByLabelText(/^password$/i)).toBeRequired()
    unmountLogin()

    const { unmount: unmountRegister } = render(
      <AuthContext.Provider
        value={{
          user: null,
          isAuthenticated: false,
          isLoading: false,
          login: vi.fn(),
          register: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <MemoryRouter>
          <RegisterPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    )
    expect(screen.getByLabelText(/full name/i)).toBeRequired()
    expect(screen.getByLabelText(/email/i)).toBeRequired()
    expect(screen.getByLabelText(/^password$/i)).toBeRequired()
    expect(screen.getByLabelText(/confirm password/i)).toBeRequired()
    unmountRegister()

    const { unmount: unmountCreateEvent } = render(
      <MemoryRouter initialEntries={['/admin/events/new']}>
        <Routes>
          <Route path="/admin/events/new" element={<CreateEventPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText(/all fields are required\./i)).toBeInTheDocument()
    expect(screen.getByLabelText(/event code/i)).toBeRequired()
    expect(screen.getByLabelText(/category/i)).toBeRequired()
    expect(screen.getByLabelText(/event name/i)).toBeRequired()
    expect(screen.getByLabelText(/venue/i)).toBeRequired()
    expect(screen.getByLabelText(/date & time/i)).toBeRequired()
    expect(screen.getByLabelText(/ticket price/i)).toBeRequired()
    expect(screen.getByLabelText(/available seats/i)).toBeRequired()
    unmountCreateEvent()

    vi.spyOn(eventService, 'getEventById').mockResolvedValue(sampleEvent)
    render(
      <MemoryRouter initialEntries={['/admin/events/15/seats']}>
        <Routes>
          <Route path="/admin/events/:eventId/seats" element={<AddSeatsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const seatsInput = await screen.findByLabelText(/seats to add/i)
    expect(seatsInput).toBeRequired()
  })

  it('shows role-appropriate navigation in the mobile drawer and closes on Admin link navigation', async () => {
    const user = userEvent.setup()

    const { rerender } = render(
      <AuthContext.Provider value={makeAuthValue('customer')}>
        <MemoryRouter initialEntries={['/']}>
          <MainLayout>
            <Routes>
              <Route path="/" element={<div>Home</div>} />
              <Route path="/admin" element={<div>Admin Route</div>} />
            </Routes>
          </MainLayout>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    await user.click(screen.getByRole('button', { name: /open menu/i }))
    const customerDrawer = screen.getByRole('navigation', { name: /mobile navigation/i })
    expect(within(customerDrawer).getByRole('link', { name: /^home$/i })).toBeInTheDocument()
    expect(within(customerDrawer).getByRole('link', { name: /my bookings/i })).toBeInTheDocument()
    expect(
      within(customerDrawer).queryByRole('link', { name: /^admin dashboard$/i }),
    ).not.toBeInTheDocument()

    rerender(
      <AuthContext.Provider value={makeAuthValue('admin')}>
        <MemoryRouter initialEntries={['/']}>
          <MainLayout>
            <Routes>
              <Route path="/" element={<div>Home</div>} />
              <Route path="/admin" element={<div>Admin Route</div>} />
            </Routes>
          </MainLayout>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    const adminDrawer = screen.getByRole('navigation', { name: /mobile navigation/i })
    const mobileAdminLink = within(adminDrawer).getByRole('link', {
      name: /^admin dashboard$/i,
    })
    await user.click(mobileAdminLink)

    expect(screen.getByText('Admin Route')).toBeInTheDocument()
    expect(
      screen.queryByRole('navigation', { name: /mobile navigation/i }),
    ).not.toBeInTheDocument()
  })
})
