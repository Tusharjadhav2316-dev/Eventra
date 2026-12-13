import { expect, test } from '@playwright/test'
import {
  API_BASE_URL,
  attachBrowserAudit,
  inspectBookingInDb,
  inspectEventInDb,
  inspectUserInDb,
  loginViaUi,
  resetAndSeedTestDatabase,
  type SeedManifest,
} from './fixtures'

test.describe.serial('Eventra Live End-to-End Journeys (A - F)', () => {
  let manifest: SeedManifest

  test.beforeAll(() => {
    manifest = resetAndSeedTestDatabase()
  })

  test('Journey A — Authentication lifecycle: register, invalid login, login, reload restore, invalid token, and logout', async ({
    page,
  }) => {
    const audit = attachBrowserAudit(page)

    await page.goto('/')
    await expect(page.getByRole('heading', { name: /eventra/i })).toBeVisible()

    // Invalid registration (client-side validation)
    await page.getByRole('link', { name: /register/i }).click()
    await expect(page).toHaveURL(/\/register$/)
    await page.getByRole('button', { name: /create account/i }).click()
    await expect(page.getByText(/full name is required/i)).toBeVisible()

    // Valid new customer registration -> redirects to /login
    const newEmail = 'e2e.newuser@example.com'
    await page.getByLabel(/full name/i).fill('Riya Nair')
    await page.getByLabel(/email/i).fill(newEmail)
    await page.getByLabel(/^password$/i).fill('StrongPass123!')
    await page.getByLabel(/confirm password/i).fill('StrongPass123!')

    const registerResponsePromise = page.waitForResponse(
      (res) =>
        res.url() === `${API_BASE_URL}/api/auth/register` &&
        res.request().method() === 'POST',
    )
    await page.getByRole('button', { name: /create account/i }).click()
    const registerRes = await registerResponsePromise
    expect(registerRes.status()).toBe(201)

    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByText(/account created/i)).toBeVisible()

    const userInDb = inspectUserInDb(newEmail)
    expect(userInDb.found).toBe(true)
    expect(userInDb.role).toBe('customer')

    // Invalid login attempt -> real backend 401
    audit.allowedExpectedFailures.add(401)
    await page.getByLabel(/email/i).fill(newEmail)
    await page.getByLabel(/^password$/i).fill('WrongPassword999!')
    const badLoginPromise = page.waitForResponse(
      (res) =>
        res.url() === `${API_BASE_URL}/api/auth/login` &&
        res.request().method() === 'POST',
    )
    await page.getByRole('button', { name: /sign in/i }).click()
    expect((await badLoginPromise).status()).toBe(401)
    await expect(page.getByRole('alert')).toBeVisible()
    audit.allowedExpectedFailures.clear()

    // Valid login
    await page.getByLabel(/^password$/i).fill('StrongPass123!')
    await page.getByRole('button', { name: /sign in/i }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByText('Riya Nair')).toBeVisible()
    await expect(page.getByRole('link', { name: /my bookings/i })).toBeVisible()
    await expect(
      page.getByRole('link', { name: /^admin dashboard$/i }),
    ).not.toBeVisible()

    // Refresh browser -> /api/auth/me restores session
    const mePromise = page.waitForResponse(
      (res) => res.url() === `${API_BASE_URL}/api/auth/me`,
    )
    await page.reload()
    expect((await mePromise).status()).toBe(200)
    await expect(page.getByText('Riya Nair')).toBeVisible()

    // Tampered/expired token behavior -> clears token & redirects to /login on /bookings
    audit.allowedExpectedFailures.add(401)
    await page.evaluate(() => {
      window.localStorage.setItem('eventra_access_token', 'tampered.invalid.jwt')
    })
    const failedMePromise = page.waitForResponse(
      (res) => res.url() === `${API_BASE_URL}/api/auth/me`,
    )
    await page.reload()
    expect((await failedMePromise).status()).toBe(401)
    await page.goto('/bookings')
    await expect(page).toHaveURL(/\/login$/)
    audit.allowedExpectedFailures.clear()

    // Re-login and logout -> protected route denies unauthenticated access
    await loginViaUi(page, newEmail, 'StrongPass123!')
    await expect(page.getByText('Riya Nair')).toBeVisible()
    await page.getByRole('button', { name: /logout/i }).click()
    await expect(page.getByRole('link', { name: /login/i })).toBeVisible()

    await page.goto('/bookings')
    await expect(page).toHaveURL(/\/login$/)

    audit.assertClean()
  })

  test('Journey B — Public Event Discovery: listing, filters, pagination, detail refresh, empty & 404 states', async ({
    page,
  }) => {
    const audit = attachBrowserAudit(page)

    await page.goto('/')
    await expect(
      page.getByRole('heading', { name: 'Systems Architecture Summit' }),
    ).toBeVisible()
    // Past event must not appear in public upcoming listing
    await expect(
      page.getByRole('heading', { name: 'Archived Legacy Kickoff' }),
    ).not.toBeVisible()

    // Page 1 shows 12 cards; page 2 shows remaining 2 seeded upcoming events
    await expect(page.locator('article')).toHaveCount(12)
    await page.getByRole('button', { name: /next/i }).click()
    await expect(
      page.getByRole('heading', { name: 'Clean Code Craftsmanship Clinic' }),
    ).toBeVisible()
    await expect(page.locator('article')).toHaveCount(2)
    await page.getByRole('button', { name: /previous/i }).click()
    await expect(page.locator('article')).toHaveCount(12)

    // Search by name
    await page.getByLabel(/search events by name/i).fill('Architecture')
    await page.getByRole('button', { name: /^search$/i }).click()
    await expect(
      page.getByRole('heading', { name: 'Systems Architecture Summit' }),
    ).toBeVisible()
    await expect(page.locator('article')).toHaveCount(1)

    // Clear filters
    await page.getByRole('button', { name: /clear filters/i }).first().click()
    await expect(page.locator('article')).toHaveCount(12)

    // Filter by category pill
    await page.getByRole('button', { name: 'Music', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Acoustic Jazz Evening' }),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Systems Architecture Summit' }),
    ).not.toBeVisible()
    // Toggle Music pill off to restore unfiltered discovery
    await page.getByRole('button', { name: 'Music', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Systems Architecture Summit' }),
    ).toBeVisible()

    // Filter by venue
    await page.getByLabel(/venue/i).fill('Bengaluru')
    await page.getByRole('button', { name: /apply filters/i }).click()
    await expect(
      page.getByRole('heading', { name: 'Systems Architecture Summit' }),
    ).toBeVisible()

    // Empty search state + Clear Filters recovery
    await page.getByLabel(/venue/i).fill('NonExistentVenueXYZ999')
    await page.getByRole('button', { name: /apply filters/i }).click()
    await expect(
      page.getByText(/no upcoming events match your search criteria/i),
    ).toBeVisible()
    await page.getByRole('button', { name: /clear filters/i }).last().click()
    await expect(page.locator('article')).toHaveCount(12)

    // Open Event Details and hard-refresh
    const techEvent = manifest.events['EVT-E2E-TECH-01']
    await page.goto(`/events/${techEvent.id}`)
    await expect(
      page.getByRole('heading', { name: techEvent.name }),
    ).toBeVisible()
    await page.reload()
    await expect(
      page.getByRole('heading', { name: techEvent.name }),
    ).toBeVisible()

    // Invalid ID and 404 Not Found states
    await page.goto('/events/not-an-id')
    await expect(page.getByRole('alert')).toContainText(/invalid event id/i)

    audit.allowedExpectedFailures.add(404)
    await page.goto('/events/999999')
    await expect(page.getByRole('alert')).toContainText(/not found/i)
    audit.allowedExpectedFailures.clear()

    audit.assertClean()
  })

  test('Journey C — Ticket Booking: sold-out guard, overbooking check, 201 confirmation, DB decrement & concurrency safety', async ({
    page,
  }) => {
    const audit = attachBrowserAudit(page)
    await loginViaUi(page, manifest.users.customer, 'CustomerPass123!')

    // Sold-out event renders non-bookable state
    const soldOut = manifest.events['EVT-E2E-SOLDOUT-03']
    await page.goto(`/events/${soldOut.id}`)
    await expect(page.getByText(/^sold out$/i)).toBeVisible()
    await expect(page.getByRole('button', { name: /book tickets/i })).toBeDisabled()

    // Limited-seat event (5 seats initially)
    const limited = manifest.events['EVT-E2E-LIMITED-02']
    expect(inspectEventInDb(limited.id).available_seats).toBe(5)

    // Attempt invalid/overbooking API request -> backend rejects cleanly, DB untouched
    const token = await page.evaluate(() =>
      window.localStorage.getItem('eventra_access_token'),
    )
    expect(token).toBeTruthy()

    audit.allowedExpectedFailures.add(422)
    const zeroTicketRes = await page.request.post(
      `${API_BASE_URL}/api/events/${limited.id}/book`,
      {
        headers: { Authorization: `Bearer ${token}` },
        data: { tickets: 0 },
      },
    )
    expect(zeroTicketRes.status()).toBe(422)
    audit.allowedExpectedFailures.clear()

    audit.allowedExpectedFailures.add(409)
    const overBookRes = await page.request.post(
      `${API_BASE_URL}/api/events/${limited.id}/book`,
      {
        headers: { Authorization: `Bearer ${token}` },
        data: { tickets: 10 },
      },
    )
    expect(overBookRes.status()).toBe(409)
    audit.allowedExpectedFailures.clear()
    expect(inspectEventInDb(limited.id).available_seats).toBe(5)

    // Real UI booking for 2 tickets
    await page.goto(`/events/${limited.id}`)
    await expect(page.getByText(/only 5 seats left/i)).toBeVisible()
    await page.getByRole('button', { name: /increase ticket quantity/i }).click()

    const bookingResponsePromise = page.waitForResponse(
      (res) =>
        res.url() === `${API_BASE_URL}/api/events/${limited.id}/book` &&
        res.request().method() === 'POST',
    )
    await page.getByRole('button', { name: /book tickets/i }).click()
    const bookingRes = await bookingResponsePromise
    expect(bookingRes.status()).toBe(201)
    const bookingBody = (await bookingRes.json()) as {
      id: number
      tickets: number
      unit_price: string
      total_price: string
      status: string
    }

    await expect(page).toHaveURL(/\/bookings\/confirmation$/)
    await expect(page.getByText(`#${bookingBody.id}`)).toBeVisible()
    await expect(page.getByText('₹1,598.00')).toBeVisible()
    await expect(page.getByText(/confirmed/i).first()).toBeVisible()

    // Inspect PostgreSQL directly: seats dropped 5 -> 3 and booking persisted
    expect(inspectEventInDb(limited.id).available_seats).toBe(3)
    const dbBooking = inspectBookingInDb(bookingBody.id)
    expect(dbBooking.found).toBe(true)
    expect(dbBooking.tickets).toBe(2)
    expect(dbBooking.total_price).toBe('1598.00')
    expect(dbBooking.status).toBe('CONFIRMED')

    // Real backend concurrency check: two simultaneous requests for 2 seats each when 3 remain
    audit.allowedExpectedFailures.add(409)
    const [r1, r2] = await Promise.all([
      page.request.post(`${API_BASE_URL}/api/events/${limited.id}/book`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { tickets: 2 },
      }),
      page.request.post(`${API_BASE_URL}/api/events/${limited.id}/book`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { tickets: 2 },
      }),
    ])
    expect([r1.status(), r2.status()].sort()).toEqual([201, 409])
    audit.allowedExpectedFailures.clear()

    // Exactly 1 seat remains in PostgreSQL (3 - 2 = 1)
    expect(inspectEventInDb(limited.id).available_seats).toBe(1)

    audit.assertClean()
  })

  test('Journey D — Booking History & Cancellation: tabs, ownership isolation, post-start block, exactly-once seat restoration', async ({
    page,
  }) => {
    const audit = attachBrowserAudit(page)
    await loginViaUi(page, manifest.users.customer, 'CustomerPass123!')

    const token = await page.evaluate(() =>
      window.localStorage.getItem('eventra_access_token'),
    )
    expect(token).toBeTruthy()

    const limited = manifest.events['EVT-E2E-LIMITED-02']
    const seatsBeforeCancel = inspectEventInDb(limited.id).available_seats ?? 0
    expect(seatsBeforeCancel).toBe(1)

    await page.goto('/bookings')
    await expect(
      page.getByRole('heading', { name: limited.name }).first(),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Archived Legacy Kickoff' }),
    ).toBeVisible()

    // Cross-user cancellation protection -> 403 Forbidden
    audit.allowedExpectedFailures.add(403)
    const otherCancelRes = await page.request.post(
      `${API_BASE_URL}/api/bookings/${manifest.bookings.other_user_booking_id}/cancel`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    expect(otherCancelRes.status()).toBe(403)
    audit.allowedExpectedFailures.clear()

    // Past-event cancellation protection -> 409 Conflict
    audit.allowedExpectedFailures.add(409)
    const pastCancelRes = await page.request.post(
      `${API_BASE_URL}/api/bookings/${manifest.bookings.past_event_booking_id}/cancel`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    expect(pastCancelRes.status()).toBe(409)
    audit.allowedExpectedFailures.clear()

    // Active tab before cancellation shows 3 confirmed bookings (2 from Journey C + 1 past)
    await page.getByRole('tab', { name: /active/i }).click()
    await expect(page.getByRole('button', { name: /cancel booking/i })).toHaveCount(2)

    // Cancel first active booking via UI confirmation modal
    const firstCancelBtn = page
      .getByRole('button', { name: /cancel booking/i })
      .first()
    await firstCancelBtn.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    const cancelResponsePromise = page.waitForResponse(
      (res) =>
        /\/api\/bookings\/\d+\/cancel$/.test(res.url()) &&
        res.request().method() === 'POST',
    )
    await dialog.getByRole('button', { name: /confirm cancellation/i }).click()
    const cancelRes = await cancelResponsePromise
    expect(cancelRes.status()).toBe(200)
    const cancelledBody = (await cancelRes.json()) as {
      id: number
      tickets: number
      status: string
    }
    expect(cancelledBody.status).toBe('CANCELLED')

    // PostgreSQL confirms status = CANCELLED & seats restored once (1 + 2 = 3)
    const dbBooking = inspectBookingInDb(cancelledBody.id)
    expect(dbBooking.status).toBe('CANCELLED')
    expect(inspectEventInDb(limited.id).available_seats).toBe(
      seatsBeforeCancel + cancelledBody.tickets,
    )

    // Cancelled tab shows the cancelled booking cleanly
    await page.getByRole('tab', { name: /cancelled/i }).click()
    await expect(
      page.getByRole('heading', { name: limited.name }).first(),
    ).toBeVisible()

    // Duplicate cancel attempt returns 409 and never restores seats twice
    audit.allowedExpectedFailures.add(409)
    const dupCancelRes = await page.request.post(
      `${API_BASE_URL}/api/bookings/${cancelledBody.id}/cancel`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    expect(dupCancelRes.status()).toBe(409)
    audit.allowedExpectedFailures.clear()
    expect(inspectEventInDb(limited.id).available_seats).toBe(
      seatsBeforeCancel + cancelledBody.tickets,
    )

    audit.assertClean()
  })

  test('Journey E — Authorization boundaries: customer and guest denied admin UI and API access', async ({
    page,
  }) => {
    const audit = attachBrowserAudit(page)

    // Unauthenticated guest denied /admin UI and admin APIs
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/login$/)

    audit.allowedExpectedFailures.add(401)
    const guestCreateRes = await page.request.post(`${API_BASE_URL}/api/events`, {
      data: {
        event_code: 'EVT-UNAUTH-1',
        name: 'Unauthorized Event',
        venue: 'Nowhere',
        category: 'Other',
        event_datetime: '2027-10-10T10:00:00Z',
        ticket_price: '100.00',
        available_seats: 10,
      },
    })
    expect(guestCreateRes.status()).toBe(401)
    audit.allowedExpectedFailures.clear()

    // Logged-in customer denied all /admin routes and admin API endpoints
    await loginViaUi(page, manifest.users.customer, 'CustomerPass123!')
    const customerToken = await page.evaluate(() =>
      window.localStorage.getItem('eventra_access_token'),
    )
    expect(customerToken).toBeTruthy()

    for (const adminPath of [
      '/admin',
      '/admin/events/new',
      '/admin/events/1/edit',
      '/admin/events/1/seats',
    ]) {
      await page.goto(adminPath)
      await expect(page.getByRole('alert')).toContainText(/access denied/i)
    }

    audit.allowedExpectedFailures.add(403)
    const techId = manifest.events['EVT-E2E-TECH-01'].id
    expect(
      (
        await page.request.post(`${API_BASE_URL}/api/events`, {
          headers: { Authorization: `Bearer ${customerToken}` },
          data: {
            event_code: 'EVT-FORBID-1',
            name: 'Forbidden Event',
            venue: 'Nowhere',
            category: 'Other',
            event_datetime: '2027-10-10T10:00:00Z',
            ticket_price: '100.00',
            available_seats: 10,
          },
        })
      ).status(),
    ).toBe(403)
    expect(
      (
        await page.request.post(`${API_BASE_URL}/api/events/${techId}/seats`, {
          headers: { Authorization: `Bearer ${customerToken}` },
          data: { seats_to_add: 10 },
        })
      ).status(),
    ).toBe(403)
    expect(
      (
        await page.request.delete(`${API_BASE_URL}/api/events/${techId}`, {
          headers: { Authorization: `Bearer ${customerToken}` },
        })
      ).status(),
    ).toBe(403)
    audit.allowedExpectedFailures.clear()

    audit.assertClean()
  })

  test('Journey F — Admin Event Management: create, duplicate 409, edit, add seats, delete & booked 409 protection', async ({
    page,
  }) => {
    const audit = attachBrowserAudit(page)
    await loginViaUi(page, manifest.users.admin, 'AdminPass123!')

    await expect(page.getByRole('link', { name: /^admin dashboard$/i })).toBeVisible()
    await page.getByRole('link', { name: /^admin dashboard$/i }).click()
    await expect(page).toHaveURL(/\/admin$/)
    await expect(page.getByText('Systems Architecture Summit')).toBeVisible()

    // Create Event -> negative price / duplicate event_code / valid creation
    await page.getByRole('link', { name: /create event/i }).click()
    await expect(page).toHaveURL(/\/admin\/events\/new$/)

    // Invalid past date, negative price, and non-integer seats rejected client-side
    await page.getByLabel(/event code/i).fill('EVT-E2E-BAD-99')
    await page.getByLabel(/category/i).fill('Technology')
    await page.getByLabel(/event name/i).fill('Invalid Price Event')
    await page.getByLabel(/venue/i).fill('Test Hall')
    await page.getByLabel(/date & time/i).fill('2020-01-15T14:30')
    await page.getByLabel(/ticket price/i).fill('-10')
    await page.getByLabel(/available seats/i).fill('30')
    await page.getByRole('button', { name: /create event/i }).click()
    await expect(
      page.getByText(/event date & time must be in the future/i),
    ).toBeVisible()
    await expect(page.getByText(/enter a valid non-negative price/i)).toBeVisible()

    // Duplicate event code triggers real backend 409
    audit.allowedExpectedFailures.add(409)
    await page.getByLabel(/event code/i).fill('EVT-E2E-TECH-01')
    await page.getByLabel(/date & time/i).fill('2027-11-15T14:30')
    await page.getByLabel(/ticket price/i).fill('500')
    const dupCodePromise = page.waitForResponse(
      (res) =>
        res.url() === `${API_BASE_URL}/api/events` &&
        res.request().method() === 'POST',
    )
    await page.getByRole('button', { name: /create event/i }).click()
    expect((await dupCodePromise).status()).toBe(409)
    await expect(page.getByRole('alert')).toBeVisible()
    audit.allowedExpectedFailures.clear()

    // Valid new event creation
    await page.getByLabel(/event code/i).fill('EVT-E2E-ADMIN-99')
    await page.getByLabel(/event name/i).fill('E2E Playwright Live Showcase')
    const createPromise = page.waitForResponse(
      (res) =>
        res.url() === `${API_BASE_URL}/api/events` &&
        res.request().method() === 'POST',
    )
    await page.getByRole('button', { name: /create event/i }).click()
    const createRes = await createPromise
    expect(createRes.status()).toBe(201)
    const createdEvent = (await createRes.json()) as { id: number; name: string }

    await expect(page).toHaveURL(/\/admin$/)
    await expect(
      page.getByRole('table').getByText('E2E Playwright Live Showcase', { exact: true }),
    ).toBeVisible()

    // Edit the created event
    await page
      .getByRole('link', { name: 'Edit E2E Playwright Live Showcase' })
      .click()
    await expect(page).toHaveURL(`/admin/events/${createdEvent.id}/edit`)
    await page.getByLabel(/event name/i).fill('E2E Playwright Updated Showcase')
    await page.getByLabel(/ticket price/i).fill('950')
    const updatePromise = page.waitForResponse(
      (res) =>
        res.url() === `${API_BASE_URL}/api/events/${createdEvent.id}` &&
        res.request().method() === 'PUT',
    )
    await page.getByRole('button', { name: /save changes/i }).click()
    expect((await updatePromise).status()).toBe(200)
    await expect(page).toHaveURL(/\/admin$/)
    await expect(
      page.getByRole('table').getByText('E2E Playwright Updated Showcase', { exact: true }),
    ).toBeVisible()

    // Add Seats validation (0 rejected) then add 25 seats (30 -> 55)
    await page
      .getByRole('link', { name: 'Add seats for E2E Playwright Updated Showcase' })
      .click()
    await expect(page).toHaveURL(`/admin/events/${createdEvent.id}/seats`)
    await expect(page.getByTestId('current-available-seats')).toHaveText('30')
    await page.getByLabel(/seats to add/i).fill('0')
    await page.getByRole('button', { name: /add seats/i }).click()
    await expect(page.getByText(/enter a positive whole number/i)).toBeVisible()
    await page.getByLabel(/seats to add/i).fill('25')
    const seatsPromise = page.waitForResponse(
      (res) =>
        res.url() === `${API_BASE_URL}/api/events/${createdEvent.id}/seats` &&
        res.request().method() === 'POST',
    )
    await page.getByRole('button', { name: /add seats/i }).click()
    expect((await seatsPromise).status()).toBe(200)
    await expect(page.getByTestId('current-available-seats')).toHaveText('55')
    expect(inspectEventInDb(createdEvent.id).available_seats).toBe(55)

    // Delete unbooked event via DeleteEventDialog -> 204
    await page.goto('/admin')
    await page
      .getByRole('button', { name: 'Delete E2E Playwright Updated Showcase' })
      .click()
    const deleteDialog = page.getByRole('dialog')
    const deletePromise = page.waitForResponse(
      (res) =>
        res.url() === `${API_BASE_URL}/api/events/${createdEvent.id}` &&
        res.request().method() === 'DELETE',
    )
    await deleteDialog.getByRole('button', { name: /delete event/i }).click()
    expect((await deletePromise).status()).toBe(204)
    await expect(
      page.getByRole('table').getByText('E2E Playwright Updated Showcase', { exact: true }),
    ).not.toBeVisible()
    expect(inspectEventInDb(createdEvent.id).found).toBe(false)

    // Attempt to delete booked event (EVT-E2E-BOOKED-04) -> backend 409 preserves event
    audit.allowedExpectedFailures.add(409)
    const bookedEvent = manifest.events['EVT-E2E-BOOKED-04']
    await page.getByRole('button', { name: `Delete ${bookedEvent.name}` }).click()
    const bookedDialog = page.getByRole('dialog')
    const conflictDeletePromise = page.waitForResponse(
      (res) =>
        res.url() === `${API_BASE_URL}/api/events/${bookedEvent.id}` &&
        res.request().method() === 'DELETE',
    )
    await bookedDialog.getByRole('button', { name: /delete event/i }).click()
    expect((await conflictDeletePromise).status()).toBe(409)
    await expect(bookedDialog.getByRole('alert')).toBeVisible()
    await bookedDialog.getByRole('button', { name: /^cancel$/i }).click()
    await expect(
      page.getByRole('table').getByText(bookedEvent.name, { exact: true }),
    ).toBeVisible()
    expect(inspectEventInDb(bookedEvent.id).found).toBe(true)
    audit.allowedExpectedFailures.clear()

    audit.assertClean()
  })
})
