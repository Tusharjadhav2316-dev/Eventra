import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TicketQuantitySelector } from '../components/bookings/TicketQuantitySelector'
import {
  calculateBookingTotalDecimal,
  parseStrictPositiveInteger,
} from '../utils/bookingPricing'
import { formatPriceINR } from '../utils/formatters'

describe('Booking Decimal pricing & quantity helpers', () => {
  it('computes exact single and multiple ticket totals without float drift', () => {
    expect(calculateBookingTotalDecimal('499.00', 1)).toBe('499.00')
    expect(calculateBookingTotalDecimal('499.00', 2)).toBe('998.00')
    expect(calculateBookingTotalDecimal('19.99', 3)).toBe('59.97')
    expect(calculateBookingTotalDecimal('0.10', 3)).toBe('0.30')
    expect(formatPriceINR(calculateBookingTotalDecimal('499.00', 2))).toBe('₹998.00')
    expect(formatPriceINR(calculateBookingTotalDecimal('0.00', 4))).toBe('₹0.00')
  })

  it('rejects non-integers, zero, and negative values when parsing ticket quantities', () => {
    expect(parseStrictPositiveInteger('1')).toBe(1)
    expect(parseStrictPositiveInteger('4')).toBe(4)
    expect(parseStrictPositiveInteger('0')).toBeNull()
    expect(parseStrictPositiveInteger('-2')).toBeNull()
    expect(parseStrictPositiveInteger('1.5')).toBeNull()
    expect(parseStrictPositiveInteger('abc')).toBeNull()
    expect(parseStrictPositiveInteger('')).toBeNull()
  })
})

describe('TicketQuantitySelector', () => {
  it('increments, decrements, clamps to available seats, and disables at bounds', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    const { rerender } = render(
      <TicketQuantitySelector
        quantity={1}
        availableSeats={3}
        unitPrice="499.00"
        onChange={onChange}
      />,
    )

    const decreaseBtn = screen.getByRole('button', { name: /decrease ticket quantity/i })
    const increaseBtn = screen.getByRole('button', { name: /increase ticket quantity/i })

    expect(decreaseBtn).toBeDisabled()
    expect(increaseBtn).not.toBeDisabled()
    expect(screen.getByText('₹499.00', { selector: 'dd' })).toBeInTheDocument()

    await user.click(increaseBtn)
    expect(onChange).toHaveBeenCalledWith(2)

    rerender(
      <TicketQuantitySelector
        quantity={3}
        availableSeats={3}
        unitPrice="499.00"
        onChange={onChange}
      />,
    )

    expect(increaseBtn).toBeDisabled()
    expect(decreaseBtn).not.toBeDisabled()
    expect(screen.getByText('₹1,497.00')).toBeInTheDocument()

    await user.click(decreaseBtn)
    expect(onChange).toHaveBeenCalledWith(2)
  })

  it('shows unavailable notice and disables quantity controls when availableSeats is zero', () => {
    render(
      <TicketQuantitySelector
        quantity={1}
        availableSeats={0}
        unitPrice="499.00"
        onChange={vi.fn()}
      />,
    )

    expect(
      screen.getByRole('button', { name: /decrease ticket quantity/i }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: /increase ticket quantity/i }),
    ).toBeDisabled()
    expect(screen.getByLabelText(/number of tickets/i)).toBeDisabled()
    expect(
      screen.getByText(/no seats are currently available/i),
    ).toBeInTheDocument()
  })

  it('shows inline validation feedback for invalid manual input and avoids exceeding availableSeats', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(
      <TicketQuantitySelector
        quantity={1}
        availableSeats={5}
        unitPrice="250.00"
        onChange={onChange}
      />,
    )

    const input = screen.getByLabelText(/number of tickets/i)
    await user.clear(input)
    await user.type(input, '9')

    expect(screen.getByRole('alert')).toHaveTextContent(
      /enter a whole number between 1 and 5/i,
    )
    expect(onChange).not.toHaveBeenCalledWith(9)
  })
})
