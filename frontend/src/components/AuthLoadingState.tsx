export function AuthLoadingState() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex max-w-md flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs"
    >
      <div
        aria-hidden="true"
        className="mb-3 h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent motion-reduce:animate-none"
      />
      <p className="text-sm font-medium text-slate-700">
        Checking session&hellip;
      </p>
    </div>
  )
}
