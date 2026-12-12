import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  apiClient,
  registerUnauthorizedHandler,
  resolveApiBaseUrl,
} from '../services/api'
import { fetchCurrentUser, loginUser, registerUser } from '../services/authService'
import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
} from '../services/tokenStorage'

function createAdapterResponse(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
) {
  return {
    data,
    status,
    statusText: status >= 400 ? 'Error' : 'OK',
    headers: {},
    config,
  }
}

describe('Authenticated Axios client & authService', () => {
  const originalAdapter = apiClient.defaults.adapter
  let unregisterUnauthorized: (() => void) | undefined

  beforeEach(() => {
    localStorage.clear()
    clearAccessToken()
  })

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter
    unregisterUnauthorized?.()
    unregisterUnauthorized = undefined
    vi.restoreAllMocks()
  })

  it('uses VITE_API_BASE_URL or falls back to http://localhost:8000', () => {
    expect(resolveApiBaseUrl('')).toBe('http://localhost:8000')
    expect(resolveApiBaseUrl(undefined)).toBe('http://localhost:8000')
    expect(resolveApiBaseUrl('https://api.eventra.example/')).toBe(
      'https://api.eventra.example',
    )
    expect(apiClient.defaults.baseURL).toBeTruthy()
  })

  it('attaches Bearer token for protected endpoints when token exists', async () => {
    setAccessToken('valid-jwt-token')
    let capturedAuthHeader: unknown

    const mockAdapter: AxiosAdapter = async (config) => {
      capturedAuthHeader = config.headers.Authorization
      return createAdapterResponse(config, 200, {
        id: 1,
        name: 'Aarav',
        email: 'aarav@example.com',
        role: 'customer',
        created_at: '2026-12-12T07:00:00Z',
      })
    }
    apiClient.defaults.adapter = mockAdapter

    const user = await fetchCurrentUser()

    expect(capturedAuthHeader).toBe('Bearer valid-jwt-token')
    expect(user.email).toBe('aarav@example.com')
  })

  it('does not attach Authorization header when token is absent or calling public auth endpoints', async () => {
    const capturedHeaders: Array<unknown> = []

    const mockAdapter: AxiosAdapter = async (config) => {
      capturedHeaders.push({
        url: config.url,
        auth: config.headers.Authorization,
      })
      if (config.url === '/api/auth/login') {
        return createAdapterResponse(config, 200, {
          access_token: 'fresh-jwt',
          token_type: 'bearer',
        })
      }
      return createAdapterResponse(config, 200, [])
    }
    apiClient.defaults.adapter = mockAdapter

    await apiClient.get('/api/bookings/me')
    setAccessToken('stale-token')
    await loginUser({ email: 'aarav@example.com', password: 'StrongPassword123!' })

    expect(capturedHeaders).toEqual([
      { url: '/api/bookings/me', auth: undefined },
      { url: '/api/auth/login', auth: undefined },
    ])
  })

  it('clears stored token and triggers unauthorized handler once on protected 401 without recursion', async () => {
    setAccessToken('expired-token')
    const onUnauthorized = vi.fn()
    unregisterUnauthorized = registerUnauthorizedHandler(onUnauthorized)

    let requestCount = 0
    const mockAdapter: AxiosAdapter = async (config) => {
      requestCount += 1
      return Promise.reject({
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
    }
    apiClient.defaults.adapter = mockAdapter

    await expect(fetchCurrentUser()).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(requestCount).toBe(1)
    expect(getAccessToken()).toBeNull()
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('does not trigger unauthorized session handler on login 401 failure', async () => {
    const onUnauthorized = vi.fn()
    unregisterUnauthorized = registerUnauthorizedHandler(onUnauthorized)

    apiClient.defaults.adapter = async (config) =>
      Promise.reject({
        isAxiosError: true,
        config,
        response: {
          status: 401,
          statusText: 'Unauthorized',
          headers: new AxiosHeaders(),
          config,
          data: { detail: 'Invalid email or password.' },
        },
      })

    await expect(
      loginUser({ email: 'aarav@example.com', password: 'WrongPassword!' }),
    ).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(onUnauthorized).not.toHaveBeenCalled()
  })

  it('calls POST /api/auth/register without Bearer header and returns created user', async () => {
    setAccessToken('existing-token')
    let capturedAuth: unknown
    let capturedUrl: string | undefined

    apiClient.defaults.adapter = async (config) => {
      capturedAuth = config.headers.Authorization
      capturedUrl = config.url
      return createAdapterResponse(config, 201, {
        id: 2,
        name: 'Diya',
        email: 'diya@example.com',
        role: 'customer',
        created_at: '2026-12-12T07:00:00Z',
      })
    }

    const created = await registerUser({
      name: 'Diya',
      email: 'diya@example.com',
      password: 'StrongPassword123!',
    })

    expect(capturedUrl).toBe('/api/auth/register')
    expect(capturedAuth).toBeUndefined()
    expect(created.role).toBe('customer')
  })
})
