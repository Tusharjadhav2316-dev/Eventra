import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { apiClient } from '../services/api'
import { searchEvents } from '../services/eventService'
import { clearAccessToken, setAccessToken } from '../services/tokenStorage'
import type { EventItem } from '../types/event'

const sampleEvents: EventItem[] = [
  {
    id: 1,
    event_code: 'EVT-2026-TECH-01',
    name: 'Craftsperson Engineering Summit',
    venue: 'Bengaluru Convention Center',
    category: 'Technology',
    event_datetime: '2027-01-20T14:30:00Z',
    ticket_price: '1499.00',
    available_seats: 150,
    created_at: '2026-12-12T07:10:00Z',
    updated_at: '2026-12-12T07:10:00Z',
  },
]

function okResponse(config: InternalAxiosRequestConfig, data: unknown) {
  return {
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }
}

describe('eventService', () => {
  const originalAdapter = apiClient.defaults.adapter

  beforeEach(() => {
    localStorage.clear()
    clearAccessToken()
  })

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter
  })

  it('calls GET /api/events/search without Authorization header for public browsing', async () => {
    setAccessToken('customer-token-should-not-be-sent')
    let capturedUrl: string | undefined
    let capturedAuth: unknown
    let capturedParams: unknown

    const adapter: AxiosAdapter = async (config) => {
      capturedUrl = config.url
      capturedAuth = config.headers.Authorization
      capturedParams = config.params
      return okResponse(config, sampleEvents)
    }
    apiClient.defaults.adapter = adapter

    const events = await searchEvents()

    expect(capturedUrl).toBe('/api/events/search')
    expect(capturedAuth).toBeUndefined()
    expect(capturedParams).toEqual({})
    expect(events).toEqual(sampleEvents)
    expect(events[0].ticket_price).toBe('1499.00')
  })

  it('forwards combined filters while omitting empty strings and preserving offset 0', async () => {
    let capturedParams: unknown

    apiClient.defaults.adapter = async (config) => {
      capturedParams = config.params
      return okResponse(config, sampleEvents)
    }

    await searchEvents({
      name: '  Summit  ',
      venue: '',
      category: 'Technology',
      start_date: '2027-01-01T00:00:00.000Z',
      end_date: '   ',
      min_price: '500',
      max_price: '2000.00',
      limit: 12,
      offset: 0,
    })

    expect(capturedParams).toEqual({
      name: 'Summit',
      category: 'Technology',
      start_date: '2027-01-01T00:00:00.000Z',
      min_price: '500',
      max_price: '2000.00',
      limit: 12,
      offset: 0,
    })
  })

  it('normalizes backend 422 validation errors and network failures', async () => {
    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        config,
        response: {
          status: 422,
          statusText: 'Unprocessable Entity',
          headers: new AxiosHeaders(),
          config,
          data: { detail: 'min_price cannot exceed max_price.' },
        },
      })

    await expect(searchEvents({ min_price: '2000', max_price: '500' })).rejects.toMatchObject({
      status: 422,
      message: 'min_price cannot exceed max_price.',
    })

    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        code: 'ERR_NETWORK',
        config,
      })

    await expect(searchEvents()).rejects.toMatchObject({
      isNetworkError: true,
      message: 'Unable to reach the server. Please check your connection and try again.',
    })
  })
})
