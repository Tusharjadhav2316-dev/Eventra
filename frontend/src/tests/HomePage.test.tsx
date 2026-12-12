import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../context/authContextValue'
import { MainLayout } from '../layouts/MainLayout'
import { HomePage } from '../pages/HomePage'
import * as eventService from '../services/eventService'
import type { EventItem } from '../types/event'
import { ApiServiceError } from '../utils/errors'

const summitEvent: EventItem = {
  id: 1,
  event_code: 'EVT-TECH-01',
  name: 'Craftsperson Engineering Summit',
  venue: 'Bengaluru Convention Center',
  category: 'Technology',
  event_datetime: '2027-01-20T14:30:00Z',
  ticket_price: '1499.00',
  available_seats: 120,
  created_at: '2026-12-12T07:00:00Z',
  updated_at: '2026-12-12T07:00:00Z',
}

const jazzEvent: EventItem = {
  id: 2,
  event_code: 'EVT-MUS-02',
  name: 'Late Night Jazz Showcase',
  venue: 'Mumbai Amphitheatre',
  category: 'Music',
  event_datetime: '2027-02-10T19:00:00Z',
  ticket_price: '899.00',
  available_seats: 40,
  created_at: '2026-12-12T07:00:00Z',
  updated_at: '2026-12-12T07:00:00Z',
}

