import { ArrowLeft } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { EventForm } from '../components/admin/EventForm'
import { createEvent } from '../services/eventService'
import type { EventWritePayload } from '../types/event'

export function CreateEventPage() {
  const navigate = useNavigate()

  async function handleCreate(payload: EventWritePayload) {
    const created = await createEvent(payload)
    navigate('/admin', {
      replace: true,
      state: {
        notice: `Event "${created.name}" (${created.event_code}) created successfully.`,
      },
    })
  }

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          to="/admin"
          className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-slate-700 transition-colors hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Admin Dashboard</span>
        </Link>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Create Event
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Publish a new upcoming event listing to the Eventra marketplace.
          </p>
        </div>

        <EventForm mode="create" onSubmitPayload={handleCreate} />
      </div>
    </section>
  )
}
