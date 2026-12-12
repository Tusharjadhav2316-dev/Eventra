import axios from 'axios'

export interface NormalizedApiError {
  status: number | null
  message: string
  fieldErrors: Record<string, string>
  isUnauthorized: boolean
  isNetworkError: boolean
}

export class ApiServiceError extends Error implements NormalizedApiError {
  status: number | null
  fieldErrors: Record<string, string>
  isUnauthorized: boolean
  isNetworkError: boolean

  constructor(normalized: NormalizedApiError) {
    super(normalized.message)
    this.name = 'ApiServiceError'
    this.status = normalized.status
    this.fieldErrors = normalized.fieldErrors
    this.isUnauthorized = normalized.isUnauthorized
    this.isNetworkError = normalized.isNetworkError
  }
}

interface ValidationIssue {
  loc?: unknown
  msg?: unknown
}

const DEFAULT_FALLBACK_MESSAGE = 'An unexpected error occurred. Please try again.'
const NETWORK_ERROR_MESSAGE =
  'Unable to reach the server. Please check your connection and try again.'
const TIMEOUT_ERROR_MESSAGE = 'Request timed out. Please try again.'
const SERVER_ERROR_MESSAGE = 'Something went wrong on the server. Please try again shortly.'

function cleanValidationMessage(raw: string): string {
  return raw.replace(/^Value error,\s*/i, '').trim()
}

function extractFieldName(loc: unknown): string | null {
  if (!Array.isArray(loc) || loc.length === 0) {
    return null
  }
  const stringSegments = loc.filter((item): item is string => typeof item === 'string')
  const meaningful = stringSegments.filter(
    (segment) => segment !== 'body' && segment !== 'query' && segment !== 'path',
  )
  const target = meaningful[meaningful.length - 1] ?? stringSegments[stringSegments.length - 1]
  return target ?? null
}

function parseValidationIssues(detail: unknown): {
  fieldErrors: Record<string, string>
  message: string
} | null {
  if (!Array.isArray(detail) || detail.length === 0) {
    return null
  }

  const fieldErrors: Record<string, string> = {}
  const messages: string[] = []

  for (const item of detail) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const issue = item as ValidationIssue
    if (typeof issue.msg !== 'string' || !issue.msg.trim()) {
      continue
    }
    const cleaned = cleanValidationMessage(issue.msg)
    const field = extractFieldName(issue.loc)
    if (field && !(field in fieldErrors)) {
      fieldErrors[field] = cleaned
    }
    if (!messages.includes(cleaned)) {
      messages.push(cleaned)
    }
  }

  if (messages.length === 0) {
    return null
  }

  return {
    fieldErrors,
    message: messages.join(' '),
  }
}

function statusFallbackMessage(status: number, fallbackMessage: string): string {
  if (status === 401) {
    return 'Your session has expired or credentials are invalid. Please sign in again.'
  }
  if (status === 403) {
    return 'You do not have permission to perform this action.'
  }
  if (status === 404) {
    return 'The requested resource was not found.'
  }
  return fallbackMessage
}

export function normalizeApiError(
  error: unknown,
  fallbackMessage: string = DEFAULT_FALLBACK_MESSAGE,
): NormalizedApiError {
  if (error instanceof ApiServiceError) {
    return {
      status: error.status,
      message: error.message,
      fieldErrors: error.fieldErrors,
      isUnauthorized: error.isUnauthorized,
      isNetworkError: error.isNetworkError,
    }
  }

  if (!axios.isAxiosError(error)) {
    return {
      status: null,
      message: fallbackMessage,
      fieldErrors: {},
      isUnauthorized: false,
      isNetworkError: false,
    }
  }

  if (!error.response) {
    return {
      status: null,
      message: error.code === 'ECONNABORTED' ? TIMEOUT_ERROR_MESSAGE : NETWORK_ERROR_MESSAGE,
      fieldErrors: {},
      isUnauthorized: false,
      isNetworkError: true,
    }
  }

  const { status, data } = error.response
  const isUnauthorized = status === 401

  if (status >= 500) {
    return {
      status,
      message: SERVER_ERROR_MESSAGE,
      fieldErrors: {},
      isUnauthorized: false,
      isNetworkError: false,
    }
  }

  if (data && typeof data === 'object' && 'detail' in data) {
    const detail = (data as { detail?: unknown }).detail
    if (typeof detail === 'string' && detail.trim()) {
      return {
        status,
        message: detail.trim(),
        fieldErrors: {},
        isUnauthorized,
        isNetworkError: false,
      }
    }

    const parsedIssues = parseValidationIssues(detail)
    if (parsedIssues) {
      return {
        status,
        message: parsedIssues.message,
        fieldErrors: parsedIssues.fieldErrors,
        isUnauthorized,
        isNetworkError: false,
      }
    }
  }

  return {
    status,
    message: statusFallbackMessage(status, fallbackMessage),
    fieldErrors: {},
    isUnauthorized,
    isNetworkError: false,
  }
}