function renderHome(authOverrides: Partial<AuthContextValue> = {}) {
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
      <MemoryRouter>
        <MainLayout>
          <HomePage />
        </MainLayout>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('HomePage Event Discovery', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads and renders upcoming events on initial mount and supports guest vs authenticated nav', async () => {
    const searchSpy = vi
      .spyOn(eventService, 'searchEvents')
      .mockResolvedValueOnce([summitEvent, jazzEvent])

    const { unmount } = renderHome()

    expect(screen.getByRole('status')).toHaveTextContent(/loading upcoming events/i)

    expect(
      await screen.findByRole('heading', { name: 'Craftsperson Engineering Summit' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Late Night Jazz Showcase' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /login/i })).toBeInTheDocument()
    expect(searchSpy).toHaveBeenCalledWith(
      { limit: 12, offset: 0 },
      expect.any(AbortSignal),
    )

    unmount()

    vi.spyOn(eventService, 'searchEvents').mockResolvedValueOnce([summitEvent])
    renderHome({
      isAuthenticated: true,
      user: {
        id: 1,
        name: 'Aarav Sharma',
        email: 'aarav@example.com',
        role: 'customer',
        created_at: '2026-12-12T07:00:00Z',
      },
    })

    expect(await screen.findByText('Aarav Sharma')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /login/i })).not.toBeInTheDocument()
  })

  it('submits hero search and backend filters using exact API parameter names and resets offset', async () => {
    const user = userEvent.setup()
    const searchSpy = vi
      .spyOn(eventService, 'searchEvents')
      .mockResolvedValueOnce([summitEvent, jazzEvent])
      .mockResolvedValueOnce([summitEvent])
      .mockResolvedValueOnce([jazzEvent])

    renderHome()
    await screen.findByRole('heading', { name: 'Craftsperson Engineering Summit' })

    const heroSearch = screen.getByLabelText(/search events by name/i)
    await user.type(heroSearch, 'Summit')
    await user.click(screen.getByRole('button', { name: /^search$/i }))

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Summit',
          limit: 12,
          offset: 0,
        }),
        expect.any(AbortSignal),
      )
    })

    await user.click(screen.getByRole('button', { name: 'Music' }))

    await waitFor(() => {
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          name: 'Summit',
          category: 'Music',
          limit: 12,
          offset: 0,
        }),
        expect.any(AbortSignal),
      )
    })

    expect(
      await screen.findByRole('heading', { name: 'Late Night Jazz Showcase' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Craftsperson Engineering Summit' }),
    ).not.toBeInTheDocument()
  })

  it('shows empty state when no events match and clears filters back to full list', async () => {
    const user = userEvent.setup()
    const searchSpy = vi
      .spyOn(eventService, 'searchEvents')
      .mockResolvedValueOnce([summitEvent])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([summitEvent, jazzEvent])

    renderHome()
    await screen.findByRole('heading', { name: 'Craftsperson Engineering Summit' })

    await user.type(screen.getByLabelText(/venue/i), 'Unknown Venue')
    await user.click(screen.getByRole('button', { name: /apply filters/i }))

    expect(
      await screen.findByText(/no upcoming events match your search criteria/i),
    ).toBeInTheDocument()

    const clearButtons = screen.getAllByRole('button', { name: /clear filters/i })
    await user.click(clearButtons[clearButtons.length - 1])

    expect(
      await screen.findByRole('heading', { name: 'Late Night Jazz Showcase' }),
    ).toBeInTheDocument()
    expect(searchSpy).toHaveBeenLastCalledWith(
      { limit: 12, offset: 0 },
      expect.any(AbortSignal),
    )
  })

  it('displays API errors cleanly and recovers via Retry action', async () => {
    const user = userEvent.setup()
    vi.spyOn(eventService, 'searchEvents')
      .mockRejectedValueOnce(
        new ApiServiceError({
          status: null,
          message: 'Unable to reach the server. Please check your connection and try again.',
          fieldErrors: {},
          isUnauthorized: false,
          isNetworkError: true,
        }),
      )
      .mockResolvedValueOnce([summitEvent])

    renderHome()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to reach the server. Please check your connection and try again.',
    )

    await user.click(screen.getByRole('button', { name: /retry/i }))

    expect(
      await screen.findByRole('heading', { name: 'Craftsperson Engineering Summit' }),
    ).toBeInTheDocument()
  })

  it('ignores stale out-of-order responses when filters change rapidly', async () => {
    const user = userEvent.setup()

    let resolveFirst!: (events: EventItem[]) => void
    let resolveSecond!: (events: EventItem[]) => void

    const firstSearch = new Promise<EventItem[]>((resolve) => {
      resolveFirst = resolve
    })
    const secondSearch = new Promise<EventItem[]>((resolve) => {
      resolveSecond = resolve
    })

    vi.spyOn(eventService, 'searchEvents')
      .mockResolvedValueOnce([summitEvent, jazzEvent])
      .mockReturnValueOnce(firstSearch)
      .mockReturnValueOnce(secondSearch)

    renderHome()
    await screen.findByRole('heading', { name: 'Craftsperson Engineering Summit' })

    await user.click(screen.getByRole('button', { name: 'Technology' }))
    await user.click(screen.getByRole('button', { name: 'Music' }))

    resolveSecond([jazzEvent])
    expect(
      await screen.findByRole('heading', { name: 'Late Night Jazz Showcase' }),
    ).toBeInTheDocument()

    resolveFirst([summitEvent])
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Late Night Jazz Showcase' }),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('heading', { name: 'Craftsperson Engineering Summit' }),
      ).not.toBeInTheDocument()
    })
  })

  it('paginates with offset, resets offset on new filter submit, and serializes date and price filters', async () => {
    const user = userEvent.setup()
    const fullPage = Array.from({ length: 12 }, (_, idx) => ({
      ...summitEvent,
      id: idx + 1,
      event_code: `EVT-PAGE-${idx + 1}`,
      name: `Summit Session ${idx + 1}`,
    }))

    const searchSpy = vi
      .spyOn(eventService, 'searchEvents')
      .mockResolvedValueOnce(fullPage)
      .mockResolvedValueOnce([jazzEvent])
      .mockResolvedValueOnce([summitEvent])

    renderHome()
    await screen.findByRole('heading', { name: 'Summit Session 1' })

    await user.click(screen.getByRole('button', { name: /next/i }))

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 12, offset: 12 }),
        expect.any(AbortSignal),
      )
    })

    expect(
      await screen.findByRole('heading', { name: 'Late Night Jazz Showcase' }),
    ).toBeInTheDocument()

    await user.type(screen.getByLabelText(/min price/i), '500')
    await user.type(screen.getByLabelText(/max price/i), '2000')
    await user.type(screen.getByLabelText(/start date/i), '2027-01-15')
    await user.type(screen.getByLabelText(/end date/i), '2027-01-25')
    await user.click(screen.getByRole('button', { name: /apply filters/i }))

    await waitFor(() => {
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          min_price: '500',
          max_price: '2000',
          start_date: expect.stringMatching(/Z$/),
          end_date: expect.stringMatching(/Z$/),
          limit: 12,
          offset: 0,
        }),
        expect.any(AbortSignal),
      )
    })
  })
})
