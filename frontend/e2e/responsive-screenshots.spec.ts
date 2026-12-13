import { expect, test, type Page } from '@playwright/test'
import {
  attachBrowserAudit,
  loginViaUi,
  resetAndSeedTestDatabase,
  saveEvidenceScreenshot,
  type SeedManifest,
} from './fixtures'

interface ViewportSpec {
  label: string
  width: number
  height: number
}

const VIEWPORTS: ViewportSpec[] = [
  { label: 'Small mobile', width: 320, height: 640 },
  { label: 'Mobile', width: 375, height: 812 },
  { label: 'Large mobile', width: 430, height: 932 },
  { label: 'Small tablet', width: 600, height: 900 },
  { label: 'Tablet', width: 768, height: 1024 },
  { label: 'Small desktop', width: 1024, height: 768 },
  { label: 'Desktop', width: 1366, height: 768 },
  { label: 'Large desktop', width: 1920, height: 1080 },
]

async function assertViewportClean(
  page: Page,
  viewport: ViewportSpec,
  contextLabel: string,
): Promise<void> {
  const metrics = await page.evaluate(() => {
    const docEl = document.documentElement
    const h1 = document.querySelector('h1')
    const h1Rect = h1 ? h1.getBoundingClientRect() : null
    return {
      scrollWidth: docEl.scrollWidth,
      innerWidth: window.innerWidth,
      hasH1: Boolean(h1),
      h1Left: h1Rect ? h1Rect.left : 0,
      h1Right: h1Rect ? h1Rect.right : 0,
    }
  })

  expect(
    metrics.scrollWidth,
    `${contextLabel} at ${viewport.width}x${viewport.height}: scrollWidth (${metrics.scrollWidth}) must not exceed innerWidth (${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth)

  expect(metrics.hasH1, `${contextLabel} missing <h1>`).toBe(true)
  expect(
    metrics.h1Left,
    `${contextLabel} h1 clipped left at ${viewport.width}`,
  ).toBeGreaterThanOrEqual(0)
  expect(
    metrics.h1Right,
    `${contextLabel} h1 overflows right at ${viewport.width}`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1)

  if (viewport.width < 768) {
    await expect(
      page.getByRole('button', { name: /(open|close) menu/i }),
    ).toBeVisible()
    await expect(
      page.getByRole('navigation', { name: /primary navigation/i }),
    ).not.toBeVisible()
  } else {
    await expect(
      page.getByRole('navigation', { name: /primary navigation/i }),
    ).toBeVisible()
  }
}

test.describe.serial('Responsive Viewport Matrix, Accessibility & Screenshot Evidence', () => {
  let manifest: SeedManifest

  test.beforeAll(() => {
    manifest = resetAndSeedTestDatabase()
  })

  test('Verifies all 8 viewport sizes across all 10 Eventra pages and mobile dialogs without overflow', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const audit = attachBrowserAudit(page)

    const techId = manifest.events['EVT-E2E-TECH-01'].id
    const limitedId = manifest.events['EVT-E2E-LIMITED-02'].id

    // 1. Public pages across all 8 viewports
    for (const route of [
      { path: '/', label: 'Home' },
      { path: '/login', label: 'Login' },
      { path: '/register', label: 'Register' },
      { path: `/events/${techId}`, label: 'Event Details' },
    ]) {
      await page.goto(route.path)
      await page.locator('h1').waitFor({ state: 'visible' })
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height })
        await assertViewportClean(page, vp, route.label)
      }
    }

    // Check mobile navigation drawer open / Escape close on 320px and 600px
    for (const vp of VIEWPORTS.filter((v) => v.width < 768)) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/')
      const menuBtn = page.getByRole('button', { name: /open menu/i })
      await menuBtn.click()
      const mobileNav = page.getByRole('navigation', { name: /mobile navigation/i })
      await expect(mobileNav).toBeVisible()
      const navBox = await mobileNav.boundingBox()
      expect(navBox?.width ?? 0).toBeLessThanOrEqual(vp.width)
      await page.keyboard.press('Escape')
      await expect(mobileNav).not.toBeVisible()
    }

    // 2. Customer booking + confirmation + My Bookings + Cancel dialog across all 8 viewports
    await page.setViewportSize({ width: 1366, height: 768 })
    await loginViaUi(page, manifest.users.customer, 'CustomerPass123!')

    await page.goto(`/events/${limitedId}`)
    await page.getByRole('button', { name: /book tickets/i }).click()
    await expect(page).toHaveURL(/\/bookings\/confirmation$/)
    await expect(page.getByRole('heading', { name: /booking confirmed/i })).toBeVisible()

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await assertViewportClean(page, vp, 'Booking Confirmation')
    }

    await page.goto('/bookings')
    await page.locator('h1').waitFor({ state: 'visible' })
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await assertViewportClean(page, vp, 'My Bookings')
    }

    // CancelBookingDialog fits cleanly inside small mobile (320px) and tablet/desktop
    for (const vp of [VIEWPORTS[0], VIEWPORTS[1], VIEWPORTS[6]]) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.getByRole('button', { name: /cancel booking/i }).first().click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      const box = await dialog.boundingBox()
      expect(box).not.toBeNull()
      if (box) {
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1)
        expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1)
      }
      await dialog.getByRole('button', { name: /keep booking/i }).click()
      await expect(dialog).not.toBeVisible()
    }

    await page.getByRole('button', { name: /logout/i }).first().click()

    // 3. Admin pages across all 8 viewports + DeleteEventDialog
    await page.setViewportSize({ width: 1366, height: 768 })
    await loginViaUi(page, manifest.users.admin, 'AdminPass123!')

    for (const route of [
      { path: '/admin', label: 'Admin Dashboard' },
      { path: '/admin/events/new', label: 'Create Event' },
      { path: `/admin/events/${techId}/edit`, label: 'Edit Event' },
      { path: `/admin/events/${techId}/seats`, label: 'Add Seats' },
    ]) {
      await page.goto(route.path)
      await page.locator('h1').waitFor({ state: 'visible' })
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height })
        await assertViewportClean(page, vp, route.label)
      }
    }

    // DeleteEventDialog fits cleanly at 320px
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/admin')
    await page.getByRole('button', { name: /^delete /i }).first().click()
    const deleteDialog = page.getByRole('dialog')
    await expect(deleteDialog).toBeVisible()
    const delBox = await deleteDialog.boundingBox()
    expect(delBox).not.toBeNull()
    if (delBox) {
      expect(delBox.x).toBeGreaterThanOrEqual(0)
      expect(delBox.x + delBox.width).toBeLessThanOrEqual(321)
    }
    await deleteDialog.getByRole('button', { name: /^cancel$/i }).click()

    audit.assertClean()
  })

  test('Verifies keyboard Tab navigation focus and reduced-motion preference', async ({
    page,
  }) => {
    const audit = attachBrowserAudit(page)

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.goto('/')
    await expect(
      page.getByRole('heading', { name: /discover upcoming events/i }),
    ).toBeVisible()

    const transitionDuration = await page.evaluate(() => {
      const btn = document.querySelector('button')
      return btn ? window.getComputedStyle(btn).transitionDuration : '0s'
    })
    expect(Number.parseFloat(transitionDuration)).toBeLessThanOrEqual(0.001)

    // Keyboard Tab activates Skip link first
    await page.keyboard.press('Tab')
    const focusedText = await page.evaluate(
      () => document.activeElement?.textContent?.trim() ?? '',
    )
    expect(focusedText.toLowerCase()).toContain('skip to main content')

    await page.keyboard.press('Tab')
    const secondFocusedTag = await page.evaluate(
      () => document.activeElement?.tagName ?? '',
    )
    expect(secondFocusedTag).toBe('A')

    audit.assertClean()
  })

  test('Captures genuine Phase 7 Stage 8 Chromium screenshot evidence in screenshots/phase-7/', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const audit = attachBrowserAudit(page)
    manifest = resetAndSeedTestDatabase()

    const techEvent = manifest.events['EVT-E2E-TECH-01']
    const bookedEvent = manifest.events['EVT-E2E-BOOKED-04']

    // 01 & 02: Home Desktop (1366x768) & Home Mobile (375x812)
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: techEvent.name })).toBeVisible()
    await saveEvidenceScreenshot(page, '01-home-desktop.png')

    await page.setViewportSize({ width: 375, height: 812 })
    await saveEvidenceScreenshot(page, '02-home-mobile.png')

    // 03 & 04: Login & Register (1366x768)
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.goto('/login')
    await expect(page.getByRole('heading', { name: /welcome back|sign in/i })).toBeVisible()
    await saveEvidenceScreenshot(page, '03-login.png')

    await page.goto('/register')
    await expect(page.getByRole('heading', { name: /create your account/i })).toBeVisible()
    await saveEvidenceScreenshot(page, '04-register.png')

    // 05: Event Details (1366x768)
    await page.goto(`/events/${techEvent.id}`)
    await expect(page.getByRole('heading', { name: techEvent.name })).toBeVisible()
    await saveEvidenceScreenshot(page, '05-event-details.png')

    // 06, 07, 08: Customer Booking Confirmation, My Bookings & Cancellation Result
    await loginViaUi(page, manifest.users.customer, 'CustomerPass123!')
    await page.goto(`/events/${techEvent.id}`)
    await page.getByRole('button', { name: /increase ticket quantity/i }).click()
    await page.getByRole('button', { name: /book tickets/i }).click()
    await expect(page).toHaveURL(/\/bookings\/confirmation$/)
    await expect(page.getByRole('heading', { name: /booking confirmed/i })).toBeVisible()
    await saveEvidenceScreenshot(page, '06-booking-confirmation.png')

    await page.goto('/bookings')
    await expect(
      page.getByRole('heading', { name: techEvent.name }).first(),
    ).toBeVisible()
    await saveEvidenceScreenshot(page, '07-my-bookings.png')

    await page.getByRole('button', { name: /cancel booking/i }).first().click()
    const cancelDialog = page.getByRole('dialog')
    await cancelDialog.getByRole('button', { name: /confirm cancellation/i }).click()
    await expect(cancelDialog).not.toBeVisible()
    await expect(page.getByText('CANCELLED').first()).toBeVisible()
    await saveEvidenceScreenshot(page, '08-cancellation-result.png')

    await page.getByRole('button', { name: /logout/i }).first().click()

    // 09 - 15: Admin Dashboard, Create/Edit/AddSeats, Mobile Drawer, Admin Mobile, 409 Conflict Error
    await loginViaUi(page, manifest.users.admin, 'AdminPass123!')
    await page.goto('/admin')
    await expect(page.getByText(techEvent.name)).toBeVisible()
    await saveEvidenceScreenshot(page, '09-admin-dashboard.png')

    await page.goto('/admin/events/new')
    await expect(page.getByRole('heading', { name: /create event/i })).toBeVisible()
    await saveEvidenceScreenshot(page, '10-create-event.png')

    await page.goto(`/admin/events/${techEvent.id}/edit`)
    await expect(page.getByLabel(/event name/i)).toHaveValue(techEvent.name)
    await saveEvidenceScreenshot(page, '11-edit-event.png')

    await page.goto(`/admin/events/${techEvent.id}/seats`)
    await expect(page.getByTestId('current-available-seats')).toBeVisible()
    await saveEvidenceScreenshot(page, '12-add-seats.png')

    // Mobile Admin & Mobile Navigation Drawer (375x812)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/admin')
    await expect(page.getByText(techEvent.name)).toBeVisible()
    await saveEvidenceScreenshot(page, '14-admin-mobile.png')

    await page.getByRole('button', { name: /open menu/i }).click()
    await expect(
      page.getByRole('navigation', { name: /mobile navigation/i }),
    ).toBeVisible()
    await saveEvidenceScreenshot(page, '13-mobile-navigation.png')
    await page.keyboard.press('Escape')

    // 15: Delete Conflict 409 state demonstration on desktop
    await page.setViewportSize({ width: 1366, height: 768 })
    audit.allowedExpectedFailures.add(409)
    await page.getByRole('button', { name: `Delete ${bookedEvent.name}` }).click()
    const deleteDialog = page.getByRole('dialog')
    await deleteDialog.getByRole('button', { name: /delete event/i }).click()
    await expect(deleteDialog.getByRole('alert')).toBeVisible()
    await saveEvidenceScreenshot(page, '15-delete-conflict-error.png')
    await deleteDialog.getByRole('button', { name: /^cancel$/i }).click()
    audit.allowedExpectedFailures.clear()

    audit.assertClean()
  })
})
