import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const FRONTEND_DIR = path.resolve(__dirname, '..')
const PROJECT_ROOT = path.resolve(FRONTEND_DIR, '..')
const PYTHON_BIN = path.join(PROJECT_ROOT, 'backend', '.venv', 'Scripts', 'python.exe')
const DB_HELPER = path.join(__dirname, 'support', 'test_db.py')
export const SCREENSHOT_DIR = path.join(PROJECT_ROOT, 'screenshots', 'phase-7')
export const API_BASE_URL = 'http://localhost:8000'

export interface SeededEventSummary {
  id: number
  name: string
  available_seats: number
}

export interface SeedManifest {
  database: string
  users: {
    admin: string
    customer: string
    other_customer: string
  }
  events: Record<string, SeededEventSummary>
  bookings: {
    other_user_booking_id: number
    past_event_booking_id: number
  }
}

export interface EventInspection {
  found: boolean
  id: number
  event_code?: string
  name?: string
  available_seats?: number
  ticket_price?: string
  booking_count?: number
}

export interface BookingInspection {
  found: boolean
  id: number
  user_id?: number
  event_id?: number
  tickets?: number
  unit_price?: string
  total_price?: string
  status?: string
}

export interface UserInspection {
  found: boolean
  id?: number
  name?: string
  email?: string
  role?: string
}

function runDbHelper<T>(args: string[]): T {
  const stdout = execFileSync(PYTHON_BIN, [DB_HELPER, ...args], {
    cwd: PROJECT_ROOT,
    encoding: 'utf-8',
  })
  return JSON.parse(stdout.trim()) as T
}

export function resetAndSeedTestDatabase(): SeedManifest {
  const result = runDbHelper<SeedManifest>(['reset-and-seed'])
  if (result.database !== 'eventra_test_db') {
    throw new Error(`Expected eventra_test_db, got ${result.database}`)
  }
  return result
}

export function inspectEventInDb(eventId: number): EventInspection {
  return runDbHelper<EventInspection>(['inspect-event', '--id', String(eventId)])
}

export function inspectBookingInDb(bookingId: number): BookingInspection {
  return runDbHelper<BookingInspection>(['inspect-booking', '--id', String(bookingId)])
}

export function inspectUserInDb(email: string): UserInspection {
  return runDbHelper<UserInspection>(['inspect-user', '--email', email])
}

export interface BrowserAuditTracker {
  pageErrors: string[]
  consoleErrors: string[]
  serverErrors: string[]
  failedRequests: string[]
  allowedExpectedFailures: Set<number>
  reset: () => void
  assertClean: () => void
}

export function attachBrowserAudit(page: Page): BrowserAuditTracker {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const serverErrors: string[] = []
  const failedRequests: string[] = []
  const allowedExpectedFailures = new Set<number>()

  page.on('pageerror', (error) => {
    pageErrors.push(error.message)
  })

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text()
      const isExpectedHttpNoise =
        allowedExpectedFailures.size > 0 && text.includes('status of')
      if (!isExpectedHttpNoise) {
        consoleErrors.push(text)
      }
    }
  })

  page.on('requestfailed', (request) => {
    const failureText = request.failure()?.errorText ?? ''
    // HomePage intentionally aborts superseded search requests via AbortController.
    if (failureText.includes('ERR_ABORTED')) {
      return
    }
    failedRequests.push(`${request.method()} ${request.url()}: ${failureText}`)
  })

  page.on('response', (response) => {
    const status = response.status()
    if (status >= 500) {
      serverErrors.push(`${status} ${response.request().method()} ${response.url()}`)
    } else if (
      status >= 400 &&
      response.url().startsWith(API_BASE_URL) &&
      !allowedExpectedFailures.has(status)
    ) {
      serverErrors.push(`Unexpected ${status} ${response.request().method()} ${response.url()}`)
    }
  })

  return {
    pageErrors,
    consoleErrors,
    serverErrors,
    failedRequests,
    allowedExpectedFailures,
    reset() {
      pageErrors.length = 0
      consoleErrors.length = 0
      serverErrors.length = 0
      failedRequests.length = 0
      allowedExpectedFailures.clear()
    },
    assertClean() {
      expect(pageErrors, 'Uncaught page errors').toEqual([])
      expect(consoleErrors, 'Browser console.error logs').toEqual([])
      expect(serverErrors, 'Unexpected HTTP >= 400/500 responses').toEqual([])
      expect(failedRequests, 'Failed network requests').toEqual([])
    },
  }
}

export async function loginViaUi(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto('/login')
  await page.getByLabel(/email/i).fill(email)
  await page.getByLabel(/^password$/i).fill(password)
  await page.getByRole('button', { name: /sign in/i }).click()
  await expect(page).not.toHaveURL(/\/login$/)
}

export async function saveEvidenceScreenshot(
  page: Page,
  filename: string,
  options: { fullPage?: boolean } = {},
): Promise<string> {
  mkdirSync(SCREENSHOT_DIR, { recursive: true })
  const targetPath = path.join(SCREENSHOT_DIR, filename)
  await page.screenshot({
    path: targetPath,
    fullPage: options.fullPage ?? false,
  })
  return targetPath
}
