export function EventLoadingState() {
  return (
    <section aria-label="Loading events">
      <div
        role="status"
        aria-live="polite"
        className="mb-4 text-sm font-medium text-slate-600"
      >
        Loading upcoming events&hellip;
      </div>

      <div
        aria-hidden="true"
        className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
      >
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="h-5 w-24 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none" />
            <div className="mt-5 h-6 w-3/4 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
            <div className="mt-3 h-4 w-2/3 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
            <div className="mt-2 h-4 w-1/2 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
              <div className="h-6 w-20 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
              <div className="h-6 w-24 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none" />
            </div>
            <div className="mt-4 h-11 w-full animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    </section>
  )
}
