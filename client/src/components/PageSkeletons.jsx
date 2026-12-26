export function TournamentViewSkeleton() {
  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 pb-24">
      <div className="border-b border-slate-800/80 bg-[#0b0d12]/95 px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 animate-pulse rounded-lg bg-slate-800" />
            <div className="h-5 w-40 animate-pulse rounded-lg bg-slate-800" />
          </div>
          <div className="flex gap-2">
            <div className="h-8 w-16 animate-pulse rounded-lg bg-slate-800" />
            <div className="h-8 w-20 animate-pulse rounded-lg bg-slate-800" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-3xl px-4 pt-5 space-y-4">
        <div className="h-72 animate-pulse rounded-3xl border border-slate-800 bg-[#131722]" />
        <div className="h-28 animate-pulse rounded-3xl border border-slate-800 bg-[#131722]" />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl border border-slate-800 bg-[#131722]" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ConsoleSkeleton() {
  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 pb-12">
      <div className="border-b border-slate-800 bg-[#0b0d12] px-4 py-3">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="h-9 w-56 animate-pulse rounded-xl bg-slate-800" />
          <div className="flex gap-2">
            <div className="h-9 w-24 animate-pulse rounded-xl bg-slate-800" />
            <div className="h-9 w-24 animate-pulse rounded-xl bg-slate-800" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-4 pt-6 grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-3 h-96 animate-pulse rounded-3xl border border-slate-800 bg-[#131722]" />
        <div className="lg:col-span-4 h-96 animate-pulse rounded-3xl border border-slate-800 bg-[#131722]" />
        <div className="lg:col-span-5 h-96 animate-pulse rounded-3xl border border-slate-800 bg-[#131722]" />
      </div>
    </div>
  );
}

export function ProjectorSkeleton() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100 p-4 lg:p-6 flex flex-col justify-between gap-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-slate-800" />
        <div className="h-10 w-36 animate-pulse rounded-xl bg-slate-800" />
      </div>
      <div className="grid gap-6 lg:grid-cols-12 flex-1 items-center">
        <div className="lg:col-span-6 h-[54vh] animate-pulse rounded-[2rem] border border-slate-800 bg-[#111520]" />
        <div className="lg:col-span-6 space-y-4">
          <div className="h-64 animate-pulse rounded-[2rem] border border-slate-800 bg-[#111520]" />
          <div className="grid grid-cols-3 gap-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl border border-slate-800 bg-[#111520]" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CardFormSkeleton() {
  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 p-4">
      <div className="mx-auto max-w-xl pt-6 space-y-4">
        <div className="h-14 animate-pulse rounded-2xl bg-slate-800" />
        <div className="h-44 animate-pulse rounded-3xl border border-slate-800 bg-[#131722]" />
        <div className="h-80 animate-pulse rounded-3xl border border-slate-800 bg-[#131722]" />
      </div>
    </div>
  );
}
