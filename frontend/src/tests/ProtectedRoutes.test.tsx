import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AdminRoute } from '../components/AdminRoute'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { AuthContext, type AuthContextValue } from '../context/authContextValue'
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
  email: 'admin@example.com',
  role: 'admin',
  created_at: '2026-12-12T07:00:00Z',
}

function LoginSpyPage() {
  const location = useLocation()
  const state = location.state as { from?: { pathname?: string } } | null
  return (
    <div>
      <h1>Login Route</h1>
      <span data-testid="redirect-origin">{state?.from?.pathname ?? 'none'}</span>
    </div>
  )
}

function renderWithAuth(
  authOverrides: Partial<AuthContextValue>,
  initialRoute: string,
) {
  const value: AuthContextValue = {
    user: null,
    isAuthenticated: false,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    ...authOverrides,
  }

  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <Routes>
          <Route path="/" element={<div>Home Page</div>} />
          <Route path="/login" element={<LoginSpyPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/bookings" element={<div>My Bookings Secret View</div>} />
          </Route>
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<div>Admin Console View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('ProtectedRoute & AdminRoute', () => {
  it('displays loading indicator and prevents protected content flash while auth restores', () => {
    renderWithAuth({ isLoading: true, isAuthenticated: false, user: null }, '/bookings')

    expect(screen.getByRole('status')).toHaveTextContent(/checking session/i)
    expect(screen.queryByText('My Bookings Secret View')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /login route/i })).not.toBeInTheDocument()
  })

  it('redirects unauthenticated visitors from ProtectedRoute to /login preserving destination', () => {
    renderWithAuth({ isLoading: false, isAuthenticated: false, user: null }, '/bookings')

    expect(screen.getByRole('heading', { name: /login route/i })).toBeInTheDocument()
    expect(screen.getByTestId('redirect-origin')).toHaveTextContent('/bookings')
    expect(screen.queryByText('My Bookings Secret View')).not.toBeInTheDocument()
  })

  it('renders protected child route for authenticated customer', () => {
    renderWithAuth(
      { isLoading: false, isAuthenticated: true, user: customerUser },
      '/bookings',
    )

    expect(screen.getByText('My Bookings Secret View')).toBeInTheDocument()
  })

  it('redirects unauthenticated visitors from AdminRoute to /login preserving destination', () => {
    renderWithAuth({ isLoading: false, isAuthenticated: false, user: null }, '/admin')

    expect(screen.getByRole('heading', { name: /login route/i })).toBeInTheDocument()
    expect(screen.getByTestId('redirect-origin')).toHaveTextContent('/admin')
    expect(screen.queryByText('Admin Console View')).not.toBeInTheDocument()
  })

  it('denies authenticated customer access to AdminRoute with an access denied message', () => {
    renderWithAuth(
      { isLoading: false, isAuthenticated: true, user: customerUser },
      '/admin',
    )

    expect(screen.getByRole('alert')).toHaveTextContent(/access denied/i)
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/')
    expect(screen.queryByText('Admin Console View')).not.toBeInTheDocument()
  })

  it('renders admin child route when user role from backend is admin', () => {
    renderWithAuth(
      { isLoading: false, isAuthenticated: true, user: adminUser },
      '/admin',
    )

    expect(screen.getByText('Admin Console View')).toBeInTheDocument()
  })
})
