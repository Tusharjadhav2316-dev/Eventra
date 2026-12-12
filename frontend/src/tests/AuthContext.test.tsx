import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthContext'
import { useAuth } from '../hooks/useAuth'
import * as apiModule from '../services/api'
import * as authService from '../services/authService'
import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
} from '../services/tokenStorage'
import type { User } from '../types/auth'

const customerUser: User = {
  id: 1,
  name: 'Aarav Sharma',
  email: 'aarav@example.com',
  role: 'customer',
  created_at: '2026-12-12T07:00:00Z',
}

const adminUser: User = {
  id: 2,
  name: 'Neha Admin',
  email: 'neha.admin@example.com',
  role: 'admin',
  created_at: '2026-12-12T07:00:00Z',
}

function AuthConsumerHarness() {
  const { user, isAuthenticated, isLoading, login, register, logout } = useAuth()

  return (
    <div>
      <div data-testid="loading">{String(isLoading)}</div>
      <div data-testid="authenticated">{String(isAuthenticated)}</div>
      <div data-testid="user-email">{user ? user.email : 'none'}</div>
      <div data-testid="user-role">{user ? user.role : 'none'}</div>
      <button
        type="button"
        onClick={() => {
          void login({
            email: 'aarav@example.com',
            password: 'StrongPassword123!',
          }).catch(() => undefined)
        }}
      >
        Trigger Login
      </button>
      <button
        type="button"
        onClick={() => {
          void register({
            name: 'Diya',
            email: 'diya@example.com',
            password: 'StrongPassword123!',
          }).catch(() => undefined)
        }}
      >
        Trigger Register
      </button>
      <button type="button" onClick={logout}>
        Trigger Logout
      </button>
    </div>
  )
}

describe('AuthContext', () => {
  beforeEach(() => {
    localStorage.clear()
    clearAccessToken()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('resolves immediately as unauthenticated when no stored token exists', async () => {
    const fetchSpy = vi.spyOn(authService, 'fetchCurrentUser')

    render(
      <AuthProvider>
        <AuthConsumerHarness />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false')
    })

    expect(screen.getByTestId('authenticated')).toHaveTextContent('false')
    expect(screen.getByTestId('user-email')).toHaveTextContent('none')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('restores session on startup from GET /api/auth/me and shows loading while pending', async () => {
    setAccessToken('stored-valid-jwt')
    let resolveUser!: (user: User) => void
    const pendingUser = new Promise<User>((resolve) => {
      resolveUser = resolve
    })
    vi.spyOn(authService, 'fetchCurrentUser').mockReturnValueOnce(pendingUser)

    render(
      <AuthProvider>
        <AuthConsumerHarness />
      </AuthProvider>,
    )

    expect(screen.getByTestId('loading')).toHaveTextContent('true')
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false')

    resolveUser(adminUser)

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false')
    })

    expect(screen.getByTestId('authenticated')).toHaveTextContent('true')
    expect(screen.getByTestId('user-email')).toHaveTextContent('neha.admin@example.com')
    expect(screen.getByTestId('user-role')).toHaveTextContent('admin')
  })

  it('clears expired or deleted-user token cleanly on startup restoration failure', async () => {
    setAccessToken('expired-or-deleted-jwt')
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValueOnce(
      new Error('401 Unauthorized'),
    )

    render(
      <AuthProvider>
        <AuthConsumerHarness />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false')
    })

    expect(screen.getByTestId('authenticated')).toHaveTextContent('false')
    expect(screen.getByTestId('user-email')).toHaveTextContent('none')
    expect(getAccessToken()).toBeNull()
  })

  it('stores token, fetches backend profile on login, and supports logout', async () => {
    const user = userEvent.setup()
    vi.spyOn(authService, 'loginUser').mockResolvedValueOnce({
      access_token: 'jwt-abc',
      token_type: 'bearer',
    })
    vi.spyOn(authService, 'fetchCurrentUser').mockResolvedValueOnce(customerUser)

    render(
      <AuthProvider>
        <AuthConsumerHarness />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false')
    })

    await user.click(screen.getByRole('button', { name: 'Trigger Login' }))

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('true')
    })

    expect(getAccessToken()).toBe('jwt-abc')
    expect(screen.getByTestId('user-role')).toHaveTextContent('customer')

    await user.click(screen.getByRole('button', { name: 'Trigger Logout' }))

    expect(screen.getByTestId('authenticated')).toHaveTextContent('false')
    expect(screen.getByTestId('user-email')).toHaveTextContent('none')
    expect(getAccessToken()).toBeNull()
  })

  it('does not persist token or authenticate on failed login or during registration', async () => {
    const user = userEvent.setup()
    vi.spyOn(authService, 'loginUser').mockRejectedValueOnce(new Error('Invalid'))
    const registerSpy = vi.spyOn(authService, 'registerUser').mockResolvedValueOnce({
      ...customerUser,
      id: 3,
      name: 'Diya',
      email: 'diya@example.com',
    })

    render(
      <AuthProvider>
        <AuthConsumerHarness />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false')
    })

    await user.click(screen.getByRole('button', { name: 'Trigger Login' }))
    expect(getAccessToken()).toBeNull()
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false')

    await user.click(screen.getByRole('button', { name: 'Trigger Register' }))

    await waitFor(() => {
      expect(registerSpy).toHaveBeenCalledTimes(1)
    })
    expect(getAccessToken()).toBeNull()
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false')
  })

  it('clears user state when global unauthorized handler fires mid-session', async () => {
    setAccessToken('active-jwt')
    let registeredCallback: (() => void) | undefined
    vi.spyOn(apiModule, 'registerUnauthorizedHandler').mockImplementation((cb) => {
      registeredCallback = cb
      return () => undefined
    })
    vi.spyOn(authService, 'fetchCurrentUser').mockResolvedValueOnce(customerUser)

    render(
      <AuthProvider>
        <AuthConsumerHarness />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('true')
    })

    act(() => {
      registeredCallback?.()
    })

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('false')
    })
  })
})
