import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { apiClient } from '../services/api'
import { cancelBooking, getMyBookings } from '../services/bookingService'
import { clearAccessToken, setAccessToken } from '../services/tokenStorage'
import type { BookingHistoryItem, BookingResponse } from '../types/booking'

const sampleHistory: BookingHistoryItem[] = [
  {
    id: 12,
    user_id: 4,
    event_id: 7,
    tickets: 2,
    unit_price: '499.00',
    total_price: '998.00',
    booking_datetime: '2026-12-12T10:00:00Z',
    status: 'CONFIRMED',
    event: {
      id: 7,
      event_code: 'EVT-2027-TECH-07',
      name: 'Systems Engineering Summit',
      venue: 'Bengaluru Convention Center',
      category: 'Technology',
      event_datetime: '2027-04-15T10:00:00Z',
    },
  },
]

const cancelledBooking: BookingResponse = {
  id: 12,
  user_id: 4,
  event_id: 7,
  tickets: 2,
  unit_price: '499.00',
  total_price: '998.00',
  booking_datetime: '2026-12-12T10:00:00Z',
  status: 'CANCELLED',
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

describe('getMyBookings & cancelBooking services', () => {
  const originalAdapter = apiClient.defaults.adapter

  beforeEach(() => {
    localStorage.clear()
    clearAccessToken()
  })

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter
  })

  it('fetches authenticated GET /api/bookings/me with Bearer token and no user_id parameter', async () => {
    setAccessToken('customer-jwt-123')
    let capturedUrl: string | undefined
    let capturedAuth: unknown
    let capturedParams: unknown

    const adapter: AxiosAdapter = async (config) => {
      capturedUrl = config.url
      capturedAuth = config.headers.Authorization
      capturedParams = config.params
      return createResponse(config, 200, sampleHistory)
    }
    apiClient.defaults.adapter = adapter

    const history = await getMyBookings()

    expect(capturedUrl).toBe('/api/bookings/me')
    expect(capturedAuth).toBe('Bearer customer-jwt-123')
    expect(capturedParams).toBeUndefined()
    expect(history).toEqual(sampleHistory)
  })

  it('returns empty array when user has no bookings and handles 401/network errors', async () => {
    setAccessToken('customer-jwt-123')
    apiClient.defaults.adapter = async (config) => createResponse(config, 200, [])

    const empty = await getMyBookings()
    expect(empty).toEqual([])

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

    await expect(getMyBookings()).rejects.toMatchObject({
      status: 401,
      isUnauthorized: true,
    })

    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        code: 'ERR_NETWORK',
        config,
      })

    await expect(getMyBookings()).rejects.toMatchObject({
      isNetworkError: true,
    })
  })

  it('calls POST /api/bookings/{id}/cancel with Bearer token and returns CANCELLED booking', async () => {
    setAccessToken('customer-jwt-123')
    let capturedMethod: string | undefined
    let capturedUrl: string | undefined
    let capturedAuth: unknown
    let capturedData: unknown

    apiClient.defaults.adapter = async (config) => {
      capturedMethod = config.method
      capturedUrl = config.url
      capturedAuth = config.headers.Authorization
      capturedData = config.data
      return createResponse(config, 200, cancelledBooking)
    }

    const result = await cancelBooking(12)

    expect(capturedMethod?.toLowerCase()).toBe('post')
    expect(capturedUrl).toBe('/api/bookings/12/cancel')
    expect(capturedAuth).toBe('Bearer customer-jwt-123')
    expect(capturedData).toBeUndefined()
    expect(result).toEqual(cancelledBooking)
  })

  it('normalizes 403 ownership, 404 not found, 409 conflict, and network failure on cancelBooking', async () => {
    setAccessToken('customer-jwt-123')

    const cases: Array<[number, string]> = [
      [403, 'You are not authorized to cancel this booking.'],
      [404, 'Booking not found.'],
      [409, 'Booking is already cancelled.'],
      [409, 'Event has already started.'],
    ]

    for (const [status, detail] of cases) {
      apiClient.defaults.adapter = async (config) =>
        Promise.reject({
          isAxiosError: true,
          config,
          response: {
            status,
            statusText: 'Error',
            headers: new AxiosHeaders(),
            config,
            data: { detail },
          },
        })

      await expect(cancelBooking(12)).rejects.toMatchObject({
        status,
        message: detail,
      })
    }

    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        code: 'ECONNABORTED',
        config,
      })

    await expect(cancelBooking(12)).rejects.toMatchObject({
      isNetworkError: true,
    })
  })
})
