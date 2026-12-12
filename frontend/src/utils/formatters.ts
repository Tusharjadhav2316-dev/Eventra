const DECIMAL_PRICE_PATTERN = /^\d+(?:\.(\d+))?$/
const DATE_INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const INR_GROUPING_FORMATTER = new Intl.NumberFormat('en-IN')
const EVENT_DATETIME_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

export function formatPriceINR(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return 'Price unavailable'
  }

  const normalized = typeof value === 'number'
    ? (Number.isFinite(value) && value >= 0 ? value.toFixed(2) : '')
    : value.trim()

  if (!normalized || !DECIMAL_PRICE_PATTERN.test(normalized)) {
    return 'Price unavailable'
  }

  const [wholeRaw, fractionRaw = ''] = normalized.split('.')
  const wholeFormatted = INR_GROUPING_FORMATTER.format(BigInt(wholeRaw))
  const fractionNormalized = `${fractionRaw}00`.slice(0, 2)

  return `₹${wholeFormatted}.${fractionNormalized}`
}

export function formatEventDateTime(isoString: string | null | undefined): string {
  if (!isoString || !isoString.trim()) {
    return 'Date unavailable'
  }

  const parsed = new Date(isoString)
  if (Number.isNaN(parsed.getTime())) {
    return 'Date unavailable'
  }

  return EVENT_DATETIME_FORMATTER.format(parsed)
}

function parseDateInputParts(dateInput: string): [number, number, number] | null {
  const match = DATE_INPUT_PATTERN.exec(dateInput.trim())
  if (!match) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const check = new Date(year, month - 1, day)
  if (
    check.getFullYear() !== year
    || check.getMonth() !== month - 1
    || check.getDate() !== day
  ) {
    return null
  }
  return [year, month, day]
}

export function toStartOfDayIso(dateInput: string): string | undefined {
  const parts = parseDateInputParts(dateInput)
  if (!parts) {
    return undefined
  }
  const [year, month, day] = parts
  return new Date(year, month - 1, day, 0, 0, 0, 0).toISOString()
}

export function toEndOfDayIso(dateInput: string): string | undefined {
  const parts = parseDateInputParts(dateInput)
  if (!parts) {
    return undefined
  }
  const [year, month, day] = parts
  return new Date(year, month - 1, day, 23, 59, 59, 999).toISOString()
}

export function toDateTimeLocalInputValue(isoString: string): string {
  const parsed = new Date(isoString)
  if (Number.isNaN(parsed.getTime())) {
    return ''
  }
  const pad = (value: number) => String(value).padStart(2, '0')
  const year = parsed.getFullYear()
  const month = pad(parsed.getMonth() + 1)
  const day = pad(parsed.getDate())
  const hours = pad(parsed.getHours())
  const minutes = pad(parsed.getMinutes())
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

export function normalizeDecimalPriceInput(raw: string): string | null {
  const trimmed = raw.trim()
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed)
  if (!match) {
    return null
  }
  const whole = match[1].replace(/^0+(?=\d)/, '')
  const frac = `${match[2] ?? ''}00`.slice(0, 2)
  if (whole.length + 2 > 10) {
    return null
  }
  return `${whole}.${frac}`
}
