import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AdminRoute } from '../components/AdminRoute'
import { AuthContext, type AuthContextValue } from '../context/authContextValue'
import { AdminDashboardPage } from '../pages/AdminDashboardPage'
import * as eventService from '../services/eventService'
import type { EventItem } from '../types/event'
import { ApiServiceError } from '../utils/errors'

const upcomingEvents: EventItem[] = [
  {
    id: 1,
    event_code: 'EVT-TECH-01',
    name: 'Systems Craft Summit',
    venue: 'Bengaluru Convention Center',
    category: 'Technology',
    event_datetime: '2027-05-12T10:00:00Z',
    ticket_price: '1499.00',
    available_seats: 120,
    created_at: '2026-12-12T08:00:00Z',
    updated_at: '2026-12-12T08:00:00Z',
  },
  {
    id: 2,
    event_code: 'EVT-MUS-02',
    name: 'Evening Chamber Concert',
    venue: 'Mumbai Amphitheatre',
    category: 'Music',
    event_datetime: '2027-06-01T19:00:00Z',
    ticket_price: '899.00',
    available_seats: 4,
    created_at: '2026-12-12T08:00:00Z',
    updated_at: '2026-12-12T08:00:00Z',
  },
]

const adminUser = {
  id: 1,
  name: 'Neha Admin',
  email: 'admin@example.com',
  role: 'admin' as const,
  created_at: '2026-12-12T07:00:00Z',
}

const customerUser = {
  id: 2,
  name: 'Aarav Customer',
  email: 'aarav@example.com',
  role: 'customer' as const,
  created_at: '2026-12-12T07:00:00Z',
}

function renderAdminDashboard(
  authOverrides: Partial<AuthContextValue> = {},
  initialState?: unknown,
) {
  const value: AuthContextValue = {
    user: adminUser,
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    ...authOverrides,
  }

  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[{ pathname: '/admin', state: initialState }]}>
        <Routes>
          <Route path="/" element={<div>Public Home</div>} />
          <Route path="/login" element={<div>Login Page</div>} />
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/events/new" element={<div>Create Event Route</div>} />
            <Route path="/admin/events/:eventId/edit" element={<div>Edit Event Route</div>} />
            <Route path="/admin/events/:eventId/seats" element={<div>Add Seats Route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('AdminDashboardPage & DeleteEventDialog', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('enforces AdminRoute access: denies customers and redirects guests to /login', () => {
    const getSpy = vi.spyOn(eventService, 'getAdminEvents')

    const { unmount } = renderAdminDashboard({
      user: customerUser,
      isAuthenticated: true,
    })
    expect(screen.getByRole('alert')).toHaveTextContent(/access denied/i)
    expect(getSpy).not.toHaveBeenCalled()
    unmount()

    renderAdminDashboard({ user: null, isAuthenticated: false })
    expect(screen.getByText('Login Page')).toBeInTheDocument()
    expect(getSpy).not.toHaveBeenCalled()
  })

  it('shows loading state, lists upcoming events with management links, and handles empty/error+retry', async () => {
    const user = userEvent.setup()
    vi.spyOn(eventService, 'getAdminEvents')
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
      .mockResolvedValueOnce(upcomingEvents)

    renderAdminDashboard()
    expect(screen.getByRole('status')).toHaveTextContent(/loading upcoming events/i)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /unable to reach the server/i,
    )

    await user.click(screen.getByRole('button', { name: /retry/i }))
    expect(
      await screen.findByText(/no upcoming events are scheduled yet/i),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /refresh/i }))
    expect(await screen.findByText('Systems Craft Summit')).toBeInTheDocument()
    expect(screen.getByText('EVT-TECH-01')).toBeInTheDocument()
    expect(screen.getByText('₹1,499.00')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /create event/i })).toHaveAttribute(
      'href',
      '/admin/events/new',
    )
    expect(
      screen.getByRole('link', { name: /edit systems craft summit/i }),
    ).toHaveAttribute('href', '/admin/events/1/edit')
    expect(
      screen.getByRole('link', { name: /add seats for systems craft summit/i }),
    ).toHaveAttribute('href', '/admin/events/1/seats')
  })

  it('opens delete confirmation, skips API on cancel, prevents duplicate deletes, and removes row only after 204', async () => {
    const user = userEvent.setup()
    const getSpy = vi
      .spyOn(eventService, 'getAdminEvents')
      .mockResolvedValueOnce(upcomingEvents)
      .mockResolvedValueOnce([upcomingEvents[1]])

    let resolveDelete!: () => void
    const pendingDelete = new Promise<void>((resolve) => {
      resolveDelete = resolve
    })
    const deleteSpy = vi
      .spyOn(eventService, 'deleteEvent')
      .mockReturnValueOnce(pendingDelete)

    renderAdminDashboard()
    await screen.findByText('Systems Craft Summit')

    await user.click(
      screen.getByRole('button', { name: /delete systems craft summit/i }),
    )

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Systems Craft Summit')
    expect(dialog).toHaveTextContent('EVT-TECH-01')

    await user.click(screen.getByRole('button', { name: /^cancel$/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(deleteSpy).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole('button', { name: /delete systems craft summit/i }),
    )
    await user.click(screen.getByRole('button', { name: /delete event/i }))

    const deletingBtn = screen.getByRole('button', { name: /deleting/i })
    expect(deletingBtn).toBeDisabled()
    await user.click(deletingBtn)
    expect(deleteSpy).toHaveBeenCalledTimes(1)
    expect(deleteSpy).toHaveBeenCalledWith(1)

    resolveDelete()

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(getSpy).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('status')).toHaveTextContent(/deleted/i)
    expect(screen.queryByText('Systems Craft Summit')).not.toBeInTheDocument()
  })

  it('keeps event intact and displays backend 409 error when booking history blocks deletion', async () => {
    const user = userEvent.setup()
    vi.spyOn(eventService, 'getAdminEvents').mockResolvedValueOnce(upcomingEvents)
    vi.spyOn(eventService, 'deleteEvent').mockRejectedValueOnce(
      new ApiServiceError({
        status: 409,
        message: 'Cannot delete event with existing booking history.',
        fieldErrors: {},
        isUnauthorized: false,
        isNetworkError: false,
      }),
    )

    renderAdminDashboard()
    await screen.findByText('Systems Craft Summit')

    await user.click(
      screen.getByRole('button', { name: /delete systems craft summit/i }),
    )
    await user.click(screen.getByRole('button', { name: /delete event/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot delete event with existing booking history.',
    )
    await user.click(screen.getByRole('button', { name: /^cancel$/i }))
    expect(screen.getByText('Systems Craft Summit')).toBeInTheDocument()
  })
})
