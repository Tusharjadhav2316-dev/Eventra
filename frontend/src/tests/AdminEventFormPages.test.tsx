import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CreateEventPage } from '../pages/CreateEventPage'
import { EditEventPage } from '../pages/EditEventPage'
import * as eventService from '../services/eventService'
import type { EventItem } from '../types/event'
import { ApiServiceError } from '../utils/errors'

const existingEvent: EventItem = {
  id: 15,
  event_code: 'EVT-2027-CONF-15',
  name: 'Craftsperson Summit',
  venue: 'Bengaluru Convention Center',
  category: 'Conference',
  event_datetime: '2027-06-15T10:30:00Z',
  ticket_price: '1499.00',
  available_seats: 80,
  created_at: '2026-12-12T08:00:00Z',
  updated_at: '2026-12-12T08:00:00Z',
}

function AdminSpy() {
  const location = useLocation()
  const state = location.state as { notice?: string } | null
  return (
    <div>
      <h1>Admin Destination</h1>
      <p>{state?.notice ?? ''}</p>
    </div>
  )
}

function renderCreateOrEdit(initialRoute: string) {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <Routes>
        <Route path="/admin" element={<AdminSpy />} />
        <Route path="/admin/events/new" element={<CreateEventPage />} />
        <Route path="/admin/events/:eventId/edit" element={<EditEventPage />} />
        <Route
          path="/admin/events/:eventId/seats"
          element={<div>Add Seats Destination</div>}
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('CreateEventPage & EditEventPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('validates required and invalid fields before creating an event', async () => {
    const user = userEvent.setup()
    const createSpy = vi.spyOn(eventService, 'createEvent')

    renderCreateOrEdit('/admin/events/new')

    await user.click(screen.getByRole('button', { name: /create event/i }))

    expect(screen.getByText(/event code is required/i)).toBeInTheDocument()
    expect(screen.getByText(/event name is required/i)).toBeInTheDocument()
    expect(screen.getByText(/venue is required/i)).toBeInTheDocument()
    expect(screen.getByText(/category is required/i)).toBeInTheDocument()
    expect(screen.getByText(/event date & time is required/i)).toBeInTheDocument()
    expect(createSpy).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText(/event code/i), 'EVT-PAST')
    await user.type(screen.getByLabelText(/event name/i), 'Past Event')
    await user.type(screen.getByLabelText(/venue/i), 'Hall A')
    await user.type(screen.getByLabelText(/category/i), 'Technology')
    await user.type(screen.getByLabelText(/date & time/i), '2020-01-01T10:00')
    await user.type(screen.getByLabelText(/ticket price/i), '-5')
    await user.type(screen.getByLabelText(/available seats/i), '1.5')
    await user.click(screen.getByRole('button', { name: /create event/i }))

    expect(
      screen.getByText(/event date & time must be in the future/i),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/enter a valid non-negative price/i),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/enter a whole number \(0 or greater\)/i),
    ).toBeInTheDocument()
    expect(createSpy).not.toHaveBeenCalled()
  })

  it('creates event with UTC ISO datetime, prevents duplicate submit, and navigates after 201', async () => {
    const user = userEvent.setup()
    let resolveCreate!: (event: EventItem) => void
    const pendingCreate = new Promise<EventItem>((resolve) => {
      resolveCreate = resolve
    })
    const createSpy = vi
      .spyOn(eventService, 'createEvent')
      .mockReturnValueOnce(pendingCreate)

    renderCreateOrEdit('/admin/events/new')

    await user.type(screen.getByLabelText(/event code/i), '  EVT-2027-CONF-15  ')
    await user.type(screen.getByLabelText(/event name/i), 'Craftsperson Summit')
    await user.type(screen.getByLabelText(/venue/i), 'Bengaluru Convention Center')
    await user.type(screen.getByLabelText(/category/i), 'Conference')
    await user.type(screen.getByLabelText(/date & time/i), '2027-06-15T16:00')
    await user.type(screen.getByLabelText(/ticket price/i), '1499')
    await user.type(screen.getByLabelText(/available seats/i), '80')

    await user.click(screen.getByRole('button', { name: /create event/i }))

    const creatingBtn = screen.getByRole('button', { name: /creating event/i })
    expect(creatingBtn).toBeDisabled()
    await user.click(creatingBtn)
    expect(createSpy).toHaveBeenCalledTimes(1)
    expect(createSpy).toHaveBeenCalledWith({
      event_code: 'EVT-2027-CONF-15',
      name: 'Craftsperson Summit',
      venue: 'Bengaluru Convention Center',
      category: 'Conference',
      event_datetime: expect.stringMatching(/Z$/),
      ticket_price: '1499.00',
      available_seats: 80,
    })

    resolveCreate(existingEvent)

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /admin destination/i }),
      ).toBeInTheDocument()
    })
    expect(screen.getByText(/created successfully/i)).toBeInTheDocument()
  })

  it('surfaces backend 409 duplicate event_code without navigating away', async () => {
    const user = userEvent.setup()
    vi.spyOn(eventService, 'createEvent').mockRejectedValueOnce(
      new ApiServiceError({
        status: 409,
        message: 'Event code already exists.',
        fieldErrors: {},
        isUnauthorized: false,
        isNetworkError: false,
      }),
    )

    renderCreateOrEdit('/admin/events/new')

    await user.type(screen.getByLabelText(/event code/i), 'EVT-DUP')
    await user.type(screen.getByLabelText(/event name/i), 'Duplicate Test')
    await user.type(screen.getByLabelText(/venue/i), 'Venue X')
    await user.type(screen.getByLabelText(/category/i), 'Technology')
    await user.type(screen.getByLabelText(/date & time/i), '2027-07-01T10:00')
    await user.type(screen.getByLabelText(/ticket price/i), '500.00')
    await user.type(screen.getByLabelText(/available seats/i), '20')
    await user.click(screen.getByRole('button', { name: /create event/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Event code already exists.',
    )
    expect(
      screen.queryByRole('heading', { name: /admin destination/i }),
    ).not.toBeInTheDocument()
  })

  it('EditEventPage handles invalid ID and 404, populates existing values, and submits full PUT payload', async () => {
    const user = userEvent.setup()
    const getSpy = vi.spyOn(eventService, 'getEventById')

    const { unmount } = renderCreateOrEdit('/admin/events/abc/edit')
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

    const { unmount: unmount404 } = renderCreateOrEdit('/admin/events/999/edit')
    expect(await screen.findByRole('alert')).toHaveTextContent('Event not found.')
    unmount404()

    getSpy.mockResolvedValueOnce(existingEvent)
    const updateSpy = vi
      .spyOn(eventService, 'updateEvent')
      .mockRejectedValueOnce(
        new ApiServiceError({
          status: 409,
          message: 'Cannot increase available seats via update; use the add-seats endpoint.',
          fieldErrors: {},
          isUnauthorized: false,
          isNetworkError: false,
        }),
      )
      .mockResolvedValueOnce({ ...existingEvent, name: 'Craftsperson Summit v2' })

    renderCreateOrEdit('/admin/events/15/edit')

    const nameInput = await screen.findByLabelText(/event name/i)
    expect(nameInput).toHaveValue('Craftsperson Summit')
    expect(screen.getByLabelText(/event code/i)).toHaveValue('EVT-2027-CONF-15')
    expect(screen.getByLabelText(/available seats/i)).toHaveValue(80)
    expect(
      screen.getByRole('link', { name: /use add seats/i }),
    ).toHaveAttribute('href', '/admin/events/15/seats')

    await user.clear(nameInput)
    await user.type(nameInput, 'Craftsperson Summit v2')
    await user.click(screen.getByRole('button', { name: /save changes/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /use the add-seats endpoint/i,
    )

    await user.click(screen.getByRole('button', { name: /save changes/i }))

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /admin destination/i }),
      ).toBeInTheDocument()
    })
    expect(updateSpy).toHaveBeenCalledWith(15, {
      event_code: 'EVT-2027-CONF-15',
      name: 'Craftsperson Summit v2',
      venue: 'Bengaluru Convention Center',
      category: 'Conference',
      event_datetime: expect.stringMatching(/Z$/),
      ticket_price: '1499.00',
      available_seats: 80,
    })
  })
})
