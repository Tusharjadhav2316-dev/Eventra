import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import { AuthContext, type AuthContextValue } from '../context/authContextValue'
import { MainLayout } from '../layouts/MainLayout'

describe('App & Navigation Shell', () => {
  it('renders the Eventra application shell and authentication navigation links', () => {
    localStorage.clear()
    render(<App />)

    expect(
      screen.getByRole('heading', { name: /eventra/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('navigation', { name: /primary navigation/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /home/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /login/i })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: /register/i })).toHaveAttribute('href', '/register')
  })

  it('renders authenticated user details and invokes logout from navbar', async () => {
    const user = userEvent.setup()
    const logoutMock = vi.fn()
    const authValue: AuthContextValue = {
      user: {
        id: 2,
        name: 'Neha Admin',
        email: 'neha@example.com',
        role: 'admin',
        created_at: '2026-12-12T07:00:00Z',
      },
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: logoutMock,
    }

    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <MainLayout>
            <div>Dashboard Content</div>
          </MainLayout>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    expect(screen.getByText('Neha Admin')).toBeInTheDocument()
    expect(screen.getByText(/^admin$/i)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /login/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /logout/i }))
    expect(logoutMock).toHaveBeenCalledTimes(1)
  })
})
