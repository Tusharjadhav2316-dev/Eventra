import { describe, expect, it } from 'vitest'
import {
  formatEventDateTime,
  formatPriceINR,
  toEndOfDayIso,
  toStartOfDayIso,
} from '../utils/formatters'

describe('Event formatters', () => {
  it('formats Decimal string and integer INR prices without float drift', () => {
    expect(formatPriceINR('0.00')).toBe('₹0.00')
    expect(formatPriceINR('1499.00')).toBe('₹1,499.00')
    expect(formatPriceINR('150000.5')).toBe('₹1,50,000.50')
    expect(formatPriceINR('99999999999999.99')).toBe('₹9,99,99,99,99,99,999.99')
    expect(formatPriceINR('9007199254740993.01')).toBe('₹9,00,71,99,25,47,40,993.01')
    expect(formatPriceINR(250)).toBe('₹250.00')
  })

  it('handles invalid or missing prices safely', () => {
    expect(formatPriceINR('')).toBe('Price unavailable')
    expect(formatPriceINR('not-a-price')).toBe('Price unavailable')
    expect(formatPriceINR(-10)).toBe('Price unavailable')
  })

  it('formats valid ISO-8601 event datetimes in a readable representation', () => {
    const formatted = formatEventDateTime('2027-01-20T14:30:00Z')
    expect(formatted).toContain('2027')
    expect(formatted).not.toBe('Date unavailable')
  })

  it('returns safe fallback for invalid or empty dates', () => {
    expect(formatEventDateTime('')).toBe('Date unavailable')
    expect(formatEventDateTime('invalid-date')).toBe('Date unavailable')
  })

  it('converts YYYY-MM-DD inputs into timezone-aware ISO-8601 range bounds', () => {
    const start = toStartOfDayIso('2027-01-20')
    const end = toEndOfDayIso('2027-01-20')

    expect(start).toMatch(/Z$/)
    expect(end).toMatch(/Z$/)
    expect(new Date(start!).getTime()).toBeLessThan(new Date(end!).getTime())
    expect(toStartOfDayIso('')).toBeUndefined()
    expect(toEndOfDayIso('bad')).toBeUndefined()
  })
})
