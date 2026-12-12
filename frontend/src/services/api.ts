import axios, { type InternalAxiosRequestConfig } from 'axios'
import { clearAccessToken, getAccessToken } from './tokenStorage'

export interface HealthStatus {
  status: string
  application: string
}

const DEFAULT_API_BASE_URL = 'http://localhost:8000'
const PUBLIC_NO_AUTH_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/health',
])

type UnauthorizedHandler = () => void

interface RetryGuardedConfig extends InternalAxiosRequestConfig {
  _handledUnauthorized?: boolean
}

let unauthorizedHandler: UnauthorizedHandler | null = null

export function resolveApiBaseUrl(rawUrl?: string): string {
  const trimmed = rawUrl?.trim()
  if (!trimmed) {
    return DEFAULT_API_BASE_URL
  }
  return trimmed.replace(/\/+$/, '')
}

export function registerUnauthorizedHandler(handler: UnauthorizedHandler): () => void {
  unauthorizedHandler = handler
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null
    }
  }
}

function normalizePath(url?: string): string {
  if (!url) {
    return ''
  }
  return url.split('?')[0] ?? ''
}

function isPublicEndpoint(config: InternalAxiosRequestConfig): boolean {
  const path = normalizePath(config.url)
  if (PUBLIC_NO_AUTH_PATHS.has(path)) {
    return true
  }
  const method = config.method?.toLowerCase() ?? 'get'
  if (
    method === 'get'
    && (path === '/api/events'
      || path === '/api/events/search'
      || /^\/api\/events\/\d+$/.test(path))
  ) {
    return true
  }
  return false
}

export const apiClient = axios.create({
  baseURL: resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
})

apiClient.interceptors.request.use((config) => {
  if (isPublicEndpoint(config)) {
    return config
  }

  const token = getAccessToken()
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const config = error.config as RetryGuardedConfig | undefined
      const path = normalizePath(config?.url)
      if (path !== '/api/auth/login' && !config?._handledUnauthorized) {
        if (config) {
          config._handledUnauthorized = true
        }
        clearAccessToken()
        unauthorizedHandler?.()
      }
    }
    return Promise.reject(error)
  },
)

export async function fetchHealthStatus(): Promise<HealthStatus> {
  const response = await apiClient.get<HealthStatus>('/api/health')
  return response.data
}
