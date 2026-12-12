import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../context/authContextValue'
import { LoginPage } from '../pages/LoginPage'
import type { User } from '../types/auth'

const customerUser: User = {
  id: 1,
  name: 'Aarav Sharma',
  email: 'aarav@example.com',
  role: 'customer',
  created_at: '2026-12-12T07:00:00Z',
}

function createAxiosHttpError(status: number, detail: unknown): AxiosError {
  const headers = new AxiosHeaders()
  return new AxiosError(
    `HTTP ${status}`,
    'ERR_BAD_RESPONSE',
    { headers },
    undefined,
    {
      status,
      statusText: 'Error',
      headers,
      config: { headers },
      data: { detail },
    },
  )
}

function renderLoginPage(
  authOverrides: Partial<AuthContextValue> = {},
  initialEntry: string | { pathname: string; state?: unknown } = '/login',
) {
  const loginMock = vi.fn().mockResolvedValue(customerUser)
  const value: AuthContextValue = {
    user: null,
    isAuthenticated: false,
    isLoading: false,
    login: loginMock,
    register: vi.fn(),
    logout: vi.fn(),
    ...authOverrides,
  }

  render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/" element={<div>Landing Home</div>} />
          <Route path="/bookings" element={<div>Origin Bookings</div>} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<div>Register Route</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )

  return { loginMock }
}

describe('LoginPage', () => {
  it('validates required fields and email format before calling login', async () => {
    const user = userEvent.setup()
    const { loginMock } = renderLoginPage()

    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(screen.getByText(/please enter a valid email address/i)).toBeInTheDocument()
    expect(screen.getByText(/password is required/i)).toBeInTheDocument()
    expect(loginMock).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText(/email/i), 'not-an-email')
    await user.type(screen.getByLabelText(/password/i), 'StrongPassword123!')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(screen.getByText(/please enter a valid email address/i)).toBeInTheDocument()
    expect(loginMock).not.toHaveBeenCalled()
  })

  it('displays post-registration confirmation banner passed in router state', () => {
    renderLoginPage(
      {},
      {
        pathname: '/login',
        state: { message: 'Account created successfully. Please sign in.' },
      },
    )

    expect(screen.getByRole('status')).toHaveTextContent(
      'Account created successfully. Please sign in.',
    )
  })

  it('disables submit button while authenticating and redirects to preserved origin on success', async () => {
    const user = userEvent.setup()
    let resolveLogin!: (user: User) => void
    const pendingLogin = new Promise<User>((resolve) => {
      resolveLogin = resolve
    })
    const loginMock = vi.fn().mockReturnValueOnce(pendingLogin)

    renderLoginPage(
      { login: loginMock },
      { pathname: '/login', state: { from: { pathname: '/bookings' } } },
    )

    await user.type(screen.getByLabelText(/email/i), 'aarav@example.com')
    await user.type(screen.getByLabelText(/password/i), 'StrongPassword123!')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(loginMock).toHaveBeenCalledWith({
      email: 'aarav@example.com',
      password: 'StrongPassword123!',
    })
    const pendingBtn = screen.getByRole('button', { name: /signing in/i })
    expect(pendingBtn).toBeDisabled()

    resolveLogin(customerUser)

    await waitFor(() => {
      expect(screen.getByText('Origin Bookings')).toBeInTheDocument()
    })
  })

  it('renders backend 401 authentication failure safely', async () => {
    const user = userEvent.setup()
    const loginMock = vi
      .fn()
      .mockRejectedValueOnce(createAxiosHttpError(401, 'Invalid email or password.'))

    renderLoginPage({ login: loginMock })

    await user.type(screen.getByLabelText(/email/i), 'aarav@example.com')
    await user.type(screen.getByLabelText(/password/i), 'WrongPass!')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid email or password.',
    )
  })
})
