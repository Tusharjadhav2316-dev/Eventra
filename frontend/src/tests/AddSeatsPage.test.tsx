import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AddSeatsPage } from '../pages/AddSeatsPage'
import * as eventService from '../services/eventService'
import type { EventItem } from '../types/event'
import { ApiServiceError } from '../utils/errors'

const sampleEvent: EventItem = {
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

function renderAddSeats(route = '/admin/events/15/seats') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path="/admin" element={<div>Admin Dashboard Route</div>} />
        <Route path="/admin/events/:eventId/seats" element={<AddSeatsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('AddSeatsPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('handles invalid event IDs and 404 not found responses', async () => {
    const getSpy = vi.spyOn(eventService, 'getEventById')

    const { unmount } = renderAddSeats('/admin/events/bad/seats')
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

    renderAddSeats('/admin/events/999/seats')
    expect(await screen.findByRole('alert')).toHaveTextContent('Event not found.')
  })

  it('rejects zero, negative, and decimal quantities before calling API', async () => {
    const user = userEvent.setup()
    vi.spyOn(eventService, 'getEventById').mockResolvedValueOnce(sampleEvent)
    const addSpy = vi.spyOn(eventService, 'addEventSeats')

    renderAddSeats()
    await screen.findByText('Craftsperson Summit')

    const seatsInput = screen.getByLabelText(/seats to add/i)

    for (const invalidValue of ['0', '-5', '1.5']) {
      await user.clear(seatsInput)
      await user.type(seatsInput, invalidValue)
      await user.click(screen.getByRole('button', { name: /add seats/i }))
      expect(screen.getByText(/enter a positive whole number/i)).toBeInTheDocument()
      expect(addSpy).not.toHaveBeenCalled()
    }
  })

  it('prevents duplicate seat additions and reflects backend seat total only after 200 OK', async () => {
    const user = userEvent.setup()
    vi.spyOn(eventService, 'getEventById').mockResolvedValueOnce(sampleEvent)

    let resolveAdd!: (event: EventItem) => void
    const pendingAdd = new Promise<EventItem>((resolve) => {
      resolveAdd = resolve
    })
    const addSpy = vi
      .spyOn(eventService, 'addEventSeats')
      .mockReturnValueOnce(pendingAdd)

    renderAddSeats()
    await screen.findByText('Craftsperson Summit')
    expect(screen.getByTestId('current-available-seats')).toHaveTextContent('80')

    await user.type(screen.getByLabelText(/seats to add/i), '50')
    expect(screen.getByText(/130 seats after update/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /add seats/i }))

    const pendingBtn = screen.getByRole('button', { name: /adding seats/i })
    expect(pendingBtn).toBeDisabled()
    await user.click(pendingBtn)
    expect(addSpy).toHaveBeenCalledTimes(1)
    expect(addSpy).toHaveBeenCalledWith(15, 50)
    expect(screen.getByTestId('current-available-seats')).toHaveTextContent('80')

    resolveAdd({ ...sampleEvent, available_seats: 130 })

    await waitFor(() => {
      expect(screen.getByTestId('current-available-seats')).toHaveTextContent('130')
    })
    expect(screen.getByRole('status')).toHaveTextContent(
      /added 50 seats.*130/i,
    )
  })

  it('displays backend 409 overflow error without altering current inventory', async () => {
    const user = userEvent.setup()
    vi.spyOn(eventService, 'getEventById').mockResolvedValueOnce(sampleEvent)
    vi.spyOn(eventService, 'addEventSeats').mockRejectedValueOnce(
      new ApiServiceError({
        status: 409,
        message: 'Resulting seat count exceeds maximum supported integer inventory.',
        fieldErrors: {},
        isUnauthorized: false,
        isNetworkError: false,
      }),
    )

    renderAddSeats()
    await screen.findByText('Craftsperson Summit')

    await user.type(screen.getByLabelText(/seats to add/i), '100')
    await user.click(screen.getByRole('button', { name: /add seats/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Resulting seat count exceeds maximum supported integer inventory.',
    )
    expect(screen.getByTestId('current-available-seats')).toHaveTextContent('80')
  })
})
