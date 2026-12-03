export default function Loading() {
  return (
    <main className="flex min-h-0 flex-1 flex-col" aria-busy="true" aria-label="Loading application details">
      <div className="mx-auto w-full max-w-5xl px-4 py-5">
        <div className="h-8 w-64 animate-pulse rounded bg-subtle" />
        <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
          <div className="h-96 animate-pulse rounded-[14px] bg-subtle" />
          <div className="h-48 animate-pulse rounded-[14px] bg-subtle" />
        </div>
      </div>
    </main>
  );
}
