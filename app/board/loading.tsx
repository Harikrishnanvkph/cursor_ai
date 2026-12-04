/**
 * Board Loading — App Shell Content Slot Loader
 * Mirrors app/aichat/loading.tsx & app/editor/loading.tsx Slate + Indigo framing.
 */
export default function BoardLoading() {
  return (
    <div className="flex flex-1 items-center justify-center h-full w-full bg-white antialiased">
      <div className="flex flex-col items-center gap-3.5">
        <div className="w-10 h-10 rounded-full border-[3px] border-slate-200 border-t-indigo-600 animate-spin" />
        <div className="flex flex-col items-center">
          <span className="text-sm font-semibold text-slate-800 tracking-tight">
            Loading Dashboard
          </span>
          <span className="text-xs text-slate-500 mt-0.5">
            Preparing your workspace...
          </span>
        </div>
      </div>
    </div>
  )
}
