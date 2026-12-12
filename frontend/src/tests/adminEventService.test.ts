import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { apiClient } from '../services/api'
import {
  addEventSeats,
  createEvent,
  deleteEvent,
  getAdminEvents,
  updateEvent,
} from '../services/eventService'
import { clearAccessToken, setAccessToken } from '../services/tokenStorage'
import type { EventItem, EventWritePayload } from '../types/event'

const sampleEvent: EventItem = {
  id: 15,
  event_code: 'EVT-2027-CONF-15',
  name: 'Craftsperson Summit',
  venue: 'Bengaluru Convention Center',
  category: 'Conference',
  event_datetime: '2027-05-10T10:00:00Z',
  ticket_price: '1499.00',
  available_seats: 100,
  created_at: '2026-12-12T08:00:00Z',
  updated_at: '2026-12-12T08:00:00Z',
}

const samplePayload: EventWritePayload = {
  event_code: 'EVT-2027-CONF-15',
  name: 'Craftsperson Summit',
  venue: 'Bengaluru Convention Center',
  category: 'Conference',
  event_datetime: '2027-05-10T10:00:00.000Z',
  ticket_price: '1499.00',
  available_seats: 100,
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

describe('Admin event management services', () => {
  const originalAdapter = apiClient.defaults.adapter

  beforeEach(() => {
    localStorage.clear()
    clearAccessToken()
    setAccessToken('admin-jwt-token')
  })

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter
  })

  it('fetches upcoming admin events via GET /api/events with limit and offset', async () => {
    let capturedUrl: string | undefined
    let capturedParams: unknown

    const adapter: AxiosAdapter = async (config) => {
      capturedUrl = config.url
      capturedParams = config.params
      return createResponse(config, 200, [sampleEvent])
    }
    apiClient.defaults.adapter = adapter

    const result = await getAdminEvents({ limit: 50, offset: 0 })

    expect(capturedUrl).toBe('/api/events')
    expect(capturedParams).toEqual({ limit: 50, offset: 0 })
    expect(result).toEqual([sampleEvent])
  })

  it('creates an event via POST /api/events with Bearer token and exact payload', async () => {
    let capturedMethod: string | undefined
    let capturedUrl: string | undefined
    let capturedAuth: unknown
    let capturedBody: unknown

    apiClient.defaults.adapter = async (config) => {
      capturedMethod = config.method
      capturedUrl = config.url
      capturedAuth = config.headers.Authorization
      capturedBody = JSON.parse(String(config.data))
      return createResponse(config, 201, sampleEvent)
    }

    const created = await createEvent(samplePayload)

    expect(capturedMethod?.toLowerCase()).toBe('post')
    expect(capturedUrl).toBe('/api/events')
    expect(capturedAuth).toBe('Bearer admin-jwt-token')
    expect(capturedBody).toEqual(samplePayload)
    expect(created).toEqual(sampleEvent)
  })

  it('updates an event via PUT /api/events/{id} with Bearer token and full replacement payload', async () => {
    let capturedMethod: string | undefined
    let capturedUrl: string | undefined
    let capturedAuth: unknown
    let capturedBody: unknown

    apiClient.defaults.adapter = async (config) => {
      capturedMethod = config.method
      capturedUrl = config.url
      capturedAuth = config.headers.Authorization
      capturedBody = JSON.parse(String(config.data))
      return createResponse(config, 200, { ...sampleEvent, name: 'Updated Summit' })
    }

    const updated = await updateEvent(15, { ...samplePayload, name: 'Updated Summit' })

    expect(capturedMethod?.toLowerCase()).toBe('put')
    expect(capturedUrl).toBe('/api/events/15')
    expect(capturedAuth).toBe('Bearer admin-jwt-token')
    expect(capturedBody).toEqual({ ...samplePayload, name: 'Updated Summit' })
    expect(updated.name).toBe('Updated Summit')
  })

  it('adds seats via POST /api/events/{id}/seats sending { seats_to_add }', async () => {
    let capturedMethod: string | undefined
    let capturedUrl: string | undefined
    let capturedAuth: unknown
    let capturedBody: unknown

    apiClient.defaults.adapter = async (config) => {
      capturedMethod = config.method
      capturedUrl = config.url
      capturedAuth = config.headers.Authorization
      capturedBody = JSON.parse(String(config.data))
      return createResponse(config, 200, { ...sampleEvent, available_seats: 150 })
    }

    const updated = await addEventSeats(15, 50)

    expect(capturedMethod?.toLowerCase()).toBe('post')
    expect(capturedUrl).toBe('/api/events/15/seats')
    expect(capturedAuth).toBe('Bearer admin-jwt-token')
    expect(capturedBody).toEqual({ seats_to_add: 50 })
    expect(updated.available_seats).toBe(150)
  })

  it('deletes an event via DELETE /api/events/{id} with Bearer token', async () => {
    let capturedMethod: string | undefined
    let capturedUrl: string | undefined
    let capturedAuth: unknown

    apiClient.defaults.adapter = async (config) => {
      capturedMethod = config.method
      capturedUrl = config.url
      capturedAuth = config.headers.Authorization
      return createResponse(config, 204, null)
    }

    await expect(deleteEvent(15)).resolves.toBeUndefined()

    expect(capturedMethod?.toLowerCase()).toBe('delete')
    expect(capturedUrl).toBe('/api/events/15')
    expect(capturedAuth).toBe('Bearer admin-jwt-token')
  })

  it('normalizes 401, 403, 404, 409, 422, and network failures on admin mutations', async () => {
    const errorCases: Array<[number, unknown]> = [
      [401, { detail: 'Could not validate credentials.' }],
      [403, { detail: 'Admin privileges required.' }],
      [404, { detail: 'Event not found.' }],
      [409, { detail: 'Cannot delete event with existing booking history.' }],
      [
        422,
        {
          detail: [
            {
              loc: ['body', 'event_code'],
              msg: 'String should have at least 1 character',
              type: 'string_too_short',
            },
          ],
        },
      ],
    ]

    for (const [status, data] of errorCases) {
      apiClient.defaults.adapter = async (config) =>
        Promise.reject({
          isAxiosError: true,
          config,
          response: {
            status,
            statusText: 'Error',
            headers: new AxiosHeaders(),
            config,
            data,
          },
        })

      await expect(deleteEvent(15)).rejects.toMatchObject({ status })
    }

    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        code: 'ERR_NETWORK',
        config,
      })

    await expect(createEvent(samplePayload)).rejects.toMatchObject({
      isNetworkError: true,
    })
  })
})
