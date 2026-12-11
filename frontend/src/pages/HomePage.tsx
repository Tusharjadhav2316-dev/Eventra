import { CalendarCheck2, ShieldCheck, Ticket } from 'lucide-react'

export function HomePage() {
  return (
    <section className="mx-auto max-w-3xl text-center">
      <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
        <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
        Environment Initialized
      </div>

      <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
        Eventra
      </h1>

      <p className="mt-4 text-lg text-slate-600">
        Event Ticket Booking System. The development foundation is ready for
        incremental Test-Driven Development.
      </p>

      <div className="mt-10 grid gap-6 text-left sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-3 inline-flex rounded-lg bg-indigo-50 p-2 text-indigo-600">
            <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            Incremental Delivery
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Features will be designed and built step by step using Red-Green-Refactor
            TDD cycles.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-3 inline-flex rounded-lg bg-emerald-50 p-2 text-emerald-600">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            API &amp; Database Ready
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Configured with Axios, React Router, Tailwind CSS, FastAPI, SQLAlchemy,
            and PostgreSQL.
          </p>
        </div>
      </div>
    </section>
  )
}
