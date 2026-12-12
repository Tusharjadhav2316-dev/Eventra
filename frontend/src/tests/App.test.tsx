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

  it('shows Admin navigation link only for authenticated admins and invokes logout', async () => {
    const user = userEvent.setup()
    const logoutMock = vi.fn()
    const adminAuth: AuthContextValue = {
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

    const { rerender } = render(
      <AuthContext.Provider value={adminAuth}>
        <MemoryRouter>
          <MainLayout>
            <div>Dashboard Content</div>
          </MainLayout>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    expect(screen.getByText('Neha Admin')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^admin dashboard$/i })).toHaveAttribute(
      'href',
      '/admin',
    )
    expect(screen.getByRole('link', { name: /my bookings/i })).toHaveAttribute(
      'href',
      '/bookings',
    )
    expect(screen.queryByRole('link', { name: /login/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /logout/i }))
    expect(logoutMock).toHaveBeenCalledTimes(1)

    rerender(
      <AuthContext.Provider
        value={{
          ...adminAuth,
          user: {
            id: 3,
            name: 'Aarav Customer',
            email: 'aarav@example.com',
            role: 'customer',
            created_at: '2026-12-12T07:00:00Z',
          },
        }}
      >
        <MemoryRouter>
          <MainLayout>
            <div>Customer Content</div>
          </MainLayout>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    expect(screen.getByText('Aarav Customer')).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: /^admin dashboard$/i }),
    ).not.toBeInTheDocument()
  })
})
