import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { apiClient } from '../services/api'
import { createBooking } from '../services/bookingService'
import { getEventById } from '../services/eventService'
import { clearAccessToken, setAccessToken } from '../services/tokenStorage'
import type { BookingResponse } from '../types/booking'
import type { EventItem } from '../types/event'

const sampleEvent: EventItem = {
  id: 7,
  event_code: 'EVT-2027-WORK-07',
  name: 'Clean Architecture Workshop',
  venue: 'Pune Innovation Hub',
  category: 'Workshop',
  event_datetime: '2027-03-12T09:30:00Z',
  ticket_price: '499.00',
  available_seats: 18,
  created_at: '2026-12-12T07:00:00Z',
  updated_at: '2026-12-12T07:00:00Z',
}

const sampleBooking: BookingResponse = {
  id: 101,
  user_id: 3,
  event_id: 7,
  tickets: 2,
  unit_price: '499.00',
  total_price: '998.00',
  booking_datetime: '2026-12-12T10:00:00Z',
  status: 'CONFIRMED',
}

function createResponse(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
) {
  return {
    data,
    status,
    statusText: 'OK',
    headers: {},
    config,
  }
}

describe('getEventById & createBooking services', () => {
  const originalAdapter = apiClient.defaults.adapter

  beforeEach(() => {
    localStorage.clear()
    clearAccessToken()
  })

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter
  })

  it('fetches public event detail from GET /api/events/{id} without Bearer header', async () => {
    setAccessToken('stored-jwt-not-needed')
    let capturedUrl: string | undefined
    let capturedAuth: unknown

    const adapter: AxiosAdapter = async (config) => {
      capturedUrl = config.url
      capturedAuth = config.headers.Authorization
      return createResponse(config, 200, sampleEvent)
    }
    apiClient.defaults.adapter = adapter

    const event = await getEventById(7)

    expect(capturedUrl).toBe('/api/events/7')
    expect(capturedAuth).toBeUndefined()
    expect(event).toEqual(sampleEvent)
  })

  it('normalizes 404 and network errors on getEventById', async () => {
    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        config,
        response: {
          status: 404,
          statusText: 'Not Found',
          headers: new AxiosHeaders(),
          config,
          data: { detail: 'Event not found.' },
        },
      })

    await expect(getEventById(999)).rejects.toMatchObject({
      status: 404,
      message: 'Event not found.',
    })

    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        code: 'ERR_NETWORK',
        config,
      })

    await expect(getEventById(7)).rejects.toMatchObject({
      isNetworkError: true,
      message: 'Unable to reach the server. Please check your connection and try again.',
    })
  })

  it('posts { tickets } to POST /api/events/{id}/book with Bearer header and returns 201 booking', async () => {
    setAccessToken('customer-jwt-token')
    let capturedUrl: string | undefined
    let capturedMethod: string | undefined
    let capturedAuth: unknown
    let capturedBody: unknown

    apiClient.defaults.adapter = async (config) => {
      capturedUrl = config.url
      capturedMethod = config.method
      capturedAuth = config.headers.Authorization
      capturedBody = JSON.parse(String(config.data))
      return createResponse(config, 201, sampleBooking)
    }

    const booking = await createBooking(7, 2)

    expect(capturedMethod?.toLowerCase()).toBe('post')
    expect(capturedUrl).toBe('/api/events/7/book')
    expect(capturedAuth).toBe('Bearer customer-jwt-token')
    expect(capturedBody).toEqual({ tickets: 2 })
    expect(booking).toEqual(sampleBooking)
  })

  it('handles 401, 409, and 422 responses on createBooking cleanly', async () => {
    setAccessToken('expired-jwt')

    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        config,
        response: {
          status: 401,
          statusText: 'Unauthorized',
          headers: new AxiosHeaders(),
          config,
          data: { detail: 'Could not validate credentials.' },
        },
      })

    await expect(createBooking(7, 2)).rejects.toMatchObject({
      status: 401,
      isUnauthorized: true,
      message: 'Could not validate credentials.',
    })

    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        config,
        response: {
          status: 409,
          statusText: 'Conflict',
          headers: new AxiosHeaders(),
          config,
          data: { detail: 'Insufficient seats available.' },
        },
      })

    await expect(createBooking(7, 25)).rejects.toMatchObject({
      status: 409,
      message: 'Insufficient seats available.',
    })

    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        config,
        response: {
          status: 422,
          statusText: 'Unprocessable Entity',
          headers: new AxiosHeaders(),
          config,
          data: {
            detail: [
              {
                loc: ['body', 'tickets'],
                msg: 'Input should be greater than or equal to 1',
                type: 'greater_than_equal',
              },
            ],
          },
        },
      })

    await expect(createBooking(7, 0)).rejects.toMatchObject({
      status: 422,
      fieldErrors: { tickets: 'Input should be greater than or equal to 1' },
    })
  })
})
