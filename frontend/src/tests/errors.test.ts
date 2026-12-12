import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'
import { normalizeApiError } from '../utils/errors'

function createAxiosError(status: number, data: unknown): AxiosError {
  const headers = new AxiosHeaders()
  return new AxiosError(
    `Request failed with status code ${status}`,
    'ERR_BAD_REQUEST',
    { headers },
    undefined,
    {
      status,
      statusText: 'Error',
      headers,
      config: { headers },
      data,
    },
  )
}

describe('normalizeApiError', () => {
  it('extracts FastAPI string detail and marks 401 unauthorized state', () => {
    const error = createAxiosError(401, { detail: 'Invalid email or password.' })

    const result = normalizeApiError(error)

    expect(result).toEqual({
      status: 401,
      message: 'Invalid email or password.',
      fieldErrors: {},
      isUnauthorized: true,
      isNetworkError: false,
    })
  })

  it('extracts Pydantic 422 validation arrays into fieldErrors and clean summary message', () => {
    const error = createAxiosError(422, {
      detail: [
        {
          loc: ['body', 'email'],
          msg: 'value is not a valid email address: An email address must have an @-sign.',
          type: 'value_error',
        },
        {
          loc: ['body', 'password'],
          msg: 'Value error, Password must not be blank.',
          type: 'value_error',
        },
      ],
    })

    const result = normalizeApiError(error)

    expect(result.status).toBe(422)
    expect(result.isUnauthorized).toBe(false)
    expect(result.isNetworkError).toBe(false)
    expect(result.fieldErrors).toEqual({
      email: 'value is not a valid email address: An email address must have an @-sign.',
      password: 'Password must not be blank.',
    })
    expect(result.message).toContain('Password must not be blank.')
  })

  it('handles network failures without response payload gracefully', () => {
    const headers = new AxiosHeaders()
    const error = new AxiosError('Network Error', 'ERR_NETWORK', { headers })

    const result = normalizeApiError(error)

    expect(result).toEqual({
      status: null,
      message: 'Unable to reach the server. Please check your connection and try again.',
      fieldErrors: {},
      isUnauthorized: false,
      isNetworkError: true,
    })
  })

  it('hides internal server errors on 5xx responses', () => {
    const error = createAxiosError(500, {
      detail: 'sqlalchemy.exc.OperationalError: password authentication failed',
    })

    const result = normalizeApiError(error)

    expect(result.status).toBe(500)
    expect(result.message).toBe(
      'Something went wrong on the server. Please try again shortly.',
    )
    expect(result.message).not.toContain('sqlalchemy')
  })

  it('falls back safely on unexpected response shapes and non-Axios errors', () => {
    const malformedAxios = createAxiosError(400, { unexpected: ['raw', 123] })
    const runtimeError = new Error('Sensitive stack internal error')

    expect(normalizeApiError(malformedAxios).message).toBe(
      'An unexpected error occurred. Please try again.',
    )
    expect(normalizeApiError(runtimeError).message).toBe(
      'An unexpected error occurred. Please try again.',
    )
    expect(normalizeApiError(runtimeError).isNetworkError).toBe(false)
  })
})
