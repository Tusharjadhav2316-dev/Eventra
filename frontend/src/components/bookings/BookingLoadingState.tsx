export function BookingLoadingState() {
  return (
    <section aria-label="Loading bookings" className="space-y-4">
      <div
        role="status"
        aria-live="polite"
        className="text-sm font-medium text-slate-600"
      >
        Loading your bookings&hellip;
      </div>

      <div aria-hidden="true" className="space-y-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="h-5 w-48 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
              <div className="h-6 w-24 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="h-10 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
              <div className="h-10 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
              <div className="h-10 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
              <div className="h-10 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
