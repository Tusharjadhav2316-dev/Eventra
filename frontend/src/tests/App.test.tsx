import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import vercelConfig from '../../vercel.json'
import App from '../App'
import { AuthContext, type AuthContextValue } from '../context/authContextValue'
import { MainLayout } from '../layouts/MainLayout'

describe('App & Navigation Shell', () => {
  it('renders the Eventra application shell, skip link, and authentication navigation links', () => {
    localStorage.clear()
    render(<App />)

    expect(
      screen.getByRole('link', { name: /skip to main content/i }),
    ).toHaveAttribute('href', '#main-content')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content')
    expect(
      screen.getByRole('heading', { name: /eventra/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('navigation', { name: /primary navigation/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /home/i })).toHaveAttribute(
      'aria-current',
      'page',
    )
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

  it('opens mobile navigation, supports Escape key dismissal, and closes on route navigation', async () => {
    const user = userEvent.setup()
    const authValue: AuthContextValue = {
      user: null,
      isAuthenticated: false,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    }

    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={['/']}>
          <MainLayout>
            <Routes>
              <Route path="/" element={<div>Home Route</div>} />
              <Route path="/login" element={<div>Login Route</div>} />
            </Routes>
          </MainLayout>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    const toggleBtn = screen.getByRole('button', { name: /open menu/i })
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')

    await user.click(toggleBtn)
    expect(
      screen.getByRole('navigation', { name: /mobile navigation/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /close menu/i })).toHaveAttribute(
      'aria-expanded',
      'true',
    )

    await user.keyboard('{Escape}')
    expect(
      screen.queryByRole('navigation', { name: /mobile navigation/i }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /open menu/i })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: /open menu/i }))
    const mobileNav = screen.getByRole('navigation', { name: /mobile navigation/i })
    const mobileLoginLink = mobileNav.querySelector('a[href="/login"]') as HTMLAnchorElement
    await user.click(mobileLoginLink)

    expect(screen.getByText('Login Route')).toBeInTheDocument()
    expect(
      screen.queryByRole('navigation', { name: /mobile navigation/i }),
    ).not.toBeInTheDocument()
  })

  it('defines Vercel SPA catch-all rewrite to /index.html covering all client routes', () => {
    expect(vercelConfig.rewrites).toEqual([
      { source: '/(.*)', destination: '/index.html' },
    ])
  })
})
