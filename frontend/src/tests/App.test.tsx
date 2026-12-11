import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '../App'

describe('App', () => {
  it('renders the Eventra application shell and landing heading', () => {
    render(<App />)

    expect(
      screen.getByRole('heading', { name: /eventra/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('navigation', { name: /primary navigation/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /home/i })).toBeInTheDocument()
  })
})
