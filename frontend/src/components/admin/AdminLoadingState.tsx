export function AdminLoadingState() {
  return (
    <section aria-label="Loading admin events" className="space-y-4">
      <div
        role="status"
        aria-live="polite"
        className="text-sm font-medium text-slate-600"
      >
        Loading upcoming events&hellip;
      </div>

      <div
        aria-hidden="true"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="grid grid-cols-1 gap-3 border-b border-slate-100 pb-4 last:border-b-0 last:pb-0 sm:grid-cols-4"
            >
              <div className="h-5 w-40 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
              <div className="h-5 w-32 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
              <div className="h-5 w-24 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
              <div className="h-9 w-36 animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
