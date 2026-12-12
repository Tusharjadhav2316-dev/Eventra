# Eventra — Frontend Design System

> **Scope & Purpose:** This document defines the visual identity, design tokens, layout geometry, responsive rules, component specifications, and media-fallback strategy for **Eventra** (Event Ticket Booking System). Every rule aligns strictly with the verified FastAPI backend contract ([api-specification.md](api-specification.md)) and serves as the shared visual foundation for all customer and admin screens specified in [frontend-page-specification.md](frontend-page-specification.md).

---

## 1. Brand Direction & Design Principles

Eventra is an event discovery and ticket-booking platform where trust, clarity, and transactional accuracy matter most. Customers need confidence that ticket prices, seat counts, and booking confirmations are authentic; administrators need clear inventory visibility and safe controls over irreversible actions.

### Core Aesthetic Principles
- **Editorial Clarity over Visual Noise:** Generous whitespace, crisp `1px` borders, and high-contrast slate typography direct attention to event titles, dates, venues, prices, and primary calls to action.
- **Honest Transactional UI:** Prices, seat availability, and booking statuses are always presented cleanly without fake urgency counters, fabricated descriptions, or artificial animations.
- **Restraint by Default:** No decorative gradients, no glassmorphism/blur cards, no heavy multi-layered drop shadows, and no unnecessary motion. Subtle transitions respect `prefers-reduced-motion: reduce`.
- **Unified Two-Sided Experience:** Customers experience an inviting catalog layout with visual category headers; administrators work inside a structured tabular workspace sharing the exact same palette, typography, header, and component primitives so both roles feel like one cohesive product.

---

## 2. Color System

### 2.1 Core Palette Tokens

| Token Role | Hex Value | Tailwind v4 Utility | Intended Usage |
| --- | --- | --- | --- |
| **Background** | `#F8FAFC` | `bg-slate-50` | Global page canvas beneath cards and tables |
| **Surface** | `#FFFFFF` | `bg-white` | Cards, forms, navigation header, footer, tables, modal dialogs |
| **Primary Text** | `#0F172A` | `text-slate-900` | Headings, event names, monetary totals, primary body copy |
| **Secondary Text** | `#64748B` | `text-slate-500` | Metadata, venues, timestamps, helper copy, table column headers |
| **Primary Brand** | `#4F46E5` | `bg-indigo-600` / `text-indigo-600` | Primary CTAs, active nav states, focus rings, brand icon |
| **Success** | `#059669` | `text-emerald-600` / `bg-emerald-600` | Confirmation accents, `CONFIRMED` and healthy inventory indicators |
| **Warning** | `#D97706` | `text-amber-600` / `bg-amber-600` | Low-seat alerts (`1–5` seats remaining) and caution callouts |
| **Danger** | `#DC2626` | `text-red-600` / `bg-red-600` | Destructive actions, validation errors, `CANCELLED` / `Sold Out` / `409` alerts |
| **Border** | `#E2E8F0` | `border-slate-200` | Card outlines, table row dividers, input default borders, section rules |

### 2.2 Accessibility & Contrast Rules (WCAG AA)
- **Normal Text Contrast (`>= 4.5:1`):**
  - `#0F172A` on `#FFFFFF` and `#F8FAFC` exceeds `15:1`.
  - `#64748B` on `#FFFFFF` (`~4.76:1`) satisfies WCAG AA for normal text; on `#F8FAFC` canvas backgrounds prefer `text-slate-600` (`#475569`, `~6.4:1`) for small helper copy so contrast always remains comfortably above `4.5:1`.
  - `#FFFFFF` on Primary Brand `#4F46E5` (`~6.3:1`) satisfies WCAG AA for buttons and badges.
- **Tinted Semantic Surfaces for Badges & Alerts:** White text on `#059669` or `#D97706` has lower contrast (`< 4.5:1`) for small `12px` labels. Therefore, status badges and alert banners **must** use light tinted backgrounds with dark semantic ink:
  - **Success badge / alert:** `bg-emerald-50 border-emerald-200 text-emerald-800`
  - **Warning badge / alert:** `bg-amber-50 border-amber-200 text-amber-900`
  - **Danger badge / alert:** `bg-red-50 border-red-200 text-red-800`
  - **Brand / Category chip:** `bg-indigo-50 border-indigo-200 text-indigo-700`

