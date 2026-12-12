const DECIMAL_PATTERN = /^(\d+)(?:\.(\d+))?$/
const POSITIVE_INT_PATTERN = /^[1-9]\d*$/

export function parseStrictPositiveInteger(raw: string): number | null {
  const trimmed = raw.trim()
  if (!POSITIVE_INT_PATTERN.test(trimmed)) {
    return null
  }
  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return null
  }
  return parsed
}

export function calculateBookingTotalDecimal(
  unitPrice: string | number,
  tickets: number,
): string {
  if (!Number.isSafeInteger(tickets) || tickets < 1) {
    return ''
  }

  const normalizedPrice = typeof unitPrice === 'number'
    ? (Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice.toFixed(2) : '')
    : unitPrice.trim()

  const match = DECIMAL_PATTERN.exec(normalizedPrice)
  if (!match) {
    return ''
  }

  const wholePart = match[1]
  const fractionPart = `${match[2] ?? ''}00`.slice(0, 2)
  const unitMinorUnits = BigInt(wholePart) * 100n + BigInt(fractionPart)
  const totalMinorUnits = unitMinorUnits * BigInt(tickets)

  const totalWhole = (totalMinorUnits / 100n).toString()
  const totalFraction = (totalMinorUnits % 100n).toString().padStart(2, '0')
  return `${totalWhole}.${totalFraction}`
}
