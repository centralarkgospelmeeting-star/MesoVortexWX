'use client';

/**
 * Root error boundary (Next.js convention). Without this, any render-time
 * throw in the page unmounted the whole tree and left a blank white page.
 * Show the error and a reload path instead.
 */
export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex h-screen w-screen items-center justify-center bg-[#0b1220] font-sans text-slate-200">
      <div className="max-w-md px-4 text-center">
        <h1 className="text-base font-bold">MesoVortexWX failed to load</h1>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          A render error stopped the workspace from starting. Reloading usually
          recovers it; if it keeps happening, clear this site's saved data
          (localStorage) and reload.
        </p>
        <pre className="mt-3 max-h-32 overflow-auto whitespace-pre-wrap rounded-md border border-slate-800 bg-slate-950 p-2 text-left text-[11px] text-rose-200">
          {error.message}
        </pre>
        <div className="mt-4 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md bg-cyan-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-600"
          >
            Reload
          </button>
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