### 2.3 Interactive & Validation States

| State | Visual Specification |
| --- | --- |
| **Hover (Primary)** | Solid brand buttons shift from `#4F46E5` (`indigo-600`) to `#4338CA` (`indigo-700`); danger buttons shift from `#DC2626` (`red-600`) to `#B91C1C` (`red-700`). |
| **Hover (Surface / Link)** | Secondary buttons and interactive cards darken border `#E2E8F0` -> `#CBD5E1` (`slate-300`) and tint background to `slate-50`; text links shift to `indigo-600`. |
| **Focus (`focus-visible`)** | Explicit `2px` focus ring (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2`) on every button, link, input, and dialog control. |
| **Disabled / Submitting** | `opacity-50 cursor-not-allowed pointer-events-none`; submission buttons display explicit progress text (e.g., `"Booking..."`, `"Saving..."`) alongside `disabled={isSubmitting}`. |
| **Error (Field & Banner)** | Invalid inputs use `border-red-600 focus-visible:ring-red-600`, `aria-invalid="true"`, and `aria-describedby` linked to a `text-xs text-red-700` message directly beneath the control. |

---

## 3. Typography

### 3.1 Font Stack
- **UI Sans Stack:** `'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` (using crisp system sans fallback cleanly if external webfonts are offline in isolated E2E runs).
- **Monospace Stack (Codes & References):** `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` for `event_code` identifiers (e.g., `EVT-2026-TECH-01`) and booking IDs (`#10`).
- **Numeric Alignment:** Apply `tabular-nums` to ticket prices, seat counts, ticket quantities, and table columns so decimal currency figures align cleanly.

### 3.2 Type Scale

| Role | Size & Line Height | Weight | Usage |
| --- | --- | --- | --- |
| **Display / Hero Heading (`h1`)** | `30px–36px` (`text-3xl sm:text-4xl`), `1.2` | `700` (`font-bold`) | Home discovery hero title |
| **Page Title (`h1`)** | `24px–30px` (`text-2xl sm:text-3xl`), `1.25` | `700` (`font-bold`) | Event Detail title, My Bookings, Admin Dashboard, Form titles |
| **Section Heading (`h2`)** | `18px–20px` (`text-lg sm:text-xl`), `1.35` | `600` (`font-semibold`) | Subsections, filter panel headings, modal titles |
| **Card / Subpanel Heading (`h3`)** | `16px–18px` (`text-base sm:text-lg`), `1.4` | `600` (`font-semibold`) | Event card title, confirmation summary block |
| **Body Text** | `14px–16px` (`text-sm` / `text-base`), `1.5` | `400` (`font-normal`) | General copy, helper explanations, empty state guidance |
| **Form Labels & Nav Links** | `14px` (`text-sm`), `1.4` | `500` (`font-medium`) | Input labels, header navigation items, table cells |
| **Button Text** | `14px` (`text-sm`), `1.25` | `600` (`font-semibold`) | Primary, secondary, and destructive actions |
| **Small Metadata / Badges** | `12px` (`text-xs`), `1.35` | `500–600` | Categories, statuses, `event_code`, inline validation text |

---

## 4. Spacing, Layout & Surface Geometry

### 4.1 4px-Based Spacing Scale
Eventra standardizes spacing on multiples of `4px`, prioritizing **`16px`**, **`24px`**, and **`32px`** for consistent visual rhythm:
- `4px` (`1`): tight badge-to-icon gaps
- `8px` (`2`): label-to-input vertical spacing, button icon gaps
- `12px` (`3`): compact form helper spacing, metadata row gaps
- **`16px` (`4`)**: mobile outer gutter (`px-4`), grid gaps on small screens, stacked form field gaps
- **`24px` (`6`)**: standard card padding (`p-6`), desktop grid gaps (`gap-6`), form section spacing
- **`32px` (`8`)**: vertical page padding (`py-8`), major block separation (`space-y-8`)
- `48px` (`12`): hero vertical breathing room (`py-10 sm:py-12`)

### 4.2 Container Widths & Grids

| Layout Context | Max Width | Grid / Structure |
| --- | --- | --- |
| **Global Header / Main / Footer** | `max-w-6xl` (`1152px`) | Centered container with `px-4 sm:px-6 lg:px-8` |
| **Event Discovery Catalog** | `max-w-6xl` | `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6` |
| **Event Details + Booking** | `max-w-5xl` | Single column on mobile; `lg:grid-cols-12 gap-8` (`lg:col-span-7` details + `lg:col-span-5` booking panel) |
| **Auth Forms (Login / Register)** | `max-w-md` (`448px`) | Centered single-column surface card (`p-6 sm:p-8`) |
| **Admin Forms & Confirmations** | `max-w-2xl` (`672px`) | Single-column surface card with structured two-column numeric/date field rows on `sm:`+ |

### 4.3 Borders, Radii & Shadows
- **Radii:** `rounded-lg` (`8px`) for buttons, inputs, and alert banners; `rounded-xl` (`12px`) for cards, tables, and modal dialogs; `rounded-full` for category and status pills.
- **Shadows:** Keep surfaces flat and crisp using `1px solid #E2E8F0` borders (`border-slate-200`). Reserve `shadow-xs` / `shadow-sm` for interactive event cards and `shadow-lg` exclusively for modal overlays (`ConfirmationDialog`) to clearly separate foreground dialogs from the backdrop.

---

## 5. Responsive Breakpoints & Adaptation Rules

Eventra is built mobile-first across five audited viewport widths (`375px`, `390px`, `768px`, `1366px`, `1440px`) with **zero horizontal overflow** (`scrollWidth <= innerWidth`) and minimum `44px` (`min-h-11` / `p-2.5`) touch targets for interactive controls on touch screens.

| Breakpoint / Width | Navigation & Header | Grids & Cards | Forms & Dialogs | Tables (Admin & Bookings) |
| --- | --- | --- | --- | --- |
| **`375px` & `390px` (Mobile)** | Compact top bar (`h-16`) with Brand mark + accessible hamburger toggle opening a stacked vertical drawer listing routes, user name/role badge, and Logout/Login actions. | Event grid is single column (`1 col`), full-width cards with `p-4` padding and clear tap targets (`w-full` primary CTA). | Single-column inputs with `w-full` submit buttons positioned in thumb reach; modals constrain to `w-[calc(100%-2rem)] max-h-[90vh] overflow-y-auto`. | **Stacked card layout (`md:hidden`)**: each booking/event row renders as a bordered summary card showing key labels, status pill, and full-width/flex-wrap action buttons—avoiding cramped horizontal scrolling. |
| **`768px` (Tablet)** | Horizontal single-row navigation bar if items fit comfortably without wrapping; concise labels (`Events`, `My Bookings`, `Admin`, user name + `Logout`). | Event discovery shifts to `2` columns (`sm:grid-cols-2`); Search & Filter inputs group in a `2`-column filter grid. | Multi-field rows (e.g., Price + Seats, Date + Time) pair `2`-up; Booking panel stacks neatly beneath Event metadata (`lg:` splits side-by-side). | Standard semantic `<table>` activates at `md:` (`768px`) with comfortable `px-4 py-3` cell padding and concise action buttons (`Edit`, `Seats`, `Delete`). |
| **`1366px` & `1440px` (Desktop)** | Full horizontal header (`max-w-6xl`), inline role indicator, explicit active link underline/highlight. | Event catalog expands to `3` columns (`lg:grid-cols-3`); Event Detail + Booking uses `7 / 5` split with booking card visible without excess scrolling. | Auth and Admin forms remain constrained (`max-w-md` / `max-w-2xl`) so line lengths stay readable (`<= 70ch`). | Full `<table>` with `tabular-nums` alignment on price/seats/dates and inline action controls in the trailing column. |

---

## 6. Reusable UI Components Specification

### 6.1 Navigation Bar (`Navbar`)
- Sticky or static top white surface (`bg-white border-b border-slate-200`).
- **Left:** `Eventra` brand mark (`Ticket` icon + wordmark linking to `/`).
- **Center / Right Links (role-aware from verified `AuthContext` user):**
  - **Visitor:** `Discover Events` (`/`), `Login` (`/login`), `Register` (`/register`).
  - **Authenticated Customer (`role === 'customer'`):** `Discover Events` (`/`), `My Bookings` (`/bookings`), user display name, `Logout` button.
  - **Authenticated Admin (`role === 'admin'`):** `Discover Events` (`/`), `My Bookings` (`/bookings`), `Admin` (`/admin`), user display name + `Admin` chip, `Logout` button.
- Accessible `<nav aria-label="Primary navigation">`; mobile menu button includes `aria-expanded` and `aria-controls`.

### 6.2 Footer (`Footer`)
- Grounded white surface (`border-t border-slate-200 bg-white`), displaying `Eventra — Event Ticket Booking System` and concise navigation/copyright metadata without dead links.

### 6.3 Buttons (`Primary`, `Secondary`, `Danger`)
- **Primary (`bg-indigo-600 text-white hover:bg-indigo-700`):** High-emphasis single action per section (`Book Tickets`, `Sign In`, `Create Event`, `Save Changes`).
- **Secondary (`bg-white text-slate-700 border border-slate-300 hover:bg-slate-50`):** Cancel modal, Reset filters, Edit, Add Seats, Back links.
- **Danger (`bg-red-600 text-white hover:bg-red-700`, or subtle danger outline `border-red-300 text-red-700 hover:bg-red-50`):** Confirm Delete Event, Confirm Cancellation.
- All icon-only or compact action buttons in tables must expose clear accessible names (`aria-label`, e.g., `"Edit Craftsperson Engineering Summit"`).

### 6.4 Form Controls & Search Controls
- **Text / Number / Select / DateTime Inputs:** `<label htmlFor>` always explicitly paired with input `id`; `min-h-11` (`44px`), `rounded-lg`, `border-slate-300`, `bg-white`, `px-3 py-2 text-sm`.
- **Search Controls:** Composed bar with search inputs (`name` keyword, `venue`), `category` selector/input, collapsible/inline filter row (`start_date`, `end_date`, `min_price`, `max_price`), explicit `Search` submit button and `Clear Filters` reset action so backend requests remain deliberate rather than firing broken intermediate partial queries while typing dates/prices.

### 6.5 Event Card
- Vertical flex card (`bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col`).
- Top category visual banner (Section 8 fallback artwork + category pill).
- Body displays strictly genuine `EventResponse` data: event title (`h3`), venue (`MapPin`), date & local formatted time (`Calendar`), ticket price formatted as decimal currency (`₹` / `$` or neutral decimal currency — **see Stage 1 Open Question / Convention Note in Section 8.2**), seat availability status badge (`N seats left` / `Low stock` / `Sold Out`), and bottom full-width `View Details` link (`Link` to `/events/{id}`).

### 6.6 Status Badges
- **Booking Status:**
  - `CONFIRMED`: emerald pill (`bg-emerald-50 text-emerald-800 border-emerald-200`)
  - `CANCELLED`: red/neutral pill (`bg-red-50 text-red-800 border-red-200`)
- **Event Seat / Time Availability:**
  - `available_seats > 5` (upcoming): `bg-emerald-50 text-emerald-800` (`"{N} seats available"`)
  - `1 <= available_seats <= 5` (upcoming): `bg-amber-50 text-amber-900` (`"Only {N} seats left"`)
  - `available_seats === 0`: `bg-red-50 text-red-800` (`"Sold Out"`)
  - `event_datetime <= now`: `bg-slate-100 text-slate-700` (`"Event Started / Ended"`)

### 6.7 Loading Skeletons, Empty States, Error Banners & Feedback
- **Loading Skeletons:** Neutral `bg-slate-200 animate-pulse` placeholder shapes matching card/table proportions (no spinners blocking layout shifts); disabled animation under `prefers-reduced-motion`.
- **Empty States:** Centered bounded surface with Lucide icon (`CalendarX`, `Ticket`, `SearchX`), plain explanation (`"No upcoming events match your filters."`), and concrete recovery CTA (`Clear filters` or `Browse Upcoming Events`).
- **Error Banners (`ErrorAlert`):** `role="alert"` box (`bg-red-50 border border-red-200 text-red-800 rounded-lg p-4`) with concise domain message extracted from backend `detail` plus optional retry callback.
- **Feedback / Success Banners:** `role="status"` (`bg-emerald-50 border border-emerald-200 text-emerald-800`) used for post-action notices (e.g., registration success, seat top-up confirmed, event deleted, booking cancelled).

### 6.8 Confirmation Dialogs (`ConfirmationModal`)
- Semantic modal (`role="dialog" aria-modal="true" aria-labelledby="..."`), dark semi-opaque backdrop (`bg-slate-900/50`), keyboard `Escape` closes when not submitting, initial focus placed cleanly on a safe button (`Cancel` or dialog close), trapping/returning focus reliably.
- Displays exact impact (e.g., booking ID + event name + tickets to restore, or event code + name for deletion) and renders any backend `409` error **inside** the dialog before allowing dismissal or retry.

### 6.9 Tables & Form Layouts
- **Tables:** Semantic `<table>`, `<thead>`, `<th scope="col">`, `<tbody>` on `md:`+ paired with stacked `<article>` / card list below `768px`.
- **Form Layouts:** Vertical stack with clear section header, inline field-level error below invalid controls, summary banner for API errors (`409` / `401` / `422` non-field), and sticky/bottom action row (`Cancel` secondary + `Submit` primary).

---

## 7. Customer vs. Admin Visual Distinction

| Dimension | Customer Experience | Admin Experience |
| --- | --- | --- |
| **Primary Tone** | Discovery-oriented editorial catalog | Operational inventory & CRUD workspace |
| **Visual Density** | Spacious 3-column card grid, category headers | High-scanability data table with `event_code`, UTC/local timestamp, price, and exact `available_seats` |
| **Navigation Context** | Emphasizes browsing & personal bookings | Clear `Admin` badge & sub-header context (`"Upcoming Events"`) with prominent `+ Create Event` CTA |
| **Safety Friction** | Direct booking subtotal + confirmation dialog for cancellation | Confirmation modal for event deletion, full validation hints on `PUT` vs `Add Seats` rules |

---

## 8. Image Handling & Backend Data Integrity

### 8.1 Category-Based Visual Fallback Strategy
Because `EventResponse` (`id`, `event_code`, `name`, `venue`, `category`, `event_datetime`, `ticket_price`, `available_seats`, `created_at`, `updated_at`) includes **neither `description` nor `image_url`**:
1. **Never fabricate missing data:** Event cards and Event Details will **never** display hardcoded placeholder descriptions or fake marketing paragraphs masquerading as backend data.
2. **Deterministic Category Visual Header:** Each event card and event detail banner renders a clean, accessible visual header derived deterministically from `event.category` (case-insensitive normalized mapping, e.g., `technology`, `music`, `workshop`, `conference`, `sports`, `arts`, plus a neutral geometric/icon default for custom categories).
3. **Visual Representation Without Falsifying Data:** Each category theme pairs a subtle structured surface accent (`slate` / `indigo` / `emerald` / `amber` tinted panel) with an expressive crisp Lucide vector emblem and clean `event_code` + `category` metadata tag—guaranteeing zero broken external image requests (`404`s or offline test failures) and zero unverified claims.

### 8.2 Currency Formatting Convention
Backend `Decimal` monetary fields (`ticket_price`, `unit_price`, `total_price`) serialize as strings like `"1499.00"` without an explicit currency code column in the schema. Consistent with the `Bengaluru Convention Center` / `1499.00` examples in [api-specification.md](api-specification.md), display formatting will format decimal strings cleanly using a shared `formatPrice()` helper (exact 2 decimal places with `tabular-nums`, e.g., `₹1,499.00` or configurable currency prefix in one constant so every page stays consistent). *(Highlighted for owner confirmation in the Stage 1 summary.)*
