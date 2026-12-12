import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../context/authContextValue'
import { RegisterPage } from '../pages/RegisterPage'
import type { User } from '../types/auth'

const createdUser: User = {
  id: 5,
  name: 'Diya Patel',
  email: 'diya@example.com',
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

function LoginDestinationHarness() {
  const location = useLocation()
  const state = location.state as { message?: string } | null
  return (
    <div>
      <h1>Login Page</h1>
      <p>{state?.message ?? ''}</p>
    </div>
  )
}

function renderRegisterPage(authOverrides: Partial<AuthContextValue> = {}) {
  const registerMock = vi.fn().mockResolvedValue(createdUser)
  const value: AuthContextValue = {
    user: null,
    isAuthenticated: false,
    isLoading: false,
    login: vi.fn(),
    register: registerMock,
    logout: vi.fn(),
    ...authOverrides,
  }

  render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginDestinationHarness />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )

  return { registerMock }
}

describe('RegisterPage', () => {
  it('validates required inputs, password length, and confirmation mismatch client-side', async () => {
    const user = userEvent.setup()
    const { registerMock } = renderRegisterPage()

    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(screen.getByText(/full name is required/i)).toBeInTheDocument()
    expect(screen.getByText(/please enter a valid email address/i)).toBeInTheDocument()
    expect(
      screen.getByText(/password must be at least 8 non-blank characters/i),
    ).toBeInTheDocument()
    expect(registerMock).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText(/full name/i), 'Diya Patel')
    await user.type(screen.getByLabelText(/email/i), 'diya@example.com')
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPassword123!')
    await user.type(screen.getByLabelText(/confirm password/i), 'DifferentPassword!')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument()
    expect(registerMock).not.toHaveBeenCalled()
  })

  it('submits registration payload without role or confirmPassword and redirects to /login with notice', async () => {
    const user = userEvent.setup()
    const { registerMock } = renderRegisterPage()

    await user.type(screen.getByLabelText(/full name/i), '  Diya Patel  ')
    await user.type(screen.getByLabelText(/email/i), 'diya@example.com')
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPassword123!')
    await user.type(screen.getByLabelText(/confirm password/i), 'StrongPassword123!')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /login page/i })).toBeInTheDocument()
    })

    expect(registerMock).toHaveBeenCalledWith({
      name: 'Diya Patel',
      email: 'diya@example.com',
      password: 'StrongPassword123!',
    })
    expect(
      screen.getByText('Account created successfully. Please sign in.'),
    ).toBeInTheDocument()
  })

  it('renders backend 409 duplicate email error and disables submit while pending', async () => {
    const user = userEvent.setup()
    let rejectRegister!: (err: unknown) => void
    const pendingRegister = new Promise<User>((_, reject) => {
      rejectRegister = reject
    })
    const registerMock = vi.fn().mockReturnValueOnce(pendingRegister)

    renderRegisterPage({ register: registerMock })

    await user.type(screen.getByLabelText(/full name/i), 'Diya Patel')
    await user.type(screen.getByLabelText(/email/i), 'diya@example.com')
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPassword123!')
    await user.type(screen.getByLabelText(/confirm password/i), 'StrongPassword123!')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(screen.getByRole('button', { name: /creating account/i })).toBeDisabled()

    rejectRegister(createAxiosHttpError(409, 'Email is already registered.'))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Email is already registered.',
    )
  })

  it('does not expose any role selection field during public registration', () => {
    renderRegisterPage()
    expect(screen.queryByLabelText(/role/i)).not.toBeInTheDocument()
  })
})
